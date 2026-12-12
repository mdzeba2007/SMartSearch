
const button = document.createElement("button");

button.id = "studysidekick-button";
button.innerText = "🔎 Smart Search";

const chatBox = document.createElement("div");

chatBox.id = "studysidekick-chat";

chatBox.innerHTML = `
  <div class="ss-header">
    <span>StudySidekick AI</span>

    <div class="ss-header-actions">
      <button id="ss-clear" title="Clear chat">↻</button>
      <button id="ss-expand" title="Expand chat">⛶</button>
      <button id="ss-close" title="Close">×</button>
    </div>
  </div>

  <div class="ss-messages" id="ss-messages">
    <div class="ss-ai-message">
      Hello! Let's study together.
    </div>
  </div>

  <div class="ss-mode-area">
    <select id="ss-response-mode">
      <option value="brief">Brief</option>
      <option value="detailed">Detailed</option>
      <option value="exam">Exam Mode</option>
    </select>
  </div>

  <div class="ss-input-area">
    <input
      id="ss-question"
      type="text"
      placeholder="Ask your doubt..."
    />
    <button id="ss-send">Send</button>
  </div>

  <div class="ss-context-area">
    <button id="ss-capture">Capture ChatGPT Context</button>
  </div>
`;

document.body.appendChild(button);
document.body.appendChild(chatBox);


// Get UI elements

const closeButton = document.getElementById("ss-close");
const clearButton = document.getElementById("ss-clear");
const expandButton = document.getElementById("ss-expand");
const sendButton = document.getElementById("ss-send");
const questionInput = document.getElementById("ss-question");
const messages = document.getElementById("ss-messages");
const captureButton = document.getElementById("ss-capture");

const responseModeSelect =
  document.getElementById("ss-response-mode");


// Application state

let capturedContext = "";
let documentId = null;
let conversationHistory = [];


// Open and close chat

button.addEventListener("click", () => {
  chatBox.classList.toggle("ss-visible");
});

closeButton.addEventListener("click", () => {
  chatBox.classList.remove("ss-visible");
});


// Clear chat

clearButton.addEventListener("click", () => {
  conversationHistory = [];

  messages.innerHTML = `
    <div class="ss-ai-message">
      Hello! Let's study together.
    </div>
  `;
});


// Expand chat

expandButton.addEventListener("click", () => {
  chatBox.classList.toggle("ss-expanded");

  expandButton.textContent =
    chatBox.classList.contains("ss-expanded") ? "⊡" : "⛶";
});


// Capture ChatGPT context and store in ChromaDB

async function captureChatGPTContext() {

  const isChatGPT =
    location.hostname === "chatgpt.com" ||
    location.hostname === "chat.openai.com";

  if (!isChatGPT) {
    console.error("Please open ChatGPT first.");
    return;
  }

  captureButton.disabled = true;
  captureButton.classList.remove("captured");

  try {

    const elements = document.querySelectorAll("main p");

    const conversation = [...elements]
      .map(element => element.innerText.trim())
      .filter(text => text.length > 0);

    if (conversation.length === 0) {
      throw new Error("No text found in conversation.");
    }

    const newContext = conversation.join("\n\n").slice(0, 30000);

    const newDocumentId = crypto.randomUUID();

    const response = await fetch("http://127.0.0.1:8000/ingest", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        document_id: newDocumentId,
        context: newContext
      })
    });

    if (!response.ok) {
      const errorData = await response.json();

      throw new Error(
        errorData.detail || "Context ingestion failed."
      );
    }

    const data = await response.json();

    capturedContext = newContext;
    documentId = data.document_id;
    conversationHistory = [];

    captureButton.classList.add("captured");
    captureButton.textContent = "✓ Context Captured";

  } catch (error) {

    console.error("StudySidekick ingestion error:", error);

    captureButton.classList.remove("captured");
    captureButton.textContent = "Capture ChatGPT Context";

  } finally {

    captureButton.disabled = false;

  }
}

captureButton.addEventListener("click", captureChatGPTContext);


// Add user message on the right

function addUserMessage(question) {

  const userMessage = document.createElement("div");

  userMessage.className = "ss-user-message";
  userMessage.textContent = question;

  messages.appendChild(userMessage);
}


// Add AI message on the left

function addAIMessage(answer) {

  const aiMessage = document.createElement("div");

  aiMessage.className = "ss-ai-message";

  aiMessage.textContent = answer;

  messages.appendChild(aiMessage);

  return aiMessage;
}


// Send question to backend

async function sendMessage() {

  const question = questionInput.value.trim();

  if (!question) return;

  if (!documentId) {
    console.error("Please capture ChatGPT context first.");
    return;
  }

  addUserMessage(question);

  questionInput.value = "";
  sendButton.disabled = true;

  const loading = addAIMessage("StudySidekick is thinking...");

  messages.scrollTop = messages.scrollHeight;

  try {

    const response = await fetch("http://127.0.0.1:8000/ask", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        question: question,
        document_id: documentId,
        response_mode: responseModeSelect.value,
        conversation_history: conversationHistory
      })
    });

    if (!response.ok) {
      const errorData = await response.json();

      throw new Error(
        errorData.detail || "Backend error: " + response.status
      );
    }

    const data = await response.json();

    const html = marked.parse(data.answer);

    loading.innerHTML = DOMPurify.sanitize(html);

    // Save conversation history

    conversationHistory.push(
      {
        role: "user",
        content: question
      },
      {
        role: "assistant",
        content: data.answer
      }
    );

    // Keep only the latest 15 exchanges

    if (conversationHistory.length > 30) {
      conversationHistory = conversationHistory.slice(-30);
    }

  } catch (error) {

    console.error("StudySidekick error:", error);

    loading.textContent =
      "Sorry, something went wrong: " + error.message;

  } finally {

    sendButton.disabled = false;
    messages.scrollTop = messages.scrollHeight;

  }
}


// Send button

sendButton.addEventListener("click", sendMessage);


// Enter key

questionInput.addEventListener("keydown", (event) => {

  if (event.key === "Enter") {
    sendMessage();
  }

});
