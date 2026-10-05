// =====================================================
// CONFIGURATION
// =====================================================

const API_BASE_URL = "https://ask-rag.onrender.com/";


// =====================================================
// PAGE INFORMATION
// =====================================================

const pageInfo = {

    askSection: {
        title: "Ask a Question",
        description: "Ask questions about your uploaded documents."
    },


    documentsSection: {
        title: "Documents",
        description: "Upload, view and manage documents in your knowledge base."
    },

    scrapingSection: {
        title: "Web Scraping",
        description: "Scrape website pages and add them to your RAG knowledge base."
    },

    llmSection: {
        title: "Settings",
        description: "API keys, retrieval, chunking and answer options."
    }

};


// =====================================================
// PROVIDER HELPERS
// =====================================================

function isOpenRouter(provider) {

    return false;

}


function getProviderName(provider) {

    const names = {

        groq: "Groq",

        gemini: "Google Gemini",

        openai: "OpenAI",

        openrouter: "OpenRouter"

    };

    return names[provider] || provider;

}


// =====================================================
// LOCAL STORAGE KEYS
// =====================================================

function getApiKeyStorageKey(provider) {

    return "rag_api_key_" + provider;

}


function getModelStorageKey(provider) {

    return "rag_model_" + provider;

}


// =====================================================
// API KEY STORAGE
// =====================================================

function getSavedApiKey(provider) {

    if (!provider) {

        return "";

    }

    /*
     * OpenRouter key is intentionally NOT stored
     * in browser localStorage.
     *
     * Backend handles OpenRouter configuration.
     */

    if (isOpenRouter(provider)) {

        return "";

    }


    const savedKey = localStorage.getItem(
        getApiKeyStorageKey(provider)
    );


    if (savedKey) {

        return savedKey;

    }


    // Backward compatibility

    const oldProvider =
        localStorage.getItem("rag_provider");

    const oldKey =
        localStorage.getItem("rag_api_key");


    if (
        oldProvider === provider &&
        oldKey
    ) {

        return oldKey;

    }


    return "";

}


// =====================================================
// MODEL STORAGE
// =====================================================

function getSavedModel(provider) {

    if (!provider) {

        return "";

    }


    /*
     * OpenRouter does not need a frontend model.
     */

    if (isOpenRouter(provider)) {

        return "";

    }


    const savedModel = localStorage.getItem(
        getModelStorageKey(provider)
    );


    if (savedModel) {

        return savedModel;

    }


    // Backward compatibility

    const oldProvider =
        localStorage.getItem("rag_provider");

    const oldModel =
        localStorage.getItem("rag_model");


    if (
        oldProvider === provider &&
        oldModel
    ) {

        return oldModel;

    }


    return "";

}


// =====================================================
// SAVE API KEY
// =====================================================

function saveProviderApiKey(
    provider,
    apiKey
) {

    if (!provider || isOpenRouter(provider)) {

        return;

    }


    if (apiKey) {

        localStorage.setItem(
            getApiKeyStorageKey(provider),
            apiKey
        );

    } else {

        localStorage.removeItem(
            getApiKeyStorageKey(provider)
        );

    }

}


// =====================================================
// SAVE MODEL
// =====================================================

function saveProviderModel(
    provider,
    model
) {

    if (!provider || isOpenRouter(provider)) {

        return;

    }


    if (model) {

        localStorage.setItem(
            getModelStorageKey(provider),
            model
        );

    } else {

        localStorage.removeItem(
            getModelStorageKey(provider)
        );

    }

}


// =====================================================
// GET CURRENT API KEY
// =====================================================

function getCurrentApiKey(provider) {

    // API keys are managed in Settings and never sent from the browser
    return "";

}


// =====================================================
// MODEL FIELD VISIBILITY
// =====================================================

function updateModelVisibility(provider) {

    const modelField =
        document.getElementById("modelField");


    const settingsModelField =
        document.getElementById("settingsModelField");


    const openRouter =
        isOpenRouter(provider);


    // -----------------------------------------
    // Ask Question model field
    // -----------------------------------------

    if (modelField) {

        modelField.style.display =
            openRouter ? "none" : "";

    }


    // -----------------------------------------
    // Settings model field
    // -----------------------------------------

    if (settingsModelField) {

        settingsModelField.style.display =
            openRouter ? "none" : "";

    }


    // -----------------------------------------
    // API key field
    // -----------------------------------------

    const apiKeyInput =
        document.getElementById("apiKey");


    if (apiKeyInput) {

        const apiKeyGroup =
            apiKeyInput.closest(".form-group");


        if (apiKeyGroup) {

            apiKeyGroup.style.display =
                openRouter ? "none" : "";

        }

    }

}


// =====================================================
// SIDEBAR NAVIGATION
// =====================================================

function showSection(
    sectionId,
    clickedButton
) {

    const sections =
        document.querySelectorAll(".page-section");


    sections.forEach(function(section) {

        section.classList.remove(
            "active-section"
        );

    });


    const selectedSection =
        document.getElementById(sectionId);


    if (!selectedSection) {

        console.error(
            "Section not found:",
            sectionId
        );

        return;

    }


    selectedSection.classList.add(
        "active-section"
    );


    // -----------------------------------------
    // Active sidebar button
    // -----------------------------------------

    const menuItems =
        document.querySelectorAll(".menu-item");


    menuItems.forEach(function(item) {

        item.classList.remove("active");

    });


    if (clickedButton) {

        clickedButton.classList.add("active");

    }


    // -----------------------------------------
    // Page title
    // -----------------------------------------

    const titleElement =
        document.getElementById("pageTitle");


    const descriptionElement =
        document.getElementById(
            "pageDescription"
        );


    if (
        titleElement &&
        descriptionElement &&
        pageInfo[sectionId]
    ) {

        titleElement.textContent =
            pageInfo[sectionId].title;


        descriptionElement.textContent =
            pageInfo[sectionId].description;

    }


    // -----------------------------------------
    // Load section-specific data
    // -----------------------------------------

    if (sectionId === "askSection") {

        loadModels();

    }


    if (sectionId === "documentsSection") {

        loadDocuments();

    }


    if (sectionId === "llmSection") {

        loadSettingsPage();

    }

}


// =====================================================
// LOAD MODELS - ASK SECTION
// =====================================================

async function loadModels() {

    const providerElement =
        document.getElementById("provider");


    const modelElement =
        document.getElementById("model");


    if (
        !providerElement ||
        !modelElement
    ) {

        return;

    }


    const provider =
        providerElement.value;


    updateModelVisibility(provider);


    if (!provider) {

        modelElement.innerHTML =
            '<option value="">Select provider</option>';

        return;

    }


    // =================================================
    // OPENROUTER
    // =================================================

    if (isOpenRouter(provider)) {

        /*
         * No model selection.
         *
         * Backend automatically uses:
         *
         * OPENROUTER_MODEL
         *
         * from .env / backend configuration.
         */

        modelElement.innerHTML =
            '<option value="">Automatic</option>';

        return;

    }


    // =================================================
    // NORMAL PROVIDERS
    // =================================================

    modelElement.innerHTML =
        '<option value="">Loading models...</option>';


    const apiKey =
        getCurrentApiKey(provider);


    try {

        let url =
            API_BASE_URL +
            "/models/" +
            encodeURIComponent(provider);


        if (apiKey) {

            url +=
                "?api_key=" +
                encodeURIComponent(apiKey);

        }


        const response =
            await fetch(url);


        const data =
            await response.json();


        if (!response.ok) {

            throw new Error(
                data.detail ||
                "Failed to load models."
            );

        }


        modelElement.innerHTML = "";


        const models =
            data.models || [];


        if (models.length === 0) {

            modelElement.innerHTML =
                '<option value="">No models available</option>';

            return;

        }


        models.forEach(function(model) {

            const option =
                document.createElement("option");


            option.value =
                model.id;


            option.textContent =
                model.name ||
                model.id;


            modelElement.appendChild(option);

        });


        // Restore previously selected model

        const savedModel =
            getSavedModel(provider);


        if (savedModel) {

            const modelExists =
                Array.from(
                    modelElement.options
                ).some(function(option) {

                    return option.value === savedModel;

                });


            if (modelExists) {

                modelElement.value =
                    savedModel;

            }

        }

    } catch (error) {

        console.error(
            "Model loading error:",
            error
        );


        modelElement.innerHTML =
            '<option value="">' + escapeHtml(modelErrorText(error.message)) + '</option>';

    }

}


// =====================================================
// UPLOAD DOCUMENTS
// =====================================================

async function uploadDocuments() {

    const fileInput =
        document.getElementById("file");


    const statusElement =
        document.getElementById(
            "uploadStatus"
        );


    if (!fileInput) {

        return;

    }


    if (
        !fileInput.files ||
        fileInput.files.length === 0
    ) {

        showStatus(
            statusElement,
            "Please select at least one document.",
            "error"
        );

        return;

    }


    const formData =
        new FormData();


    for (
        let i = 0;
        i < fileInput.files.length;
        i++
    ) {

        formData.append(
            "files",
            fileInput.files[i]
        );

    }


    showStatus(
        statusElement,
        "Uploading and indexing documents...",
        "loading"
    );


    try {

        const response =
            await fetch(
                API_BASE_URL + "/upload",
                {
                    method: "POST",
                    body: formData
                }
            );


        const data =
            await response.json();


        if (!response.ok) {

            throw new Error(
                data.detail ||
                "Upload failed."
            );

        }


        let message =
            "Upload completed successfully.";


        if (
            data.uploaded &&
            data.uploaded.length > 0
        ) {

            message +=
                " Uploaded: " +
                data.uploaded.join(", ");

        }


        if (
            data.skipped &&
            data.skipped.length > 0
        ) {

            message +=
                " Skipped: " +
                data.skipped
                    .map(function(item) {

                        return (
                            item.filename +
                            " - " +
                            item.reason
                        );

                    })
                    .join(", ");

        }


        showStatus(
            statusElement,
            message,
            "success"
        );


        fileInput.value = "";


        loadDocuments();


    } catch (error) {

        console.error(
            "Upload error:",
            error
        );


        showStatus(
            statusElement,
            error.message ||
            "Upload failed.",
            "error"
        );

    }

}


// =====================================================
// LOAD DOCUMENTS
// =====================================================

async function loadDocuments() {

    const listElement =
        document.getElementById(
            "documentList"
        );


    const deleteSelect =
        document.getElementById(
            "deleteDocumentSelect"
        );


    if (listElement) {

        listElement.innerHTML =
            '<p class="loading-text">Loading documents...</p>';

    }


    try {

        const response =
            await fetch(
                API_BASE_URL + "/documents"
            );


        const data =
            await response.json();


        if (!response.ok) {

            throw new Error(
                data.detail ||
                "Failed to load documents."
            );

        }


        const documents =
            data.documents || [];


        // -----------------------------------------
        // Document list
        // -----------------------------------------

        if (listElement) {

            listElement.innerHTML = "";


            if (documents.length === 0) {

                listElement.innerHTML =
                    '<p class="empty-text">No documents available.</p>';

            } else {

                documents.forEach(function(filename) {

                    const item =
                        document.createElement("div");


                    item.className =
                        "document-item";


                    item.innerHTML = `

                        <div class="document-icon">
                            📄
                        </div>

                        <div class="document-info">

                            <div class="document-name">
                                ${escapeHtml(filename)}
                            </div>

                            <div class="document-status">
                                Available in knowledge base
                            </div>

                        </div>

                    `;


                    listElement.appendChild(item);

                });

            }

        }


        // -----------------------------------------
        // Delete dropdown
        // -----------------------------------------

        if (deleteSelect) {

            deleteSelect.innerHTML = "";


            const defaultOption =
                document.createElement("option");


            defaultOption.value = "";


            defaultOption.textContent =
                "Select a document";


            deleteSelect.appendChild(
                defaultOption
            );


            documents.forEach(function(filename) {

                const option =
                    document.createElement("option");


                option.value =
                    filename;


                option.textContent =
                    filename;


                deleteSelect.appendChild(option);

            });

        }

    } catch (error) {

        console.error(
            "Document loading error:",
            error
        );


        if (listElement) {

            listElement.innerHTML =
                `<p class="error-text">
                    ${escapeHtml(error.message)}
                </p>`;

        }

    }

}


// =====================================================
// DELETE DOCUMENT
// =====================================================

async function deleteSelectedDocument() {

    const select =
        document.getElementById(
            "deleteDocumentSelect"
        );


    if (!select) {

        return;

    }


    const filename =
        select.value;


    if (!filename) {

        alert(
            "Please select a document to delete."
        );

        return;

    }


    const confirmed =
        confirm(
            'Are you sure you want to delete "' +
            filename +
            '"?'
        );


    if (!confirmed) {

        return;

    }


    try {

        const response =
            await fetch(
                API_BASE_URL +
                "/delete-document/" +
                encodeURIComponent(filename),
                {
                    method: "DELETE"
                }
            );


        const data =
            await response.json();


        if (!response.ok) {

            throw new Error(
                data.detail ||
                "Failed to delete document."
            );

        }


        alert(
            data.message ||
            "Document deleted successfully."
        );


        loadDocuments();

    } catch (error) {

        console.error(
            "Delete error:",
            error
        );


        alert(
            error.message ||
            "Failed to delete document."
        );

    }

}


// =====================================================
// ASK QUESTION
// =====================================================

async function askQuestion() {

    const questionElement =
        document.getElementById("question");


    const providerElement =
        document.getElementById("provider");


    const modelElement =
        document.getElementById("model");


    const answerElement =
        document.getElementById("answer");


    const loader =
        document.getElementById("loader");


    if (
        !questionElement ||
        !providerElement ||
        !answerElement
    ) {

        return;

    }


    const question =
        questionElement.value.trim();


    const provider =
        providerElement.value;


    let model = "";


    // -----------------------------------------
    // Get model
    // -----------------------------------------

    if (
        !isOpenRouter(provider) &&
        modelElement
    ) {

        model =
            modelElement.value;

    }


    // -----------------------------------------
    // Get API key
    // -----------------------------------------

    const apiKey =
        getCurrentApiKey(provider);


    // -----------------------------------------
    // Validate question
    // -----------------------------------------

    if (!question) {

        alert(
            "Please enter a question."
        );

        return;

    }


    // -----------------------------------------
    // Validate provider
    // -----------------------------------------

    if (!provider) {

        alert(
            "Please select an AI provider."
        );

        return;

    }


    // -----------------------------------------
    // Model validation
    // -----------------------------------------

    if (
        !isOpenRouter(provider) &&
        !model
    ) {

        alert("Please select an AI model. If the list is empty, add your API key in Settings.");

        return;

    }




    // -----------------------------------------
    // Save provider
    // -----------------------------------------

    localStorage.setItem(
        "rag_provider",
        provider
    );


    // -----------------------------------------
    // Save normal provider model
    // -----------------------------------------

    if (!isOpenRouter(provider)) {

        saveProviderModel(
            provider,
            model
        );

        localStorage.setItem(
            "rag_model",
            model
        );

    }


    // -----------------------------------------
    // Save normal provider API key
    // -----------------------------------------

    if (!isOpenRouter(provider)) {

        saveProviderApiKey(
            provider,
            apiKey
        );

    }


    // -----------------------------------------
    // Show loader
    // -----------------------------------------

    if (loader) {

        loader.style.display =
            "block";

    }


    answerElement.innerHTML =
        '<span class="answer-placeholder">Generating answer...</span>';


    try {

        /*
         * OpenRouter:
         *
         * provider = openrouter
         * model = ""
         * api_key = ""
         *
         * Backend chooses the model and key.
         *
         * Other providers:
         *
         * provider = selected provider
         * model = selected model
         * api_key = entered key
         */

        const response =
            await fetch(
                API_BASE_URL + "/chat",
                {
                    method: "POST",

                    headers: {
                        "Content-Type":
                            "application/json"
                    },

                    body: JSON.stringify({

                        question:
                            question,

                        provider:
                            provider,

                        model:
                            model,

                        api_key:
                            apiKey

                    })

                }
            );


        const data =
            await response.json();


        if (!response.ok) {

            throw new Error(
                data.detail ||
                "Chat request failed."
            );

        }


        let answerText = data.answer || "No answer returned.";

        if (data.sources && data.sources.length) {
            answerText += "\n\nSources:\n" + data.sources.map(function (src) { return "- " + src; }).join("\n");
        }

        answerElement.textContent = answerText;

    } catch (error) {

        console.error(
            "Chat error:",
            error
        );


        answerElement.textContent =
            "Error: " +
            error.message;

    } finally {

        if (loader) {

            loader.style.display =
                "none";

        }

    }

}


// =====================================================
// ENTER KEY
// =====================================================

function handleEnter(event) {

    if (
        event.key === "Enter" &&
        !event.shiftKey
    ) {

        event.preventDefault();

        askQuestion();

    }

}


// =====================================================
// WEB SCRAPING
// =====================================================

async function scrapeWebsite() {

    const urlElement =
        document.getElementById(
            "scrapeUrl"
        );


    const maxPagesElement =
        document.getElementById(
            "maxPages"
        );


    const loader =
        document.getElementById(
            "scrapeLoader"
        );


    const statusElement =
        document.getElementById(
            "scrapeStatus"
        );


    const resultsElement =
        document.getElementById(
            "scrapeResults"
        );


    if (
        !urlElement ||
        !maxPagesElement
    ) {

        return;

    }


    const url =
        urlElement.value.trim();


    const maxPages =
        parseInt(
            maxPagesElement.value,
            10
        );


    // -----------------------------------------
    // URL validation
    // -----------------------------------------

    if (!url) {

        showStatus(
            statusElement,
            "Please enter a website URL.",
            "error"
        );

        return;

    }


    try {

        new URL(url);

    } catch (error) {

        showStatus(
            statusElement,
            "Please enter a valid URL.",
            "error"
        );

        return;

    }


    // -----------------------------------------
    // Page validation
    // -----------------------------------------

    if (
        isNaN(maxPages) ||
        maxPages < 1 ||
        maxPages > 100
    ) {

        showStatus(
            statusElement,
            "Number of pages must be between 1 and 100.",
            "error"
        );

        return;

    }


    if (loader) {

        loader.style.display =
            "block";

    }


    if (resultsElement) {

        resultsElement.innerHTML = "";

    }


    showStatus(
        statusElement,
        "Scraping website. Please wait...",
        "loading"
    );


    try {

        const response =
            await fetch(
                API_BASE_URL + "/scrape",
                {
                    method: "POST",

                    headers: {
                        "Content-Type":
                            "application/json"
                    },

                    body: JSON.stringify({

                        url:
                            url,

                        max_pages:
                            maxPages

                    })

                }
            );


        const data =
            await response.json();


        if (!response.ok) {

            throw new Error(
                data.detail ||
                "Web scraping failed."
            );

        }


        const pages =
            data.pages || [];


        const pagesScraped =
            data.pages_scraped ||
            pages.length;


        showStatus(
            statusElement,
            "Scraping completed. " +
            pagesScraped +
            " page(s) processed.",
            "success"
        );


        // -----------------------------------------
        // Results
        // -----------------------------------------

        if (resultsElement) {

            resultsElement.innerHTML = "";


            pages.forEach(function(page, index) {

                const result =
                    document.createElement("div");


                result.className =
                    "scrape-result";


                const pageUrl =
                    typeof page === "string"
                        ? page
                        : page.url;


                result.innerHTML = `

                    <div class="scrape-result-number">
                        ${index + 1}
                    </div>

                    <div class="scrape-result-info">

                        <strong>
                            Web Page ${index + 1}
                        </strong>

                        <small>
                            ${escapeHtml(pageUrl || "")}
                        </small>

                    </div>

                `;


                resultsElement.appendChild(result);

            });

        }


        loadDocuments();

    } catch (error) {

        console.error(
            "Web scraping error:",
            error
        );


        showStatus(
            statusElement,
            error.message ||
            "Web scraping failed.",
            "error"
        );

    } finally {

        if (loader) {

            loader.style.display =
                "none";

        }

    }

}


// =====================================================
// LOAD SETTINGS MODELS
// =====================================================

async function loadSettingsModels() {

    const providerElement =
        document.getElementById(
            "settingsProvider"
        );


    const modelElement =
        document.getElementById(
            "settingsModel"
        );


    const apiKeyElement =
        document.getElementById(
            "apiKey"
        );


    if (
        !providerElement ||
        !modelElement
    ) {

        return;

    }


    const provider =
        providerElement.value;


    updateModelVisibility(provider);


    // -----------------------------------------
    // Load API key
    // -----------------------------------------

    if (apiKeyElement) {

        if (isOpenRouter(provider)) {

            apiKeyElement.value = "";

        } else {

            apiKeyElement.value =
                getSavedApiKey(provider);

        }

    }


    // -----------------------------------------
    // OpenRouter
    // -----------------------------------------

    if (isOpenRouter(provider)) {

        modelElement.innerHTML =
            '<option value="">Automatic</option>';

        return;

    }


    // -----------------------------------------
    // Normal providers
    // -----------------------------------------

    modelElement.innerHTML =
        '<option value="">Loading models...</option>';


    const apiKey =
        getCurrentApiKey(provider);


    try {

        let url =
            API_BASE_URL +
            "/models/" +
            encodeURIComponent(provider);


        if (apiKey) {

            url +=
                "?api_key=" +
                encodeURIComponent(apiKey);

        }


        const response =
            await fetch(url);


        const data =
            await response.json();


        if (!response.ok) {

            throw new Error(
                data.detail ||
                "Failed to load models."
            );

        }


        modelElement.innerHTML = "";


        const models =
            data.models || [];


        if (models.length === 0) {

            modelElement.innerHTML =
                '<option value="">No models available</option>';

            return;

        }


        models.forEach(function(model) {

            const option =
                document.createElement("option");


            option.value =
                model.id;


            option.textContent =
                model.name ||
                model.id;


            modelElement.appendChild(option);

        });


        // Restore model

        const savedModel =
            getSavedModel(provider);


        if (savedModel) {

            const exists =
                Array.from(
                    modelElement.options
                ).some(function(option) {

                    return option.value === savedModel;

                });


            if (exists) {

                modelElement.value =
                    savedModel;

            }

        }

    } catch (error) {

        console.error(
            "Settings model loading error:",
            error
        );


        modelElement.innerHTML =
            '<option value="">' + escapeHtml(modelErrorText(error.message)) + '</option>';

    }

}


// =====================================================
// SAVE LLM SETTINGS
// =====================================================

function saveLLMSettings() {

    const providerElement =
        document.getElementById(
            "settingsProvider"
        );


    const modelElement =
        document.getElementById(
            "settingsModel"
        );


    const apiKeyElement =
        document.getElementById(
            "apiKey"
        );


    const statusElement =
        document.getElementById(
            "settingsStatus"
        );


    if (!providerElement) {

        return;

    }


    const provider =
        providerElement.value;


    let model = "";


    let apiKey = "";


    // -----------------------------------------
    // OpenRouter
    // -----------------------------------------

    if (isOpenRouter(provider)) {

        /*
         * OpenRouter requires:
         *
         * NO frontend API key
         * NO frontend model
         *
         * Backend controls both.
         */

        model = "";

        apiKey = "";

    } else {

        // Normal providers

        apiKey =
            apiKeyElement
                ? apiKeyElement.value.trim()
                : "";


        model =
            modelElement
                ? modelElement.value
                : "";

    }


    // -----------------------------------------
    // Provider validation
    // -----------------------------------------

    if (!provider) {

        showStatus(
            statusElement,
            "Please select an AI provider.",
            "error"
        );

        return;

    }




    // -----------------------------------------
    // Model validation
    // -----------------------------------------

    if (
        !isOpenRouter(provider) &&
        !model
    ) {

        showStatus(
            statusElement,
            "Please select an AI model.",
            "error"
        );

        return;

    }


    // -----------------------------------------
    // Save provider
    // -----------------------------------------

    localStorage.setItem(
        "rag_provider",
        provider
    );


    // -----------------------------------------
    // Save normal provider configuration
    // -----------------------------------------

    if (!isOpenRouter(provider)) {

        saveProviderApiKey(
            provider,
            apiKey
        );


        saveProviderModel(
            provider,
            model
        );


        localStorage.setItem(
            "rag_model",
            model
        );

    }


    // -----------------------------------------
    // Update Ask section
    // -----------------------------------------

    const askProvider =
        document.getElementById(
            "provider"
        );


    if (askProvider) {

        askProvider.value =
            provider;

    }


    updateModelVisibility(
        provider
    );


    // -----------------------------------------
    // Success message
    // -----------------------------------------

    if (isOpenRouter(provider)) {

        showStatus(
            statusElement,
            "OpenRouter selected.",
            "success"
        );

    } else {

        showStatus(
            statusElement,
            "LLM configuration saved successfully.",
            "success"
        );

    }


    // -----------------------------------------
    // Reload Ask models
    // -----------------------------------------

    loadModels();

}


// =====================================================
// LOAD SAVED SETTINGS
// =====================================================

function loadSavedLLMSettings() {

    const providerElement =
        document.getElementById(
            "settingsProvider"
        );


    const apiKeyElement =
        document.getElementById(
            "apiKey"
        );


    if (!providerElement) {

        return;

    }


    const savedProvider =
        localStorage.getItem(
            "rag_provider"
        );


    if (savedProvider) {

        const providerExists =
            Array.from(
                providerElement.options
            ).some(function(option) {

                return option.value === savedProvider;

            });


        if (providerExists) {

            providerElement.value =
                savedProvider;

        }

    }


    const currentProvider =
        providerElement.value;


    updateModelVisibility(
        currentProvider
    );


    // -----------------------------------------
    // Restore API key
    // -----------------------------------------

    if (apiKeyElement) {

        if (isOpenRouter(currentProvider)) {

            apiKeyElement.value = "";

        } else {

            apiKeyElement.value =
                getSavedApiKey(currentProvider);

        }

    }

}


// =====================================================
// STATUS MESSAGE
// =====================================================

function showStatus(
    element,
    message,
    type
) {

    if (!element) {

        return;

    }


    element.textContent =
        message;


    element.className =
        "upload-status " +
        type;

}


// =====================================================
// ESCAPE HTML
// =====================================================

function escapeHtml(value) {

    if (
        value === null ||
        value === undefined
    ) {

        return "";

    }


    const div =
        document.createElement("div");


    div.textContent =
        String(value);


    return div.innerHTML;

}


// =====================================================
// INITIALIZATION
// =====================================================

document.addEventListener(
    "DOMContentLoaded",
    function() {

        console.log(
            "RAG Assistant frontend loaded."
        );


        // -----------------------------------------
        // Ask provider
        // -----------------------------------------

        const providerElement =
            document.getElementById(
                "provider"
            );


        const savedProvider =
            localStorage.getItem(
                "rag_provider"
            );


        if (
            providerElement &&
            savedProvider
        ) {

            const providerExists =
                Array.from(
                    providerElement.options
                ).some(function(option) {

                    return option.value === savedProvider;

                });


            if (providerExists) {

                providerElement.value =
                    savedProvider;

            }

        }


        // -----------------------------------------
        // Restore settings
        // -----------------------------------------

        loadSavedLLMSettings();


        // -----------------------------------------
        // Update model/API-key visibility
        // -----------------------------------------

        if (providerElement) {

            updateModelVisibility(
                providerElement.value
            );

        }


        // -----------------------------------------
        // Load models
        // -----------------------------------------

        loadModels();


        // -----------------------------------------
        // Load settings models
        // -----------------------------------------

        loadSettingsModels();


        // -----------------------------------------
        // Load documents
        // -----------------------------------------

        loadDocuments();

    }
);

// Short text for the model dropdown when models cannot be loaded
function modelErrorText(message) {

    if (message && /api key/i.test(message)) {
        return "Add API key in Settings";
    }

    return message || "Unable to load models";

}
