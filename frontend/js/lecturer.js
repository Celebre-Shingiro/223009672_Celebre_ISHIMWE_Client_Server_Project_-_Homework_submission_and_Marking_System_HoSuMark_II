
const API_BASE_URL = "http://127.0.0.1:8000/api";

const token = sessionStorage.getItem("hosumark_token");
const username = sessionStorage.getItem("hosumark_username");
const role = sessionStorage.getItem("hosumark_role");

let courses = [];
let assignments = [];
let submissions = [];
let marks = [];
let profile = null;

if (!token || role !== "lecturer") {
    window.location.href = "../index.html";
}

const headers = {
    Authorization: `Token ${token}`
};

const sections = document.querySelectorAll(".dashboard-section");
const navigationButtons = document.querySelectorAll("[data-section]");


// NOTIFICATIONS

let toastTimeout;

function showToast(title, message, type = "success") {
    const toast = document.getElementById("lecturerToast");
    if (!toast) return;

    clearTimeout(toastTimeout);

    document.getElementById("lecturerToastTitle").textContent = title;
    document.getElementById("lecturerToastMessage").textContent = message;

    toast.className = `toast show ${type}`;

    toastTimeout = setTimeout(() => {
        toast.classList.remove("show");
    }, 4500);
}

document.getElementById("closeLecturerToast")?.addEventListener("click", () => {
    document.getElementById("lecturerToast").classList.remove("show");
});


// API REQUESTS

async function apiRequest(endpoint, options = {}) {
    const response = await fetch(`${API_BASE_URL}/${endpoint}`, {
        ...options,
        headers: {
            ...headers,
            ...options.headers
        }
    });

    let data;

    try {
        data = await response.json();
    } catch {
        throw new Error("The server returned an invalid response.");
    }

    if (!response.ok) {
        throw new Error(
            data.detail ||
            data.file?.[0] ||
            data.non_field_errors?.[0] ||
            "The requested operation could not be completed."
        );
    }

    return data;
}

async function getList(endpoint) {
    const data = await apiRequest(endpoint);
    return Array.isArray(data) ? data : data.results || [];
}


// HTML SECURITY

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}


// DATE FORMATTING

function formatDate(value) {
    if (!value) return "Not available";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "Not available";

    return date.toLocaleString();
}


// NAVIGATION

function showSection(sectionName) {
    sections.forEach(section => {
        section.classList.remove("active");
    });

    const selectedSection = document.getElementById(
        `${sectionName}Section`
    );

    if (selectedSection) {
        selectedSection.classList.add("active");
    }

    navigationButtons.forEach(button => {
        button.classList.toggle(
            "active",
            button.dataset.section === sectionName
        );
    });

    const titles = {
        overview: "Overview",
        courses: "My Courses",
        assignments: "Assignments",
        submissions: "Student Submissions",
        marking: "Marking",
        profile: "My Profile"
    };

    document.getElementById("pageTitle").textContent =
        titles[sectionName] || "Lecturer Dashboard";

    document.querySelector(".sidebar")?.classList.remove("open");
}

navigationButtons.forEach(button => {
    button.addEventListener("click", () => {
        showSection(button.dataset.section);
    });
});


// LOAD DASHBOARD DATA

async function loadDashboardData() {
    try {
        const results = await Promise.all([
            getList("courses/"),
            getList("assignments/"),
            getList("submissions/"),
            getList("marks/"),
            getList("profiles/")
        ]);

        courses = results[0];
        assignments = results[1];
        submissions = results[2];
        marks = results[3];

        profile = results[4].find(
            item => String(item.user) ===
                String(sessionStorage.getItem("hosumark_user_id"))
        ) || results[4][0] || null;

        renderDashboard();
        renderCourses();
        renderAssignments();
        renderSubmissions();
        renderMarks();
        renderProfile();

    } catch (error) {
        showToast("Loading failed", error.message, "error");
    }
}


// OVERVIEW

function renderDashboard() {
    document.getElementById("totalCourses").textContent = courses.length;

    document.getElementById("totalAssignments").textContent =
        assignments.filter(item => !item.is_archived).length;

    document.getElementById("totalSubmissions").textContent =
        submissions.length;

    document.getElementById("pendingMarking").textContent =
        submissions.filter(submission =>
            !marks.some(mark =>
                String(mark.submission) === String(submission.id)
            )
        ).length;

    const lecturerName =
        profile?.user_full_name ||
        profile?.full_name ||
        username ||
        "Lecturer";

    document.getElementById("welcomeLecturerName").textContent =
        lecturerName;

    document.getElementById("headerLecturerName").textContent =
        lecturerName;

    document.getElementById("lecturerAvatar").textContent =
        lecturerName.charAt(0).toUpperCase();

    renderRecentSubmissions();
    renderUpcomingDeadlines();
}

function renderRecentSubmissions() {
    const container = document.getElementById("recentSubmissions");

    if (!submissions.length) {
        container.innerHTML = `<div class="empty-state">No submissions yet.</div>`;
        return;
    }

    container.innerHTML = [...submissions]
        .sort((a, b) =>
            new Date(b.submitted_at) - new Date(a.submitted_at)
        )
        .slice(0, 5)
        .map(item => `
            <div class="activity-item">
                <strong>${escapeHTML(item.student_name || "Student")}</strong>
                <p>${escapeHTML(item.assignment_title || "Assignment")}</p>
                <small>${formatDate(item.submitted_at)}</small>
            </div>
        `).join("");
}

function renderUpcomingDeadlines() {
    const container = document.getElementById("upcomingDeadlines");

    const upcoming = assignments
        .filter(item =>
            !item.is_archived &&
            new Date(item.deadline) > new Date()
        )
        .sort((a, b) =>
            new Date(a.deadline) - new Date(b.deadline)
        )
        .slice(0, 5);

    if (!upcoming.length) {
        container.innerHTML = `<div class="empty-state">No upcoming deadlines.</div>`;
        return;
    }

    container.innerHTML = upcoming.map(item => `
        <div class="activity-item">
            <strong>${escapeHTML(item.title)}</strong>
            <p>${escapeHTML(item.course_name || "Course")}</p>
            <small>Deadline: ${formatDate(item.deadline)}</small>
        </div>
    `).join("");
}


// COURSES

function renderCourses() {
    const container = document.getElementById("coursesContainer");

    if (!courses.length) {
        container.innerHTML = `<div class="empty-state">No assigned courses.</div>`;
        return;
    }

    container.innerHTML = courses.map(course => `
        <div class="course-card">
            <h3>${escapeHTML(course.name)}</h3>
            <p><strong>Course Code:</strong> ${escapeHTML(course.course_code)}</p>
            <p><strong>Year of Study:</strong> Year ${escapeHTML(course.year_of_study)}</p>
        </div>
    `).join("");
}


// ASSIGNMENTS

function renderAssignments() {
    const container = document.getElementById("assignmentsContainer");

    if (!assignments.length) {
        container.innerHTML = `<div class="empty-state">No assignments created yet.</div>`;
        return;
    }

    container.innerHTML = `
        <div class="table-wrapper">
            <table class="dashboard-table">
                <thead>
                    <tr>
                        <th>Title</th>
                        <th>Course</th>
                        <th>Deadline</th>
                        <th>Status</th>
                        <th>PDF</th>
                    </tr>
                </thead>
                <tbody>
                    ${assignments.map(item => `
                        <tr>
                            <td>${escapeHTML(item.title)}</td>
                            <td>${escapeHTML(
                                courses.find(course =>
                                    String(course.id) === String(item.course)
                                )?.course_code || "Course"
                            )}</td>
                            <td>${formatDate(item.deadline)}</td>
                            <td>
                                <span class="status-badge ${item.is_archived ? "status-archived" : ""}">
                                    ${item.is_archived ? "Archived" : "Active"}
                                </span>
                            </td>
                            <td>
                                ${
                                    item.pdf_file_path
                                    ? `<button class="action-button" onclick="downloadAssignment(${item.id})">Download PDF</button>`
                                    : "No PDF"
                                }
                            </td>
                        </tr>
                    `).join("")}
                </tbody>
            </table>
        </div>
    `;
}


// DOWNLOAD ASSIGNMENT

async function downloadAssignment(id) {
    try {
        const data = await apiRequest(`assignments/${id}/download-pdf/`);

        window.open(data.download_url, "_blank");

    } catch (error) {
        showToast("Download failed", error.message, "error");
    }
}


// SUBMISSIONS

function renderSubmissions() {
    const container = document.getElementById("submissionsContainer");

    if (!submissions.length) {
        container.innerHTML = `<div class="empty-state">No student submissions yet.</div>`;
        return;
    }

    container.innerHTML = `
        <div class="table-wrapper">
            <table class="dashboard-table">
                <thead>
                    <tr>
                        <th>Student</th>
                        <th>Assignment</th>
                        <th>Course</th>
                        <th>Submission Date</th>
                        <th>File</th>
                    </tr>
                </thead>
                <tbody>
                    ${submissions.map(item => `
                        <tr>
                            <td>${escapeHTML(item.student_name || "Student")}</td>
                            <td>${escapeHTML(item.assignment_title || "Assignment")}</td>
                            <td>${escapeHTML(item.course_code || item.course_name || "Course")}</td>
                            <td>${formatDate(item.submitted_at)}</td>
                            <td>
                                <button class="action-button" onclick="downloadSubmission(${item.id})">
                                    Download PDF
                                </button>
                            </td>
                        </tr>
                    `).join("")}
                </tbody>
            </table>
        </div>
    `;
}


// DOWNLOAD SUBMISSION

async function downloadSubmission(id) {
    try {
        const data = await apiRequest(`submissions/${id}/download/`);

        window.open(data.download_url, "_blank");

    } catch (error) {
        showToast("Download failed", error.message, "error");
    }
}


// MARKING

function renderMarks() {
    const container = document.getElementById("markingContainer");

    const pending = submissions.filter(submission =>
        !marks.some(mark =>
            String(mark.submission) === String(submission.id)
        )
    );

    container.innerHTML = `
        <h3>Pending Marking (${pending.length})</h3>

        ${
            pending.length
            ? `
                <div class="table-wrapper">
                    <table class="dashboard-table">
                        <thead>
                            <tr>
                                <th>Student</th>
                                <th>Assignment</th>
                                <th>Course</th>
                                <th>Submitted</th>
                                <th>Action</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${pending.map(item => `
                                <tr>
                                    <td>${escapeHTML(item.student_name || "Student")}</td>
                                    <td>${escapeHTML(item.assignment_title || "Assignment")}</td>
                                    <td>${escapeHTML(item.course_code || "Course")}</td>
                                    <td>${formatDate(item.submitted_at)}</td>
                                    <td>
                                        <button class="action-button" disabled>
                                            Marking coming next
                                        </button>
                                    </td>
                                </tr>
                            `).join("")}
                        </tbody>
                    </table>
                </div>
            `
            : `<div class="empty-state">No submissions awaiting marking.</div>`
        }

        <h3 style="margin-top:30px;">Completed Marking</h3>

        ${
            marks.length
            ? `
                <div class="table-wrapper">
                    <table class="dashboard-table">
                        <thead>
                            <tr>
                                <th>Student</th>
                                <th>Assignment</th>
                                <th>Course</th>
                                <th>Score</th>
                                <th>Feedback</th>
                                <th>Date Marked</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${marks.map(mark => `
                                <tr>
                                    <td>${escapeHTML(mark.student_name || "Student")}</td>
                                    <td>${escapeHTML(mark.assignment_title || "Assignment")}</td>
                                    <td>${escapeHTML(mark.course_code || "Course")}</td>
                                    <td>${escapeHTML(mark.score)}</td>
                                    <td>${escapeHTML(mark.feedback || "No feedback")}</td>
                                    <td>${formatDate(mark.marked_at)}</td>
                                </tr>
                            `).join("")}
                        </tbody>
                    </table>
                </div>
            `
            : `<div class="empty-state">No marks recorded yet.</div>`
        }
    `;
}


// PROFILE

function renderProfile() {
    const container = document.getElementById("profileContent");

    if (!profile) {
        container.innerHTML = `<div class="empty-state">Profile information unavailable.</div>`;
        return;
    }

    container.innerHTML = `
        <div class="profile-grid">
            <div class="profile-item">
                <span>Username</span>
                <strong>${escapeHTML(username)}</strong>
            </div>

            <div class="profile-item">
                <span>Staff ID</span>
                <strong>${escapeHTML(profile.staff_id || "Not available")}</strong>
            </div>

            <div class="profile-item">
                <span>First Name</span>
                <strong>${escapeHTML(profile.first_name || "Not available")}</strong>
            </div>

            <div class="profile-item">
                <span>Last Name</span>
                <strong>${escapeHTML(profile.last_name || "Not available")}</strong>
            </div>

            <div class="profile-item">
                <span>Role</span>
                <strong>Lecturer</strong>
            </div>
        </div>
    `;
}


// LOGOUT

document.getElementById("logoutButton").addEventListener("click", async () => {
    try {
        await apiRequest("auth/logout/", { method: "POST" });
    } catch (error) {
        console.error(error);
    }

    sessionStorage.removeItem("hosumark_token");
    sessionStorage.removeItem("hosumark_username");
    sessionStorage.removeItem("hosumark_role");
    sessionStorage.removeItem("hosumark_user_id");

    window.location.href = "../index.html";
});


// MOBILE SIDEBAR

document.getElementById("sidebarToggle")?.addEventListener("click", () => {
    document.querySelector(".sidebar")?.classList.toggle("open");
});


// INITIALIZE

document.addEventListener("DOMContentLoaded", async () => {
    showSection("overview");

    await loadDashboardData();
});
