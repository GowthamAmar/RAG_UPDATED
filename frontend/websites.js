// frontend/websites.js  -  list and remove scraped websites
// Load AFTER script.js.

async function loadWebsites() {

    const list = document.getElementById("websiteList");

    if (!list) { return; }

    try {

        const response = await fetch(API_BASE_URL + "/websites");
        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.detail || "Failed to load websites.");
        }

        const sites = data.websites || [];

        if (sites.length === 0) {
            list.innerHTML = '<p class="empty-text">No scraped websites.</p>';
            return;
        }

        list.innerHTML = "";

        sites.forEach(function (site) {

            const item = document.createElement("div");
            item.className = "document-item";

            item.innerHTML =
                '<div class="document-icon">🌐</div>' +
                '<div class="document-info site-info">' +
                    '<div class="document-name">' + escapeHtml(site.source) + '</div>' +
                    '<div class="document-status">' + site.pages + ' page(s) · ' + site.chunks + ' chunks</div>' +
                '</div>' +
                '<button type="button" class="delete-button small">Remove</button>';

            item.querySelector("button").addEventListener("click", function () {
                removeWebsite(site.source);
            });

            list.appendChild(item);

        });

    } catch (error) {

        list.innerHTML = '<p class="error-text">' + escapeHtml(error.message) + '</p>';

    }

}


async function removeWebsite(source) {

    if (!confirm('Remove all content scraped from "' + source + '"?')) { return; }

    try {

        const response = await fetch(
            API_BASE_URL + "/websites?source=" + encodeURIComponent(source),
            { method: "DELETE" }
        );

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.detail || "Failed to remove website.");
        }

        loadWebsites();

    } catch (error) {

        alert(error.message);

    }

}


// Refresh the website list whenever the document list refreshes
(function () {

    const original = window.loadDocuments;

    window.loadDocuments = function () {
        loadWebsites();
        return original.apply(this, arguments);
    };

})();
