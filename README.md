# HoSumark System

**Homework Submission and Marking System.** Administrators set up the academic structure, lecturers publish assignments and mark work, and students hand in PDF homework before the deadline and read their marks.

Built with HTML, CSS and JavaScript (frontend), Django REST Framework (API) and Supabase (PostgreSQL database and private file storage).

---

## What each role can do

**Administrator**
- Registers students and lecturers; each person is emailed a temporary password.
- Manages departments, programmes, academic years, courses and enrolments.
- Suspends, reactivates or graduates accounts, withdraws enrolments, and removes records that nothing depends on.

**Lecturer**
- Creates, edits, archives and deletes assignments, with a deadline, a maximum score and an optional instructions PDF.
- Opens each student's PDF, then gives a score and written feedback.
- Can correct a mark later; every earlier version is kept.

**Student**
- Sees assignments for the courses they are actively enrolled in, with deadlines.
- Hands in a PDF, and can replace or remove it until the deadline (marked work is locked).
- Reads marks and feedback on "returned papers".

**Everyone**
- Token login, a forced password change on first sign-in, and a change-password form that asks for the current password.
- PDFs live in a private Supabase bucket and open through links that expire after 5 minutes.

---

## Project structure

```
Homework_Management_System/
├── backend/
│   ├── config/        settings, URL routes, Supabase storage helpers, test settings
│   ├── users/         profiles, login, password change, registration, permissions
│   ├── academics/     departments, programmes, academic years, enrolments
│   ├── assignments/   courses and assignments (PDF upload, download, archive)
│   ├── submissions/   student submissions, marks and mark history
│   └── manage.py
├── frontend/
│   ├── index.html                 sign in and first-login password change
│   ├── admin/ student/ lecturer/  one dashboard per role
│   ├── css/hosumark.css           the whole design system in one file
│   └── js/
│       ├── config.js              the backend address (change it here only)
│       ├── common.js              shared API client, notices, dialogs, navigation
│       └── app.js, admin.js, student.js, lecturer.js
├── requirements.txt
├── .env.example
├── CHANGELOG.md
└── README.md
```

---

## Getting started

Requirements: Python 3.12 or newer, a Supabase project, an SMTP email account, and VS Code with the Live Server extension (or any static server on port 5500).

### 1. Supabase
1. Create a project and copy the connection string, project URL and service role key (Project Settings > API).
2. In Storage, create a bucket named exactly `hosumark-documents` and keep it **private**.

### 2. Backend
From this folder:

```bash
python -m venv homework_system
homework_system\Scripts\activate        # Windows
# source homework_system/bin/activate   # macOS / Linux

pip install -r requirements.txt

copy .env.example backend\.env           # Windows  (macOS / Linux: cp .env.example backend/.env)
# Open backend/.env and fill in your own values.

cd backend
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver
```

The API runs at `http://127.0.0.1:8000/api/`. The superuser signs in to the administrator dashboard.

### 3. Frontend
Open the `frontend` folder in VS Code, right-click `index.html` and choose **Open with Live Server**. It must be served at `http://127.0.0.1:5500` (or add your address to `CORS_ALLOWED_ORIGINS` in `.env`).

If the backend is not at `http://127.0.0.1:8000`, change the one line in `frontend/js/config.js`.

### 4. First-time setup order
Sign in as the administrator and create, in this order:
1. Departments
2. Programmes
3. An academic year (mark it as current)
4. Lecturers, then courses (each course needs a lecturer)
5. Students, then enrolments

A student can only be enrolled in a course for their own year of study.

---

## Tests

```bash
cd backend
python manage.py test --settings=config.test_settings
```

The tests use a throw-away in-memory SQLite database, so your Supabase data is never touched, and they replace file storage with a stub, so no Supabase keys are needed.

---

## API overview

All endpoints are under `/api/` and use `Authorization: Token <token>`.

| Area | Endpoint | Notes |
|------|----------|-------|
| Auth | `POST auth/login/` | Rate limited; returns token, role, `must_change_password` |
| Auth | `POST auth/logout/`, `POST auth/change-password/` | Later changes need `current_password` |
| Auth | `POST auth/register/` | Administrator only; emails a temporary password |
| Users | `profiles/` | Admin: all profiles. Others: their own |
| Academics | `departments/`, `programmes/`, `academic-years/`, `course-enrolments/` | Administrator writes |
| Courses | `courses/` | Administrator writes; lecturers read their own |
| Assignments | `assignments/` | Lecturers write; students read |
| Assignments | `assignments/{id}/upload-pdf/`, `download-pdf/`, `delete-pdf/`, `archive/` | PDF handling and archiving |
| Submissions | `submissions/`, `submissions/{id}/download/` | Students hand in; lecturers read |
| Marks | `marks/`, `marks/{id}/history/` | Lecturers write (no delete); history is lecturer-only |

Deleting a record that others depend on answers `409 Conflict` with an explanation.

---

## Design

The interface is a marked exercise book: ivory paper, ink text, and burgundy as the teacher's red pen.

| Colour | Hex | Use |
|--------|-----|-----|
| Ivory | `#F8F0E6` | Page background |
| Ink | `#0B0B0B` | Text and the sidebar |
| Burgundy | `#501218` | Actions, marks, emphasis |

Two details carry the idea: the double red margin rule down every page, and the circled red-pen score on marked work. Tables are ruled lines rather than boxes, and statuses use words and shapes as well as colour. Text and background pairings pass WCAG AA contrast.

Fonts are Bricolage Grotesque and Atkinson Hyperlegible, loaded from Google Fonts (system fonts are used if offline).

---

## Before deploying

- Set `DEBUG=False`, a unique `SECRET_KEY`, and your real `ALLOWED_HOSTS` and `CORS_ALLOWED_ORIGINS` in `.env`.
- Serve everything over HTTPS.
- Never commit `.env`. The Supabase service role key must stay on the server.
