
const configuredApiBase = window.HOSUMARK_CONFIG?.apiBase ||
    "http://127.0.0.1:8000/api";
const trimmedApiBase = String(configuredApiBase).replace(/\/+$/, "");
const API_BASE = /\/api$/i.test(trimmedApiBase)
    ? trimmedApiBase
    : `${trimmedApiBase}/api`;

const token = sessionStorage.getItem("hosumark_token");
const currentRole = sessionStorage.getItem("hosumark_role");
const currentUsername = sessionStorage.getItem("hosumark_username");

if (!token || currentRole !== "admin") {
    window.location.href = "../index.html";
}

// --------------------------------------------------
// APPLICATION STATE
// --------------------------------------------------

let profiles = [];
let departments = [];
let programmes = [];
let courses = [];
let enrolments = [];
let academicYears = [];

let activeFormType = null;

// --------------------------------------------------
// DOM ELEMENTS
// --------------------------------------------------

const modal = document.getElementById("adminModal");
const modalTitle = document.getElementById("modalTitle");
const modalDescription = document.getElementById("modalDescription");
const modalFormFields = document.getElementById("modalFormFields");
const adminForm = document.getElementById("adminForm");
const saveModalButton = document.getElementById("saveModal");

const toast = document.getElementById("adminToast");
const toastTitle = document.getElementById("toastTitle");
const toastMessage = document.getElementById("toastMessage");

// --------------------------------------------------
// NOTIFICATIONS
// --------------------------------------------------

function showToast(message, type = "success") {
    if (!toast) return;

    toastTitle.textContent =
        type === "error" ? "Error" :
        type === "warning" ? "Warning" : "Success";

    toastMessage.textContent = message;

    toast.classList.remove("success", "error", "warning");
    toast.classList.add(type);
    toast.classList.add("show");

    clearTimeout(showToast.timeout);

    showToast.timeout = setTimeout(() => {
        toast.classList.remove("show");
    }, 4500);
}

document.getElementById("closeToast")?.addEventListener("click", () => {
    toast?.classList.remove("show");
});

// --------------------------------------------------
// API REQUEST HELPER
// --------------------------------------------------

async function apiRequest(endpoint, options = {}) {
    const headers = {
        Authorization: `Token ${token}`,
        ...(options.headers || {})
    };

    const requestOptions = {
        ...options,
        headers
    };

    if (
        options.body &&
        !(options.body instanceof FormData) &&
        typeof options.body !== "string"
    ) {
        requestOptions.body = JSON.stringify(options.body);
        headers["Content-Type"] = "application/json";
    }

    const response = await fetch(`${API_BASE}${endpoint}`, requestOptions);

    const responseText = await response.text();

    let data = {};

    try {
        data = responseText ? JSON.parse(responseText) : {};
    } catch {
        data = { message: responseText };
    }

    if (!response.ok) {
        if (response.status === 401) {
            sessionStorage.removeItem("hosumark_token");
            sessionStorage.removeItem("hosumark_username");
            sessionStorage.removeItem("hosumark_role");

            window.location.href = "../index.html";
            throw new Error("Your session has expired. Please sign in again.");
        }

        if (response.status === 403) {
            throw new Error("You do not have permission to perform this action.");
        }

        let message = data.detail || data.message || "The request could not be completed.";

        if (typeof data === "object" && !data.detail && !data.message) {
            const errors = Object.entries(data)
                .map(([field, messages]) => {
                    const readableMessages = Array.isArray(messages)
                        ? messages.join(", ")
                        : String(messages);

                    return `${field}: ${readableMessages}`;
                });

            if (errors.length) {
                message = errors.join("\n");
            }
        }

        throw new Error(message);
    }

    return data;
}

// --------------------------------------------------
// GENERAL HELPERS
// --------------------------------------------------

function extractRecords(data) {
    if (Array.isArray(data)) return data;
    if (Array.isArray(data.results)) return data.results;
    return [];
}

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}

function getFullName(profile) {
    const name = `${profile.first_name || ""} ${profile.last_name || ""}`.trim();
    return name || profile.username || "Unnamed user";
}

function getProfileByUserId(userId) {
    return profiles.find(profile => Number(profile.user) === Number(userId));
}

function getStudentName(userId) {
    const profile = getProfileByUserId(userId);
    return profile ? getFullName(profile) : "Unknown student";
}

function getLecturerName(userId) {
    const profile = getProfileByUserId(userId);
    return profile ? getFullName(profile) : "Unknown lecturer";
}

function getDepartmentName(departmentId) {
    const department = departments.find(
        item => Number(item.id) === Number(departmentId)
    );

    return department ? department.name : "Not assigned";
}

function getProgrammeName(programmeId) {
    const programme = programmes.find(
        item => Number(item.id) === Number(programmeId)
    );

    return programme ? programme.name : "Not assigned";
}

function getCourseName(courseId) {
    const course = courses.find(
        item => Number(item.id) === Number(courseId)
    );

    return course ? course.name : "Unknown course";
}

function getAcademicYearName(yearId) {
    const year = academicYears.find(
        item => Number(item.id) === Number(yearId)
    );

    return year ? year.name : "Unknown academic year";
}

function formatDate(value) {
    if (!value) return "—";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "—";

    return date.toLocaleDateString();
}

function updateStatistic(elementId, value) {
    const element = document.getElementById(elementId);
    if (element) element.textContent = value;
}

function createOptions(items, valueField, labelFunction, selectedValue = "") {
    const options = items.map(item => {
        const value = item[valueField];
        const label = labelFunction(item);
        const selected = String(value) === String(selectedValue) ? "selected" : "";

        return `
            <option value="${escapeHTML(value)}" ${selected}>
                ${escapeHTML(label)}
            </option>
        `;
    }).join("");

    return `<option value="">Select an option</option>${options}`;
}

function createField(label, name, type = "text", options = "", required = true) {
    const requiredAttribute = required ? "required" : "";

    if (type === "select") {
        return `
            <div class="form-group">
                <label for="${name}">${label}</label>
                <select id="${name}" name="${name}" ${requiredAttribute}>
                    ${options}
                </select>
            </div>
        `;
    }

    if (type === "textarea") {
        return `
            <div class="form-group">
                <label for="${name}">${label}</label>
                <textarea id="${name}" name="${name}" ${requiredAttribute}></textarea>
            </div>
        `;
    }

    return `
        <div class="form-group">
            <label for="${name}">${label}</label>
            <input
                type="${type}"
                id="${name}"
                name="${name}"
                ${requiredAttribute}
            >
        </div>
    `;
}

function getActiveProfiles(role) {
    return profiles.filter(profile =>
        profile.role === role &&
        profile.academic_status === "active"
    );
}

// --------------------------------------------------
// DASHBOARD IDENTITY
// --------------------------------------------------

const usernameElement = document.getElementById("adminUsername");

if (usernameElement) {
    usernameElement.textContent = currentUsername || "Administrator";
}

const dateElement = document.getElementById("currentDate");

if (dateElement) {
    dateElement.textContent = new Date().toLocaleDateString(undefined, {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric"
    });
}

// --------------------------------------------------
// SIDEBAR NAVIGATION
// --------------------------------------------------

function openSection(sectionName) {
    document.querySelectorAll(".content-section").forEach(section => {
        section.classList.remove("active");
    });

    const targetSection = document.getElementById(`${sectionName}Section`);

    if (targetSection) {
        targetSection.classList.add("active");
    }

    document.querySelectorAll("[data-section]").forEach(button => {
        button.classList.toggle(
            "active",
            button.dataset.section === sectionName
        );
    });
}

document.querySelectorAll("[data-section]").forEach(button => {
    button.addEventListener("click", () => {
        const section = button.dataset.section;

        openSection(section);

        if (button.classList.contains("quick-action")) {
            openAddModal(section);
        }
    });
});

// --------------------------------------------------
// MODAL MANAGEMENT
// --------------------------------------------------

function openModal(title, description) {
    modalTitle.textContent = title;
    modalDescription.textContent = description;

    modal.classList.remove("hidden");
}

function closeModal() {
    modal.classList.add("hidden");
    adminForm.reset();
    modalFormFields.innerHTML = "";
    activeFormType = null;
}

document.getElementById("closeModal")?.addEventListener("click", closeModal);
document.getElementById("cancelModal")?.addEventListener("click", closeModal);

modal?.addEventListener("click", event => {
    if (event.target === modal) {
        closeModal();
    }
});

// --------------------------------------------------
// FORM DEFINITIONS
// --------------------------------------------------

function openAddModal(type) {
    activeFormType = type;

    let title = "";
    let description = "";
    let fields = "";

    if (type === "students") {
        title = "Register Student";
        description = "Enter the student's personal and academic information.";

        const departmentOptions = createOptions(
            departments,
            "id",
            item => `${item.name} (${item.code})`
        );

        const programmeOptions = createOptions(
            programmes,
            "id",
            item => {
                const department = getDepartmentName(item.department);
                return `${item.name} - ${department}`;
            }
        );

        fields = `
            ${createField("First Name", "first_name")}
            ${createField("Last Name", "last_name")}
            ${createField("Email Address (optional)", "email", "email", "", false)}
            ${createField("Student ID", "student_id")}
            ${createField("Password", "password", "password")}
            ${createField("Confirm Password", "confirm_password", "password")}
            ${createField("Department", "department", "select", departmentOptions)}
            ${createField("Programme", "programme", "select", programmeOptions)}
            ${createField(
                "Year of Study",
                "year_of_study",
                "select",
                `
                    <option value="">Select year</option>
                    <option value="1">Year 1</option>
                    <option value="2">Year 2</option>
                    <option value="3">Year 3</option>
                    <option value="4">Year 4</option>
                `
            )}
            ${createField(
                "Academic Status",
                "academic_status",
                "select",
                `
                    <option value="active">Active</option>
                    <option value="suspended">Suspended</option>
                    <option value="graduated">Graduated</option>
                `
            )}
        `;
    }

    else if (type === "lecturers") {
        title = "Register Lecturer";
        description = "Enter the lecturer's personal and staff information.";

        const departmentOptions = createOptions(
            departments,
            "id",
            item => `${item.name} (${item.code})`
        );

        fields = `
            ${createField("First Name", "first_name")}
            ${createField("Last Name", "last_name")}
            ${createField("Email Address (optional)", "email", "email", "", false)}
            ${createField("Staff ID", "staff_id")}
            ${createField("Password", "password", "password")}
            ${createField("Confirm Password", "confirm_password", "password")}
            ${createField("Department", "department", "select", departmentOptions)}
            ${createField(
                "Academic Status",
                "academic_status",
                "select",
                `
                    <option value="active">Active</option>
                    <option value="suspended">Suspended</option>
                    <option value="graduated">Graduated</option>
                `
            )}
        `;
    }

    else if (type === "departments") {
        title = "Add Department";
        description = "Enter the department details.";

        fields = `
            ${createField("Department Name", "name")}
            ${createField("Department Code", "code")}
        `;
    }

    else if (type === "programmes") {
        title = "Add Programme";
        description = "Enter the programme details and select its department.";

        const departmentOptions = createOptions(
            departments,
            "id",
            item => `${item.name} (${item.code})`
        );

        fields = `
            ${createField("Programme Name", "name")}
            ${createField("Programme Code", "code")}
            ${createField("Department", "department", "select", departmentOptions)}
        `;
    }

    else if (type === "courses") {
        title = "Add Course";
        description = "Enter the course details and assign a lecturer.";

        const lecturerOptions = createOptions(
            getActiveProfiles("lecturer"),
            "user",
            profile => `${getFullName(profile)} (${profile.staff_id || profile.username})`
        );

        fields = `
            ${createField("Course Name", "name")}
            ${createField("Course Code", "course_code")}
            ${createField(
                "Year of Study",
                "year_of_study",
                "select",
                `
                    <option value="">Select year</option>
                    <option value="1">Year 1</option>
                    <option value="2">Year 2</option>
                    <option value="3">Year 3</option>
                    <option value="4">Year 4</option>
                `
            )}
            ${createField("Lecturer", "lecturer", "select", lecturerOptions)}
        `;
    }

    else if (type === "enrolments") {
        title = "Enrol Student";
        description = "Assign an active student to a course and academic year.";

        const studentOptions = createOptions(
            getActiveProfiles("student"),
            "user",
            profile => `${getFullName(profile)} (${profile.student_id || profile.username})`
        );

        const courseOptions = createOptions(
            courses,
            "id",
            course => `${course.course_code} - ${course.name}`
        );

        const academicYearOptions = createOptions(
            academicYears,
            "id",
            year => year.name
        );

        fields = `
            ${createField("Student", "student", "select", studentOptions)}
            ${createField("Course", "course", "select", courseOptions)}
            ${createField("Academic Year", "academic_year", "select", academicYearOptions)}
            ${createField(
                "Enrolment Status",
                "status",
                "select",
                `
                    <option value="active">Active</option>
                    <option value="completed">Completed</option>
                    <option value="withdrawn">Withdrawn</option>
                `
            )}
        `;
    }

    else if (type === "academic-years") {
        title = "Add Academic Year";
        description = "Enter the academic session dates.";

        fields = `
            ${createField("Academic Year Name", "name")}
            ${createField("Start Date", "start_date", "date")}
            ${createField("End Date", "end_date", "date")}
            ${createField(
                "Current Academic Year",
                "is_current",
                "select",
                `
                    <option value="false">No</option>
                    <option value="true">Yes</option>
                `
            )}
        `;
    }

    if (!fields) {
        showToast("This form is not available.", "error");
        return;
    }

    modalFormFields.innerHTML = fields;

    if (type === "students") {
        const departmentSelect = document.getElementById("department");
        const programmeSelect = document.getElementById("programme");

        function updateProgrammeOptions() {
            const availableProgrammes = programmes.filter(programme =>
                String(programme.department) === departmentSelect.value
            );
            programmeSelect.innerHTML = createOptions(
                availableProgrammes,
                "id",
                item => item.name
            );
            programmeSelect.disabled = availableProgrammes.length === 0;
        }

        departmentSelect.addEventListener("change", updateProgrammeOptions);
        updateProgrammeOptions();
    }

    openModal(title, description);
}

// --------------------------------------------------
// BUTTONS THAT OPEN ADD FORMS
// --------------------------------------------------

const addButtons = {
    addStudentButton: "students",
    addLecturerButton: "lecturers",
    addDepartmentButton: "departments",
    addProgrammeButton: "programmes",
    addCourseButton: "courses",
    addEnrolmentButton: "enrolments",
    addAcademicYearButton: "academic-years"
};

Object.entries(addButtons).forEach(([buttonId, type]) => {
    document.getElementById(buttonId)?.addEventListener("click", () => {
        openAddModal(type);
    });
});

// --------------------------------------------------
// SUBMIT FORM
// --------------------------------------------------

adminForm?.addEventListener("submit", async event => {
    event.preventDefault();

    if (!activeFormType) return;

    const formData = new FormData(adminForm);
    const data = Object.fromEntries(formData.entries());

    // Convert numeric foreign keys and year values.
    [
        "department",
        "programme",
        "year_of_study",
        "lecturer",
        "student",
        "course",
        "academic_year"
    ].forEach(field => {
        if (data[field] !== undefined && data[field] !== "") {
            data[field] = Number(data[field]);
        }
    });

    // Convert boolean academic-year field.
    if (activeFormType === "academic-years") {
        data.is_current = data.is_current === "true";
    }

    let endpoint = "";
    let successMessage = "";

    const endpoints = {
        students: {
            url: "/auth/register/",
            message: "Student registration submitted. The account is pending administrator approval."
        },
        lecturers: {
            url: "/auth/register/",
            message: "Lecturer registration submitted. The account is pending administrator approval."
        },
        departments: {
            url: "/departments/",
            message: "Department added successfully."
        },
        programmes: {
            url: "/programmes/",
            message: "Programme added successfully."
        },
        courses: {
            url: "/courses/",
            message: "Course added successfully."
        },
        enrolments: {
            url: "/course-enrolments/",
            message: "Student enrolled successfully."
        },
        "academic-years": {
            url: "/academic-years/",
            message: "Academic year added successfully."
        }
    };

    const configuration = endpoints[activeFormType];

    if (!configuration) return;

    endpoint = configuration.url;
    successMessage = configuration.message;

    if (activeFormType === "students") {
        data.role = "student";
    }

    if (activeFormType === "lecturers") {
        data.role = "lecturer";
    }

    if (activeFormType === "students" || activeFormType === "lecturers") {
        if (data.password !== data.confirm_password) {
            showToast("Passwords do not match.", "error");
            return;
        }
        delete data.confirm_password;
    }

    saveModalButton.disabled = true;
    saveModalButton.textContent = "Saving...";

    try {
        await apiRequest(endpoint, {
            method: "POST",
            body: data
        });

        closeModal();

        showToast(successMessage);

        await initializeDashboard();

    } catch (error) {
        showToast(error.message || "The record could not be saved.", "error");

    } finally {
        saveModalButton.disabled = false;
        saveModalButton.textContent = "Save Record";
    }
});

// --------------------------------------------------
// OVERVIEW STATISTICS
// --------------------------------------------------

async function loadOverviewStatistics() {
    const students = profiles.filter(profile => profile.role === "student");
    const lecturers = profiles.filter(profile => profile.role === "lecturer");

    updateStatistic("totalStudents", students.length);
    updateStatistic("totalLecturers", lecturers.length);
    updateStatistic("totalCourses", courses.length);
    updateStatistic("totalProgrammes", programmes.length);
}

// --------------------------------------------------
// STUDENTS TABLE
// --------------------------------------------------

function loadStudents() {
    const tableBody = document.getElementById("studentsTableBody");
    if (!tableBody) return;

    const students = profiles.filter(profile => profile.role === "student");

    if (!students.length) {
        tableBody.innerHTML = `
            <tr><td colspan="7" class="empty-state">No students found.</td></tr>
        `;
        return;
    }

    tableBody.innerHTML = students.map(student => `
        <tr>
            <td>${escapeHTML(getFullName(student))}</td>
            <td>${escapeHTML(student.student_id || "—")}</td>
            <td>${escapeHTML(student.department_name || getDepartmentName(student.department))}</td>
            <td>${escapeHTML(student.programme_name || getProgrammeName(student.programme))}</td>
            <td>${student.year_of_study ? `Year ${escapeHTML(student.year_of_study)}` : "—"}</td>
            <td>
                <span class="status-badge ${escapeHTML(student.academic_status)}">
                    ${escapeHTML(student.academic_status)}
                </span>
                ${student.is_approved ? "" : '<span class="status-badge pending">Approval pending</span>'}
            </td>
            <td>${rowActions('profiles', student, getFullName(student))}</td>
        </tr>
    `).join("");
}

function filterStudents() {
    const search = document.getElementById("studentSearch")?.value.toLowerCase() || "";
    const status = document.getElementById("studentStatusFilter")?.value || "";

    const rows = document.querySelectorAll("#studentsTableBody tr");

    rows.forEach(row => {
        const matchesSearch = row.textContent.toLowerCase().includes(search);
        const badge = row.querySelector(".status-badge");
        const matchesStatus = !status || badge?.textContent.trim() === status;

        row.style.display = matchesSearch && matchesStatus ? "" : "none";
    });
}

document.getElementById("studentSearch")?.addEventListener("input", filterStudents);
document.getElementById("studentStatusFilter")?.addEventListener("change", filterStudents);

// --------------------------------------------------
// LECTURERS TABLE
// --------------------------------------------------

function loadLecturers() {
    const tableBody = document.getElementById("lecturersTableBody");
    if (!tableBody) return;

    const lecturers = profiles.filter(profile => profile.role === "lecturer");

    if (!lecturers.length) {
        tableBody.innerHTML = `
            <tr><td colspan="6" class="empty-state">No lecturers found.</td></tr>
        `;
        return;
    }

    tableBody.innerHTML = lecturers.map(lecturer => `
        <tr>
            <td>${escapeHTML(getFullName(lecturer))}</td>
            <td>${escapeHTML(lecturer.staff_id || "—")}</td>
            <td>${escapeHTML(lecturer.email || "—")}</td>
            <td>${escapeHTML(lecturer.department_name || getDepartmentName(lecturer.department))}</td>
            <td>
                <span class="status-badge ${lecturer.is_approved ? "active" : "pending"}">
                    ${lecturer.is_approved ? "Approved" : "Approval pending"}
                </span>
            </td>
            <td>${rowActions('profiles', lecturer, getFullName(lecturer))}</td>
        </tr>
    `).join("");
}

function filterLecturers() {
    const search = document.getElementById("lecturerSearch")?.value.toLowerCase() || "";

    document.querySelectorAll("#lecturersTableBody tr").forEach(row => {
        row.style.display = row.textContent.toLowerCase().includes(search) ? "" : "none";
    });
}

document.getElementById("lecturerSearch")?.addEventListener("input", filterLecturers);

// --------------------------------------------------
// DEPARTMENTS TABLE
// --------------------------------------------------

function loadDepartments() {
    const tableBody = document.getElementById("departmentsTableBody");
    if (!tableBody) return;

    if (!departments.length) {
        tableBody.innerHTML = `
            <tr><td colspan="3" class="empty-state">No departments found.</td></tr>
        `;
        return;
    }

    tableBody.innerHTML = departments.map(department => `
        <tr>
            <td>${escapeHTML(department.name)}</td>
            <td>${escapeHTML(department.code)}</td>
            <td>${rowActions('departments', department, department.name)}</td>
        </tr>
    `).join("");
}

// --------------------------------------------------
// PROGRAMMES TABLE
// --------------------------------------------------

function loadProgrammes() {
    const tableBody = document.getElementById("programmesTableBody");
    if (!tableBody) return;

    if (!programmes.length) {
        tableBody.innerHTML = `
            <tr><td colspan="4" class="empty-state">No programmes found.</td></tr>
        `;
        return;
    }

    tableBody.innerHTML = programmes.map(programme => `
        <tr>
            <td>${escapeHTML(programme.name)}</td>
            <td>${escapeHTML(getDepartmentName(programme.department))}</td>
            <td>${escapeHTML(programme.code)}</td>
            <td>${rowActions('programmes', programme, programme.name)}</td>
        </tr>
    `).join("");
}

// --------------------------------------------------
// COURSES TABLE
// --------------------------------------------------

function loadCourses() {
    const tableBody = document.getElementById("coursesTableBody");
    if (!tableBody) return;

    if (!courses.length) {
        tableBody.innerHTML = `
            <tr><td colspan="5" class="empty-state">No courses found.</td></tr>
        `;
        return;
    }

    tableBody.innerHTML = courses.map(course => `
        <tr>
            <td>${escapeHTML(course.name)}</td>
            <td>${escapeHTML(course.course_code)}</td>
            <td>Year ${escapeHTML(course.year_of_study)}</td>
            <td>${escapeHTML(getLecturerName(course.lecturer))}</td>
            <td>${rowActions('courses', course, course.course_code)}</td>
        </tr>
    `).join("");
}

function filterCourses() {
    const search = document.getElementById("courseSearch")?.value.toLowerCase() || "";

    document.querySelectorAll("#coursesTableBody tr").forEach(row => {
        row.style.display = row.textContent.toLowerCase().includes(search) ? "" : "none";
    });
}

document.getElementById("courseSearch")?.addEventListener("input", filterCourses);

// --------------------------------------------------
// ENROLMENTS TABLE
// --------------------------------------------------

function loadEnrolments() {
    const tableBody = document.getElementById("enrolmentsTableBody");
    if (!tableBody) return;

    if (!enrolments.length) {
        tableBody.innerHTML = `
            <tr><td colspan="6" class="empty-state">No course enrolments found.</td></tr>
        `;
        return;
    }

    tableBody.innerHTML = enrolments.map(enrolment => `
        <tr>
            <td>${escapeHTML(getStudentName(enrolment.student))}</td>
            <td>${escapeHTML(getCourseName(enrolment.course))}</td>
            <td>${escapeHTML(getAcademicYearName(enrolment.academic_year))}</td>
            <td>
                <span class="status-badge ${escapeHTML(enrolment.status)}">
                    ${escapeHTML(enrolment.status)}
                </span>
            </td>
            <td>${escapeHTML(formatDate(enrolment.enrolled_at))}</td>
            <td>${rowActions('course-enrolments', enrolment, getStudentName(enrolment.student) + ' in ' + getCourseName(enrolment.course))}</td>
        </tr>
    `).join("");
}

function filterEnrolments() {
    const search = document.getElementById("enrolmentSearch")?.value.toLowerCase() || "";
    const status = document.getElementById("enrolmentStatusFilter")?.value || "";

    document.querySelectorAll("#enrolmentsTableBody tr").forEach(row => {
        const matchesSearch = row.textContent.toLowerCase().includes(search);
        const badge = row.querySelector(".status-badge");
        const matchesStatus = !status ||
            (status === "pending"
                ? Boolean(row.querySelector(".status-badge.pending"))
                : badge?.textContent.trim() === status);

        row.style.display = matchesSearch && matchesStatus ? "" : "none";
    });
}

document.getElementById("enrolmentSearch")?.addEventListener("input", filterEnrolments);
document.getElementById("enrolmentStatusFilter")?.addEventListener("change", filterEnrolments);

// --------------------------------------------------
// ACADEMIC YEARS TABLE
// --------------------------------------------------

function loadAcademicYears() {
    const tableBody = document.getElementById("academicYearsTableBody");
    if (!tableBody) return;

    if (!academicYears.length) {
        tableBody.innerHTML = `
            <tr><td colspan="4" class="empty-state">No academic years found.</td></tr>
        `;
        return;
    }

    tableBody.innerHTML = academicYears.map(year => `
        <tr>
            <td>
                ${escapeHTML(year.name)}
                ${year.is_current ? '<span class="status-badge active">Current</span>' : ""}
            </td>
            <td>${escapeHTML(formatDate(year.start_date))}</td>
            <td>${escapeHTML(formatDate(year.end_date))}</td>
            <td>${rowActions('academic-years', year, year.name)}</td>
        </tr>
    `).join("");
}

// --------------------------------------------------
// LOAD ALL DASHBOARD DATA
// --------------------------------------------------

async function initializeDashboard() {
    try {
        const results = await Promise.all([
            apiRequest("/profiles/"),
            apiRequest("/departments/"),
            apiRequest("/programmes/"),
            apiRequest("/courses/"),
            apiRequest("/course-enrolments/"),
            apiRequest("/academic-years/")
        ]);

        profiles = extractRecords(results[0]);
        departments = extractRecords(results[1]);
        programmes = extractRecords(results[2]);
        courses = extractRecords(results[3]);
        enrolments = extractRecords(results[4]);
        academicYears = extractRecords(results[5]);

        loadOverviewStatistics();

        loadStudents();
        loadLecturers();
        loadDepartments();
        loadProgrammes();
        loadCourses();
        loadEnrolments();
        loadAcademicYears();

        // Keep filters applied after refreshing the data.
        filterStudents();
        filterLecturers();
        filterCourses();
        filterEnrolments();

    } catch (error) {
        showToast(
            error.message || "Unable to load dashboard information.",
            "error"
        );
    }
}

// --------------------------------------------------
// LOGOUT
// --------------------------------------------------

async function logout() {
    try {
        await apiRequest("/auth/logout/", {
            method: "POST"
        });
    } catch (error) {
        // Local session will still be cleared.
    }

    sessionStorage.removeItem("hosumark_token");
    sessionStorage.removeItem("hosumark_username");
    sessionStorage.removeItem("hosumark_role");
    
    window.location.href = "../index.html";
}

document.getElementById("logoutButton")?.addEventListener("click", logout);
document.getElementById("signOutButton")?.addEventListener("click", logout);

document.querySelectorAll('[data-action="logout"]').forEach(button => {
    button.addEventListener("click", logout);
});


// --------------------------------------------------
// ROW ACTIONS (suspend, reactivate, withdraw, remove)
// --------------------------------------------------
function rowActions(kind, record, label) {
    const attributes = `data-kind="${kind}" data-id="${record.id}" data-label="${escapeHTML(label)}"`;
    const buttons = [];

    const button = (action, text, danger = false, value = "") =>
        `<button type="button" class="action-button${danger ? " danger" : ""}"
                 data-admin-action="${action}" data-value="${value}" ${attributes}>${text}</button>`;

    if (kind === "profiles") {
        if (!record.is_approved) {
            buttons.push(button("approve", "Approve account"));
        } else if (record.academic_status === "active") {
            buttons.push(button("status", "Suspend", true, "suspended"));

            if (record.role === "student") {
                buttons.push(button("status", "Mark graduated", false, "graduated"));
            }
        } else {
            buttons.push(button("status", "Reactivate", false, "active"));
        }
    }

    if (kind === "course-enrolments") {
        buttons.push(
            record.status === "active"
                ? button("enrolment-status", "Withdraw", false, "withdrawn")
                : button("enrolment-status", "Restore", false, "active")
        );
    }

    if (kind === "academic-years" && !record.is_current) {
        buttons.push(button("make-current", "Make current"));
    }

    if (kind !== "profiles") {
        buttons.push(button("remove", "Remove", true));
    }

    return `<div class="row-actions">${buttons.join("")}</div>`;
}

document.addEventListener("click", async event => {
    const button = event.target.closest("[data-admin-action]");

    if (!button) return;

    const { adminAction: action, kind, id, label, value } = button.dataset;
    const endpoint = action === "approve"
        ? `/profiles/${id}/approve/`
        : `/${kind}/${id}/`;

    try {
        if (action === "approve") {
            const sure = await HoSumark.confirm({
                title: "Approve this account?",
                message: `${label} will be able to sign in and use HoSumark.`,
                confirmLabel: "Approve"
            });
            if (!sure) return;

            button.disabled = true;
            await apiRequest(endpoint, { method: "POST" });
            showToast(`${label}'s account is approved.`);
        }

        if (action === "status") {
            if (value !== "active") {
                const sure = await HoSumark.confirm({
                    title: value === "suspended" ? "Suspend this account?" : "Mark as graduated?",
                    message: `${label} will be signed out and cannot use HoSumark until you reactivate the account.`,
                    confirmLabel: value === "suspended" ? "Suspend" : "Mark graduated",
                    danger: value === "suspended"
                });

                if (!sure) return;
            }

            button.disabled = true;
            await apiRequest(endpoint, { method: "PATCH", body: { academic_status: value } });
            showToast(`${label} is now ${value}.`);
        }

        if (action === "enrolment-status") {
            button.disabled = true;
            await apiRequest(endpoint, { method: "PATCH", body: { status: value } });
            showToast(`Enrolment is now ${value}.`);
        }

        if (action === "make-current") {
            button.disabled = true;

            const previous = academicYears.find(year => year.is_current);

            if (previous) {
                await apiRequest(`/academic-years/${previous.id}/`, {
                    method: "PATCH",
                    body: { is_current: false }
                });
            }

            await apiRequest(endpoint, { method: "PATCH", body: { is_current: true } });
            showToast(`${label} is now the current academic year.`);
        }

        if (action === "remove") {
            const sure = await HoSumark.confirm({
                title: "Remove this record?",
                message: `"${label}" will be removed. If other records depend on it, it will be kept and you will be told why.`,
                confirmLabel: "Remove",
                danger: true
            });

            if (!sure) return;

            button.disabled = true;
            await apiRequest(endpoint, { method: "DELETE" });
            showToast("The record was removed.");
        }

        await initializeDashboard();
    } catch (error) {
        showToast(error.message, "error");
        button.disabled = false;
    }
});

// Mobile menu
document.getElementById("sidebarToggle")?.addEventListener("click", event => {
    event.stopPropagation();
    document.getElementById("sidebar")?.classList.toggle("open");
});

document.addEventListener("click", event => {
    if (!event.target.closest("#sidebar") && !event.target.closest("#sidebarToggle")) {
        document.getElementById("sidebar")?.classList.remove("open");
    }

    if (event.target.closest("#sidebar .nav-item")) {
        document.getElementById("sidebar")?.classList.remove("open");
    }
});

// --------------------------------------------------
// START DASHBOARD
// --------------------------------------------------

initializeDashboard();
