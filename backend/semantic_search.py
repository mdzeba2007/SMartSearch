
import os
import chromadb
from sentence_transformers import SentenceTransformer

# Load the embedding model
model = SentenceTransformer("all-MiniLM-L6-v2")

# Create a persistent ChromaDB database
default_db_path = os.path.join(
    os.path.dirname(os.path.abspath(__file__)), "study_database"
)
db_path = os.getenv("CHROMA_DB_PATH", "").strip() or default_db_path
os.makedirs(db_path, exist_ok=True)
client = chromadb.PersistentClient(path=db_path)

# Create or connect to the lecture collection
collection = client.get_or_create_collection(
    name="lecture_notes"
)


def split_into_chunks(text, chunk_size=200, overlap=40):
    """
    Split lecture text into smaller overlapping chunks.
    """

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


def store_documents(text, document_id):
    """
    Split lecture content, generate embeddings,
    and store them in ChromaDB.
    """

    chunks = split_into_chunks(text)

    if not chunks:
        return 0

    # Remove old chunks belonging to this lecture
    collection.delete(
        where={"document_id": document_id}
    )

    embeddings = model.encode(
        chunks,
        normalize_embeddings=True
    ).tolist()

    ids = [
        f"{document_id}_chunk_{i}"
        for i in range(len(chunks))
    ]

    metadata = [
        {
            "document_id": document_id,
            "chunk_index": i
        }
        for i in range(len(chunks))
    ]

    collection.upsert(
        ids=ids,
        documents=chunks,
        embeddings=embeddings,
        metadatas=metadata
    )

    return len(chunks)


def search_documents(question, document_id, n_results=5):
    """
    Search for relevant lecture chunks.
    """

    if not question or not question.strip() or not document_id or not document_id.strip():
        return []

    if n_results <= 0:
        return []

    existing = collection.get(
        where={"document_id": document_id},
        include=[]
    )
    document_count = len(existing["ids"])

    if document_count == 0:
        return []

    n_results = min(n_results, document_count)

    question_embedding = model.encode(
        question,
        normalize_embeddings=True
    ).tolist()

    results = collection.query(
        query_embeddings=[question_embedding],
        n_results=n_results,
        where={"document_id": document_id}
    )

    if not results.get("documents") or not results["documents"][0]:
        return []

    return results["documents"][0]
