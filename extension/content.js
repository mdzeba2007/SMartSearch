
// Replace with your deployed Render URL (e.g. "https://studysidekick-backend.onrender.com")
const DEFAULT_BACKEND_URL = "https://smartsearch-m6el.onrender.com";

// Clean up any stale instance if the script is re-injected
document.getElementById("studysidekick-button")?.remove();
document.getElementById("studysidekick-chat")?.remove();

const button = document.createElement("button");

button.id = "studysidekick-button";
button.innerText = "🔎 Smart Search";

const chatBox = document.createElement("div");

chatBox.id = "studysidekick-chat";

chatBox.innerHTML = `
  <div class="ss-header">
    <span>StudySidekick AI</span>

    <div class="ss-header-actions">
      <button id="ss-settings-toggle" type="button" title="Backend &amp; Invite Key" aria-expanded="false">⚙</button>
      <button id="ss-clear" type="button" title="Clear chat">↻</button>
      <button id="ss-expand" type="button" title="Expand chat">⛶</button>
      <button id="ss-close" type="button" title="Close">×</button>
    </div>
  </div>

  <div class="ss-settings-panel" id="ss-settings-panel" hidden>
    <label for="ss-backend-url">Backend URL</label>
    <input id="ss-backend-url" type="url" placeholder="https://your-app.onrender.com" />

    <label for="ss-api-key">Invite Key</label>
    <input id="ss-api-key" type="password" placeholder="Enter your invite key" />

    <div class="ss-settings-actions">
      <button id="ss-save-settings" type="button">Save</button>
      <span id="ss-settings-status"></span>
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

const chatHeader = chatBox.querySelector(".ss-header");
const settingsToggleButton = chatBox.querySelector("#ss-settings-toggle");
const settingsPanel = chatBox.querySelector("#ss-settings-panel");
const backendUrlInput = chatBox.querySelector("#ss-backend-url");
const apiKeyInput = chatBox.querySelector("#ss-api-key");
const saveSettingsButton = chatBox.querySelector("#ss-save-settings");
const settingsStatus = chatBox.querySelector("#ss-settings-status");
const closeButton = chatBox.querySelector("#ss-close");
const clearButton = chatBox.querySelector("#ss-clear");
const expandButton = chatBox.querySelector("#ss-expand");
const sendButton = chatBox.querySelector("#ss-send");
const questionInput = chatBox.querySelector("#ss-question");
const messages = chatBox.querySelector("#ss-messages");
const captureButton = chatBox.querySelector("#ss-capture");

const responseModeSelect =
  chatBox.querySelector("#ss-response-mode");


// Application state

let capturedContext = "";
let documentId = null;
let conversationHistory = [];

const BUTTON_POS_KEY = "studysidekick_button_pos";
const CHAT_POS_KEY = "studysidekick_chat_pos";
const BACKEND_URL_KEY = "studysidekick_backend_url";
const API_KEY_STORAGE_KEY = "studysidekick_api_key";
const VIEWPORT_MARGIN = 8;
let suppressButtonClick = false;


// Backend connection & auth helpers

function getStoredValue(key, fallback = "") {
  try {
    return localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}

function setStoredValue(key, value) {
  try {
    if (value) {
      localStorage.setItem(key, value);
    } else {
      localStorage.removeItem(key);
    }
  } catch (err) {
    console.warn("Could not save setting:", err);
  }
}

function getBackendUrl() {
  const raw = getStoredValue(BACKEND_URL_KEY, DEFAULT_BACKEND_URL).trim();
  return (raw || DEFAULT_BACKEND_URL).replace(/\/+$/, "");
}

function getApiKey() {
  return getStoredValue(API_KEY_STORAGE_KEY, "").trim();
}

let settingsStatusTimer = null;

function syncSettingsInputs() {
  backendUrlInput.value = getBackendUrl();
  apiKeyInput.value = getApiKey();
}

function setSettingsOpen(isOpen) {
  if (settingsStatusTimer) {
    clearTimeout(settingsStatusTimer);
    settingsStatusTimer = null;
  }
  settingsPanel.classList.toggle("ss-open", isOpen);
  settingsPanel.hidden = !isOpen;
  settingsToggleButton.setAttribute("aria-expanded", String(isOpen));
  if (isOpen) {
    syncSettingsInputs();
    settingsStatus.textContent = "";
  }
}

syncSettingsInputs();
setSettingsOpen(false);

settingsToggleButton.addEventListener("click", (event) => {
  event.stopPropagation();
  const isOpen = settingsPanel.classList.contains("ss-open");
  setSettingsOpen(!isOpen);
});

saveSettingsButton.addEventListener("click", () => {
  const nextUrl = backendUrlInput.value.trim().replace(/\/+$/, "");
  const nextKey = apiKeyInput.value.trim();

  setStoredValue(BACKEND_URL_KEY, nextUrl || DEFAULT_BACKEND_URL);
  setStoredValue(API_KEY_STORAGE_KEY, nextKey);
  syncSettingsInputs();

  settingsStatus.textContent = "Saved!";
  if (settingsStatusTimer) {
    clearTimeout(settingsStatusTimer);
  }
  settingsStatusTimer = setTimeout(() => {
    settingsStatus.textContent = "";
    setSettingsOpen(false);
  }, 600);
});

async function postBackend(path, payload) {
  const headers = { "Content-Type": "application/json" };
  const apiKey = getApiKey();
  if (apiKey) {
    headers["X-API-Key"] = apiKey;
  }

  const response = await fetch(`${getBackendUrl()}${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(payload)
  });

  if (!response.ok) {
    let detail = `Backend error: ${response.status}`;
    try {
      const errorData = await response.json();
      if (errorData?.detail) {
        detail = errorData.detail;
      }
    } catch {
      // Response was not JSON (e.g. gateway/cold-start error)
    }

    if (response.status === 401) {
      setSettingsOpen(true);
      detail = `${detail} Please enter your Invite Key in Settings (⚙).`;
    }

    throw new Error(detail);
  }

  return response.json();
}


// Position and drag helpers

function loadSavedPosition(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (typeof parsed?.left === "number" && typeof parsed?.top === "number") {
      return parsed;
    }
  } catch (err) {
    console.warn("Could not read saved position:", err);
  }
  return null;
}

function savePosition(key, left, top) {
  try {
    localStorage.setItem(key, JSON.stringify({ left, top }));
  } catch (err) {
    console.warn("Could not save position:", err);
  }
}

function clampPosition(element, left, top) {
  const maxLeft = Math.max(
    VIEWPORT_MARGIN,
    window.innerWidth - element.offsetWidth - VIEWPORT_MARGIN
  );
  const maxTop = Math.max(
    VIEWPORT_MARGIN,
    window.innerHeight - element.offsetHeight - VIEWPORT_MARGIN
  );

  return {
    left: Math.min(Math.max(VIEWPORT_MARGIN, left), maxLeft),
    top: Math.min(Math.max(VIEWPORT_MARGIN, top), maxTop)
  };
}

function applyPosition(element, left, top) {
  const clamped = clampPosition(element, left, top);
  element.style.right = "auto";
  element.style.bottom = "auto";
  element.style.left = `${clamped.left}px`;
  element.style.top = `${clamped.top}px`;
  return clamped;
}

function positionChatBox() {
  if (!chatBox.classList.contains("ss-visible")) return;

  const saved = loadSavedPosition(CHAT_POS_KEY);
  if (saved) {
    applyPosition(chatBox, saved.left, saved.top);
    return;
  }

  const btnRect = button.getBoundingClientRect();
  const chatHeight = chatBox.offsetHeight;
  const chatWidth = chatBox.offsetWidth;

  const preferredLeft = btnRect.right - chatWidth;
  const spaceAbove = btnRect.top - VIEWPORT_MARGIN * 2;
  const preferredTop =
    spaceAbove >= chatHeight
      ? btnRect.top - chatHeight - 10
      : btnRect.bottom + 10;

  applyPosition(chatBox, preferredLeft, preferredTop);
}

function makeDraggable({ element, handle, storageKey, isButton }) {
  let dragging = false;
  let hasMoved = false;
  let startX = 0;
  let startY = 0;
  let startLeft = 0;
  let startTop = 0;

  handle.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    if (!isButton && event.target.closest("button")) return;

    const rect = element.getBoundingClientRect();
    dragging = true;
    hasMoved = false;
    startX = event.clientX;
    startY = event.clientY;
    startLeft = rect.left;
    startTop = rect.top;

    handle.classList.add("ss-dragging");
  });

  window.addEventListener("pointermove", (event) => {
    if (!dragging) return;

    const dx = event.clientX - startX;
    const dy = event.clientY - startY;

    if (!hasMoved && Math.hypot(dx, dy) > 5) {
      hasMoved = true;
    }

    if (hasMoved) {
      applyPosition(element, startLeft + dx, startTop + dy);
    }
  });

  function finishDrag() {
    if (!dragging) return;
    dragging = false;
    handle.classList.remove("ss-dragging");

    if (hasMoved) {
      const rect = element.getBoundingClientRect();
      savePosition(storageKey, rect.left, rect.top);

      if (isButton) {
        suppressButtonClick = true;
        setTimeout(() => {
          suppressButtonClick = false;
        }, 0);
      }
    }
  }

  window.addEventListener("pointerup", finishDrag);
  window.addEventListener("pointercancel", finishDrag);
}

// Restore saved button position and enable dragging
const savedButtonPos = loadSavedPosition(BUTTON_POS_KEY);
if (savedButtonPos) {
  applyPosition(button, savedButtonPos.left, savedButtonPos.top);
}

makeDraggable({
  element: button,
  handle: button,
  storageKey: BUTTON_POS_KEY,
  isButton: true
});

makeDraggable({
  element: chatBox,
  handle: chatHeader,
  storageKey: CHAT_POS_KEY,
  isButton: false
});

window.addEventListener("resize", () => {
  const btnPos = loadSavedPosition(BUTTON_POS_KEY);
  if (btnPos) {
    applyPosition(button, btnPos.left, btnPos.top);
  }
  positionChatBox();
});


// Open and close chat

button.addEventListener("click", () => {
  if (suppressButtonClick) {
    suppressButtonClick = false;
    return;
  }

  chatBox.classList.toggle("ss-visible");
  positionChatBox();
});

closeButton.addEventListener("click", () => {
  setSettingsOpen(false);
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

  positionChatBox();
});


// Capture ChatGPT context and store in ChromaDB

async function captureChatGPTContext() {

  const isChatGPT =
    location.hostname === "chatgpt.com" ||
    location.hostname === "chat.openai.com";

  if (!isChatGPT) {
    addAIMessage("Please open ChatGPT first.");
    return;
  }

  captureButton.disabled = true;
  captureButton.classList.remove("captured");

  try {

    const messageNodes = document.querySelectorAll(
      '[data-message-author-role], [data-testid^="conversation-turn"]'
    );
    const fallbackNodes = document.querySelectorAll(
      "main p, main li, main pre, main h1, main h2, main h3"
    );
    const elements = messageNodes.length > 0 ? messageNodes : fallbackNodes;

    const conversation = [...elements]
      .map(element => element.innerText.trim())
      .filter(text => text.length > 0);

    if (conversation.length === 0) {
      throw new Error("No text found in conversation.");
    }

    const newContext = conversation.join("\n\n").slice(0, 30000);

    const newDocumentId = crypto.randomUUID();

    const data = await postBackend("/ingest", {
      document_id: newDocumentId,
      context: newContext
    });

    capturedContext = newContext;
    documentId = data.document_id;
    conversationHistory = [];

    captureButton.classList.add("captured");
    captureButton.textContent = "✓ Context Captured";

  } catch (error) {

    console.error("StudySidekick ingestion error:", error);
    addAIMessage("Could not capture context: " + error.message);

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
    addAIMessage('Please click "Capture ChatGPT Context" first.');
    return;
  }

  addUserMessage(question);

  questionInput.value = "";
  sendButton.disabled = true;

  const loading = addAIMessage("StudySidekick is thinking...");

  messages.scrollTop = messages.scrollHeight;

  try {

    const data = await postBackend("/ask", {
      question: question,
      document_id: documentId,
      response_mode: responseModeSelect.value,
      conversation_history: conversationHistory
    });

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
