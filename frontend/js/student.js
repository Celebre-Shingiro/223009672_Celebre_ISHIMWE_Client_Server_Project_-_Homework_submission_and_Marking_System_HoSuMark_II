/* Student dashboard */
(function () {
    "use strict";

    const H = window.HoSumark;
    if (!H.requireRole("student")) return;

    const {
        api, esc, list, formatDate, formatDateTime, dueHTML, dueInfo,
        formatScore, notify, initials
    } = H;

    const MAX_PDF_BYTES = 20 * 1024 * 1024;

    const state = {
        profile: null,
        enrolments: [],
        assignments: [],
        submissions: [],
        marks: []
    };

    const shell = H.initShell({
        titles: {
            overview: "Overview",
            assignments: "Assignments",
            submissions: "My submissions",
            marks: "My marks",
            courses: "My courses",
            profile: "My profile"
        }
    });

    const $ = id => document.getElementById(id);

    // ------------------------------------------------------------------
    // Derived data
    // ------------------------------------------------------------------
    function submissionFor(assignmentId) {
        return state.submissions.find(item => item.assignment === assignmentId);
    }

    function markFor(submissionId) {
        return state.marks.find(item => item.submission === submissionId);
    }

    function assignmentStatus(assignment) {
        const submission = submissionFor(assignment.id);

        if (submission) return submission.is_marked ? "marked" : "submitted";
        return dueInfo(assignment.deadline).state === "late" ? "missed" : "todo";
    }

    function canHandIn(assignment) {
        const status = assignmentStatus(assignment);
        const open = dueInfo(assignment.deadline).state !== "late";
        return open && (status === "todo" || status === "submitted");
    }

    function statusBadge(status) {
        const badges = {
            todo: '<span class="status-badge">Not handed in</span>',
            submitted: '<span class="status-badge active">Handed in</span>',
            marked: '<span class="status-badge completed">Marked</span>',
            missed: '<span class="status-badge withdrawn">Missed</span>'
        };
        return badges[status];
    }

    function empty(title, hint) {
        return `<div class="empty-state"><strong>${esc(title)}</strong>${esc(hint || "")}</div>`;
    }

    function fullName() {
        const profile = state.profile || {};
        return `${profile.first_name || ""} ${profile.last_name || ""}`.trim()
            || H.session.username || "Student";
    }

    // ------------------------------------------------------------------
    // Loading
    // ------------------------------------------------------------------
    async function load() {
        try {
            const [profiles, enrolments, assignments, submissions, marks] =
                await Promise.all([
                    api("/profiles/"),
                    api("/course-enrolments/"),
                    api("/assignments/"),
                    api("/submissions/"),
                    api("/marks/")
                ]);

            state.profile = list(profiles)[0] || null;
            state.enrolments = list(enrolments);
            state.assignments = list(assignments);
            state.submissions = list(submissions);
            state.marks = list(marks);

            if (!state.profile) {
                throw new Error("Your student profile could not be found.");
            }

            render();
        } catch (error) {
            notify("Could not load your dashboard", error.message, "error");
        }
    }

    function render() {
        renderIdentity();
        renderOverview();
        renderAssignments();
        renderSubmissionForm();
        renderSubmissions();
        renderMarks();
        renderCourses();
        renderProfile();
    }

    // ------------------------------------------------------------------
    // Overview
    // ------------------------------------------------------------------
    function renderIdentity() {
        const name = fullName();

        $("headerStudentName").textContent = name;
        $("headerStudentId").textContent = state.profile.student_id || "Student";
        $("studentAvatar").textContent = initials(name);
        $("welcomeStudentName").textContent =
            `Hello, ${state.profile.first_name || name}`;
    }

    function renderOverview() {
        const todo = state.assignments
            .filter(item => assignmentStatus(item) === "todo")
            .sort((a, b) => new Date(a.deadline) - new Date(b.deadline));

        $("totalCourses").textContent = state.enrolments.length;
        $("totalTodo").textContent = todo.length;
        $("totalSubmissions").textContent = state.submissions.length;
        $("totalMarks").textContent = state.marks.length;

        const next = todo[0];

        $("welcomeSummary").textContent = next
            ? `Next up: ${next.title} (${next.course_code}). ${dueInfo(next.deadline).label}.`
            : "Nothing is waiting for you. You are all caught up.";

        $("comingUp").innerHTML = todo.length
            ? todo.slice(0, 4).map(item => `
                <div class="activity-item">
                    <strong>${esc(item.title)}</strong>
                    <small>${esc(item.course_code)} &middot; ${dueHTML(item.deadline)}</small>
                </div>
            `).join("")
            : empty("All caught up", "New assignments will show here.");

        const latest = [...state.marks]
            .sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at))
            .slice(0, 3);

        $("latestMarks").innerHTML = latest.length
            ? latest.map(mark => `
                <div class="returned-paper">
                    <div>
                        <strong>${esc(mark.assignment_title)}</strong>
                        <div class="paper-meta">${esc(mark.course_code)}</div>
                    </div>
                    ${scoreMark(mark, true)}
                </div>
            `).join("")
            : empty("No marks yet", "Your lecturer's marks will appear here.");
    }

    // ------------------------------------------------------------------
    // Assignments
    // ------------------------------------------------------------------
    function renderAssignments() {
        const container = $("assignmentsContainer");

        if (!state.assignments.length) {
            container.innerHTML = empty(
                "No assignments yet",
                "When a lecturer sets homework for your courses, it appears here."
            );
            return;
        }

        const rows = state.assignments.map(item => {
            const description = item.description.length > 150
                ? `${item.description.slice(0, 150)}...`
                : item.description;

            return `
                <tr>
                    <td>
                        <strong>${esc(item.title)}</strong>
                        <small>${esc(item.course_code)} &middot; ${esc(item.course_name)}</small>
                        <small>${esc(description)}</small>
                        <small>Out of ${esc(formatScore(item.max_score))} marks</small>
                    </td>
                    <td>
                        ${dueHTML(item.deadline)}
                        <small>${esc(formatDateTime(item.deadline))}</small>
                    </td>
                    <td>${statusBadge(assignmentStatus(item))}</td>
                    <td>
                        <div class="row-actions">
                            ${item.has_pdf ? `
                                <button class="action-button" data-action="brief"
                                        data-id="${item.id}">Open instructions</button>` : ""}
                            ${canHandIn(item) ? `
                                <button class="action-button" data-action="hand-in"
                                        data-id="${item.id}">
                                    ${submissionFor(item.id) ? "Replace my PDF" : "Hand in"}
                                </button>` : ""}
                        </div>
                    </td>
                </tr>
            `;
        }).join("");

        container.innerHTML = `
            <div class="table-container">
                <table>
                    <thead>
                        <tr>
                            <th>Assignment</th>
                            <th>Deadline</th>
                            <th>Status</th>
                            <th>Actions</th>
                        </tr>
                    </thead>
                    <tbody>${rows}</tbody>
                </table>
            </div>
        `;
    }

    $("assignmentsContainer").addEventListener("click", async event => {
        const button = event.target.closest("[data-action]");
        if (!button) return;

        const id = Number(button.dataset.id);

        if (button.dataset.action === "brief") {
            await openPdf(`/assignments/${id}/download-pdf/`, button);
        }

        if (button.dataset.action === "hand-in") {
            $("submissionAssignment").value = String(id);
            shell.show("submissions");
            $("submissionFile").focus();
        }
    });

    async function openPdf(endpoint, button) {
        button.disabled = true;

        try {
            await H.openPdf(endpoint);
        } catch (error) {
            notify("Could not open the file", error.message, "error");
        } finally {
            button.disabled = false;
        }
    }

    // ------------------------------------------------------------------
    // Hand in
    // ------------------------------------------------------------------
    function renderSubmissionForm() {
        const select = $("submissionAssignment");
        const previous = select.value;
        const open = state.assignments.filter(canHandIn);

        select.innerHTML = '<option value="">Choose an assignment</option>' +
            open.map(item => `
                <option value="${item.id}">
                    ${esc(item.course_code)}: ${esc(item.title)}
                    ${submissionFor(item.id) ? " (replaces your PDF)" : ""}
                </option>
            `).join("");

        if (previous && open.some(item => String(item.id) === previous)) {
            select.value = previous;
        }

        $("submissionButton").disabled = open.length === 0;
    }

    $("submissionForm").addEventListener("submit", async event => {
        event.preventDefault();

        const assignmentId = $("submissionAssignment").value;
        const file = $("submissionFile").files[0];
        const button = $("submissionButton");

        if (!assignmentId || !file) {
            notify("Missing details", "Choose an assignment and a PDF.", "error");
            return;
        }

        if (!/\.pdf$/i.test(file.name)) {
            notify("PDF only", "Please choose a file that ends in .pdf.", "error");
            return;
        }

        if (file.size > MAX_PDF_BYTES) {
            notify("File too large", "The PDF must be 20 MB or smaller.", "error");
            return;
        }

        const body = new FormData();
        body.append("assignment", assignmentId);
        body.append("file", file);

        button.disabled = true;
        button.textContent = "Uploading...";

        try {
            const data = await api("/submissions/", { method: "POST", body });

            notify("Handed in", data.message || "Your PDF was uploaded.");
            $("submissionForm").reset();
            await load();
        } catch (error) {
            notify("Could not hand in", error.message, "error");
        } finally {
            button.textContent = "Hand in";
            renderSubmissionForm();
        }
    });

    // ------------------------------------------------------------------
    // Submission history
    // ------------------------------------------------------------------
    function canRemove(submission) {
        const assignment = state.assignments.find(item => item.id === submission.assignment);

        // Archived assignments are not listed, so they are locked.
        return Boolean(assignment) &&
            !submission.is_marked &&
            dueInfo(submission.assignment_deadline).state !== "late";
    }

    function renderSubmissions() {
        const container = $("submissionHistory");

        if (!state.submissions.length) {
            container.innerHTML = empty(
                "Nothing handed in yet",
                "Use the form above to upload your first PDF."
            );
            return;
        }

        const rows = state.submissions.map(item => `
            <tr>
                <td>
                    <strong>${esc(item.assignment_title)}</strong>
                    <small>${esc(item.course_code)}</small>
                </td>
                <td>${esc(item.original_file_name || "PDF")}</td>
                <td>${esc(formatDateTime(item.submitted_at))}</td>
                <td>${item.is_marked
                    ? '<span class="status-badge completed">Marked</span>'
                    : '<span class="status-badge active">Waiting for marking</span>'}
                </td>
                <td>
                    <div class="row-actions">
                        <button class="action-button" data-action="mine"
                                data-id="${item.id}">Open my PDF</button>
                        ${canRemove(item) ? `
                            <button class="action-button danger" data-action="remove"
                                    data-id="${item.id}">Remove</button>` : ""}
                    </div>
                </td>
            </tr>
        `).join("");

        container.innerHTML = `
            <div class="table-container">
                <table>
                    <thead>
                        <tr>
                            <th>Assignment</th>
                            <th>File</th>
                            <th>Handed in</th>
                            <th>Status</th>
                            <th>Actions</th>
                        </tr>
                    </thead>
                    <tbody>${rows}</tbody>
                </table>
            </div>
        `;
    }

    $("submissionHistory").addEventListener("click", async event => {
        const button = event.target.closest("[data-action]");
        if (!button) return;

        const id = Number(button.dataset.id);

        if (button.dataset.action === "mine") {
            await openPdf(`/submissions/${id}/download/`, button);
        }

        if (button.dataset.action === "remove") {
            const submission = state.submissions.find(item => item.id === id);

            const sure = await H.confirm({
                title: "Remove this submission?",
                message: `Your PDF for "${submission.assignment_title}" will be deleted. ` +
                         "You can hand in again until the deadline.",
                confirmLabel: "Remove it",
                danger: true
            });

            if (!sure) return;

            try {
                await api(`/submissions/${id}/`, { method: "DELETE" });
                notify("Removed", "Your submission was deleted.");
                await load();
            } catch (error) {
                notify("Could not remove it", error.message, "error");
            }
        }
    });

    // ------------------------------------------------------------------
    // Marks: returned papers
    // ------------------------------------------------------------------
    function scoreMark(mark, small = false) {
        return `
            <div class="score-mark${small ? " small" : ""}"
                 role="img"
                 aria-label="Score ${esc(formatScore(mark.score))} out of ${esc(formatScore(mark.max_score))}">
                <span class="score-value">${esc(formatScore(mark.score))}</span>
                <span class="score-out">out of ${esc(formatScore(mark.max_score))}</span>
            </div>
        `;
    }

    function renderMarks() {
        const container = $("marksContainer");

        if (!state.marks.length) {
            container.innerHTML = empty(
                "No marks yet",
                "When a lecturer marks your work, it comes back here."
            );
            return;
        }

        container.innerHTML = [...state.marks]
            .sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at))
            .map(mark => `
                <article class="returned-paper">
                    <div>
                        <h3>${esc(mark.assignment_title)}</h3>
                        <div class="paper-meta">
                            ${esc(mark.course_code)} &middot; ${esc(mark.course_name)}
                            &middot; marked ${esc(formatDate(mark.updated_at))}
                        </div>
                        ${mark.feedback
                            ? `<p class="margin-note">${esc(mark.feedback)}</p>`
                            : '<p class="margin-note none">No written feedback.</p>'}
                    </div>
                    ${scoreMark(mark)}
                </article>
            `).join("");
    }

    // ------------------------------------------------------------------
    // Courses and profile
    // ------------------------------------------------------------------
    function renderCourses() {
        const container = $("coursesContainer");

        if (!state.enrolments.length) {
            container.innerHTML = empty(
                "Not enrolled yet",
                "The administrator enrols you in your courses."
            );
            return;
        }

        container.innerHTML = state.enrolments.map(item => `
            <article class="course-card">
                <h3>${esc(item.course_name)}</h3>
                <p><strong>${esc(item.course_code)}</strong></p>
                <p>Lecturer: ${esc(item.lecturer_name || "Not assigned")}</p>
                <p>${esc(item.academic_year_name || "")}</p>
                <p><span class="status-badge ${esc(item.status)}">${esc(item.status)}</span></p>
            </article>
        `).join("");
    }

    function renderProfile() {
        const profile = state.profile;

        const rows = [
            ["Student ID", profile.student_id],
            ["Name", fullName()],
            ["Username", profile.username],
            ["Email", profile.email],
            ["Department", profile.department_name],
            ["Programme", profile.programme_name],
            ["Year of study", profile.year_of_study ? `Year ${profile.year_of_study}` : ""],
            ["Account status", profile.academic_status]
        ];

        $("profileContent").innerHTML = rows.map(([label, value]) => `
            <div class="profile-item">
                <span>${esc(label)}</span>
                <strong>${esc(value || "Not set")}</strong>
            </div>
        `).join("");
    }

    H.bindPasswordForm($("passwordForm"));
    load();
})();
