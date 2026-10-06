// frontend/knowledge.js  -  Knowledge Base page (documents + websites)

let selectedFiles = [];


function loadKnowledge() {
    loadDocuments();
    loadWebsites();
}


function switchKbTab(tab) {

    document.querySelectorAll(".tab[data-tab]").forEach(function (button) {
        button.classList.toggle("active", button.dataset.tab === tab);
    });

    $("kbDocuments").classList.toggle("hidden", tab !== "documents");
    $("kbWebsites").classList.toggle("hidden", tab !== "websites");

}


function formatBytes(bytes) {

    if (bytes < 1024) { return bytes + " B"; }
    if (bytes < 1048576) { return (bytes / 1024).toFixed(1) + " KB"; }

    return (bytes / 1048576).toFixed(1) + " MB";

}


function fileIcon(name) {

    const ext = name.split(".").pop().toLowerCase();

    return ext === "pdf" ? "📕" : ext === "docx" ? "📘" : "📄";

}


function emptyState(icon, title, text) {

    return '<div class="empty-state"><div class="empty-icon">' + icon + '</div><strong>' +
        escapeHtml(title) + '</strong><p>' + escapeHtml(text) + '</p></div>';

}


function listItem(icon, name, meta, onRemove) {

    const item = document.createElement("div");

    item.className = "list-item";
    item.innerHTML =
        '<div class="list-icon">' + icon + '</div>' +
        '<div class="list-info"><div class="list-name">' + escapeHtml(name) + '</div>' +
        '<div class="list-meta">' + escapeHtml(meta) + '</div></div>' +
        '<button type="button" class="delete-button small">Remove</button>';

    item.querySelector("button").addEventListener("click", onRemove);

    return item;

}


// =====================================================
// DOCUMENTS
// =====================================================

async function loadDocuments() {

    const list = $("documentList");

    try {

        const response = await fetch(API_BASE_URL + "/documents");
        const data = await response.json();

        if (!response.ok) { throw new Error(data.detail || "Failed to load documents."); }

        const docs = data.documents || [];
        $("statDocs").textContent = docs.length;

        if (docs.length === 0) {
            list.innerHTML = emptyState("📂", "No documents yet", "Upload a PDF, DOCX or TXT file to get started.");
            return;
        }

        list.innerHTML = "";

        docs.forEach(function (doc) {

            const added = new Date(doc.modified * 1000).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });

            list.appendChild(listItem(
                fileIcon(doc.name), doc.name, formatBytes(doc.size) + " · Added " + added,
                function () { removeDocument(doc.name); }
            ));

        });

    } catch (error) {

        list.innerHTML = '<p class="error-text">' + escapeHtml(error.message) + '</p>';

    }

}


async function removeDocument(name) {

    if (!(await confirmDialog('Remove "' + name + '" from your knowledge base? This cannot be undone.', "Remove", "Remove document"))) { return; }

    try {

        const response = await fetch(API_BASE_URL + "/delete-document/" + encodeURIComponent(name), { method: "DELETE" });
        const data = await response.json();

        if (!response.ok) { throw new Error(data.detail || "Failed to remove document."); }

        toast(name + " removed.", "success");
        loadDocuments();

    } catch (error) {

        toast(error.message, "error");

    }

}


function renderSelectedFiles() {

    $("selectedFiles").innerHTML = selectedFiles.map(function (file) {
        return '<span class="chip">' + fileIcon(file.name) + ' ' + escapeHtml(file.name) + ' · ' + formatBytes(file.size) + '</span>';
    }).join("");

    $("uploadButton").disabled = selectedFiles.length === 0;

}


async function uploadDocuments() {

    if (selectedFiles.length === 0) { return; }

    const formData = new FormData();

    selectedFiles.forEach(function (file) { formData.append("files", file); });

    const button = $("uploadButton");
    button.disabled = true;
    button.textContent = "Uploading...";
    showStatus($("uploadStatus"), "Uploading and indexing documents. Large files can take a moment...", "loading");

    try {

        const response = await fetch(API_BASE_URL + "/upload", { method: "POST", body: formData });
        const data = await response.json();

        if (!response.ok) { throw new Error(data.detail || "Upload failed."); }

        const uploaded = data.uploaded || [];
        const skipped = data.skipped || [];

        let message = uploaded.length ? uploaded.length + " document(s) added." : "No documents were added.";

        if (skipped.length) {
            message += " Skipped: " + skipped.map(function (s) { return s.filename + " (" + s.reason + ")"; }).join(", ") + ".";
        }

        showStatus($("uploadStatus"), message, uploaded.length ? "success" : "error");

        selectedFiles = [];
        $("file").value = "";
        renderSelectedFiles();
        loadDocuments();

    } catch (error) {

        showStatus($("uploadStatus"), error.message, "error");

    } finally {

        button.textContent = "Upload";
        button.disabled = selectedFiles.length === 0;

    }

}


// =====================================================
// WEBSITES
// =====================================================

async function loadWebsites() {

    const list = $("websiteList");

    try {

        const response = await fetch(API_BASE_URL + "/websites");
        const data = await response.json();

        if (!response.ok) { throw new Error(data.detail || "Failed to load websites."); }

        const sites = data.websites || [];
        $("statSites").textContent = sites.length;

        if (sites.length === 0) {
            list.innerHTML = emptyState("🌐", "No websites yet", "Add a website above to make its content searchable.");
            return;
        }

        list.innerHTML = "";

        sites.forEach(function (site) {
            list.appendChild(listItem(
                "🌐", site.source, site.pages + " page(s) · " + site.chunks + " chunks",
                function () { removeWebsite(site.source); }
            ));
        });

    } catch (error) {

        list.innerHTML = '<p class="error-text">' + escapeHtml(error.message) + '</p>';

    }

}


async function removeWebsite(source) {

    if (!(await confirmDialog('Remove everything scraped from "' + source + '"? This cannot be undone.', "Remove", "Remove website"))) { return; }

    try {

        const response = await fetch(API_BASE_URL + "/websites?source=" + encodeURIComponent(source), { method: "DELETE" });
        const data = await response.json();

        if (!response.ok) { throw new Error(data.detail || "Failed to remove website."); }

        toast("Website removed.", "success");
        loadWebsites();

    } catch (error) {

        toast(error.message, "error");

    }

}


async function scrapeWebsite() {

    const url = $("scrapeUrl").value.trim();
    const maxPages = parseInt($("maxPages").value, 10);
    const status = $("scrapeStatus");
    const button = $("scrapeButton");

    if (!url) { showStatus(status, "Enter a website URL.", "error"); return; }

    try { new URL(url); } catch (e) { showStatus(status, "Enter a valid URL, e.g. https://example.com", "error"); return; }

    if (isNaN(maxPages) || maxPages < 1 || maxPages > 100) {
        showStatus(status, "Pages must be between 1 and 100.", "error");
        return;
    }

    button.disabled = true;
    button.textContent = "Scraping...";
    $("scrapeResults").innerHTML = "";
    showStatus(status, "Scraping website. This can take a while for many pages...", "loading");

    try {

        const response = await fetch(API_BASE_URL + "/scrape", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ url: url, max_pages: maxPages })
        });

        const data = await response.json();

        if (!response.ok) { throw new Error(data.detail || "Web scraping failed."); }

        const pages = data.pages || [];

        showStatus(status, "Done. " + (data.pages_scraped || pages.length) + " page(s) added to your knowledge base.", "success");

        $("scrapeResults").innerHTML = "";

        pages.forEach(function (page, index) {
            const row = document.createElement("div");
            row.className = "list-item";
            row.innerHTML = '<div class="list-icon number">' + (index + 1) + '</div>' +
                '<div class="list-info"><div class="list-name">' + escapeHtml(page) + '</div></div>';
            $("scrapeResults").appendChild(row);
        });

        loadWebsites();

    } catch (error) {

        showStatus(status, error.message, "error");

    } finally {

        button.disabled = false;
        button.textContent = "Scrape";

    }

}


// =====================================================
// INIT
// =====================================================

document.addEventListener("DOMContentLoaded", function () {

    const input = $("file");
    const zone = $("dropzone");

    function setFiles(files) {
        selectedFiles = Array.from(files);
        renderSelectedFiles();
    }

    input.addEventListener("change", function () { setFiles(input.files); });

    ["dragenter", "dragover"].forEach(function (name) {
        zone.addEventListener(name, function (event) { event.preventDefault(); zone.classList.add("drag"); });
    });

    ["dragleave", "drop"].forEach(function (name) {
        zone.addEventListener(name, function (event) { event.preventDefault(); zone.classList.remove("drag"); });
    });

    zone.addEventListener("drop", function (event) { setFiles(event.dataTransfer.files); });

    $("scrapeUrl").addEventListener("keydown", function (event) {
        if (event.key === "Enter") { event.preventDefault(); scrapeWebsite(); }
    });

});
