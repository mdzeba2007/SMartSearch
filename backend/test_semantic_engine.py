
from semantic_search import store_documents, search_documents

# Lecture 1: CNN
lecture_1 = """
Convolution is used in convolutional neural networks.
Two consecutive 3x3 convolution layers create a 5x5 receptive field.
A 1x1 convolution reduces the number of channels.
Pooling reduces the spatial dimensions of feature maps.
"""

# Lecture 2: Decision Trees
lecture_2 = """
Decision trees are supervised machine learning algorithms.
They split data using conditions on input features.
Entropy and Gini impurity are used to measure node impurity.
A decision tree can be used for classification and regression.
"""

# Store both lectures
count_1 = store_documents(lecture_1)
count_2 = store_documents(lecture_2)

print("Lecture 1 chunks stored:", count_1)
print("Lecture 2 chunks stored:", count_2)

# Search for CNN information
question_1 = "How do two small convolution filters increase the receptive field?"

results_1 = search_documents(question_1)

print("\nCNN search results:")
for result in results_1:
    print("-", result)

# Search for Decision Tree information
question_2 = "How does a decision tree decide where to split data?"

results_2 = search_documents(question_2)

print("\nDecision Tree search results:")
for result in results_2:
    print("-", result)
