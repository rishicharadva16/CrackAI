<p align="center">
  <img src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Express.js-000000?style=for-the-badge&logo=express&logoColor=white" alt="Express" />
  <img src="https://img.shields.io/badge/MongoDB-47A248?style=for-the-badge&logo=mongodb&logoColor=white" alt="MongoDB" />
  <img src="https://img.shields.io/badge/Mongoose-880000?style=for-the-badge&logo=mongoose&logoColor=white" alt="Mongoose" />
  <img src="https://img.shields.io/badge/Google%20Gemini-8E75B2?style=for-the-badge&logo=googlegemini&logoColor=white" alt="Gemini AI" />
  <img src="https://img.shields.io/badge/Groq%20LLaMA%203-F55036?style=for-the-badge&logo=groq&logoColor=white" alt="Groq" />
  <img src="https://img.shields.io/badge/Google%20Drive%20API-4285F4?style=for-the-badge&logo=googledrive&logoColor=white" alt="Google Drive" />
  <img src="https://img.shields.io/badge/Tailwind%20CSS-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS" />
  <img src="https://img.shields.io/badge/Chart.js-FF6384?style=for-the-badge&logo=chartdotjs&logoColor=white" alt="Chart.js" />
  <img src="https://img.shields.io/badge/Nunjucks-1C4913?style=for-the-badge&logo=nunjucks&logoColor=white" alt="Nunjucks" />
</p>

<h1 align="center">🧠 CrackAI — AI Mock Interview Platform</h1>

<p align="center">
  <b>Ace your next job interview with AI-powered mock sessions, resume-based interviews, ATS resume analysis, skill drills, and Google Drive integration.</b>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-3.0.0-7C3AED?style=flat-square" alt="Version" />
  <img src="https://img.shields.io/badge/license-MIT-green?style=flat-square" alt="License" />
  <img src="https://img.shields.io/badge/node-%3E%3D18.0.0-brightgreen?style=flat-square&logo=node.js" alt="Node" />
  <img src="https://img.shields.io/badge/PRs-welcome-brightgreen?style=flat-square" alt="PRs Welcome" />
</p>

---

## 📑 Table of Contents

- [✨ Overview](#-overview)
- [🏗️ Architecture](#️-architecture)
- [🛠️ Tech Stack](#️-tech-stack)
- [🎯 Key Features](#-key-features)
- [📂 Project Structure](#-project-structure)
- [⚡ Getting Started](#-getting-started)
  - [Prerequisites](#prerequisites)
  - [Installation](#installation)
  - [Environment Variables](#environment-variables)
  - [Database Seeding](#database-seeding)
  - [Running the Application](#running-the-application)
- [🧩 MongoDB Collections](#-mongodb-collections)
- [🤖 AI Integration](#-ai-integration)
- [📸 Screenshots](#-screenshots)
- [🗺️ Roadmap](#️-roadmap)
- [🤝 Contributing](#-contributing)
- [📄 License](#-license)
- [👨‍💻 Developer](#-developer)

---

## ✨ Overview

**CrackAI** is a full-stack AI-powered mock interview platform designed to help students and professionals practice technical and behavioral interviews. The platform offers **four core modes** of preparation:

1. **Dashboard Interview** — Configure role, difficulty, and question count, then take a timed mock interview with AI-generated questions and structured grading.
2. **Resume Interview** — Upload your resume (PDF) and receive interview questions tailored specifically to your experience, projects, and skills. Includes voice mode and AI follow-up questions.
3. **Resume Analyzer** — Get an instant ATS compatibility score and detailed feedback on your resume's strengths, weaknesses, and improvement suggestions for your target role.
4. **Skill Drills** — Practice from curated question datasets (CSV, PDF, TXT) with per-question similarity scoring and ideal answer guidelines.

The platform features a **dual AI engine** — Google Gemini for interview grading and structured evaluation, and Groq (LLaMA 3) for real-time conversational feedback — ensuring fast, accurate, and comprehensive evaluation.

### 🎯 Who is it for?

| Audience | Use Case |
|:---------|:---------|
| 🎓 **Students** | Prepare for campus placements and entry-level technical interviews |
| 💼 **Professionals** | Sharpen skills for career transitions and senior role interviews |
| 📄 **Job Seekers** | Analyze resumes for ATS compatibility and get AI-driven improvement tips |
| 🏫 **Educators** | Track student progress with admin analytics and question management |
| 🏢 **Coding Bootcamps** | Offer AI-powered interview practice as a value-add to curricula |

---

## 🏗️ Architecture

```
┌──────────────────────────────────────────────────────────────────┐
│                        Client (Browser)                          │
│       Nunjucks Templates + CSS + Chart.js + JS + Drive API       │
└───────────────────────────┬──────────────────────────────────────┘
                            │ HTTP
┌───────────────────────────▼──────────────────────────────────────┐
│                   Main Server (Express + TypeScript)              │
│          server.ts — Auth, Routes, Session, Templating           │
│         Google Gemini AI (Grading) + Groq AI (Real-time)         │
│            Resume Parsing (pdf-parse) + Multer Upload            │
│                 Mongoose ODM → MongoDB Atlas                     │
└───────────────────────────┬──────────────────────────────────────┘
                            │
┌───────────────────────────▼──────────────────────────────────────┐
│                    External Services                              │
│          Google Drive API (OAuth + File Export)                   │
│          Google Identity Services (Client-side Auth)              │
│          MongoDB Atlas (Cloud Database)                           │
└──────────────────────────────────────────────────────────────────┘
```

---

## 🛠️ Tech Stack

### Core Application

| Layer | Technologies |
|:------|:-------------|
| **Runtime** | Node.js, TypeScript, tsx |
| **Server Framework** | Express.js |
| **Templating** | Nunjucks (Jinja2-compatible) |
| **Frontend** | HTML5, CSS3, Tailwind CSS v4, Chart.js |
| **Icons** | Font Awesome 6.4, Lucide Icons |
| **Build Tool** | esbuild (production), tsx (development) |
| **File Upload** | Multer (multipart/form-data handling) |
| **PDF Parsing** | pdf-parse (resume text extraction) |

### AI & Data

| Component | Technology |
|:----------|:-----------|
| **Primary AI** | Google Gemini API (`gemini-3.5-flash`) — Interview grading, resume analysis, study plan generation |
| **Secondary AI** | Groq API (LLaMA 3) — Real-time answer feedback, question generation, hints, follow-ups |
| **Database** | MongoDB Atlas (cloud) / MongoDB Community (local) |
| **ODM** | Mongoose |

### Integrations

| Service | Purpose |
|:--------|:--------|
| **Google Drive API** | Export interview assessments as Google Docs, browse prep documents |
| **Google Identity Services** | Client-side OAuth for Drive authentication |
| **Google Sheets API** | Generate AI study plans as spreadsheets |

### Developer Tools

| Tool | Purpose |
|:-----|:--------|
| VS Code | Primary IDE |
| Git & GitHub | Version control |
| MongoDB Compass | Database GUI |
| Postman | API testing |

---

## 🎯 Key Features

### 🎤 AI Mock Interview Engine (Dashboard)
- **Conversational chat-style interview** with real-time AI evaluation after every answer
- **Dual AI scoring** — Gemini for structured grading, Groq for instant conversational feedback
- **Score out of 100** per answer with strengths, weaknesses, improvements, and ideal approach
- **AI follow-up questions** — Adaptive probing based on your answers
- **AI hints system** — Request hints when stuck (with score penalty for fairness)
- **Time pressure awareness** — AI factors in how quickly you answered
- **Customizable sessions** — Role, difficulty, experience level, company-specific prep, and interview style

### 📄 Resume Interview
- **Upload your resume (PDF)** and get interview questions based on your actual experience
- **AI parses your resume** to extract skills, projects, education, and work history
- **Voice mode** — Answer questions by speaking naturally (browser speech recognition)
- **Follow-up questions** — AI digs deeper based on your responses
- **Resume stored temporarily** — Not persisted in MongoDB, only used for the active session

### 🔍 Resume Analyzer
- **ATS compatibility scoring** — See how your resume performs against applicant tracking systems
- **Target role analysis** — Feedback tailored to your chosen career path (e.g., Data Science, Web Dev)
- **Section-by-section feedback** — Strengths, weaknesses, missing keywords, and formatting tips
- **Actionable suggestions** — Specific recommendations to improve your resume score

### 📚 Skill Drills
- Practice from curated question datasets (CSV, PDF, TXT upload support)
- Per-question similarity scoring and ideal answer guidelines
- Separate practice sessions with dedicated result pages
- Admin can upload and manage datasets from the admin panel

### 📁 Google Drive Integration
- **Connect your Google Drive** with one-click OAuth authentication
- **Export interview assessments** as beautifully formatted Google Docs to a dedicated "AI Mock Interviews" folder
- **Generate AI study plans** as Google Sheets with personalized practice schedules
- **Generate portfolio documents** as Google Docs summarizing your skills and interview performance
- **Browse prep documents** — Quick-access list of your PDFs, Docs, and prep files from Drive
- **Auto-refresh** — Newly exported files appear instantly in the Prep Documents panel

### 📊 Student Dashboard
- Track all past interviews with scores and detailed feedback
- **Average score**, **daily streak**, and **best role** stat cards
- **Score trend charts** powered by Chart.js
- Recent interview history with drill-down into per-question results

### 🔑 Authentication System
- User registration and login with cookie-based sessions
- Forgot password and reset password flow
- Role-based access control (Student / Admin)

### 🛡️ Admin Panel
- **User Management** — View, search, and manage all registered users
- **Question Bank** — Add, edit, and delete interview questions
- **Analytics Dashboard** — Platform-wide charts, metrics, and trend analysis
- **Announcements** — Broadcast notices to all students
- **AI Settings** — Configure AI model parameters and behavior
- **Feedback Management** — Review student-submitted feedback and bug reports
- **Platform Settings** — Global configuration, logo upload, and maintenance mode

### 📌 Additional Pages
- **Notices** — Students can view platform-wide announcements and updates
- **Developer** — Project info, credits, and technical details
- **Profile** — Students can view and update their profile and target role

### 🚨 Error Handling
- Custom 404 and 500 error pages
- Maintenance mode page with countdown timer

---

## 📂 Project Structure

```
CrackAI/
├── server.ts                      # 🚀 Main Express + TypeScript server (2900+ lines)
├── tsconfig.json                  # 📘 TypeScript compiler options
├── package.json                   # 📦 Node.js dependencies and scripts
├── .env                           # 🔐 Root environment variables
├── .env.example                   # 🔐 Environment variable template
├── .gitignore                     # 🙈 Git ignore rules
├── vercel.json                    # ▲  Vercel deployment config
│
├── templates/                     # 🎨 Nunjucks HTML templates
│   ├── base.html                  #     ↳ Master layout (sidebar + public layouts)
│   ├── index.html                 #     ↳ Landing page with hero section
│   ├── auth/                      #     ↳ Authentication pages
│   │   ├── login.html
│   │   ├── register.html
│   │   ├── forgot-password.html
│   │   ├── reset-password.html
│   │   └── reset-success.html
│   ├── student/                   #     ↳ Student dashboard & interview pages
│   │   ├── dashboard.html         #         Main dashboard with stats & charts
│   │   ├── start.html             #         Configure mock interview parameters
│   │   ├── session.html           #         Live interview session (chat UI)
│   │   ├── result.html            #         Interview results & feedback
│   │   ├── resume-interview.html  #         Resume-based interview setup
│   │   ├── resume-session.html    #         Resume interview live session
│   │   ├── resume-result.html     #         Resume interview results
│   │   ├── resume-analyzer.html   #         ATS resume analyzer
│   │   ├── practice.html          #         Skill Drills mode setup
│   │   ├── practice-session.html  #         Skill Drills live session
│   │   ├── practice-result.html   #         Skill Drills results
│   │   ├── history.html           #         Full interview history
│   │   ├── profile.html           #         User profile settings
│   │   ├── drive.html             #         Google Drive integration hub
│   │   ├── notices.html           #         Platform announcements
│   │   └── developer.html         #         Developer / project info
│   ├── admin/                     #     ↳ Admin panel pages
│   │   ├── dashboard.html
│   │   ├── users.html
│   │   ├── questions.html
│   │   ├── analytics.html
│   │   ├── announcements.html
│   │   ├── ai-settings.html
│   │   ├── feedback.html
│   │   └── settings.html
│   └── errors/                    #     ↳ Error pages
│       ├── 404.html
│       ├── 500.html
│       └── maintenance.html
│
├── public/                        # 🌐 Static assets served at /public
│   ├── css/
│   │   ├── style.css              #     ↳ Main stylesheet (63KB+ design system)
│   │   └── components.css         #     ↳ Reusable component styles
│   └── js/
│       ├── drive-auth.js          #     ↳ Google Drive OAuth & API client
│       └── table-pagination.js    #     ↳ Auto-pagination for data tables
│
├── backend/                       # 📂 Database & Configuration
│   ├── db.ts                      #     ↳ Mongoose connection config
│   ├── models.ts                  #     ↳ Mongoose schemas (User, Question, etc.)
│   ├── seed.ts                    #     ↳ Database seed script
│   └── datasets/                  #     ↳ Interview question datasets
│       ├── Software Questions.csv
│       ├── test_dataset.csv
│       ├── questions_txt.txt
│       ├── questions1.pdf
│       ├── questions2.pdf
│       └── uploads/               #     ↳ User-uploaded dataset files
│
├── src/                           # ⚛️  React source (interactive components)
│   ├── App.tsx
│   ├── main.tsx
│   └── index.css
│
├── index.html                     # 🏠 React entry point
├── vite.config.ts                 # ⚡ Vite build configuration
└── metadata.json                  # 📋 Applet metadata
```

---

## ⚡ Getting Started

### Prerequisites

| Requirement | Version |
|:------------|:--------|
| [Node.js](https://nodejs.org/) | ≥ 18.0.0 |
| [MongoDB](https://www.mongodb.com/) | Atlas (cloud) or Community (local) |
| [Git](https://git-scm.com/) | Latest |

### Installation

**1. Clone the repository**

```bash
git clone https://github.com/rishicharadva16/CrackAI.git
cd CrackAI
```

**2. Install Node.js dependencies**

```bash
npm install
```

### Environment Variables

Create a `.env` file in the project root (or `backend/.env`) with the following keys:

```env
# MongoDB connection string
MONGO_URI=your_mongodb_atlas_connection_string

# AI Keys
GROQ_API_KEY=your_groq_api_key
GEMINI_API_KEY=your_gemini_api_key

# Google OAuth for Sign-In and Drive Integration
GOOGLE_CLIENT_ID=your_google_oauth_client_id

# Admin Authentication (Hardcoded — bypasses the database)
ADMIN_EMAIL=your_secure_admin_email@example.com
ADMIN_PASSWORD=your_secure_admin_password

# Application secret key
SECRET_KEY=crackai_secret_key_2026
```

> **Google Drive Setup:** To enable the Google Drive integration, you must configure the Google Cloud Console with the correct OAuth origins and redirect URIs for your deployment URL (e.g., `https://your-app.onrender.com`).

### Database Seeding

Populate the database with sample users, questions, and interview history:

```bash
npx tsx backend/seed.ts
```

> **Note on Admin Account:** The admin account is not seeded. Log in directly using the `ADMIN_EMAIL` and `ADMIN_PASSWORD` from your `.env` file.

### Running the Application

**Start the development server** (Express + TypeScript with hot reload):

```bash
npm run dev
```

> The application will be available at **http://localhost:3000**

**Build for production:**

```bash
npm run build
npm start
```

---

## 🧩 MongoDB Collections

| Collection | Description |
|:-----------|:------------|
| `users` | Student accounts — name, email, password, role, target role, streak, join date, suspension status |
| `questions` | Interview questions — role, difficulty, question text, ideal answer, source dataset |
| `interviewattempts` | All interview attempts — scores, per-question feedback, strengths, weaknesses, duration, source |
| `announcements` | Platform-wide notices — title, description, date, icon, new/read status |
| `uploadeddatasets` | Metadata for admin-uploaded datasets — filename, date, question count |
| `feedbacks` | Student-submitted feedback — type, message, date, status (Pending/Resolved) |
| `platformsettings` | Global config — platform name, logo, AI provider, model settings, maintenance mode |

---

## 🤖 AI Integration

CrackAI uses a **dual AI architecture** for maximum performance and accuracy:

### Google Gemini (`gemini-3.5-flash`)

Used in the **main Express server** for structured grading and analysis:

| Feature | Description |
|:--------|:------------|
| **Interview Grading** | Evaluates all candidate answers and returns structured JSON with scores, strengths, weaknesses, and per-question feedback |
| **Resume Analysis** | Parses uploaded resumes and generates ATS compatibility scores with section-by-section feedback |
| **Resume Question Generation** | Creates interview questions tailored to the candidate's specific resume content |
| **Study Plan Generation** | Builds personalized CSV study plans based on interview performance history |
| **Portfolio Generation** | Creates comprehensive skill portfolio documents from interview data |

### Groq LLaMA 3 (`llama-3.3-70b-versatile`)

Used for **real-time conversational features** during live interview sessions:

| Feature | Description |
|:--------|:------------|
| **Answer Evaluation** | Instant score + strengths + improvements + ideal approach per answer |
| **Question Generation** | Role/difficulty/experience/company-aware question creation |
| **Follow-up Questions** | Adaptive probing based on candidate's answer quality |
| **Hints** | Contextual hints with score penalty for fairness |
| **Final Assessment** | Comprehensive end-of-session summary and recommendations |

### Scoring Rubric

| Score Range | Criteria |
|:------------|:---------|
| 🟢 **80–100** | Detailed, accurate, and complete answer |
| 🟡 **60–79** | Correct but missing depth or specificity |
| 🟠 **40–59** | Partial answer with conceptual gaps |
| 🔴 **0–39** | Incorrect or very incomplete answer |

---

## 📸 Screenshots

> 📌 *Screenshots coming soon! Run the application locally to explore the full UI.*

<!--
Add screenshots here:

| Page | Screenshot |
|:-----|:-----------|
| Landing Page | ![Landing](screenshots/landing.png) |
| Student Dashboard | ![Dashboard](screenshots/dashboard.png) |
| Resume Interview | ![Resume Interview](screenshots/resume-interview.png) |
| Resume Analyzer | ![Resume Analyzer](screenshots/resume-analyzer.png) |
| Skill Drills | ![Skill Drills](screenshots/skill-drills.png) |
| Google Drive Hub | ![Drive](screenshots/drive.png) |
| Interview Session | ![Session](screenshots/session.png) |
| Interview Result | ![Result](screenshots/result.png) |
| Admin Panel | ![Admin](screenshots/admin.png) |
| Analytics | ![Analytics](screenshots/analytics.png) |
-->

---

## 🗺️ Roadmap

- [x] 📄 **Resume-based mock interview** — Upload resume and get tailored interview questions
- [x] 🔍 **Resume analyzer & ATS score checker** — AI-powered resume feedback
- [x] 📁 **Google Drive integration** — Export assessments and manage prep documents
- [x] 📊 **AI study plan generation** — Personalized Google Sheets study schedules
- [ ] 🎥 **Face-to-face mock interview** — Video call with real-time AI analysis
- [ ] 🏆 **Leaderboard & peer comparison** — Compete with other candidates
- [ ] 📱 **Mobile app version** — React Native cross-platform app
- [ ] 🎙️ **Voice-to-text interview mode** — Full voice-only interview experience
- [ ] 🔗 **LinkedIn integration** — Import profile for tailored questions
- [ ] 📊 **Advanced analytics** — Weakness heatmaps, improvement trajectories

---

## 🤝 Contributing

Contributions are welcome! Here's how to get started:

1. **Fork** the repository
2. **Create** your feature branch (`git checkout -b feature/amazing-feature`)
3. **Commit** your changes (`git commit -m 'feat: add amazing feature'`)
4. **Push** to the branch (`git push origin feature/amazing-feature`)
5. **Open** a Pull Request

Please make sure to:
- Follow the existing code style and conventions
- Write meaningful commit messages
- Test your changes thoroughly before submitting

---

## 📄 License

This project is licensed under the **MIT License** — see the [LICENSE](LICENSE) file for details.

```
MIT License

Copyright (c) 2026 Charadva Rishi B.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

---

## 👨‍💻 Developer

<table>
  <tr>
    <td align="center">
      <b>Charadva Rishi B.</b><br />
      🎓 Atmiya Institute of Technology and Science, Gujarat<br />
      📚 BCA Data Science — 5th Semester<br />
      🆔 Enrollment: 240801096<br /><br />
      <a href="https://github.com/rishicharadva16">
        <img src="https://img.shields.io/badge/GitHub-181717?style=for-the-badge&logo=github&logoColor=white" alt="GitHub" />
      </a>
    </td>
  </tr>
</table>

---

<p align="center">
  Made with ❤️ and a lot of ☕ by <b>Rishi</b>
</p>

<p align="center">
  ⭐ Star this repo if it helped you! ⭐
</p>
