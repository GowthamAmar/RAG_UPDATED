// frontend/settings.js  -  Settings page (API keys + all RAG options)
// Load AFTER script.js.

const SETTINGS_TABS = [

    { id: "providers", label: "API Keys" },

    {
        id: "model", label: "Model",
        fields: [
            { key: "temperature", label: "Temperature", type: "range", min: 0, max: 2, step: 0.05,
              help: "0 = focused and repeatable. Higher = more creative." },
            { key: "max_tokens", label: "Max answer length (tokens)", type: "number", min: 16, max: 32000, step: 1,
              help: "Upper limit on the length of each answer." }
        ]
    },

    {
        id: "retrieval", label: "Retrieval",
        fields: [
            { key: "top_k", label: "Chunks to retrieve (top K)", type: "number", min: 1, max: 20, step: 1,
              help: "How many text chunks are sent to the model as context." },
            { key: "search_type", label: "Search type", type: "select",
              options: [["similarity", "Similarity"], ["mmr", "MMR (more diverse results)"]] },
            { key: "mmr_fetch_k", label: "MMR candidates", type: "number", min: 1, max: 100, step: 1,
              help: "Chunks fetched before MMR picks the final set. Used by MMR only." },
            { key: "mmr_lambda", label: "MMR relevance vs diversity", type: "range", min: 0, max: 1, step: 0.05,
              help: "0 = most diverse, 1 = most relevant. Used by MMR only." },
            { key: "score_threshold", label: "Minimum relevance score", type: "range", min: 0, max: 1, step: 0.01,
              help: "Drop weak matches. 0 turns this off. Used by Similarity only." },
            { key: "source_filter", label: "Search in", type: "select",
              options: [["all", "Documents and websites"], ["documents", "Documents only"], ["web", "Websites only"]] }
        ]
    },

    {
        id: "chunking", label: "Chunking & Embeddings",
        fields: [
            { key: "chunk_size", label: "Chunk size (characters)", type: "number", min: 100, max: 8000, step: 50,
              help: "Applies to documents and pages added after saving." },
            { key: "chunk_overlap", label: "Chunk overlap (characters)", type: "number", min: 0, max: 4000, step: 10,
              help: "Must be smaller than the chunk size." },
            { key: "embedding_model", label: "Embedding model", type: "select", optionsFrom: "embedding_models",
              help: "Each model keeps its own index. After switching, re-upload your documents to use the new model." }
        ]
    },

    {
        id: "prompt", label: "Answer & Prompt",
        fields: [
            { key: "strict_mode", label: "Answer only from the knowledge base", type: "checkbox",
              help: "Off lets the model add general knowledge." },
            { key: "answer_style", label: "Answer style", type: "select",
              options: [["concise", "Concise"], ["detailed", "Detailed"], ["bullets", "Bullet points"]] },
            { key: "not_found_message", label: "Message when nothing is found", type: "text" },
            { key: "custom_instructions", label: "Custom instructions", type: "textarea",
              help: "Extra rules added to every prompt, e.g. 'Reply in Spanish'." },
            { key: "show_sources", label: "Show sources under answers", type: "checkbox" }
        ]
    },

    {
        id: "scraping", label: "Web Scraping",
        fields: [
            { key: "scrape_max_pages", label: "Default pages to scrape", type: "number", min: 1, max: 100, step: 1 },
            { key: "scrape_timeout", label: "Request timeout (seconds)", type: "number", min: 1, max: 120, step: 1 },
            { key: "scrape_delay", label: "Delay between pages (seconds)", type: "number", min: 0, max: 10, step: 0.5 },
            { key: "scrape_same_domain", label: "Stay on the same domain", type: "checkbox" },
            { key: "scrape_remove_nav", label: "Skip headers, footers and menus", type: "checkbox" },
            { key: "scrape_user_agent", label: "User agent", type: "text" }
        ]
    }

];

let settingsState = null;
let settingsTab = "providers";


// -----------------------------------------------------
// Load
// -----------------------------------------------------

async function fetchSettings() {

    const response = await fetch(API_BASE_URL + "/settings");
    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.detail || "Failed to load settings.");
    }

    settingsState = data;
    return data;
}


async function loadSettingsPage() {

    const root = document.getElementById("settingsRoot");

    if (!root) { return; }

    try {
        await fetchSettings();
        renderSettings();
    } catch (error) {
        root.innerHTML = '<div class="card"><p class="error-text">' +
            escapeHtml(error.message) + '</p></div>';
    }

}


// -----------------------------------------------------
// Render
// -----------------------------------------------------

function renderField(field) {

    const value = settingsState.settings[field.key];
    const id = "set_" + field.key;
    const help = field.help ? '<small class="field-help">' + escapeHtml(field.help) + '</small>' : "";

    let input = "";

    if (field.type === "checkbox") {

        return '<div class="form-group checkbox-field"><label class="checkbox-label">' +
            '<input type="checkbox" id="' + id + '"' + (value ? " checked" : "") + '> ' +
            escapeHtml(field.label) + '</label>' + help + '</div>';

    }

    if (field.type === "select") {

        const options = field.optionsFrom
            ? settingsState[field.optionsFrom].map(function (o) { return [o, o]; })
            : field.options;

        input = '<select id="' + id + '">' + options.map(function (o) {
            return '<option value="' + escapeHtml(o[0]) + '"' +
                (o[0] === value ? " selected" : "") + '>' + escapeHtml(o[1]) + '</option>';
        }).join("") + '</select>';

    } else if (field.type === "range") {

        input = '<div class="range-row"><input type="range" id="' + id + '" min="' + field.min +
            '" max="' + field.max + '" step="' + field.step + '" value="' + value + '" ' +
            'oninput="document.getElementById(\'' + id + '_out\').textContent = this.value">' +
            '<output id="' + id + '_out">' + value + '</output></div>';

    } else if (field.type === "textarea") {

        input = '<textarea id="' + id + '" rows="4">' + escapeHtml(value) + '</textarea>';

    } else {

        const extra = field.type === "number"
            ? ' min="' + field.min + '" max="' + field.max + '" step="' + field.step + '"' : "";

        input = '<input type="' + field.type + '" id="' + id + '" value="' + escapeHtml(value) + '"' + extra + '>';

    }

    return '<div class="form-group"><label for="' + id + '">' + escapeHtml(field.label) + '</label>' +
        input + help + '</div>';

}


function renderProviders() {

    return '<p class="section-description">Add an API key for each provider you want to use. ' +
        'Keys are stored encrypted and are never shown in full.</p>' +
        settingsState.providers.map(function (p) {

            return '<div class="provider-row">' +
                '<div class="provider-name"><strong>' + escapeHtml(p.label) + '</strong>' +
                (p.configured
                    ? '<span class="badge ok">Saved ' + escapeHtml(p.masked) + '</span>'
                    : '<span class="badge">Not set</span>') + '</div>' +
                '<input type="password" id="key_' + p.id + '" placeholder="Paste API key" autocomplete="off">' +
                '<button type="button" class="primary-button small" onclick="saveApiKey(\'' + p.id + '\')">Save</button>' +
                (p.configured
                    ? '<button type="button" class="secondary-button small" onclick="removeApiKey(\'' + p.id + '\')">Remove</button>'
                    : "") +
                '</div>';

        }).join("");

}


function renderSettings() {

    const root = document.getElementById("settingsRoot");
    const tab = SETTINGS_TABS.find(function (t) { return t.id === settingsTab; });

    const tabs = SETTINGS_TABS.map(function (t) {
        return '<button type="button" class="settings-tab' + (t.id === settingsTab ? " active" : "") +
            '" onclick="switchSettingsTab(\'' + t.id + '\')">' + escapeHtml(t.label) + '</button>';
    }).join("");

    let body;

    if (tab.id === "providers") {

        body = renderProviders();

    } else {

        body = '<div class="settings-grid">' + tab.fields.map(renderField).join("") + '</div>' +
            '<div class="settings-actions">' +
            '<button type="button" class="primary-button" onclick="saveSettings()">Save settings</button>' +
            '<button type="button" class="secondary-button" onclick="resetSettings()">Reset all to defaults</button>' +
            '</div>';

    }

    root.innerHTML = '<div class="card">' +
        '<div class="settings-tabs">' + tabs + '</div>' +
        '<div class="settings-body">' + body + '</div>' +
        '<div id="settingsStatus" class="upload-status"></div></div>';

}


function switchSettingsTab(id) {
    keepDraft();
    settingsTab = id;
    renderSettings();
}


// -----------------------------------------------------
// Actions
// -----------------------------------------------------

function settingsMessage(message, type) {
    showStatus(document.getElementById("settingsStatus"), message, type);
}


// Keep unsaved edits when switching tabs
function keepDraft() {

    const tab = SETTINGS_TABS.find(function (t) { return t.id === settingsTab; });

    if (tab && tab.fields && settingsState) {
        Object.assign(settingsState.settings, readTabValues());
    }

}


function readTabValues() {

    const tab = SETTINGS_TABS.find(function (t) { return t.id === settingsTab; });
    const values = {};

    tab.fields.forEach(function (field) {

        const el = document.getElementById("set_" + field.key);

        if (!el) { return; }

        if (field.type === "checkbox") { values[field.key] = el.checked; }
        else if (field.type === "number" || field.type === "range") { values[field.key] = Number(el.value); }
        else { values[field.key] = el.value; }

    });

    return values;

}


async function settingsRequest(path, method, body) {

    const response = await fetch(API_BASE_URL + path, {
        method: method,
        headers: { "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.detail || "Request failed.");
    }

    return data;

}


async function saveSettings() {

    try {
        keepDraft();
        const data = await settingsRequest("/settings", "PUT", settingsState.settings);
        settingsState.settings = data.settings;
        applyScrapeDefault();
        settingsMessage("Settings saved.", "success");
    } catch (error) {
        settingsMessage(error.message, "error");
    }

}


async function resetSettings() {

    if (!(await confirmDialog("Reset all settings to their defaults? Your API keys are kept.", "Reset", "Reset settings"))) { return; }

    try {
        const data = await settingsRequest("/settings/reset", "POST");
        settingsState.settings = data.settings;
        renderSettings();
        applyScrapeDefault();
        settingsMessage("Settings reset to defaults.", "success");
    } catch (error) {
        settingsMessage(error.message, "error");
    }

}


async function saveApiKey(provider) {

    const input = document.getElementById("key_" + provider);

    if (!input.value.trim()) {
        settingsMessage("Paste an API key first.", "error");
        return;
    }

    try {
        const data = await settingsRequest("/settings/api-key/" + provider, "PUT", { api_key: input.value.trim() });
        await fetchSettings();
        renderSettings();
        settingsMessage(data.message, "success");
        loadModels();
    } catch (error) {
        settingsMessage(error.message, "error");
    }

}


async function removeApiKey(provider) {

    try {
        const data = await settingsRequest("/settings/api-key/" + provider, "DELETE");
        await fetchSettings();
        renderSettings();
        settingsMessage(data.message, "success");
        loadModels();
    } catch (error) {
        settingsMessage(error.message, "error");
    }

}


// Use the saved default for the scraping page
function applyScrapeDefault() {

    const input = document.getElementById("maxPages");

    if (input && settingsState) {
        input.value = settingsState.settings.scrape_max_pages;
    }

}


document.addEventListener("DOMContentLoaded", function () {

    // Remove API keys an older version kept in this browser
    Object.keys(localStorage).forEach(function (k) {
        if (k.indexOf("rag_api_key") === 0) { localStorage.removeItem(k); }
    });

    fetchSettings().then(applyScrapeDefault).catch(function () {});

});
