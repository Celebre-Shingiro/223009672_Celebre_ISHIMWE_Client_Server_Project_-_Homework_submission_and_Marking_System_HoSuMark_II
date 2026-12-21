/* Sign-in page: login, then a forced password change on first sign-in. */
(function () {
    "use strict";

    const { api, session, notify, takeNotice } = window.HoSumark;

    const loginSection = document.getElementById("loginSection");
    const passwordSection = document.getElementById("passwordSection");
    const loginForm = document.getElementById("loginForm");
    const passwordForm = document.getElementById("passwordForm");
    const loginButton = document.getElementById("loginButton");
    const changePasswordButton = document.getElementById("changePasswordButton");

    const dashboards = {
        admin: "admin/dashboard.html",
        student: "student/dashboard.html",
        lecturer: "lecturer/dashboard.html"
    };

    // A note left behind by a session that ended (for example, a suspension).
    const notice = takeNotice();
    if (notice) notify("Signed out", notice, "error");

    function goToDashboard(role) {
        const target = dashboards[role];

        if (!target) {
            session.clear();
            notify(
                "Unknown role",
                "Your account has no role yet. Contact the administrator.",
                "error"
            );
            return;
        }

        window.location.href = target;
    }

    document.getElementById("togglePassword").addEventListener("click", event => {
        const input = document.getElementById("password");
        const showing = input.type === "text";

        input.type = showing ? "password" : "text";
        event.currentTarget.textContent = showing ? "Show" : "Hide";
    });

    // A person who is already signed in goes straight to their dashboard.
    if (session.token && dashboards[session.role]) {
        goToDashboard(session.role);
    }

    loginForm.addEventListener("submit", async event => {
        event.preventDefault();

        const username = document.getElementById("username").value.trim();
        const password = document.getElementById("password").value;

        loginButton.disabled = true;
        loginButton.textContent = "Signing in...";

        try {
            const data = await api("/auth/login/", {
                method: "POST",
                body: { username, password }
            });

            if (!data || !data.token || !data.role) {
                throw new Error("The server sent an incomplete reply.");
            }

            session.save(data.token, data.username, data.role);

            if (data.must_change_password) {
                loginSection.classList.add("hidden");
                passwordSection.classList.remove("hidden");
                document.getElementById("newPassword").focus();
            } else {
                goToDashboard(data.role);
            }
        } catch (error) {
            notify("Could not sign in", error.message, "error");
        } finally {
            loginButton.disabled = false;
            loginButton.textContent = "Sign in";
        }
    });

    passwordForm.addEventListener("submit", async event => {
        event.preventDefault();

        const newPassword = document.getElementById("newPassword").value;
        const confirmPassword = document.getElementById("confirmPassword").value;

        if (newPassword !== confirmPassword) {
            notify(
                "Passwords do not match",
                "Type the same new password in both boxes.",
                "error"
            );
            return;
        }

        changePasswordButton.disabled = true;
        changePasswordButton.textContent = "Saving...";

        try {
            const data = await api("/auth/change-password/", {
                method: "POST",
                body: {
                    new_password: newPassword,
                    confirm_password: confirmPassword
                }
            });

            if (data && data.token) session.setToken(data.token);

            goToDashboard(session.role);
        } catch (error) {
            notify("Password not saved", error.message, "error");
        } finally {
            changePasswordButton.disabled = false;
            changePasswordButton.textContent = "Save password";
        }
    });
})();
