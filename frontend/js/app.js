/* Sign-in page: login, then a forced password change on first sign-in. */
(function () {
    "use strict";

    const { api, session, notify, takeNotice } = window.HoSumark;

    const loginSection = document.getElementById("loginSection");
    const passwordSection = document.getElementById("passwordSection");
    const registerSection = document.getElementById("registerSection");
    const loginForm = document.getElementById("loginForm");
    const passwordForm = document.getElementById("passwordForm");
    const registerForm = document.getElementById("registerForm");
    const loginButton = document.getElementById("loginButton");
    const changePasswordButton = document.getElementById("changePasswordButton");
    const registerButton = document.getElementById("registerButton");
    const departmentSelect = document.getElementById("registerDepartment");
    const programmeSelect = document.getElementById("registerProgramme");
    const roleSelect = document.getElementById("registerRole");
    const departments = [];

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

    function showLogin() {
        registerSection.classList.add("hidden");
        passwordSection.classList.add("hidden");
        loginSection.classList.remove("hidden");
    }

    document.getElementById("showRegisterButton").addEventListener("click", () => {
        loginSection.classList.add("hidden");
        registerSection.classList.remove("hidden");
        document.getElementById("registerFirstName").focus();
    });

    document.getElementById("showLoginButton").addEventListener("click", showLogin);

    function updateRegistrationFields() {
        const isStudent = roleSelect.value === "student";
        const studentId = document.getElementById("registerStudentId");
        const staffIdGroup = document.getElementById("registerStaffIdGroup");
        const staffId = document.getElementById("registerStaffId");

        studentId.closest(".form-group").classList.toggle("hidden", !isStudent);
        studentId.required = isStudent;
        staffIdGroup.classList.toggle("hidden", isStudent);
        staffId.required = !isStudent;
        document.getElementById("registerProgrammeGroup")
            .classList.toggle("hidden", !isStudent);
        programmeSelect.required = isStudent;
        document.getElementById("registerYearGroup")
            .classList.toggle("hidden", !isStudent);
        document.getElementById("registerYear").required = isStudent;
    }

    async function loadDepartments() {
        try {
            const data = await api("/departments/");
            departments.splice(0, departments.length, ...(Array.isArray(data)
                ? data
                : data.results || []));

            departmentSelect.innerHTML = '<option value="">Select department</option>' +
                departments.map(department =>
                    `<option value="${Number(department.id)}">${window.HoSumark.esc(
                        `${department.name} (${department.code})`
                    )}</option>`
                ).join("");

            if (!departments.length) {
                departmentSelect.innerHTML = '<option value="">No departments available</option>';
            }
        } catch (error) {
            departmentSelect.innerHTML = '<option value="">Could not load departments</option>';
            notify("Registration unavailable", error.message, "error");
        }
    }

    async function loadProgrammes(departmentId) {
        programmeSelect.disabled = true;
        programmeSelect.innerHTML = '<option value="">Loading programmes...</option>';
        if (!departmentId) {
            programmeSelect.innerHTML = '<option value="">Choose a department first</option>';
            return;
        }

        try {
            const data = await api(`/programmes/?department=${encodeURIComponent(departmentId)}`);
            const programmes = Array.isArray(data) ? data : data.results || [];
            programmeSelect.innerHTML = '<option value="">Select programme</option>' +
                programmes.map(programme =>
                    `<option value="${Number(programme.id)}">${window.HoSumark.esc(
                        `${programme.name} (${programme.code})`
                    )}</option>`
                ).join("");
            if (!programmes.length) {
                programmeSelect.innerHTML = '<option value="">No programmes for this department</option>';
            }
            programmeSelect.disabled = programmes.length === 0;
        } catch (error) {
            programmeSelect.innerHTML = '<option value="">Could not load programmes</option>';
            notify("Could not load programmes", error.message, "error");
        }
    }

    roleSelect.addEventListener("change", updateRegistrationFields);
    departmentSelect.addEventListener("change", () =>
        loadProgrammes(departmentSelect.value)
    );
    updateRegistrationFields();
    loadDepartments();

    registerForm.addEventListener("submit", async event => {
        event.preventDefault();

        const data = Object.fromEntries(new FormData(registerForm).entries());
        ["department", "programme", "year_of_study"].forEach(field => {
            if (data[field] === undefined || data[field] === "") delete data[field];
            else data[field] = Number(data[field]);
        });

        registerButton.disabled = true;
        registerButton.textContent = "Creating account...";
        try {
            const result = await api("/auth/register/", {
                method: "POST",
                body: data
            });
            registerForm.reset();
            roleSelect.value = "student";
            updateRegistrationFields();
            showLogin();
            document.getElementById("username").value = result.username || "";
            document.getElementById("password").value = "";
            notify(
                "Registration submitted",
                `${result.message} Your username is ${result.username}. Save it for sign-in.`
            );
        } catch (error) {
            notify("Could not register", error.message, "error");
        } finally {
            registerButton.disabled = false;
            registerButton.textContent = "Create account";
        }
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
