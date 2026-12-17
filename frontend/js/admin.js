
const API_BASE_URL = "http://127.0.0.1:8000/api";

// ==========================================
// AUTHENTICATION
// ==========================================

const token = sessionStorage.getItem("hosumark_token");
const username = sessionStorage.getItem("hosumark_username");
const role = sessionStorage.getItem("hosumark_role");

if (!token || role !== "admin") {
    window.location.replace("../index.html");
}

const authHeaders = {
    "Authorization": `Token ${token}`
};

// ==========================================
// ELEMENTS AND NOTIFICATIONS
// ==========================================

const sidebar = document.getElementById("sidebar");
const menuToggle = document.getElementById("menuToggle");

const adminToast = document.getElementById("adminToast");
const toastTitle = document.getElementById("toastTitle");
const toastMessage = document.getElementById("toastMessage");
const closeToast = document.getElementById("closeToast");

const studentsTableBody = document.getElementById("studentsTableBody");
const studentSearch = document.getElementById("studentSearch");
const studentStatusFilter = document.getElementById("studentStatusFilter");

const lecturersTableBody = document.getElementById("lecturersTableBody");
const lecturerSearch = document.getElementById("lecturerSearch");

let toastTimeout;

let allStudents = [];
let allLecturers = [];

let allDepartments = [];
let allProgrammes = [];
let allCourses = [];
let allEnrolments = [];
let allAcademicYears = [];
let allProfiles = [];

// ==========================================
// NOTIFICATIONS
// ==========================================

function showToast(title, message, type = "success") {
    clearTimeout(toastTimeout);

    toastTitle.textContent = title;
    toastMessage.textContent = message;

    adminToast.className = `toast show ${type}`;

    toastTimeout = setTimeout(() => {
        adminToast.classList.remove("show");
    }, 4500);
}

closeToast.addEventListener("click", () => {
    adminToast.classList.remove("show");
});

// ==========================================
// API HELPER
// ==========================================

async function apiRequest(endpoint, options = {}) {
    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
        ...options,
        headers: {
            ...authHeaders,
            ...options.headers
        }
    });

    let data = {};

    try {
        data = await response.json();
    } catch {
        data = {};
    }

    if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
            showToast(
                "Access denied",
                "Your session may have expired or you do not have permission.",
                "error"
            );
        }

        const message =
            data.detail ||
            data.message ||
            "The requested operation could not be completed.";

        throw new Error(message);
    }

    return data;
}

// ==========================================
// USER AND DATE SETUP
// ==========================================

const displayUsername = username || "Administrator";

document.getElementById("sidebarUsername").textContent = displayUsername;
document.getElementById("topbarUsername").textContent = displayUsername;
document.getElementById("welcomeUsername").textContent = displayUsername;

function displayCurrentDate() {
    document.getElementById("currentDate").textContent =
        new Intl.DateTimeFormat("en", {
            weekday: "short",
            day: "numeric",
            month: "short",
            year: "numeric"
        }).format(new Date());
}

displayCurrentDate();

// ==========================================
// SIDEBAR NAVIGATION
// ==========================================

const sectionTitles = {
    overview: "Overview",
    students: "Students",
    lecturers: "Lecturers",
    departments: "Departments",
    programmes: "Programmes",
    courses: "Courses",
    enrolments: "Course Enrolments",
    "academic-years": "Academic Years"
};

function openSection(sectionName) {
    const targetSection = document.getElementById(`${sectionName}Section`);

    if (!targetSection) return;

    document.querySelectorAll(".content-section").forEach(section => {
        section.classList.remove("active");
    });

    targetSection.classList.add("active");

    document.querySelectorAll(".nav-item").forEach(button => {
        button.classList.toggle(
            "active",
            button.dataset.section === sectionName
        );
    });

    document.getElementById("pageTitle").textContent =
        sectionTitles[sectionName] || "Administration";

    document.getElementById("pageSubtitle").textContent =
        sectionName === "overview"
            ? "Welcome to your administration workspace."
            : `Manage ${sectionTitles[sectionName].toLowerCase()} in HoSumark.`;

    sidebar.classList.remove("open");
}

document.querySelectorAll("[data-section]").forEach(button => {
    button.addEventListener("click", () => {
        openSection(button.dataset.section);
    });
});

menuToggle.addEventListener("click", () => {
    sidebar.classList.toggle("open");
});

document.addEventListener("click", event => {
    if (
        window.innerWidth <= 760 &&
        sidebar.classList.contains("open") &&
        !sidebar.contains(event.target) &&
        !menuToggle.contains(event.target)
    ) {
        sidebar.classList.remove("open");
    }
});

// ==========================================
// GENERAL DATA HELPERS
// ==========================================

function extractRecords(data) {
    if (Array.isArray(data)) return data;

    if (data && Array.isArray(data.results)) {
        return data.results;
    }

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

function updateStatistic(elementId, value) {
    document.getElementById(elementId).textContent = value;
}

function formatDate(value) {
    if (!value) return "N/A";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "N/A";

    return new Intl.DateTimeFormat("en", {
        day: "numeric",
        month: "short",
        year: "numeric"
    }).format(date);
}

// ==========================================
// DASHBOARD STATISTICS
// ==========================================

async function loadOverviewStatistics() {
    const statisticRequests = [
        {
            endpoint: "/profiles/",
            elementId: "totalStudents",
            filter: records =>
                records.filter(record => record.role === "student").length
        },
        {
            endpoint: "/profiles/",
            elementId: "totalLecturers",
            filter: records =>
                records.filter(record => record.role === "lecturer").length
        },
        {
            endpoint: "/courses/",
            elementId: "totalCourses",
            filter: records => records.length
        },
        {
            endpoint: "/programmes/",
            elementId: "totalProgrammes",
            filter: records => records.length
        }
    ];

    const results = await Promise.allSettled(
        statisticRequests.map(request => apiRequest(request.endpoint))
    );

    let failedRequests = 0;

    results.forEach((result, index) => {
        const request = statisticRequests[index];

        if (result.status === "fulfilled") {
            const records = extractRecords(result.value);

            updateStatistic(
                request.elementId,
                request.filter(records)
            );
        } else {
            failedRequests++;

            updateStatistic(request.elementId, "—");

            console.error(
                `Could not load ${request.endpoint}:`,
                result.reason
            );
        }
    });

    if (failedRequests > 0) {
        showToast(
            "Some statistics unavailable",
            "Some academic records could not be loaded. Please check your connection and permissions.",
            "error"
        );
    }
}

// ==========================================
// STUDENT MANAGEMENT
// ==========================================

async function loadStudents() {
    try {
        const data = await apiRequest("/profiles/");

        const profiles = extractRecords(data);

        allStudents = profiles.filter(
            profile => profile.role === "student"
        );

        displayStudents(allStudents);

    } catch (error) {
        console.error("Student loading error:", error);

        studentsTableBody.innerHTML = `
            <tr>
                <td colspan="7" class="empty-state">
                    Unable to load student records. Please try again.
                </td>
            </tr>
        `;

        showToast("Student loading failed", error.message, "error");
    }
}

function displayStudents(students) {
    if (students.length === 0) {
        studentsTableBody.innerHTML = `
            <tr>
                <td colspan="7" class="empty-state">
                    No student records found.
                </td>
            </tr>
        `;

        return;
    }

    studentsTableBody.innerHTML = students.map(student => {
        const fullName =
            `${student.first_name || ""} ${student.last_name || ""}`.trim();

        const year = student.year_of_study
            ? `Year ${student.year_of_study}`
            : "Not assigned";

        const status = student.academic_status || "Unknown";

        const statusClass = [
            "active",
            "suspended",
            "graduated"
        ].includes(status.toLowerCase())
            ? status.toLowerCase()
            : "";

        return `
            <tr>
                <td>
                    <strong>${escapeHTML(fullName || student.username || "N/A")}</strong>
                </td>

                <td>${escapeHTML(student.student_id || "N/A")}</td>

                <td>${escapeHTML(student.department_name || "N/A")}</td>

                <td>${escapeHTML(student.programme_name || "N/A")}</td>

                <td>${escapeHTML(year)}</td>

                <td>
                    <span class="status-badge ${statusClass}">
                        ${escapeHTML(status)}
                    </span>
                </td>

                <td>
                    <span class="text-muted">—</span>
                </td>
            </tr>
        `;
    }).join("");
}

function filterStudents() {
    const searchTerm =
        studentSearch?.value.toLowerCase().trim() || "";

    const selectedStatus =
        studentStatusFilter?.value || "";

    const filteredStudents = allStudents.filter(student => {
        const searchableText = [
            student.first_name,
            student.last_name,
            student.username,
            student.email,
            student.student_id,
            student.department_name,
            student.programme_name
        ].join(" ").toLowerCase();

        const matchesSearch = searchableText.includes(searchTerm);

        const matchesStatus =
            !selectedStatus ||
            student.academic_status === selectedStatus;

        return matchesSearch && matchesStatus;
    });

    displayStudents(filteredStudents);
}

studentSearch?.addEventListener("input", filterStudents);
studentStatusFilter?.addEventListener("change", filterStudents);

// ==========================================
// LECTURER MANAGEMENT
// ==========================================

async function loadLecturers() {
    try {
        const data = await apiRequest("/profiles/");

        const profiles = extractRecords(data);

        allLecturers = profiles.filter(
            profile => profile.role === "lecturer"
        );

        displayLecturers(allLecturers);

    } catch (error) {
        console.error("Lecturer loading error:", error);

        lecturersTableBody.innerHTML = `
            <tr>
                <td colspan="5" class="empty-state">
                    Unable to load lecturer records. Please try again.
                </td>
            </tr>
        `;

        showToast("Lecturer loading failed", error.message, "error");
    }
}

function displayLecturers(lecturers) {
    if (lecturers.length === 0) {
        lecturersTableBody.innerHTML = `
            <tr>
                <td colspan="5" class="empty-state">
                    No lecturer records found.
                </td>
            </tr>
        `;

        return;
    }

    lecturersTableBody.innerHTML = lecturers.map(lecturer => {
        const fullName =
            `${lecturer.first_name || ""} ${lecturer.last_name || ""}`.trim();

        return `
            <tr>
                <td>
                    <strong>${escapeHTML(fullName || lecturer.username || "N/A")}</strong>
                </td>

                <td>${escapeHTML(lecturer.staff_id || "N/A")}</td>

                <td>${escapeHTML(lecturer.email || "N/A")}</td>

                <td>${escapeHTML(lecturer.department_name || "N/A")}</td>

                <td>
                    <span class="text-muted">—</span>
                </td>
            </tr>
        `;
    }).join("");
}

function filterLecturers() {
    const searchTerm =
        lecturerSearch?.value.toLowerCase().trim() || "";

    const filteredLecturers = allLecturers.filter(lecturer => {
        const searchableText = [
            lecturer.first_name,
            lecturer.last_name,
            lecturer.username,
            lecturer.email,
            lecturer.staff_id,
            lecturer.department_name
        ].join(" ").toLowerCase();

        return searchableText.includes(searchTerm);
    });

    displayLecturers(filteredLecturers);
}

lecturerSearch?.addEventListener("input", filterLecturers);

// ==========================================
// ACADEMIC RECORD LOOKUPS
// ==========================================

function getProfileByUserId(userId) {
    return allProfiles.find(
        profile => Number(profile.user) === Number(userId)
    );
}

function getStudentName(userId) {
    const profile = getProfileByUserId(userId);

    if (!profile) return `User ID: ${userId}`;

    const fullName =
        `${profile.first_name || ""} ${profile.last_name || ""}`.trim();

    return fullName || profile.username || "Unknown Student";
}

function getLecturerName(userId) {
    const profile = getProfileByUserId(userId);

    if (!profile) return `User ID: ${userId}`;

    const fullName =
        `${profile.first_name || ""} ${profile.last_name || ""}`.trim();

    return fullName || profile.username || "Unknown Lecturer";
}

function getCourseName(courseId) {
    const course = allCourses.find(
        item => Number(item.id) === Number(courseId)
    );

    return course
        ? `${course.course_code} - ${course.name}`
        : `Course ID: ${courseId}`;
}

function getAcademicYearName(yearId) {
    const academicYear = allAcademicYears.find(
        item => Number(item.id) === Number(yearId)
    );

    return academicYear
        ? academicYear.name
        : `Academic Year ID: ${yearId}`;
}

// ==========================================
// DEPARTMENTS
// ==========================================

function displayDepartments() {
    const tableBody = document.getElementById("departmentsTableBody");

    if (!allDepartments.length) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="3" class="empty-state">
                    No department records found.
                </td>
            </tr>
        `;

        return;
    }

    tableBody.innerHTML = allDepartments.map(department => `
        <tr>
            <td>
                <strong>${escapeHTML(department.name)}</strong>
            </td>

            <td>${escapeHTML(department.code)}</td>

            <td><span class="text-muted">—</span></td>
        </tr>
    `).join("");
}

// ==========================================
// PROGRAMMES
// ==========================================

function displayProgrammes() {
    const tableBody = document.getElementById("programmesTableBody");

    if (!allProgrammes.length) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="4" class="empty-state">
                    No programme records found.
                </td>
            </tr>
        `;

        return;
    }

    tableBody.innerHTML = allProgrammes.map(programme => {
        const department = allDepartments.find(
            item => Number(item.id) === Number(programme.department)
        );

        return `
            <tr>
                <td>
                    <strong>${escapeHTML(programme.name)}</strong>
                </td>

                <td>${escapeHTML(department?.name || "Unknown Department")}</td>

                <td>${escapeHTML(programme.code)}</td>

                <td><span class="text-muted">—</span></td>
            </tr>
        `;
    }).join("");
}

// ==========================================
// COURSES
// ==========================================

function displayCourses() {
    const tableBody = document.getElementById("coursesTableBody");

    if (!allCourses.length) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="5" class="empty-state">
                    No course records found.
                </td>
            </tr>
        `;

        return;
    }

    tableBody.innerHTML = allCourses.map(course => `
        <tr>
            <td>
                <strong>${escapeHTML(course.name)}</strong>
            </td>

            <td>${escapeHTML(course.course_code)}</td>

            <td>Year ${escapeHTML(course.year_of_study)}</td>

            <td>${escapeHTML(getLecturerName(course.lecturer))}</td>

            <td><span class="text-muted">—</span></td>
        </tr>
    `).join("");
}

// ==========================================
// COURSE ENROLMENTS
// ==========================================

function displayEnrolments() {
    const tableBody = document.getElementById("enrolmentsTableBody");

    if (!allEnrolments.length) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="6" class="empty-state">
                    No course enrolment records found.
                </td>
            </tr>
        `;

        return;
    }

    tableBody.innerHTML = allEnrolments.map(enrolment => {
        const status = enrolment.status || "Unknown";

        const statusClass = [
            "active",
            "completed",
            "withdrawn"
        ].includes(status.toLowerCase())
            ? status.toLowerCase()
            : "";

        return `
            <tr>
                <td>
                    <strong>${escapeHTML(getStudentName(enrolment.student))}</strong>
                </td>

                <td>${escapeHTML(getCourseName(enrolment.course))}</td>

                <td>${escapeHTML(getAcademicYearName(enrolment.academic_year))}</td>

                <td>
                    <span class="status-badge ${statusClass}">
                        ${escapeHTML(status)}
                    </span>
                </td>

                <td>${escapeHTML(formatDate(enrolment.enrolled_at))}</td>

                <td><span class="text-muted">—</span></td>
            </tr>
        `;
    }).join("");
}

// ==========================================
// ACADEMIC YEARS
// ==========================================

function displayAcademicYears() {
    const tableBody = document.getElementById("academicYearsTableBody");

    if (!allAcademicYears.length) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="4" class="empty-state">
                    No academic year records found.
                </td>
            </tr>
        `;

        return;
    }

    tableBody.innerHTML = allAcademicYears.map(year => `
        <tr>
            <td>
                <strong>${escapeHTML(year.name)}</strong>

                ${year.is_current
                    ? '<span class="status-badge active">Current</span>'
                    : ""}
            </td>

            <td>${escapeHTML(formatDate(year.start_date))}</td>

            <td>${escapeHTML(formatDate(year.end_date))}</td>

            <td><span class="text-muted">—</span></td>
        </tr>
    `).join("");
}

// ==========================================
// LOAD ALL ACADEMIC TABLES
// ==========================================

async function loadAcademicTables() {
    const requests = [
        { endpoint: "/departments/", name: "Departments" },
        { endpoint: "/programmes/", name: "Programmes" },
        { endpoint: "/courses/", name: "Courses" },
        { endpoint: "/course-enrolments/", name: "Course Enrolments" },
        { endpoint: "/academic-years/", name: "Academic Years" },
        { endpoint: "/profiles/", name: "Profiles" }
    ];

    const results = await Promise.allSettled(
        requests.map(request => apiRequest(request.endpoint))
    );

    const recordArrays = [];
    const failedTables = [];

    const tableSettings = {
        "Departments": {
            id: "departmentsTableBody",
            columns: 3
        },
        "Programmes": {
            id: "programmesTableBody",
            columns: 4
        },
        "Courses": {
            id: "coursesTableBody",
            columns: 5
        },
        "Course Enrolments": {
            id: "enrolmentsTableBody",
            columns: 6
        },
        "Academic Years": {
            id: "academicYearsTableBody",
            columns: 4
        }
    };

    results.forEach((result, index) => {
        if (result.status === "fulfilled") {
            recordArrays[index] = extractRecords(result.value);
        } else {
            recordArrays[index] = [];

            console.error(
                `Could not load ${requests[index].name}:`,
                result.reason
            );

            if (tableSettings[requests[index].name]) {
                failedTables.push(requests[index].name);
            }
        }
    });

    allDepartments = recordArrays[0];
    allProgrammes = recordArrays[1];
    allCourses = recordArrays[2];
    allEnrolments = recordArrays[3];
    allAcademicYears = recordArrays[4];
    allProfiles = recordArrays[5];

    displayDepartments();
    displayProgrammes();
    displayCourses();
    displayEnrolments();
    displayAcademicYears();

    failedTables.forEach(name => {
        const settings = tableSettings[name];

        document.getElementById(settings.id).innerHTML = `
            <tr>
                <td colspan="${settings.columns}" class="empty-state">
                    Unable to load ${escapeHTML(name.toLowerCase())}.
                    Please check your connection and permissions.
                </td>
            </tr>
        `;
    });

    if (
        results.some(result => result.status === "rejected")
    ) {
        showToast(
            "Some records could not be loaded",
            "Please check the failed requests and try again.",
            "error"
        );
    }
}

// ==========================================
// LOGOUT
// ==========================================

document.getElementById("logoutButton").addEventListener("click", async () => {
    const confirmed = window.confirm(
        "Are you sure you want to sign out of HoSumark?"
    );

    if (!confirmed) return;

    try {
        await apiRequest("/auth/logout/", {
            method: "POST"
        });

    } catch (error) {
        console.error("Logout request failed:", error);

    } finally {
        sessionStorage.removeItem("hosumark_token");
        sessionStorage.removeItem("hosumark_username");
        sessionStorage.removeItem("hosumark_role");

        window.location.replace("../index.html");
    }
});

// ==========================================
// DASHBOARD INITIALIZATION
// ==========================================

async function initializeDashboard() {
    await Promise.all([
        loadOverviewStatistics(),
        loadStudents(),
        loadLecturers(),
        loadAcademicTables()
    ]);
}

initializeDashboard();
