/*
 * HoSumark shared frontend toolkit.
 * Loaded by every page after config.js. Everything lives on window.HoSumark.
 */
(function () {
    "use strict";

    const configuredApiBase = window.HOSUMARK_CONFIG?.apiBase ||
        "http://127.0.0.1:8000/api";
    const trimmedApiBase = String(configuredApiBase).replace(/\/+$/, "");
    const config = {
        ...(window.HOSUMARK_CONFIG || {}),
        apiBase: /\/api$/i.test(trimmedApiBase)
            ? trimmedApiBase
            : `${trimmedApiBase}/api`
    };

    const KEYS = {
        token: "hosumark_token",
        username: "hosumark_username",
        role: "hosumark_role",
        notice: "hosumark_notice"
    };

    // ------------------------------------------------------------------
    // Session
    // ------------------------------------------------------------------
    const session = {
        get token() { return sessionStorage.getItem(KEYS.token); },
        get username() { return sessionStorage.getItem(KEYS.username); },
        get role() { return sessionStorage.getItem(KEYS.role); },

        save(token, username, role) {
            sessionStorage.setItem(KEYS.token, token);
            sessionStorage.setItem(KEYS.username, username);
            sessionStorage.setItem(KEYS.role, role);
        },

        setToken(token) {
            sessionStorage.setItem(KEYS.token, token);
        },

        clear() {
            [KEYS.token, KEYS.username, KEYS.role].forEach(key =>
                sessionStorage.removeItem(key)
            );
        }
    };

    /** Send people without the right login back to the sign-in page. */
    function requireRole(role) {
        if (!session.token || session.role !== role) {
            window.location.replace("../index.html");
            return false;
        }
        return true;
    }

    function endSession(notice) {
        session.clear();
        if (notice) sessionStorage.setItem(KEYS.notice, notice);
        window.location.replace(
            window.location.pathname.includes("/index.html") ||
            !/\/(admin|student|lecturer)\//.test(window.location.pathname)
                ? "index.html"
                : "../index.html"
        );
    }

    function takeNotice() {
        const notice = sessionStorage.getItem(KEYS.notice);
        sessionStorage.removeItem(KEYS.notice);
        return notice;
    }

    // ------------------------------------------------------------------
    // Text helpers
    // ------------------------------------------------------------------
    function esc(value) {
        return String(value ?? "").replace(/[&<>"']/g, character => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        })[character]);
    }

    function list(data) {
        if (Array.isArray(data)) return data;
        if (data && Array.isArray(data.results)) return data.results;
        return [];
    }

    function initials(name) {
        const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
        if (!parts.length) return "?";
        return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : ""))
            .toUpperCase();
    }

    function fieldLabel(key) {
        const text = key.replace(/_/g, " ");
        return text.charAt(0).toUpperCase() + text.slice(1);
    }

    /** Turn whatever the API sent back into one readable sentence. */
    function readableError(data, fallback) {
        if (!data) return fallback;
        if (typeof data === "string") return data;
        if (data.detail) return String(data.detail);
        if (data.error) return String(data.error);
        if (data.message) return String(data.message);

        const parts = Object.entries(data).map(([key, value]) => {
            const text = []
                .concat(value)
                .filter(item => typeof item === "string")
                .join(" ");
            if (!text) return "";
            return key === "non_field_errors" ? text : `${fieldLabel(key)}: ${text}`;
        }).filter(Boolean);

        return parts.join(" ") || fallback;
    }

    // ------------------------------------------------------------------
    // Dates
    // ------------------------------------------------------------------
    function toDate(value) {
        const date = new Date(value);
        return Number.isNaN(date.getTime()) ? null : date;
    }

    function formatDate(value) {
        const date = toDate(value);
        if (!date) return "Not available";
        return date.toLocaleDateString("en-GB", {
            day: "numeric", month: "short", year: "numeric"
        });
    }

    function formatDateTime(value) {
        const date = toDate(value);
        if (!date) return "Not available";
        return date.toLocaleString("en-GB", {
            day: "numeric", month: "short", year: "numeric",
            hour: "2-digit", minute: "2-digit"
        });
    }

    /** "Due in 3 days" style wording plus a state for styling. */
    function dueInfo(deadline) {
        const date = toDate(deadline);
        if (!date) return { label: "No deadline", state: "open" };

        const diff = date.getTime() - Date.now();
        const hours = Math.round(Math.abs(diff) / 36e5);
        const days = Math.round(Math.abs(diff) / 864e5);
        const span = hours < 48
            ? `${Math.max(hours, 1)} hour${hours === 1 ? "" : "s"}`
            : `${days} days`;

        if (diff <= 0) return { label: `Closed ${span} ago`, state: "late" };
        if (diff < 48 * 36e5) return { label: `Due in ${span}`, state: "soon" };
        return { label: `Due in ${span}`, state: "open" };
    }

    function dueHTML(deadline) {
        const info = dueInfo(deadline);
        return `<span class="due ${info.state}">${esc(info.label)}</span>`;
    }

    /** ISO string -> value for <input type="datetime-local"> in local time. */
    function toLocalInput(value) {
        const date = toDate(value);
        if (!date) return "";
        const pad = number => String(number).padStart(2, "0");
        return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
               `T${pad(date.getHours())}:${pad(date.getMinutes())}`;
    }

    /** <input type="datetime-local"> value -> ISO string with timezone. */
    function fromLocalInput(value) {
        const date = toDate(value);
        return date ? date.toISOString() : "";
    }

    function formatScore(value) {
        const number = Number(value);
        if (Number.isNaN(number)) return String(value ?? "");
        return Number.isInteger(number) ? String(number) : number.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
    }

    // ------------------------------------------------------------------
    // API
    // ------------------------------------------------------------------
    async function api(endpoint, options = {}) {
        const headers = { ...(options.headers || {}) };

        if (session.token) headers.Authorization = `Token ${session.token}`;

        let body = options.body;

        if (body && !(body instanceof FormData) && typeof body !== "string") {
            body = JSON.stringify(body);
            headers["Content-Type"] = "application/json";
        }

        let response;

        try {
            response = await fetch(`${config.apiBase}${endpoint}`, {
                method: options.method || "GET",
                headers,
                body
            });
        } catch {
            throw new Error(
                `Could not connect to ${config.apiBase}. Check the backend address and its CORS settings.`
            );
        }

        const text = await response.text();
        let data = null;

        try {
            data = text ? JSON.parse(text) : null;
        } catch {
            data = { detail: text.slice(0, 200) };
        }

        if (response.status === 401) {
            endSession("Your session has ended. Please sign in again.");
            throw new Error("Your session has ended. Please sign in again.");
        }

        if (response.status === 403 && data && typeof data.detail === "string") {
            if (/not active|no academic profile/i.test(data.detail)) {
                endSession(data.detail);
                throw new Error(data.detail);
            }
            if (/temporary password/i.test(data.detail)) {
                endSession("Please sign in and choose a new password first.");
                throw new Error(data.detail);
            }
        }

        if (!response.ok) {
            throw new Error(
                readableError(data, `The request failed (${response.status}).`)
            );
        }

        return data;
    }

    /** Ask the API for a short-lived download link and open it. */
    async function openPdf(endpoint) {
        const data = await api(endpoint);
        window.open(data.download_url, "_blank", "noopener");
        return data;
    }

    async function signOut() {
        try {
            await api("/auth/logout/", { method: "POST" });
        } catch {
            // The local session is cleared either way.
        }
        session.clear();
        window.location.replace("../index.html");
    }

    // ------------------------------------------------------------------
    // Notices (toasts)
    // ------------------------------------------------------------------
    let toastElement = null;
    let toastTimer = null;

    function notify(title, message, type = "success") {
        if (!toastElement) {
            toastElement = document.createElement("div");
            toastElement.className = "toast";
            toastElement.setAttribute("role", "status");
            toastElement.setAttribute("aria-live", "polite");
            toastElement.innerHTML = `
                <div class="toast-content">
                    <strong></strong>
                    <p></p>
                </div>
                <button type="button" aria-label="Dismiss notice">&times;</button>
            `;
            toastElement.querySelector("button").addEventListener("click", () =>
                toastElement.classList.remove("show")
            );
            document.body.appendChild(toastElement);
        }

        toastElement.querySelector("strong").textContent = title;
        toastElement.querySelector("p").textContent = message;
        toastElement.className = `toast show ${type}`;

        clearTimeout(toastTimer);
        toastTimer = setTimeout(
            () => toastElement.classList.remove("show"),
            type === "error" ? 7000 : 4500
        );
    }

    // ------------------------------------------------------------------
    // Confirmation dialog (replaces window.confirm)
    // ------------------------------------------------------------------
    function confirmAction({
        title,
        message,
        confirmLabel = "Confirm",
        cancelLabel = "Cancel",
        danger = false
    }) {
        return new Promise(resolve => {
            const previouslyFocused = document.activeElement;
            const overlay = document.createElement("div");
            overlay.className = "modal-overlay";
            overlay.innerHTML = `
                <div class="modal modal-small" role="alertdialog" aria-modal="true"
                     aria-labelledby="hsConfirmTitle" aria-describedby="hsConfirmText">
                    <div class="modal-header">
                        <div>
                            <h2 id="hsConfirmTitle">${esc(title)}</h2>
                            <p id="hsConfirmText">${esc(message)}</p>
                        </div>
                    </div>
                    <div class="modal-actions">
                        <button type="button" class="secondary-button" data-answer="no">
                            ${esc(cancelLabel)}
                        </button>
                        <button type="button"
                                class="${danger ? "danger-button" : "primary-button"}"
                                data-answer="yes">
                            ${esc(confirmLabel)}
                        </button>
                    </div>
                </div>
            `;

            function finish(answer) {
                document.removeEventListener("keydown", onKey);
                overlay.remove();
                if (previouslyFocused && previouslyFocused.focus) previouslyFocused.focus();
                resolve(answer);
            }

            function onKey(event) {
                if (event.key === "Escape") finish(false);
            }

            overlay.addEventListener("click", event => {
                if (event.target === overlay) finish(false);
                const button = event.target.closest("[data-answer]");
                if (button) finish(button.dataset.answer === "yes");
            });

            document.addEventListener("keydown", onKey);
            document.body.appendChild(overlay);
            overlay.querySelector('[data-answer="no"]').focus();
        });
    }

    // ------------------------------------------------------------------
    // Dashboard shell: section switching, mobile menu, sign out
    // ------------------------------------------------------------------
    function initShell({ titles = {}, onSection } = {}) {
        const sections = document.querySelectorAll(".dashboard-section");
        const buttons = document.querySelectorAll("[data-section]");
        const sidebar = document.querySelector(".sidebar, .student-sidebar");
        const pageTitle = document.getElementById("pageTitle");

        function show(name) {
            sections.forEach(section =>
                section.classList.toggle("active", section.id === `${name}Section`)
            );

            document.querySelectorAll(".nav-item").forEach(button =>
                button.classList.toggle("active", button.dataset.section === name)
            );

            if (pageTitle && titles[name]) pageTitle.textContent = titles[name];

            sidebar?.classList.remove("open");
            window.scrollTo({ top: 0 });
            if (onSection) onSection(name);
        }

        buttons.forEach(button =>
            button.addEventListener("click", () => show(button.dataset.section))
        );

        document.querySelectorAll("[data-go]").forEach(button =>
            button.addEventListener("click", () => show(button.dataset.go))
        );

        document.getElementById("sidebarToggle")?.addEventListener("click", () =>
            sidebar?.classList.toggle("open")
        );

        document.addEventListener("click", event => {
            if (
                sidebar?.classList.contains("open") &&
                !event.target.closest(".sidebar, .student-sidebar, #sidebarToggle")
            ) {
                sidebar.classList.remove("open");
            }
        });

        document.getElementById("logoutButton")?.addEventListener("click", signOut);

        return { show };
    }

    // ------------------------------------------------------------------
    // Change-password form (used from each profile page)
    // ------------------------------------------------------------------
    function bindPasswordForm(form) {
        if (!form) return;

        form.addEventListener("submit", async event => {
            event.preventDefault();

            const current = form.querySelector("[name=current_password]").value;
            const next = form.querySelector("[name=new_password]").value;
            const confirm = form.querySelector("[name=confirm_password]").value;
            const button = form.querySelector("button[type=submit]");

            if (next !== confirm) {
                notify("Passwords do not match",
                    "Type the same new password in both boxes.", "error");
                return;
            }

            button.disabled = true;

            try {
                const data = await api("/auth/change-password/", {
                    method: "POST",
                    body: {
                        current_password: current,
                        new_password: next,
                        confirm_password: confirm
                    }
                });

                if (data.token) session.setToken(data.token);

                form.reset();
                notify("Password changed", "Use your new password next time you sign in.");
            } catch (error) {
                notify("Password not changed", error.message, "error");
            } finally {
                button.disabled = false;
            }
        });
    }

    window.HoSumark = {
        config, session, requireRole, takeNotice,
        esc, list, initials, readableError,
        formatDate, formatDateTime, dueInfo, dueHTML,
        toLocalInput, fromLocalInput, formatScore,
        api, openPdf, signOut,
        notify, confirm: confirmAction,
        initShell, bindPasswordForm
    };
})();
