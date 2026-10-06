// frontend/script.js  -  core: navigation, models, asking, toasts, dialogs

<<<<<<< HEAD
const API_BASE_URL = "https://ask-rag.onrender.com";


// =====================================================
// PAGE INFORMATION
// =====================================================
=======
const API_BASE_URL = "http://127.0.0.1:8000";
>>>>>>> 5e14886 (Add PostgreSQL support)

const pageInfo = {
    askSection: { title: "Ask a Question", description: "Ask questions about your knowledge base." },
    knowledgeSection: { title: "Knowledge Base", description: "Documents and websites your assistant answers from." },
    settingsSection: { title: "Settings", description: "API keys, retrieval, chunking and answer options." }
};

const $ = function (id) { return document.getElementById(id); };


// =====================================================
// HELPERS
// =====================================================

function escapeHtml(value) {

    if (value === null || value === undefined) { return ""; }

    const div = document.createElement("div");
    div.textContent = String(value);
    return div.innerHTML;

}


function showStatus(element, message, type) {

    if (!element) { return; }

    element.textContent = message;
    element.className = "upload-status " + (type || "");

}


function toast(message, type) {

    const host = $("toastHost");
    const item = document.createElement("div");

    item.className = "toast " + (type || "info");
    item.textContent = message;
    host.appendChild(item);

    setTimeout(function () {
        item.classList.add("leaving");
        setTimeout(function () { item.remove(); }, 250);
    }, 3800);

}


function confirmDialog(message, okLabel, title) {

    return new Promise(function (resolve) {

        const modal = $("confirmModal");

        $("confirmTitle").textContent = title || "Are you sure?";
        $("confirmMessage").textContent = message;
        $("confirmOk").textContent = okLabel || "Delete";
        modal.classList.remove("hidden");
        $("confirmCancel").focus();

        function close(result) {
            modal.classList.add("hidden");
            $("confirmOk").onclick = null;
            $("confirmCancel").onclick = null;
            modal.onclick = null;
            document.removeEventListener("keydown", onKey);
            resolve(result);
        }

        function onKey(event) { if (event.key === "Escape") { close(false); } }

        $("confirmOk").onclick = function () { close(true); };
        $("confirmCancel").onclick = function () { close(false); };
        modal.onclick = function (event) { if (event.target === modal) { close(false); } };
        document.addEventListener("keydown", onKey);

    });

}


// =====================================================
// NAVIGATION
// =====================================================

function showSection(sectionId) {

    if (!pageInfo[sectionId]) { sectionId = "askSection"; }

    document.querySelectorAll(".page-section").forEach(function (section) {
        section.classList.toggle("active-section", section.id === sectionId);
    });

    document.querySelectorAll(".menu-item").forEach(function (item) {
        item.classList.toggle("active", item.dataset.section === sectionId);
    });

    $("pageTitle").textContent = pageInfo[sectionId].title;
    $("pageDescription").textContent = pageInfo[sectionId].description;

    localStorage.setItem("rag_section", sectionId);

    if (sectionId === "knowledgeSection" && window.loadKnowledge) { loadKnowledge(); }
    if (sectionId === "settingsSection" && window.loadSettingsPage) { loadSettingsPage(); }

}


// =====================================================
// MODELS
// =====================================================

let modelRequest = 0;

function modelErrorText(message) {

    if (message && /api key/i.test(message)) { return "Add API key in Settings"; }

    return message || "Unable to load models";

}


async function loadModels() {

    const provider = $("provider").value;
    const modelElement = $("model");
    const requestId = ++modelRequest;

    modelElement.innerHTML = '<option value="">Loading models...</option>';

    try {

        const response = await fetch(API_BASE_URL + "/models/" + encodeURIComponent(provider));
        const data = await response.json();

        if (requestId !== modelRequest) { return; }

        if (!response.ok) { throw new Error(data.detail || "Failed to load models."); }

        const models = data.models || [];

        if (models.length === 0) {
            modelElement.innerHTML = '<option value="">No models available</option>';
            return;
        }

        modelElement.innerHTML = models.map(function (m) {
            return '<option value="' + escapeHtml(m.id) + '">' + escapeHtml(m.name || m.id) + '</option>';
        }).join("");

        const saved = localStorage.getItem("rag_model_" + provider);

        if (saved && models.some(function (m) { return m.id === saved; })) {
            modelElement.value = saved;
        }

    } catch (error) {

        if (requestId === modelRequest) {
            modelElement.innerHTML = '<option value="">' + escapeHtml(modelErrorText(error.message)) + '</option>';
        }

    }

}


// =====================================================
// ASK
// =====================================================

let lastAnswer = "";

async function askQuestion() {

    const question = $("question").value.trim();
    const provider = $("provider").value;
    const model = $("model").value;
    const button = $("askButton");

    if (!question) { toast("Enter a question first.", "error"); return; }

    if (!model) {
        toast("Choose a model first. If the list is empty, add your API key in Settings.", "error");
        return;
    }

    button.disabled = true;
    button.textContent = "Thinking...";
    $("answer").innerHTML = '<span class="answer-placeholder"><span class="spinner"></span> Generating answer...</span>';
    $("sources").classList.add("hidden");
    $("copyAnswer").classList.add("hidden");

    try {

        const response = await fetch(API_BASE_URL + "/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ question: question, provider: provider, model: model })
        });

        const data = await response.json();

        if (!response.ok) { throw new Error(data.detail || "Chat request failed."); }

        lastAnswer = data.answer || "No answer returned.";
        $("answer").textContent = lastAnswer;
        $("copyAnswer").classList.remove("hidden");

        const sources = data.sources || [];

        if (sources.length) {
            $("sources").innerHTML = '<span class="sources-label">Sources</span>' + sources.map(function (src) {
                return /^https?:\/\//.test(src)
                    ? '<a class="chip link" href="' + escapeHtml(src) + '" target="_blank" rel="noopener noreferrer">🌐 ' + escapeHtml(src) + '</a>'
                    : '<span class="chip">📄 ' + escapeHtml(src) + '</span>';
            }).join("");
            $("sources").classList.remove("hidden");
        }

    } catch (error) {

        lastAnswer = "";
        $("answer").innerHTML = '<span class="error-text">' + escapeHtml(error.message) + '</span>';

    } finally {

        button.disabled = false;
        button.textContent = "Ask";

    }

}


function copyAnswer() {

    if (!lastAnswer) { return; }

    navigator.clipboard.writeText(lastAnswer).then(
        function () { toast("Answer copied.", "success"); },
        function () { toast("Could not copy.", "error"); }
    );

}


// =====================================================
// INIT
// =====================================================

document.addEventListener("DOMContentLoaded", function () {

    document.querySelectorAll(".menu-item").forEach(function (item) {
        item.addEventListener("click", function () { showSection(item.dataset.section); });
    });

    const provider = $("provider");
    const savedProvider = localStorage.getItem("rag_provider");

    if (savedProvider && Array.from(provider.options).some(function (o) { return o.value === savedProvider; })) {
        provider.value = savedProvider;
    }

    provider.addEventListener("change", function () {
        localStorage.setItem("rag_provider", provider.value);
        loadModels();
    });

    $("model").addEventListener("change", function () {
        if ($("model").value) { localStorage.setItem("rag_model_" + provider.value, $("model").value); }
    });

    $("question").addEventListener("keydown", function (event) {
        if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); askQuestion(); }
    });

    loadModels();
    showSection(localStorage.getItem("rag_section") || "askSection");

});
