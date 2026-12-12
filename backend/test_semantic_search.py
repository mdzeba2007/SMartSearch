
import chromadb
from sentence_transformers import SentenceTransformer

# Load the embedding model
model = SentenceTransformer("all-MiniLM-L6-v2")

# Create an in-memory ChromaDB collection
client = chromadb.Client()

collection = client.create_collection(
    name="study_notes"
)

# Sample lecture notes
notes = [
    "Two consecutive 3x3 convolution layers create a 5x5 receptive field.",
    "A 1x1 convolution reduces the number of channels.",
    "Pooling reduces the spatial dimensions of feature maps.",
    "ReLU is an activation function used in neural networks."
]

# Convert notes into embeddings
embeddings = model.encode(notes).tolist()

# Store notes and embeddings
collection.add(
    documents=notes,
    embeddings=embeddings,
    ids=["note1", "note2", "note3", "note4"]
)

# Ask a question
question = "How can a neuron see a larger area of an image?"

# Convert question into an embedding
question_embedding = model.encode(question).tolist()

# Search for semantically similar notes
results = collection.query(
    query_embeddings=[question_embedding],
    n_results=2
)

print("\nQuestion:", question)
print("\nMost relevant lecture notes:")

for result in results["documents"][0]:
    print("-", result)
