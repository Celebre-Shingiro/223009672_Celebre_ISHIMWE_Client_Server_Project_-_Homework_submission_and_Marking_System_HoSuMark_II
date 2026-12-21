# Changelog

## Safety fixes

1. **Academic records are protected.** Courses, assignments, submissions and marks use `PROTECT`, so deleting a lecturer, student or course can no longer wipe the work below it. The API answers `409` with an explanation.
2. **Suspended accounts lose access at once.** Every request checks `academic_status`; saving a non-active profile also deletes its login token.
3. **Scores are validated.** Assignments have a `max_score`; a mark must be between 0 and that maximum. The maximum cannot be lowered below an existing score.
4. **Archived assignments are closed.** Students can no longer submit to, replace or remove work on them.
5. **Marks cannot be deleted.** Corrections are updates, and each one saves the previous score and feedback in `MarkHistory`.
6. **Password changes need the current password** (except the first sign-in for older accounts with a temporary password).

## Also changed

- One submission per student per assignment, enforced by the database.
- Storage paths are no longer sent to the browser; the API reports `has_pdf` instead.
- Login is rate limited (10 per minute), and public registration is rate limited (30 per hour). Deadlines for new assignments must be in the future.
- Students and lecturers register with their own password; administrators approve accounts before login. Departments and programmes are publicly readable for registration, while writes remain administrator-only.
- Settings read `DEBUG`, `SECRET_KEY`, `ALLOWED_HOSTS` and `CORS_ALLOWED_ORIGINS` from `.env`; the Supabase client is created on first use.
- 48 automated tests.

## Interface

- New design system (`css/hosumark.css`) replacing four stylesheets.
- Shared script (`js/common.js`) and a single place for the API address (`js/config.js`).
- Lecturers can create, edit, archive and delete assignments, upload instructions PDFs and mark submissions.
- Students see course names, deadlines and returned papers; admins can suspend, reactivate, withdraw and remove records.
- Every dashboard has a working change-password form and a mobile menu.

## Database

Run `python manage.py migrate`. Existing data is kept. The new unique constraint on submissions will stop the migration if a student already has two submissions for one assignment; remove the duplicate first.
