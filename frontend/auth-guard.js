// frontend/auth-guard.js
// Load this BEFORE script.js in index.html.

(function () {

    const AUTH_API = "https://ask-rag-xhwl.onrender.com";
    const token = localStorage.getItem("rag_token");

    // Not logged in -> login page
    if (!token) {
        location.replace("login.html");
        return;
    }

    // Attach the token to every request sent to the backend
    const originalFetch = window.fetch.bind(window);

    window.fetch = async function (url, options = {}) {

        if (String(url).startsWith(AUTH_API)) {
            options.headers = Object.assign({}, options.headers, {
                Authorization: "Bearer " + localStorage.getItem("rag_token")
            });
        }

        const response = await originalFetch(url, options);

        // Expired or invalid session
        if (response.status === 401 && String(url).startsWith(AUTH_API)) {
            window.logout();
        }

        return response;
    };

    window.logout = function () {
        localStorage.removeItem("rag_token");
        localStorage.removeItem("rag_user");
        location.replace("login.html");
    };

    // Show the user's name in the sidebar
    document.addEventListener("DOMContentLoaded", function () {
        const user = JSON.parse(localStorage.getItem("rag_user") || "null");
        const label = document.getElementById("userName");
        if (user && label) label.textContent = user.full_name;
        const avatar = document.getElementById("userAvatar");
        if (user && avatar) avatar.textContent = (user.full_name || "U").trim().charAt(0).toUpperCase();
    });

})();
