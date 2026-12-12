import chromadb

client = chromadb.PersistentClient(path="./study_database")

try:
    client.delete_collection("lecture_notes")
    print("Test database cleared successfully!")
except Exception:
    print("No existing collection found.")

client.get_or_create_collection(name="lecture_notes")