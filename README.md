<p align="center">
  <img src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Express.js-000000?style=for-the-badge&logo=express&logoColor=white" alt="Express" />
  <img src="https://img.shields.io/badge/React-61DAFB?style=for-the-badge&logo=react&logoColor=black" alt="React" />
  <img src="https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite" />
  <img src="https://img.shields.io/badge/MongoDB-47A248?style=for-the-badge&logo=mongodb&logoColor=white" alt="MongoDB" />
  <img src="https://img.shields.io/badge/Mongoose-880000?style=for-the-badge&logo=mongoose&logoColor=white" alt="Mongoose" />
  <img src="https://img.shields.io/badge/Google%20Gemini-8E75B2?style=for-the-badge&logo=googlegemini&logoColor=white" alt="Gemini AI" />
  <img src="https://img.shields.io/badge/Groq%20LLaMA%203-F55036?style=for-the-badge&logo=groq&logoColor=white" alt="Groq" />
  <img src="https://img.shields.io/badge/Python-3776AB?style=for-the-badge&logo=python&logoColor=white" alt="Python" />
  <img src="https://img.shields.io/badge/Flask-000000?style=for-the-badge&logo=flask&logoColor=white" alt="Flask" />
  <img src="https://img.shields.io/badge/Tailwind%20CSS-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS" />
  <img src="https://img.shields.io/badge/Chart.js-FF6384?style=for-the-badge&logo=chartdotjs&logoColor=white" alt="Chart.js" />
</p>

<h1 align="center">🧠 CrackAI — AI Mock Interview Platform</h1>

<p align="center">
  <b>Ace your next job interview with AI-powered mock sessions, real-time feedback, and deep analytics.</b>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-2.0.0-7C3AED?style=flat-square" alt="Version" />
  <img src="https://img.shields.io/badge/license-MIT-green?style=flat-square" alt="License" />
  <img src="https://img.shields.io/badge/node-%3E%3D18.0.0-brightgreen?style=flat-square&logo=node.js" alt="Node" />
  <img src="https://img.shields.io/badge/python-%3E%3D3.9-blue?style=flat-square&logo=python" alt="Python" />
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

**CrackAI** is a full-stack AI-powered mock interview platform designed to help students and professionals practice technical and behavioral interviews. Users select their target role, difficulty level, experience level, and interview style — then go through a realistic, conversational AI interview session with **real-time scoring and detailed feedback** on every answer.

The platform features a **dual AI engine** — Google Gemini for interview grading and Groq (LLaMA 3 8B) for real-time conversational feedback — ensuring fast, accurate, and comprehensive evaluation.

### 🎯 Who is it for?

| Audience | Use Case |
|:---------|:---------|
| 🎓 **Students** | Prepare for campus placements and entry-level technical interviews |
| 💼 **Professionals** | Sharpen skills for career transitions and senior role interviews |
| 🏫 **Educators** | Track student progress with admin analytics and question management |
| 🏢 **Coding Bootcamps** | Offer AI-powered interview practice as a value-add to curricula |

---

## 🏗️ Architecture

```
┌──────────────────────────────────────────────────────────────────┐
│                        Client (Browser)                          │
│            Nunjucks Templates + CSS + Chart.js + JS              │
└───────────────────────────┬──────────────────────────────────────┘
                            │ HTTP
┌───────────────────────────▼──────────────────────────────────────┐
│                   Main Server (Express + TypeScript)              │
│          server.ts — Auth, Routes, Session, Templating           │
│                   Google Gemini AI (Grading)                     │
│                 Mongoose ODM → MongoDB Atlas                     │
└───────────────────────────┬──────────────────────────────────────┘
                            │ REST API (port 5000)
┌───────────────────────────▼──────────────────────────────────────┐
│               AI Microservice (Flask + Python)                   │
│       Groq LLaMA 3 8B — Real-time Feedback & Question Gen       │
│                 PyMongo → MongoDB Atlas                          │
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
| **Build Tool** | Vite, esbuild |
| **React** | React 19, ReactDOM (for interactive components) |

### AI Microservice

| Layer | Technologies |
|:------|:-------------|
| **Runtime** | Python 3.9+ |
| **Framework** | Flask, Flask-CORS |
| **AI Provider** | Groq API (LLaMA 3 8B — `llama3-8b-8192`) |

### AI & Data

| Component | Technology |
|:----------|:-----------|
| **Primary AI** | Google Gemini API (`gemini-3.5-flash`) — Interview grading & structured evaluation |
| **Secondary AI** | Groq API (LLaMA 3 8B) — Real-time answer feedback, question generation, hints, follow-ups |
| **Database** | MongoDB Atlas (cloud) / MongoDB Community (local) |
| **ODM** | Mongoose (main server), PyMongo (AI microservice) |

### Developer Tools

| Tool | Purpose |
|:-----|:--------|
| VS Code | Primary IDE |
| Git & GitHub | Version control |
| MongoDB Compass | Database GUI |
| Postman | API testing |

---

## 🎯 Key Features

### 🎤 AI Mock Interview Engine
- **Conversational chat-style interview** with real-time AI evaluation after every answer
- **Dual AI scoring** — Gemini for structured grading, Groq for instant conversational feedback
- **Score out of 100** per answer with strengths, weaknesses, improvements, and ideal approach
- **AI follow-up questions** — Adaptive probing based on your answers
- **AI hints system** — Request hints when stuck (with score penalty for fairness)
- **Time pressure awareness** — AI factors in how quickly you answered

### 🎯 Customizable Interview Sessions
- **Role-based questions** — Data Science, Web Dev, Python, HR, DevOps, System Design
- **Difficulty levels** — Easy, Medium, Hard
- **Experience levels** — Fresher, Junior, Mid-Level, Senior
- **Company-specific prep** — Tailored questions for Google, Amazon, Meta, Microsoft, TCS, Infosys, etc.
- **Interview styles** — Technical, Behavioral (STAR), System Design, Mixed

### 📊 Student Dashboard
- Track all past interviews with scores and detailed feedback
- **Average score**, **daily streak**, and **best role** stat cards
- **Score trend charts** powered by Chart.js
- Recent interview history with drill-down into per-question results

### 📚 Dataset Practice Mode
- Practice from curated question datasets (CSV, PDF, TXT upload support)
- Per-question similarity scoring and ideal answer guidelines
- Separate practice sessions with dedicated result pages

### 📁 Google Drive Integration
- Connect your Google Drive account
- Browse, search, and manage study materials directly from the platform
- Upload and organize interview prep resources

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
- **Platform Settings** — Global configuration and maintenance mode

### 🚨 Error Handling
- Custom 404 and 500 error pages
- Maintenance mode page with countdown timer

---

## 📂 Project Structure

```
CrackAI/
├── server.ts                      # 🚀 Main Express + TypeScript server (2100+ lines)
├── vite.config.ts                 # ⚡ Vite build configuration with Tailwind CSS v4
├── tsconfig.json                  # 📘 TypeScript compiler options
├── package.json                   # 📦 Node.js dependencies and scripts
├── index.html                     # 🏠 React entry point
├── .env.example                   # 🔐 Environment variable template
├── .gitignore                     # 🙈 Git ignore rules
│
├── src/                           # ⚛️  React source (interactive components)
│   ├── App.tsx
│   ├── main.tsx
│   └── index.css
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
│   │   ├── dashboard.html
│   │   ├── start.html
│   │   ├── session.html
│   │   ├── result.html
│   │   ├── ai-interview.html
│   │   ├── ai-session.html
│   │   ├── ai-result.html
│   │   ├── practice.html
│   │   ├── practice-session.html
│   │   ├── practice-result.html
│   │   ├── history.html
│   │   ├── profile.html
│   │   └── drive.html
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
│       └── drive-auth.js          #     ↳ Google Drive OAuth client
│
├── backend/                       # 🐍 Python AI microservice
│   ├── app.py                     #     ↳ Flask application entry point
│   ├── requirements.txt           #     ↳ Python dependencies
│   ├── .env                       #     ↳ Backend environment variables
│   ├── db.ts                      #     ↳ Mongoose connection config
│   ├── models.ts                  #     ↳ Mongoose schemas (User, Question, etc.)
│   ├── seed.ts                    #     ↳ Database seed script
│   ├── routes/
│   │   └── ai_interview.py        #     ↳ AI interview API routes (Flask Blueprint)
│   ├── services/
│   │   └── groq_services.py       #     ↳ Groq LLaMA 3 API integration
│   └── datasets/                  #     ↳ Interview question datasets
│       ├── Software Questions.csv
│       ├── test_dataset.csv
│       ├── questions_txt.txt
│       ├── questions1.pdf
│       ├── questions2.pdf
│       └── uploads/               #     ↳ User-uploaded dataset files
│
└── metadata.json                  # 📋 AI Studio applet metadata
```

---

## ⚡ Getting Started

### Prerequisites

| Requirement | Version |
|:------------|:--------|
| [Node.js](https://nodejs.org/) | ≥ 18.0.0 |
| [Python](https://www.python.org/) | ≥ 3.9 |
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

**3. Set up the Python AI microservice**

```bash
cd backend
python -m venv venv

# Windows
venv\Scripts\activate

# macOS / Linux
source venv/bin/activate

pip install -r requirements.txt
cd ..
```

### Environment Variables

Create a `backend/.env` file with the following:

```env
# MongoDB connection string (Atlas or local)
MONGO_URI=your_mongodb_atlas_connection_string

# Groq API key for LLaMA 3 (get from https://console.groq.com)
GROQ_API_KEY=your_groq_api_key

# Application secret key for session management
SECRET_KEY=your_secret_key
```

Create a root `.env.example` (or configure via AI Studio secrets) for Gemini:

```env
# Google Gemini API key (get from https://aistudio.google.com)
GEMINI_API_KEY=your_gemini_api_key

# Application URL (auto-injected in AI Studio)
APP_URL=http://localhost:3000
```

### Database Seeding

Populate the database with sample users, questions, and interview history:

```bash
npx tsx backend/seed.ts
```

> **Default accounts after seeding:**
>
> | Role | Email | Password |
> |:-----|:------|:---------|
> | Student | `student@example.com` | `student` |
> | Admin | `admin@example.com` | `admin` |

### Running the Application

**Start the main server** (Express + TypeScript):

```bash
npm run dev
```

> The main application will be available at **http://localhost:3000**

**Start the AI microservice** (Flask + Groq) — in a separate terminal:

```bash
cd backend
venv\Scripts\activate       # Windows
# source venv/bin/activate  # macOS / Linux
python app.py
```

> The AI microservice will run on **http://localhost:5000**

---

## 🧩 MongoDB Collections

| Collection | Description |
|:-----------|:------------|
| `users` | Student and admin accounts — name, email, password, role, target role, streak, join date |
| `questions` | Interview questions — role, difficulty, question text, ideal answer, source dataset |
| `interviewattempts` | All interview attempts — scores, per-question feedback, strengths, weaknesses, duration |
| `announcements` | Platform-wide notices — title, description, date, icon, new/read status |
| `uploadeddatasets` | Metadata for admin-uploaded datasets — filename, date, question count |

---

## 🤖 AI Integration

CrackAI uses a **dual AI architecture** for maximum performance and accuracy:

### Google Gemini (`gemini-3.5-flash`)

Used in the **main Express server** for structured interview grading:

- Evaluates all candidate answers after an interview session
- Returns JSON with overall score, strengths, weaknesses, and per-question feedback
- Uses structured output schema for reliable, parseable responses
- Handles dataset-based practice session evaluation

### Groq LLaMA 3 (`llama3-8b-8192`)

Used in the **Flask AI microservice** for real-time conversational features:

| Feature | Endpoint | Description |
|:--------|:---------|:------------|
| **Answer Evaluation** | `POST /api/ai-interview/evaluate` | Score + strengths + improvements + ideal approach |
| **Question Generation** | Internal function | Role/difficulty/experience/company-aware generation |
| **Follow-up Questions** | `POST /api/ai-interview/followup` | Adaptive probing based on candidate's answer |
| **Hints** | `POST /api/ai-interview/hint` | Contextual hints with score penalty |
| **Final Assessment** | Internal function | Comprehensive end-of-session summary |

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
| AI Interview Session | ![Session](screenshots/session.png) |
| Interview Result | ![Result](screenshots/result.png) |
| Admin Panel | ![Admin](screenshots/admin.png) |
| Analytics | ![Analytics](screenshots/analytics.png) |
-->

---

## 🗺️ Roadmap

- [ ] 🎥 **Face-to-face mock interview** — Video call with real-time AI analysis
- [ ] 🏢 **Company-specific interview prep** — TCS, Infosys, Google, Amazon, Microsoft, Meta
- [ ] 📄 **Resume analyzer & ATS score checker** — AI-powered resume feedback
- [ ] 🏆 **Leaderboard & peer comparison** — Compete with other candidates
- [ ] 📱 **Mobile app version** — React Native cross-platform app
- [ ] 🎙️ **Voice-to-text interview mode** — Answer questions by speaking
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
