
import os
import sys
from typing import Literal

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from groq import Groq

from semantic_search import store_documents, search_documents


# Load environment variables
load_dotenv(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env"))

api_key = os.getenv("GROQ_API_KEY")

if not api_key:
    raise ValueError("GROQ_API_KEY not found in .env file")

client = Groq(api_key=api_key)


# Initialize FastAPI
app = FastAPI(title="StudySidekick AI")


# Configure CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "https://chatgpt.com",
        "https://chat.openai.com"
    ],
    allow_methods=["*"],
    allow_headers=["*"],
)


# Conversation history model
class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str


# Question request model
class QuestionRequest(BaseModel):
    question: str
    document_id: str

    response_mode: Literal[
        "brief",
        "detailed",
        "exam"
    ] = "brief"

    conversation_history: list[ChatMessage] = Field(
        default_factory=list
    )


# Ingest request model
class IngestRequest(BaseModel):
    document_id: str
    context: str


# Ingest endpoint
@app.post("/ingest")
def ingest_context(request: IngestRequest):

    if not request.context.strip():
        raise HTTPException(
            status_code=400,
            detail="Study context cannot be empty."
        )

    if not request.document_id.strip():
        raise HTTPException(
            status_code=400,
            detail="Document ID cannot be empty."
        )

    try:
        chunks_stored = store_documents(
            request.context,
            request.document_id
        )

        if chunks_stored == 0:
            raise HTTPException(
                status_code=400,
                detail="No valid lecture chunks found."
            )

        return {
            "message": "Lecture context stored successfully.",
            "document_id": request.document_id,
            "chunks_stored": chunks_stored
        }

    except HTTPException:
        raise

    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail="Context ingestion failed: " + str(e)
        )


# Ask endpoint
@app.post("/ask")
def ask_question(request: QuestionRequest):

    if not request.question.strip():
        raise HTTPException(
            status_code=400,
            detail="Question cannot be empty."
        )

    if not request.document_id.strip():
        raise HTTPException(
            status_code=400,
            detail="Document ID cannot be empty."
        )

    try:

        # Retrieve relevant chunks from the selected lecture
        retrieved_chunks = search_documents(
            request.question,
            request.document_id,
            n_results=5
        )

        if not retrieved_chunks:
            raise HTTPException(
                status_code=404,
                detail="No study material found for this document."
            )

        # Debug retrieved lecture context
        if hasattr(sys.stdout, "reconfigure"):
            sys.stdout.reconfigure(encoding="utf-8", errors="replace")

        print("\n========== RETRIEVED LECTURE CONTEXT ==========")

        for i, chunk in enumerate(retrieved_chunks, 1):
            print(f"\nCHUNK {i}:\n{chunk}")

        print("\n==============================================")

        # Combine retrieved chunks
        relevant_context = "\n\n".join(retrieved_chunks)

        # Response mode instructions
        mode_instructions = {
            "brief": (
                "Keep both sections concise. "
                "Use a maximum of 3-4 short lines per section. "
                "Give only the essential explanation and one simple example "
                "in the additional section."
            ),

            "detailed": (
                "Explain both sections thoroughly and step by step. "
                "Use headings, examples, tables and analogies wherever useful. "
                "Explain important technical terms. "
                "Include relevant practical applications and additional context. "
                "Avoid unnecessary repetition."
            ),

            "exam": (
                "Make the first section suitable for a university exam. "
                "Include definitions, important points, explanations, "
                "relevant formulas and a conclusion wherever appropriate. "
                "In the second section, provide additional understanding "
                "through simple examples, applications and useful extra context. "
                "Keep both sections complete but focused."
            )
        }

        # System prompt
        system_prompt = f"""
You are StudySidekick AI, an intelligent and helpful study assistant.

EVERY ANSWER MUST HAVE EXACTLY TWO MAIN SECTIONS.

SECTION 1: According to the Lecture

- Answer using ONLY the supplied relevant study context.
- Explain the concepts and terminology found in the lecture.
- Preserve important lecture-specific points and formulas.
- Do not introduce outside knowledge in this section.
- If the lecture context does not contain the answer, clearly say:
  "This topic is not covered in the provided lecture context."
- Never invent or falsely attribute information to the lecture.

SECTION 2: Additional Explanation

- Explain the same concept in simple, beginner-friendly language.
- Add relevant general knowledge beyond the lecture or PDF.
- Include general examples, real-world applications and analogies.
- Add useful technical details and extra context wherever relevant.
- Make it clear that this information goes beyond the lecture.
- If something is uncertain, do not present it as a fact.

IMPORTANT RULES:

1. Always generate both sections, even in Brief Mode.
2. Never merge the two sections.
3. Never repeat the same explanation in both sections.
4. The first section must remain grounded in retrieved lecture context.
5. The second section may use general knowledge.
6. Answer the student's actual question.
7. Use simple and clear language.
8. Do not invent PDF content or citations.

SELECTED RESPONSE MODE: {request.response_mode}

{mode_instructions[request.response_mode]}
"""

        # Generate answer using Groq
        response = client.chat.completions.create(
            model="openai/gpt-oss-120b",
            messages=[
                {
                    "role": "system",
                    "content": system_prompt
                },

                *[
                    {
                        "role": message.role,
                        "content": message.content
                    }
                    for message in request.conversation_history
                ],

                {
                    "role": "user",
                    "content": (
                        "Relevant study context:\n"
                        + relevant_context
                        + "\n\nQuestion:\n"
                        + request.question
                    )
                }
            ]
        )

        answer = response.choices[0].message.content or ""

        return {
            "answer": answer,
            "retrieved_context": retrieved_chunks
        }

    except HTTPException:
        raise

    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail="AI response generation failed: " + str(e)
        )
