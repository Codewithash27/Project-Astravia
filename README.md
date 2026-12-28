<img src="docs/images/logo.svg" width="72" alt="Astralis logo">

# Project Astralis

A learning platform for institutes. Students learn, take tests and earn certificates. Admins build courses, set papers, grade answers and see how every batch is doing.

Built by **Codewithash27**.

![Sign in](docs/images/sign-in.webp)

## What each person can do

**Student**
- Continue the last lesson from the dashboard: text, video, documents and short quizzes
- Take multiple choice tests and see the score at once
- Write longer answers and read the teacher's feedback
- Download a certificate for a finished course, with a public page to verify it
- Buy a course, or add a plan with extra features that works on all courses

**Admin**
- Create courses, modules and lessons, and choose who can open them
- Set a paper in three steps, by typing questions or reading them from a PDF or Word file
- Grade written answers from one queue
- Manage students and batches, packages and sales
- Read reports by batch, course, exam, quiz and student

| Student dashboard | A lesson |
|---|---|
| ![Student dashboard](docs/images/student-dashboard.webp) | ![Lesson](docs/images/lesson.webp) |
| **Certificate** | **Shop** |
| ![Certificate](docs/images/certificate.webp) | ![Shop](docs/images/shop.webp) |
| **Admin dashboard** | **Grading** |
| ![Admin dashboard](docs/images/admin-dashboard.webp) | ![Grading](docs/images/grading.webp) |
| **Exams** | **Reports** |
| ![Exams](docs/images/exams.webp) | ![Reports](docs/images/reports.webp) |

All students, courses and prices in the pictures are invented.

## Built with

| Part | Tools |
|---|---|
| Web | React 18, TypeScript, Tailwind CSS, Vite, three.js for the Astra robot |
| Server | Node, Express, Drizzle ORM |
| Data | PostgreSQL |
| Payments | Razorpay, with a demo mode that never charges money |

## Run it on your computer

You need Node 22 and PostgreSQL 16.

1. Create an empty database, for example `lms_db`.
2. Copy the settings file and fill in the database values and `SESSION_SECRET`:
   ```bash
   cp .env.example .env
   ```
3. Install, create the tables, add demo data and start:
   ```bash
   npm ci
   npm run db:push
   npm run seed
   npm run dev
   ```
   Open http://localhost:5000. `npm run seed` prints the demo logins. It stops if the database already has users, so it cannot overwrite real data by accident.

These are optional, and the app runs without them:

| Setting | What it turns on |
|---|---|
| `CHATBOT_URL`, `CHATBOT_SERVICE_KEY` | The study assistant, Astra |
| `RAZORPAY_*` | Razorpay checkout. Without keys, payments run in demo mode |
| `BREVO_API_KEY` or `RESEND_API_KEY` | Password reset emails. Without a key, the link is printed in the server window |

## Checks

```bash
npm run check
npm run build
```

## Photo credits

Course covers are CC0 photos by Ilya Pavlov, Serpstat and Jeffrey Betts (StockSnap) and Open Grid Scheduler (Wikimedia Commons).

## License

Copyright (c) 2026 Codewithash27. All rights reserved. See [LICENSE](LICENSE).
