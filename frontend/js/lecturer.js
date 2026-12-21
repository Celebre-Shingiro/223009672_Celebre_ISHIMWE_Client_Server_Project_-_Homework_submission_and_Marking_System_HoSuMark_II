/* Lecturer dashboard: set assignments, mark submissions */
(function () {
    "use strict";

    const H = window.HoSumark;
    if (!H.requireRole("lecturer")) return;

    const {
        api, esc, list, formatDateTime, formatDate, dueHTML, dueInfo,
        formatScore, notify, initials, toLocalInput, fromLocalInput
    } = H;

    const MAX_PDF_BYTES = 20 * 1024 * 1024;

    const state = {
        profile: null,
        courses: [],
        assignments: [],
        submissions: [],
        marks: [],
        editingAssignment: null,
        markingSubmission: null
    };

    const shell = H.initShell({
        titles: {
            overview: "Overview",
            courses: "My courses",
            assignments: "Assignments",
            submissions: "Marking",
            profile: "My profile"
        }
    });

    const $ = id => document.getElementById(id);

    function empty(title, hint) {
        return `<div class="empty-state"><strong>${esc(title)}</strong>${esc(hint || "")}</div>`;
    }

    function fullName() {
        const profile = state.profile || {};
        return `${profile.first_name || ""} ${profile.last_name || ""}`.trim()
            || H.session.username || "Lecturer";
    }

    const assignmentById = id => state.assignments.find(item => item.id === id);
    const markFor = submissionId =>
        state.marks.find(item => item.submission === submissionId);

    function assignmentState(assignment) {
        if (assignment.is_archived) return "archived";
        return dueInfo(assignment.deadline).state === "late" ? "closed" : "open";
    }

    // ------------------------------------------------------------------
    // Dialog helpers
    // ------------------------------------------------------------------
    let openDialog = null;
    let returnFocus = null;

    function openModal(element, focusId) {
        returnFocus = document.activeElement;
        openDialog = element;
        element.classList.remove("hidden");
        if (focusId) $(focusId).focus();
    }

    function closeModal() {
        if (!openDialog) return;
        openDialog.classList.add("hidden");
        openDialog = null;
        if (returnFocus && returnFocus.focus) returnFocus.focus();
    }

    document.querySelectorAll(".modal-overlay").forEach(overlay => {
        overlay.addEventListener("click", event => {
            if (event.target === overlay || event.target.closest("[data-close]")) {
                closeModal();
            }
        });
    });

    document.addEventListener("keydown", event => {
        if (event.key === "Escape" && openDialog) closeModal();
    });

    // ------------------------------------------------------------------
    // Loading
    // ------------------------------------------------------------------
    async function load() {
        try {
            const [profiles, courses, assignments, submissions, marks] =
                await Promise.all([
                    api("/profiles/"),
                    api("/courses/"),
                    api("/assignments/"),
                    api("/submissions/"),
                    api("/marks/")
                ]);

            state.profile = list(profiles)[0] || null;
            state.courses = list(courses);
            state.assignments = list(assignments);
            state.submissions = list(submissions);
            state.marks = list(marks);

            render();
        } catch (error) {
            notify("Could not load your dashboard", error.message, "error");
        }
    }

    function render() {
        renderIdentity();
        renderOverview();
        renderCourses();
        renderAssignments();
        renderFilters();
        renderSubmissions();
        renderProfile();
    }

    // ------------------------------------------------------------------
    // Overview
    // ------------------------------------------------------------------
    function unmarked() {
        return state.submissions
            .filter(item => !item.is_marked)
            .sort((a, b) => new Date(a.submitted_at) - new Date(b.submitted_at));
    }

    function renderIdentity() {
        const name = fullName();
        const profile = state.profile || {};

        $("headerName").textContent = name;
        $("headerStaffId").textContent = profile.staff_id || "Lecturer";
        $("userAvatar").textContent = initials(name);
        $("welcomeName").textContent = `Hello, ${profile.first_name || name}`;
    }

    function renderOverview() {
        const open = state.assignments.filter(item => assignmentState(item) === "open");
        const waiting = unmarked();

        $("totalCourses").textContent = state.courses.length;
        $("totalOpen").textContent = open.length;
        $("totalSubmissions").textContent = state.submissions.length;
        $("totalToMark").textContent = waiting.length;

        $("welcomeSummary").textContent = waiting.length
            ? `${waiting.length} submission${waiting.length === 1 ? " is" : "s are"} waiting for your mark.`
            : "Nothing is waiting to be marked.";

        $("needsMarking").innerHTML = waiting.length
            ? waiting.slice(0, 5).map(item => `
                <div class="activity-item">
                    <strong>${esc(item.student_name)}</strong>
                    <small>${esc(item.assignment_title)} &middot; handed in
                        ${esc(formatDateTime(item.submitted_at))}</small>
                </div>
            `).join("")
            : empty("All marked", "New submissions will show here.");

        const closing = [...open].sort(
            (a, b) => new Date(a.deadline) - new Date(b.deadline)
        );

        $("closingSoon").innerHTML = closing.length
            ? closing.slice(0, 4).map(item => `
                <div class="activity-item">
                    <strong>${esc(item.title)}</strong>
                    <small>${esc(item.course_code)} &middot; ${dueHTML(item.deadline)}
                        &middot; ${item.submission_count} handed in</small>
                </div>
            `).join("")
            : empty("No open assignments", "Create one from the Assignments page.");
    }

    // ------------------------------------------------------------------
    // Courses
    // ------------------------------------------------------------------
    function renderCourses() {
        const container = $("coursesContainer");

        if (!state.courses.length) {
            container.innerHTML = empty(
                "No courses yet",
                "The administrator assigns courses to you."
            );
            return;
        }

        container.innerHTML = state.courses.map(course => {
            const count = state.assignments.filter(
                item => item.course === course.id
            ).length;

            return `
                <article class="course-card">
                    <h3>${esc(course.name)}</h3>
                    <p><strong>${esc(course.course_code)}</strong> &middot; Year ${esc(course.year_of_study)}</p>
                    <p>${count} assignment${count === 1 ? "" : "s"}</p>
                    <p><button class="text-button" data-new-for="${course.id}">
                        Set an assignment
                    </button></p>
                </article>
            `;
        }).join("");
    }

    $("coursesContainer").addEventListener("click", event => {
        const button = event.target.closest("[data-new-for]");
        if (!button) return;

        shell.show("assignments");
        openAssignmentModal(null, Number(button.dataset.newFor));
    });

    // ------------------------------------------------------------------
    // Assignments
    // ------------------------------------------------------------------
    function stateBadge(assignment) {
        const kind = assignmentState(assignment);
        const badges = {
            open: '<span class="status-badge active">Open</span>',
            closed: '<span class="status-badge completed">Closed</span>',
            archived: '<span class="status-badge status-archived">Archived</span>'
        };
        return badges[kind];
    }

    function renderAssignments() {
        const container = $("assignmentsContainer");

        if (!state.assignments.length) {
            container.innerHTML = empty(
                "No assignments yet",
                state.courses.length
                    ? "Choose New assignment to set your first piece of homework."
                    : "You need a course first. The administrator assigns courses."
            );
            return;
        }

        const rows = state.assignments.map(item => {
            const archived = item.is_archived;

            return `
                <tr>
                    <td>
                        <strong>${esc(item.title)}</strong>
                        <small>${esc(item.course_code)} &middot; ${esc(item.course_name)}</small>
                        ${item.has_pdf
                            ? `<small>Instructions PDF: ${esc(item.pdf_original_name || "attached")}</small>`
                            : ""}
                    </td>
                    <td>
                        ${archived ? esc(formatDateTime(item.deadline)) : dueHTML(item.deadline)}
                        <small>${archived ? "" : esc(formatDateTime(item.deadline))}</small>
                    </td>
                    <td>${esc(formatScore(item.max_score))}</td>
                    <td>
                        <button class="text-button" data-action="see-submissions"
                                data-id="${item.id}">
                            ${item.submission_count} handed in
                        </button>
                    </td>
                    <td>${stateBadge(item)}</td>
                    <td>
                        <div class="row-actions">
                            ${archived ? "" : `<button class="action-button" data-action="edit"
                                data-id="${item.id}">Edit</button>`}
                            ${item.has_pdf ? `<button class="action-button" data-action="pdf"
                                data-id="${item.id}">Open PDF</button>` : ""}
                            ${item.has_pdf && !archived ? `<button class="action-button danger"
                                data-action="remove-pdf" data-id="${item.id}">Remove PDF</button>` : ""}
                            ${archived ? "" : `<button class="action-button" data-action="archive"
                                data-id="${item.id}">Archive</button>`}
                            ${item.submission_count === 0 ? `<button class="action-button danger"
                                data-action="delete" data-id="${item.id}">Delete</button>` : ""}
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
                            <th>Out of</th>
                            <th>Work</th>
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
        const assignment = assignmentById(id);
        const action = button.dataset.action;

        if (action === "edit") return openAssignmentModal(assignment);

        if (action === "see-submissions") {
            $("filterAssignment").value = String(id);
            $("filterStatus").value = "";
            $("filterSearch").value = "";
            renderSubmissions();
            return shell.show("submissions");
        }

        button.disabled = true;

        try {
            if (action === "pdf") {
                await H.openPdf(`/assignments/${id}/download-pdf/`);
            }

            if (action === "remove-pdf") {
                const sure = await H.confirm({
                    title: "Remove the instructions PDF?",
                    message: `Students will no longer see a PDF for "${assignment.title}".`,
                    confirmLabel: "Remove PDF",
                    danger: true
                });

                if (sure) {
                    await api(`/assignments/${id}/delete-pdf/`, { method: "DELETE" });
                    notify("PDF removed", "The instructions PDF was removed.");
                    await load();
                }
            }

            if (action === "archive") {
                const sure = await H.confirm({
                    title: "Archive this assignment?",
                    message: `"${assignment.title}" disappears from student lists and ` +
                             "stops accepting work. You keep the submissions and marks.",
                    confirmLabel: "Archive"
                });

                if (sure) {
                    await api(`/assignments/${id}/archive/`, { method: "POST" });
                    notify("Archived", "The assignment is archived.");
                    await load();
                }
            }

            if (action === "delete") {
                const sure = await H.confirm({
                    title: "Delete this assignment?",
                    message: `"${assignment.title}" will be removed for good.`,
                    confirmLabel: "Delete",
                    danger: true
                });

                if (sure) {
                    await api(`/assignments/${id}/`, { method: "DELETE" });
                    notify("Deleted", "The assignment was deleted.");
                    await load();
                }
            }
        } catch (error) {
            notify("That did not work", error.message, "error");
        } finally {
            button.disabled = false;
        }
    });

    // --- Create / edit form ------------------------------------------
    function defaultDeadline() {
        const date = new Date();
        date.setDate(date.getDate() + 7);
        date.setHours(23, 59, 0, 0);
        return toLocalInput(date.toISOString());
    }

    function openAssignmentModal(assignment, courseId) {
        if (!assignment && !state.courses.length) {
            notify("No courses yet",
                "You need a course before you can set an assignment.", "error");
            return;
        }

        state.editingAssignment = assignment;

        $("assignmentForm").reset();
        $("assignmentModalTitle").textContent =
            assignment ? "Edit assignment" : "New assignment";

        const select = $("assignmentCourse");
        select.innerHTML = state.courses.map(course => `
            <option value="${course.id}">${esc(course.course_code)}: ${esc(course.name)}</option>
        `).join("");

        if (assignment) {
            select.value = String(assignment.course);
            select.disabled = true;
            $("assignmentTitle").value = assignment.title;
            $("assignmentDescription").value = assignment.description;
            $("assignmentDeadline").value = toLocalInput(assignment.deadline);
            $("assignmentMaxScore").value = assignment.max_score;
            $("assignmentFileHint").textContent = assignment.has_pdf
                ? "A PDF is attached. Choose a file only to replace it."
                : "PDF only, up to 20 MB.";
        } else {
            select.disabled = false;
            if (courseId) select.value = String(courseId);
            $("assignmentDeadline").value = defaultDeadline();
            $("assignmentFileHint").textContent = "PDF only, up to 20 MB.";
        }

        openModal($("assignmentModal"), "assignmentTitle");
    }

    $("newAssignmentButton").addEventListener("click", () => openAssignmentModal(null));

    $("assignmentForm").addEventListener("submit", async event => {
        event.preventDefault();

        const editing = state.editingAssignment;
        const file = $("assignmentFile").files[0];
        const button = $("assignmentSave");

        if (file && !/\.pdf$/i.test(file.name)) {
            notify("PDF only", "Please choose a file that ends in .pdf.", "error");
            return;
        }

        if (file && file.size > MAX_PDF_BYTES) {
            notify("File too large", "The PDF must be 20 MB or smaller.", "error");
            return;
        }

        const payload = {
            title: $("assignmentTitle").value.trim(),
            description: $("assignmentDescription").value.trim(),
            max_score: String($("assignmentMaxScore").value)
        };

        const deadlineInput = $("assignmentDeadline").value;

        // Only send the deadline when it was changed, so an unchanged
        // deadline that has already passed does not trip the future-date rule.
        if (!editing || deadlineInput !== toLocalInput(editing.deadline)) {
            payload.deadline = fromLocalInput(deadlineInput);
        }

        if (!editing) payload.course = Number($("assignmentCourse").value);

        button.disabled = true;
        button.textContent = "Saving...";

        let saved = null;

        try {
            saved = editing
                ? await api(`/assignments/${editing.id}/`, { method: "PATCH", body: payload })
                : await api("/assignments/", { method: "POST", body: payload });

            if (file) {
                const body = new FormData();
                body.append("file", file);
                await api(`/assignments/${saved.id}/upload-pdf/`, { method: "POST", body });
            }

            closeModal();
            notify("Saved", editing ? "The assignment was updated." : "The assignment is live for students.");
            await load();
        } catch (error) {
            if (saved) {
                // The assignment itself was saved; only the PDF failed.
                closeModal();
                await load();
                notify("Saved, but the PDF failed", error.message, "error");
            } else {
                notify("Could not save", error.message, "error");
            }
        } finally {
            button.disabled = false;
            button.textContent = "Save assignment";
        }
    });

    // ------------------------------------------------------------------
    // Marking
    // ------------------------------------------------------------------
    function renderFilters() {
        const select = $("filterAssignment");
        const previous = select.value;

        select.innerHTML = '<option value="">All assignments</option>' +
            state.assignments.map(item => `
                <option value="${item.id}">${esc(item.course_code)}: ${esc(item.title)}</option>
            `).join("");

        select.value = previous;
    }

    function filteredSubmissions() {
        const assignmentId = $("filterAssignment").value;
        const status = $("filterStatus").value;
        const query = $("filterSearch").value.trim().toLowerCase();

        return state.submissions.filter(item => {
            if (assignmentId && String(item.assignment) !== assignmentId) return false;
            if (status === "marked" && !item.is_marked) return false;
            if (status === "unmarked" && item.is_marked) return false;

            if (query) {
                const haystack =
                    `${item.student_name} ${item.student_username}`.toLowerCase();
                if (!haystack.includes(query)) return false;
            }

            return true;
        });
    }

    function renderSubmissions() {
        const container = $("submissionsContainer");
        const rows = filteredSubmissions();

        if (!state.submissions.length) {
            container.innerHTML = empty(
                "No submissions yet",
                "When students hand in work, it appears here."
            );
            return;
        }

        if (!rows.length) {
            container.innerHTML = empty("Nothing matches", "Try a different filter.");
            return;
        }

        container.innerHTML = `
            <div class="table-container">
                <table>
                    <thead>
                        <tr>
                            <th>Student</th>
                            <th>Assignment</th>
                            <th>Handed in</th>
                            <th>Mark</th>
                            <th>Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${rows.map(item => {
                            const mark = markFor(item.id);
                            const assignment = assignmentById(item.assignment);

                            return `
                                <tr>
                                    <td>
                                        <strong>${esc(item.student_name)}</strong>
                                        <small>${esc(item.student_username)}</small>
                                    </td>
                                    <td>
                                        ${esc(item.assignment_title)}
                                        <small>${esc(item.course_code)}</small>
                                    </td>
                                    <td>${esc(formatDateTime(item.submitted_at))}</td>
                                    <td>${mark
                                        ? `<strong>${esc(formatScore(mark.score))}</strong> / ${esc(formatScore(mark.max_score))}`
                                        : '<span class="status-badge">Not marked</span>'}
                                    </td>
                                    <td>
                                        <div class="row-actions">
                                            <button class="action-button" data-action="open"
                                                    data-id="${item.id}">Open PDF</button>
                                            <button class="action-button" data-action="mark"
                                                    data-id="${item.id}"
                                                    ${assignment ? "" : "disabled"}>
                                                ${mark ? "Edit mark" : "Mark"}
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            `;
                        }).join("")}
                    </tbody>
                </table>
            </div>
        `;
    }

    ["filterAssignment", "filterStatus"].forEach(id =>
        $(id).addEventListener("change", renderSubmissions)
    );
    $("filterSearch").addEventListener("input", renderSubmissions);

    $("submissionsContainer").addEventListener("click", async event => {
        const button = event.target.closest("[data-action]");
        if (!button) return;

        const id = Number(button.dataset.id);

        if (button.dataset.action === "mark") return openMarkModal(id);

        button.disabled = true;

        try {
            await H.openPdf(`/submissions/${id}/download/`);
        } catch (error) {
            notify("Could not open the file", error.message, "error");
        } finally {
            button.disabled = false;
        }
    });

    async function openMarkModal(submissionId) {
        const submission = state.submissions.find(item => item.id === submissionId);
        const assignment = assignmentById(submission.assignment);
        const mark = markFor(submissionId);

        state.markingSubmission = submission;

        $("markForm").reset();
        $("markModalTitle").textContent = mark ? "Edit mark" : "Mark submission";
        $("markModalSubtitle").textContent =
            `${submission.student_name} \u00B7 ${submission.assignment_title}`;

        const max = Number(assignment.max_score);
        $("markScore").max = max;
        $("markScoreHint").textContent = `Out of ${formatScore(max)}.`;

        if (mark) {
            $("markScore").value = mark.score;
            $("markFeedback").value = mark.feedback || "";
        }

        $("markHistory").innerHTML = "";
        openModal($("markModal"), "markScore");

        if (mark) {
            try {
                const history = list(await api(`/marks/${mark.id}/history/`));

                if (history.length) {
                    $("markHistory").innerHTML = `
                        <div class="panel-heading"><h3>Earlier versions</h3></div>
                        ${history.map(entry => `
                            <div class="activity-item">
                                <strong>${esc(formatScore(entry.previous_score))} / ${esc(formatScore(max))}</strong>
                                <small>Changed by ${esc(entry.changed_by_name)}
                                    on ${esc(formatDateTime(entry.changed_at))}</small>
                                ${entry.previous_feedback
                                    ? `<small>${esc(entry.previous_feedback)}</small>` : ""}
                            </div>
                        `).join("")}
                    `;
                }
            } catch {
                // History is a nice extra; marking works without it.
            }
        }
    }

    $("markOpenPdf").addEventListener("click", async event => {
        const button = event.currentTarget;
        button.disabled = true;

        try {
            await H.openPdf(`/submissions/${state.markingSubmission.id}/download/`);
        } catch (error) {
            notify("Could not open the file", error.message, "error");
        } finally {
            button.disabled = false;
        }
    });

    $("markForm").addEventListener("submit", async event => {
        event.preventDefault();

        const submission = state.markingSubmission;
        const mark = markFor(submission.id);
        const button = $("markSave");

        const body = {
            score: String($("markScore").value),
            feedback: $("markFeedback").value.trim()
        };

        button.disabled = true;
        button.textContent = "Saving...";

        try {
            if (mark) {
                await api(`/marks/${mark.id}/`, { method: "PATCH", body });
            } else {
                await api("/marks/", {
                    method: "POST",
                    body: { ...body, submission: submission.id }
                });
            }

            closeModal();
            notify("Mark saved", `${submission.student_name} can now see it.`);
            await load();
        } catch (error) {
            notify("Could not save the mark", error.message, "error");
        } finally {
            button.disabled = false;
            button.textContent = "Save mark";
        }
    });

    // ------------------------------------------------------------------
    // Profile
    // ------------------------------------------------------------------
    function renderProfile() {
        const profile = state.profile || {};

        const rows = [
            ["Staff ID", profile.staff_id],
            ["Name", fullName()],
            ["Username", profile.username],
            ["Email", profile.email],
            ["Department", profile.department_name],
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
