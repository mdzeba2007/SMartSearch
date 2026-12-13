
import re
from collections import Counter

# Temporary in-memory lecture storage
lecture_store = {}


def split_into_chunks(text, chunk_size=200, overlap=40):
    """Split lecture text into overlapping chunks."""

    words = text.split()
    chunks = []

    start = 0

    while start < len(words):
        end = start + chunk_size
        chunk = " ".join(words[start:end])

        if chunk.strip():
            chunks.append(chunk)

        start += chunk_size - overlap

    return chunks


def tokenize(text):
    """Convert text into lowercase searchable words."""

    return re.findall(r"\b[a-zA-Z0-9]+\b", text.lower())


def store_documents(text, document_id):
    """Store lecture chunks temporarily in memory."""

    chunks = split_into_chunks(text)

    if not chunks:
        return 0

    lecture_store[document_id] = chunks

    return len(chunks)


def search_documents(question, document_id, n_results=5):
    """Retrieve relevant lecture chunks using keyword matching."""

    if not question or not question.strip():
        return []

    if not document_id or document_id not in lecture_store:
        return []

    if n_results <= 0:
        return []

    chunks = lecture_store[document_id]

    question_words = set(tokenize(question))

    if not question_words:
        return []

    stop_words = {
        "the", "is", "are", "was", "were", "a", "an",
        "and", "or", "of", "to", "in", "on", "for",
        "with", "what", "why", "how", "when", "where",
        "which", "who", "explain", "describe", "tell",
        "me", "about", "does", "do", "can"
    }

    question_words -= stop_words

    if not question_words:
        return []

    scored_chunks = []

    for index, chunk in enumerate(chunks):

        chunk_words = tokenize(chunk)
        word_counts = Counter(chunk_words)

        score = sum(
            word_counts[word]
            for word in question_words
        )

        if score > 0:
            scored_chunks.append((score, index, chunk))

    scored_chunks.sort(
        key=lambda item: (-item[0], item[1])
    )

    return [
        chunk
        for score, index, chunk in scored_chunks[:n_results]
    ]
