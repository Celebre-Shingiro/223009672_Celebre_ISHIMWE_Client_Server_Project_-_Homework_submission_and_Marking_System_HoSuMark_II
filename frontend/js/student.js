
const API_BASE_URL = "http://127.0.0.1:8000/api";

// =============================================
// AUTHENTICATION
// =============================================

const token = sessionStorage.getItem("hosumark_token");
const username = sessionStorage.getItem("hosumark_username");
const role = sessionStorage.getItem("hosumark_role");

if (!token || role !== "student") {
    window.location.href = "../index.html";
}

const headers = {
    "Authorization": `Token ${token}`
};


// =============================================
// APPLICATION DATA
// =============================================

let studentProfile = null;
let enrolments = [];
let assignments = [];
let submissions = [];
let marks = [];


// =============================================
// DOM ELEMENTS
// =============================================

const pageTitle = document.getElementById("pageTitle");

const navigationButtons = document.querySelectorAll(".nav-item");
const dashboardSections = document.querySelectorAll(".dashboard-section");

const logoutButton = document.getElementById("logoutButton");

const studentToast = document.getElementById("studentToast");
const studentToastTitle = document.getElementById("studentToastTitle");
const studentToastMessage = document.getElementById("studentToastMessage");
const closeStudentToast = document.getElementById("closeStudentToast");

let toastTimeout;


// =============================================
// NOTIFICATIONS
// =============================================

function showNotification(title, message, type = "success") {
    clearTimeout(toastTimeout);

    studentToastTitle.textContent = title;
    studentToastMessage.textContent = message;

    studentToast.className = `student-toast show ${type}`;

    toastTimeout = setTimeout(() => {
        studentToast.classList.remove("show");
    }, 4500);
}

closeStudentToast.addEventListener("click", () => {
    studentToast.classList.remove("show");
});


// =============================================
// API REQUEST HELPER
// =============================================

async function apiRequest(endpoint, options = {}) {
    const requestHeaders = {
        ...headers,
        ...(options.headers || {})
    };

    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
        ...options,
        headers: requestHeaders
    });

    const contentType = response.headers.get("content-type") || "";

    let data = null;

    if (contentType.includes("application/json")) {
        data = await response.json();
    } else {
        const responseText = await response.text();

        if (!response.ok) {
            throw new Error(
                responseText || `Request failed (${response.status}).`
            );
        }

        throw new Error("The server returned an unexpected response.");
    }

    if (response.status === 401) {
        sessionStorage.clear();
        window.location.href = "../index.html";
        throw new Error("Your session has expired. Please sign in again.");
    }

    if (!response.ok) {
        const message =
            data.detail ||
            data.error ||
            Object.values(data)
                .flat()
                .filter(value => typeof value === "string")
                .join(" ") ||
            "The requested operation could not be completed.";

        throw new Error(message);
    }

    return data;
}


// =============================================
// HANDLE API LIST RESPONSES
// =============================================

function getList(data) {
    if (Array.isArray(data)) {
        return data;
    }

    if (data && Array.isArray(data.results)) {
        return data.results;
    }

    return [];
}


// =============================================
// DATE FORMATTING
// =============================================

function formatDate(dateValue) {
    if (!dateValue) return "Not available";

    const date = new Date(dateValue);

    if (Number.isNaN(date.getTime())) {
        return "Not available";
    }

    return date.toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric"
    });
}

function isDeadlinePassed(deadline) {
    return new Date() > new Date(deadline);
}


// =============================================
// TEXT SAFETY
// =============================================

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => {
        const replacements = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        };

        return replacements[character];
    });
}

function getFullName(profile) {
    if (!profile) return username || "Student";

    const firstName = profile.first_name || "";
    const lastName = profile.last_name || "";

    return `${firstName} ${lastName}`.trim() || username || "Student";
}


// =============================================
// NAVIGATION
// =============================================

function showSection(sectionName) {
    dashboardSections.forEach(section => {
        section.classList.remove("active");
    });

    navigationButtons.forEach(button => {
        button.classList.remove("active");
    });

    const selectedSection = document.getElementById(
        `${sectionName}Section`
    );

    const selectedButton = document.querySelector(
        `.nav-item[data-section="${sectionName}"]`
    );

    if (!selectedSection) return;

    selectedSection.classList.add("active");

    if (selectedButton) {
        selectedButton.classList.add("active");
    }

    const titles = {
        overview: "Overview",
        profile: "My Profile",
        courses: "My Courses",
        assignments: "Assignments",
        submissions: "My Submissions",
        marks: "My Marks"
    };

    pageTitle.textContent = titles[sectionName] || "Student Portal";
}

navigationButtons.forEach(button => {
    button.addEventListener("click", () => {
        showSection(button.dataset.section);
    });
});

document.querySelectorAll("[data-go]").forEach(button => {
    button.addEventListener("click", () => {
        showSection(button.dataset.go);
    });
});


// =============================================
// LOAD STUDENT DATA
// =============================================

async function loadStudentData() {
    try {
        const [
            profileData,
            enrolmentData,
            assignmentData,
            submissionData,
            markData
        ] = await Promise.all([
            apiRequest("/profiles/"),
            apiRequest("/course-enrolments/"),
            apiRequest("/assignments/"),
            apiRequest("/submissions/"),
            apiRequest("/marks/")
        ]);

        const profiles = getList(profileData);

        if (profiles.length === 0) {
            throw new Error("Your student profile could not be found.");
        }

        studentProfile = profiles[0];

        enrolments = getList(enrolmentData);
        assignments = getList(assignmentData);
        submissions = getList(submissionData);
        marks = getList(markData);

        renderDashboard();

    } catch (error) {
        console.error("Student dashboard error:", error);

        showNotification(
            "Dashboard loading failed",
            error.message,
            "error"
        );
    }
}


// =============================================
// RENDER COMPLETE DASHBOARD
// =============================================

function renderDashboard() {
    renderStudentIdentity();
    renderStatistics();
    renderProfile();
    renderCourses();
    renderAssignments();
    renderSubmissionForm();
    renderSubmissions();
    renderMarks();
    renderRecentAssignments();
    renderRecentActivity();
}


// =============================================
// STUDENT IDENTITY
// =============================================

function renderStudentIdentity() {
    const fullName = getFullName(studentProfile);

    document.getElementById("headerStudentName").textContent = fullName;

    document.getElementById("welcomeStudentName").textContent =
        `Welcome back, ${fullName}!`;

    document.getElementById("studentAvatar").textContent =
        fullName.charAt(0).toUpperCase();

}


// =============================================
// STATISTICS
// =============================================

function renderStatistics() {
    document.getElementById("totalCourses").textContent =
        enrolments.filter(item => item.status === "active").length;

    document.getElementById("totalAssignments").textContent =
        assignments.length;

    document.getElementById("totalSubmissions").textContent =
        submissions.length;

    document.getElementById("totalMarks").textContent =
        marks.length;
}


// =============================================
// STUDENT PROFILE
// =============================================

function renderProfile() {
    const profileContent = document.getElementById("profileContent");

    const fields = [
        ["Student ID", studentProfile.student_id],
        ["First Name", studentProfile.first_name],
        ["Last Name", studentProfile.last_name],
        ["Username", studentProfile.username],
        ["Email Address", studentProfile.email],
        ["Department", studentProfile.department_name],
        ["Programme", studentProfile.programme_name],
        ["Year of Study", studentProfile.year_of_study
            ? `Year ${studentProfile.year_of_study}`
            : "Not assigned"],
        ["Academic Status", studentProfile.academic_status]
    ];

    profileContent.innerHTML = `
        <table class="student-table">
            <tbody>
                ${fields.map(([label, value]) => `
                    <tr>
                        <th>${escapeHTML(label)}</th>
                        <td>${escapeHTML(value || "Not available")}</td>
                    </tr>
                `).join("")}
            </tbody>
        </table>
    `;
}


// =============================================
// COURSES
// =============================================


function renderCourses() {
    const container = document.getElementById("coursesContainer");

    const activeEnrolments = enrolments.filter(
        item => item.status === "active"
    );

    if (activeEnrolments.length === 0) {
        container.innerHTML = `
            <div class="empty-state">
                You are not currently enrolled in any courses.
            </div>
        `;
        return;
    }

    container.innerHTML = activeEnrolments.map(item => `
        <div class="course-card">
            <h3>${escapeHTML(item.course_name || "Course")}</h3>

            <p>
                <strong>Course Code:</strong>
                ${escapeHTML(item.course_code || "Not available")}
            </p>

            <p>
                <strong>Year of Study:</strong>
                ${escapeHTML(item.course_year_of_study || "Not available")}
            </p>

            <p>
                <strong>Lecturer:</strong>
                ${escapeHTML(item.lecturer_name || "Not available")}
            </p>

            <p>
                <strong>Academic Year:</strong>
                ${escapeHTML(item.academic_year_name || item.academic_year)}
            </p>

            <p>
                <strong>Enrolment Status:</strong>
                <span class="status-badge">Active</span>
            </p>
        </div>
    `).join("");
}



// =============================================
// ASSIGNMENTS
// =============================================

function getAssignmentSubmission(assignmentId) {
    return submissions.find(
        item => Number(item.assignment) === Number(assignmentId)
    );
}

function renderAssignments() {
    const container = document.getElementById("assignmentsContainer");

    if (assignments.length === 0) {
        container.innerHTML = `
            <div class="empty-state">
                No assignments are currently available.
            </div>
        `;
        return;
    }

    container.innerHTML = `
        <div class="dashboard-panel">
            <table class="student-table">
                <thead>
                    <tr>
                        <th>Assignment</th>
                        <th>Course ID</th>
                        <th>Deadline</th>
                        <th>Submission</th>
                        <th>Document</th>
                    </tr>
                </thead>

                <tbody>
                    ${assignments.map(assignment => {
                        const submission = getAssignmentSubmission(
                            assignment.id
                        );

                        const submitted = Boolean(submission);

                        return `
                            <tr>
                                <td>
                                    <strong>${escapeHTML(assignment.title)}</strong>
                                    <br>
                                    <small>${escapeHTML(assignment.description)}</small>
                                </td>

                                <td>${escapeHTML(assignment.course)}</td>

                                <td>${formatDate(assignment.deadline)}</td>

                                <td>
                                    ${submitted
                                        ? '<span class="status-badge">Submitted</span>'
                                        : '<span>Not submitted</span>'
                                    }
                                </td>

                                <td>
                                    ${assignment.pdf_file_path
                                        ? `<button type="button"
                                            class="text-button download-assignment"
                                            data-id="${assignment.id}">
                                            Download PDF
                                           </button>`
                                        : "No document"
                                    }
                                </td>
                            </tr>
                        `;
                    }).join("")}
                </tbody>
            </table>
        </div>
    `;

    document.querySelectorAll(".download-assignment").forEach(button => {
        button.addEventListener("click", () => {
            downloadAssignment(button.dataset.id);
        });
    });
}


// =============================================
// ASSIGNMENT PDF DOWNLOAD
// =============================================

async function downloadAssignment(assignmentId) {
    try {
        const data = await apiRequest(
            `/assignments/${assignmentId}/download-pdf/`
        );

        const downloadUrl =
            data.download_url ||
            data.signed_url ||
            data.url;

        if (!downloadUrl) {
            throw new Error("The download link was not returned by the server.");
        }

        window.open(downloadUrl, "_blank", "noopener");

    } catch (error) {
        showNotification(
            "Download failed",
            error.message,
            "error"
        );
    }
}


// =============================================
// SUBMISSION FORM
// =============================================

function renderSubmissionForm() {
    const select = document.getElementById("submissionAssignment");

    select.innerHTML = `
        <option value="">Select an assignment</option>
    `;

    assignments.forEach(assignment => {
        const existingSubmission = getAssignmentSubmission(assignment.id);

        const deadlinePassed = isDeadlinePassed(assignment.deadline);

        const option = document.createElement("option");

        option.value = assignment.id;

        option.textContent =
            `${assignment.title} - Course ${assignment.course}`;

        if (deadlinePassed) {
            option.disabled = true;
            option.textContent += " (Deadline passed)";
        }

        if (existingSubmission && marks.some(
            mark => Number(mark.submission) === Number(existingSubmission.id)
        )) {
            option.disabled = true;
            option.textContent += " (Already marked)";
        }

        select.appendChild(option);
    });
}


// =============================================
// UPLOAD OR REPLACE SUBMISSION
// =============================================

const submissionForm = document.getElementById("submissionForm");

submissionForm.addEventListener("submit", async event => {
    event.preventDefault();

    const assignmentId = document.getElementById(
        "submissionAssignment"
    ).value;

    const fileInput = document.getElementById("submissionFile");
    const file = fileInput.files[0];

    const button = document.getElementById("submissionButton");

    if (!assignmentId || !file) {
        showNotification(
            "Missing information",
            "Please select an assignment and a PDF file.",
            "error"
        );
        return;
    }

    if (!file.name.toLowerCase().endsWith(".pdf")) {
        showNotification(
            "Invalid file",
            "Only PDF files are allowed.",
            "error"
        );
        return;
    }

    if (file.size > 20 * 1024 * 1024) {
        showNotification(
            "File too large",
            "Your PDF file must not exceed 20 MB.",
            "error"
        );
        return;
    }

    const assignment = assignments.find(
        item => Number(item.id) === Number(assignmentId)
    );

    if (!assignment || isDeadlinePassed(assignment.deadline)) {
        showNotification(
            "Deadline passed",
            "This assignment can no longer accept submissions.",
            "error"
        );
        return;
    }

    const existingSubmission = getAssignmentSubmission(assignmentId);

    if (existingSubmission) {
        const alreadyMarked = marks.some(
            mark => Number(mark.submission) === Number(existingSubmission.id)
        );

        if (alreadyMarked) {
            showNotification(
                "Submission already marked",
                "You cannot replace a submission that has already been marked.",
                "warning"
            );
            return;
        }

        const confirmed = window.confirm(
            "You have already submitted this assignment. Do you want to replace your existing submission?"
        );

        if (!confirmed) return;
    }

    const formData = new FormData();

    formData.append("assignment", assignmentId);
    formData.append("file", file);

    button.disabled = true;
    button.textContent = "Uploading...";

    try {
        await apiRequest("/submissions/", {
            method: "POST",
            body: formData
        });

        fileInput.value = "";

        await loadStudentData();

        showNotification(
            "Submission successful",
            "Your assignment has been uploaded successfully.",
            "success"
        );

    } catch (error) {
        showNotification(
            "Submission failed",
            error.message,
            "error"
        );
    } finally {
        button.disabled = false;
        button.textContent = "Submit Assignment";
    }
});


// =============================================
// SUBMISSION HISTORY
// =============================================

function renderSubmissions() {
    const container = document.getElementById("submissionHistory");

    if (submissions.length === 0) {
        container.innerHTML = `
            <div class="empty-state">
                You have not submitted any assignments yet.
            </div>
        `;
        return;
    }

    container.innerHTML = `
        <table class="student-table">
            <thead>
                <tr>
                    <th>Assignment ID</th>
                    <th>File Name</th>
                    <th>Submitted On</th>
                    <th>Status</th>
                    <th>Action</th>
                </tr>
            </thead>

            <tbody>
                ${submissions.map(submission => {
                    const assignment = assignments.find(
                        item => Number(item.id) === Number(submission.assignment)
                    );

                    const marked = marks.some(
                        mark => Number(mark.submission) === Number(submission.id)
                    );

                    const deadlinePassed = !assignment ||
                        isDeadlinePassed(assignment.deadline);

                    const canDelete = !marked && !deadlinePassed;

                    return `
                        <tr>
                            <td>${escapeHTML(submission.assignment)}</td>

                            <td>${escapeHTML(
                                submission.original_file_name || "PDF submission"
                            )}</td>

                            <td>${formatDate(submission.submitted_at)}</td>

                            <td>
                                ${marked
                                    ? '<span class="status-badge">Marked</span>'
                                    : '<span>Awaiting marking</span>'
                                }
                            </td>

                            <td>
                                ${canDelete
                                    ? `<button
                                        type="button"
                                        class="text-button delete-submission"
                                        data-id="${submission.id}">
                                        Delete
                                       </button>`
                                    : "Not available"
                                }
                            </td>
                        </tr>
                    `;
                }).join("")}
            </tbody>
        </table>
    `;

    document.querySelectorAll(".delete-submission").forEach(button => {
        button.addEventListener("click", () => {
            deleteSubmission(button.dataset.id);
        });
    });
}


// =============================================
// DELETE SUBMISSION
// =============================================

async function deleteSubmission(submissionId) {
    const confirmed = window.confirm(
        "Are you sure you want to delete this submission?"
    );

    if (!confirmed) return;

    try {
        await apiRequest(`/submissions/${submissionId}/`, {
            method: "DELETE"
        });

        await loadStudentData();

        showNotification(
            "Submission deleted",
            "Your submission has been deleted successfully.",
            "success"
        );

    } catch (error) {
        showNotification(
            "Deletion failed",
            error.message,
            "error"
        );
    }
}


// =============================================
// MARKS AND FEEDBACK
// =============================================

function renderMarks() {
    const container = document.getElementById("marksContainer");

    if (marks.length === 0) {
        container.innerHTML = `
            <div class="empty-state">
                No marks have been released yet.
            </div>
        `;
        return;
    }

    container.innerHTML = `
        <div class="dashboard-panel">
            <table class="student-table">
                <thead>
                    <tr>
                        <th>Submission ID</th>
                        <th>Score</th>
                        <th>Feedback</th>
                        <th>Marked On</th>
                    </tr>
                </thead>

                <tbody>
                    ${marks.map(mark => `
                        <tr>
                            <td>${escapeHTML(mark.submission)}</td>

                            <td>
                                <strong>${escapeHTML(mark.score)}</strong>
                            </td>

                            <td>${escapeHTML(mark.feedback || "No feedback provided")}</td>

                            <td>${formatDate(mark.marked_at)}</td>
                        </tr>
                    `).join("")}
                </tbody>
            </table>
        </div>
    `;
}


// =============================================
// RECENT ASSIGNMENTS
// =============================================

function renderRecentAssignments() {
    const container = document.getElementById("recentAssignments");

    const recent = [...assignments]
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
        .slice(0, 5);

    if (recent.length === 0) {
        container.textContent = "No recent assignments available.";
        return;
    }

    container.innerHTML = `
        <table class="student-table">
            <thead>
                <tr>
                    <th>Assignment</th>
                    <th>Deadline</th>
                    <th>Status</th>
                </tr>
            </thead>

            <tbody>
                ${recent.map(assignment => `
                    <tr>
                        <td>${escapeHTML(assignment.title)}</td>
                        <td>${formatDate(assignment.deadline)}</td>
                        <td>
                            ${getAssignmentSubmission(assignment.id)
                                ? '<span class="status-badge">Submitted</span>'
                                : 'Pending'
                            }
                        </td>
                    </tr>
                `).join("")}
            </tbody>
        </table>
    `;
}


// =============================================
// RECENT ACTIVITY
// =============================================

function renderRecentActivity() {
    const container = document.getElementById("recentActivity");

    const activities = [
        ...submissions.map(item => ({
            date: item.submitted_at,
            message: `Submitted assignment ${item.assignment}`
        })),

        ...marks.map(item => ({
            date: item.marked_at,
            message: `Received a mark for submission ${item.submission}`
        }))
    ].sort((a, b) => new Date(b.date) - new Date(a.date));

    const recent = activities.slice(0, 5);

    if (recent.length === 0) {
        container.textContent = "No recent activity.";
        return;
    }

    container.innerHTML = recent.map(activity => `
        <div style="padding: 12px 0; border-bottom: 1px solid #edf0f5;">
            <strong>${escapeHTML(activity.message)}</strong>
            <p style="margin: 5px 0 0; color: #8793a3; font-size: 12px;">
                ${formatDate(activity.date)}
            </p>
        </div>
    `).join("");
}


// =============================================
// LOGOUT
// =============================================

logoutButton.addEventListener("click", async () => {
    const confirmed = window.confirm(
        "Are you sure you want to sign out?"
    );

    if (!confirmed) return;

    try {
        await apiRequest("/auth/logout/", {
            method: "POST"
        });
    } catch (error) {
        console.warn("Logout request could not be completed:", error.message);
    } finally {
        sessionStorage.clear();
        window.location.href = "../index.html";
    }
});


// =============================================
// INITIALIZE DASHBOARD
// =============================================

loadStudentData();
