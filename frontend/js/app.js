
const API_BASE_URL = "http://127.0.0.1:8000/api";

// Page sections
const loginSection = document.getElementById("loginSection");
const passwordSection = document.getElementById("passwordSection");
const welcomeSection = document.getElementById("welcomeSection");

// Forms
const loginForm = document.getElementById("loginForm");
const passwordForm = document.getElementById("passwordForm");

// Buttons
const loginButton = document.getElementById("loginButton");
const changePasswordButton = document.getElementById("changePasswordButton");

// Notification elements
const toast = document.getElementById("toast");
const toastTitle = document.getElementById("toastTitle");
const toastMessage = document.getElementById("toastMessage");
const closeToast = document.getElementById("closeToast");

let toastTimeout;


// DISPLAY NOTIFICATIONS

function showToast(title, message, type = "success") {
    clearTimeout(toastTimeout);

    toastTitle.textContent = title;
    toastMessage.textContent = message;

    toast.className = `toast show ${type}`;

    toastTimeout = setTimeout(() => {
        toast.classList.remove("show");
    }, 4500);
}

closeToast.addEventListener("click", () => {
    toast.classList.remove("show");
});


// SWITCH BETWEEN PAGE SECTIONS

function showSection(section) {
    loginSection.classList.add("hidden");
    passwordSection.classList.add("hidden");
    welcomeSection.classList.add("hidden");

    section.classList.remove("hidden");
}


// REDIRECT USERS ACCORDING TO THEIR ROLE

function redirectUser(username, role) {
    if (role === "admin") {
        window.location.href = "admin/dashboard.html";

    } else if (role === "student") {
        window.location.href = "student/dashboard.html";

    } else if (role === "lecturer") {
        window.location.href = "lecturer/dashboard.html";

    } else {
        showToast(
            "Access error",
            "Your account has an unrecognized role. Please contact the administrator.",
            "error"
        );
    }
}


// PASSWORD VISIBILITY

document.getElementById("togglePassword").addEventListener("click", () => {
    const passwordInput = document.getElementById("password");
    const toggleButton = document.getElementById("togglePassword");

    if (passwordInput.type === "password") {
        passwordInput.type = "text";
        toggleButton.textContent = "Hide";
    } else {
        passwordInput.type = "password";
        toggleButton.textContent = "Show";
    }
});


// LOGIN FUNCTIONALITY

loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const username = document.getElementById("username").value.trim();
    const password = document.getElementById("password").value;

    if (!username || !password) {
        showToast(
            "Missing information",
            "Please enter your username and password.",
            "error"
        );
        return;
    }

    loginButton.disabled = true;
    loginButton.textContent = "Signing in...";

    try {
        const response = await fetch(`${API_BASE_URL}/auth/login/`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                username,
                password
            })
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(
                data.detail ||
                data.non_field_errors?.[0] ||
                data.error ||
                "Unable to sign in. Please check your credentials."
            );
        }

        if (!data.token || !data.role) {
            throw new Error(
                "The server returned an incomplete login response."
            );
        }

        // Store authentication details
        sessionStorage.setItem("hosumark_token", data.token);
        sessionStorage.setItem("hosumark_username", data.username);
        sessionStorage.setItem("hosumark_role", data.role);

        // Require password change when necessary
        if (data.must_change_password) {
            showSection(passwordSection);

            showToast(
                "Password update required",
                "Please create a new password before continuing.",
                "success"
            );
        } else {
            redirectUser(data.username, data.role);
        }

    } catch (error) {
        showToast(
            "Login failed",
            error.message || "A connection error occurred. Please try again.",
            "error"
        );
    } finally {
        loginButton.disabled = false;
        loginButton.textContent = "Sign In";
    }
});


// FIRST LOGIN PASSWORD CHANGE

passwordForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const newPassword = document.getElementById("newPassword").value;
    const confirmPassword = document.getElementById("confirmPassword").value;

    if (newPassword.length < 8) {
        showToast(
            "Password too short",
            "Your new password must contain at least 8 characters.",
            "error"
        );
        return;
    }

    if (newPassword !== confirmPassword) {
        showToast(
            "Passwords do not match",
            "Please make sure both password fields contain the same password.",
            "error"
        );
        return;
    }

    const token = sessionStorage.getItem("hosumark_token");

    changePasswordButton.disabled = true;
    changePasswordButton.textContent = "Updating password...";

    try {
        const response = await fetch(
            `${API_BASE_URL}/auth/change-password/`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Token ${token}`
                },
                body: JSON.stringify({
                    new_password: newPassword,
                    confirm_password: confirmPassword
                })
            }
        );

        const data = await response.json();

        if (!response.ok) {
            const errors = Object.values(data)
                .flat()
                .filter(value => typeof value === "string");

            throw new Error(
                errors.join(" ") ||
                "Your password could not be updated."
            );
        }

        if (data.token) {
            sessionStorage.setItem("hosumark_token", data.token);
        }

        document.getElementById("newPassword").value = "";
        document.getElementById("confirmPassword").value = "";

        showToast(
            "Password updated",
            "Your password has been changed successfully.",
            "success"
        );

        redirectUser(
            sessionStorage.getItem("hosumark_username"),
            sessionStorage.getItem("hosumark_role")
        );

    } catch (error) {
        showToast(
            "Password update failed",
            error.message,
            "error"
        );
    } finally {
        changePasswordButton.disabled = false;
        changePasswordButton.textContent = "Update Password";
    }
});


// SUCCESSFUL LOGIN SCREEN

function showWelcome(username, role) {
    const roleNames = {
        admin: "Administrator",
        lecturer: "Lecturer",
        student: "Student"
    };

    const displayRole = roleNames[role] || role;

    document.getElementById("welcomeTitle").textContent =
        `Welcome, ${displayRole}`;

    document.getElementById("welcomeMessage").textContent =
        "You have successfully authenticated with HoSumark.";

    document.getElementById("welcomeUsername").textContent =
        username || "User";

    document.getElementById("welcomeRole").textContent =
        displayRole;

    showSection(welcomeSection);
}


// CLEAR PASSWORD FIELDS WHEN LEAVING LOGIN

function clearLoginPassword() {
    document.getElementById("password").value = "";
}
