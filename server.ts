import express from 'express';
import path from 'path';
import fs from 'fs';
import cookieParser from 'cookie-parser';
import nunjucks from 'nunjucks';
import { GoogleGenAI, Type } from "@google/genai";
import multer from 'multer';
import { PDFParse } from 'pdf-parse';
import dotenv from 'dotenv';
import { OAuth2Client } from 'google-auth-library';
import bcrypt from 'bcryptjs';
import { connectDB } from './backend/db.js';
import { User as UserModel, QuestionModel, UploadedDatasetModel, InterviewAttemptModel, AnnouncementModel, FeedbackModel, PlatformSettingsModel } from './backend/models.js';

// Load root .env
dotenv.config({ path: path.join(process.cwd(), '.env') });

// Connect to MongoDB
connectDB();

const app = express();
const PORT = 3000;

// Memory storage for file uploads.
// Note: On Vercel serverless, the hard limit is 4.5MB. Locally this supports up to 100MB.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 100 * 1024 * 1024 } // 100 MB max
});

// Body Parsers & Cookie Parser
// NOTE: These limits apply locally or on a standard VPS. Vercel enforces a hard 4.5MB limit.
app.use(express.urlencoded({ extended: true, limit: '200mb' }));
app.use(express.json({ limit: '200mb' }));
app.use(cookieParser());

// Serve Static Assets from /public
// Serve uploaded logo as dynamic favicon
app.get(['/favicon.ico', '/public/favicon.png', '/public/favicon.ico'], async (req, res) => {
  try {
    const settings = await PlatformSettingsModel.findOne({ id: 'global' });
    if (settings && settings.logo_base64) {
      // Extract mime type (e.g., image/png, image/jpeg)
      const match = settings.logo_base64.match(/^data:(image\/\w+);base64,/);
      const mimeType = match ? match[1] : 'image/png';

      const base64Data = settings.logo_base64.replace(/^data:image\/\w+;base64,/, '');
      const imgBuffer = Buffer.from(base64Data, 'base64');

      res.writeHead(200, {
        'Content-Type': mimeType,
        'Content-Length': imgBuffer.length,
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Pragma': 'no-cache',
        'Expires': '0'
      });
      res.end(imgBuffer);
      return;
    }
  } catch (err) {
    console.error('Favicon error:', err);
  }

  // Fallback to default Brain SVG if no logo is uploaded
  const fallbackSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#7C3AED" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Z"/><path d="M12 5a3 3 0 1 1 5.997.125 4 4 0 0 1 2.526 5.77 4 4 0 0 1-.556 6.588A4 4 0 1 1 12 18Z"/><path d="M15 13a4.5 4.5 0 0 1-3-4 4.5 4.5 0 0 1-3 4"/><path d="M17.599 6.5a3 3 0 0 0 .399-1.375"/></svg>`;
  res.writeHead(200, {
    'Content-Type': 'image/svg+xml',
    'Content-Length': Buffer.byteLength(fallbackSvg),
    'Cache-Control': 'no-cache, no-store, must-revalidate'
  });
  res.end(fallbackSvg);
});

app.use('/public', express.static(path.join(process.cwd(), 'public')));

// Set up Nunjucks (Jinja2 equivalent for Express)
const env = nunjucks.configure('templates', {
  autoescape: true,
  express: app,
  noCache: true
});

// Register missing 'tojson' filter used by Student Dashboard templates
env.addFilter('tojson', function (val: any) {
  return JSON.stringify(val);
});

// Implement Jinja2 url_for mapping
env.addGlobal('url_for', (name: string) => {
  const routes: Record<string, string> = {
    'home': '/',
    'login': '/auth/login',
    'register': '/auth/register',
    'dashboard': '/student/dashboard',
    'start_interview': '/student/start',
    'skill_drills': '/student/practice',
    'resume_interview': '/student/resume-interview',
    'resume_analyzer': '/student/resume-analyzer',
    'interview_session': '/student/session',
    'interview_result': '/student/result',
    'interview_history': '/student/history',
    'profile': '/student/profile',
    'drive': '/student/drive',
    'developer': '/student/developer',
    'notices': '/student/notices',
    'admin_dashboard': '/admin/dashboard',
    'admin_users': '/admin/users',
    'admin_questions': '/admin/questions',
    'admin_analytics': '/admin/analytics',
    'admin_announcements': '/admin/announcements',
    'admin_ai_settings': '/admin/ai-settings',
    'admin_feedback': '/admin/feedback',
    'admin_settings': '/admin/settings',
    'logout': '/logout',
    'contact': '/contact',
    'forgot_password': '/auth/forgot-password',
    'reset_password': '/auth/reset-password',
    'reset_password_success': '/auth/reset-success'
  };
  return routes[name] || '#';
});

// Lazy initialize Gemini AI Client
let aiClient: GoogleGenAI | null = null;
function getAiClient(): GoogleGenAI | null {
  if (!aiClient) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (apiKey && apiKey !== "MY_GEMINI_API_KEY") {
      aiClient = new GoogleGenAI({
        apiKey: apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          }
        }
      });
    }
  }
  return aiClient;
}

// Interfaces
interface User {
  id: string;
  name: string;
  email: string;
  password?: string;
  role: 'student' | 'admin';
  target_role?: string;
  streak?: number;
  joined_date: string;
}

interface Question {
  id: string;
  role: string;
  difficulty: 'Easy' | 'Medium' | 'Hard' | string;
  text: string;
  ideal: string;
  source_dataset_id?: string;
}

interface UploadedDataset {
  id: string;
  filename: string;
  date: string;
  count: number;
}

interface InterviewAttempt {
  id: string;
  user_email: string;
  date: string;
  role: string;
  difficulty: string;
  num_questions: number;
  duration: string;
  score: number;
  details: {
    score: number;
    strengths: string[];
    weaknesses: string[];
    questions_feedback: {
      question: string;
      user_answer: string;
      similarity: number;
      feedback: string;
      ideal_guide: string;
    }[];
  };
}

const pendingUploads = new Map<string, Question[]>();

// Global Session Resolver Middleware
app.use(async (req, res, next) => {
  const authUserEmail = req.cookies.auth_user;
  if (authUserEmail) {
    if (process.env.ADMIN_EMAIL && authUserEmail === process.env.ADMIN_EMAIL) {
      res.locals.user = {
        name: 'Super Admin',
        email: process.env.ADMIN_EMAIL,
        role: 'admin'
      };
    } else {
      try {
        const user = await UserModel.findOne({ email: authUserEmail });
        if (user) {
          const today = new Date().toISOString().split('T')[0];
          if (user.last_login_date !== today) {
            const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];
            if (user.last_login_date === yesterday) {
              user.streak = (user.streak || 0) + 1;
            } else {
              user.streak = 1; // Reset or first login
            }
            user.last_login_date = today;
            await user.save();
          }
        }
        res.locals.user = user;
      } catch (err) {
        console.error('Session resolver error:', err);
        res.locals.user = null;
      }
    }
  } else {
    res.locals.user = null;
  }

  // Load Global Platform Settings
  try {
    let settings = await PlatformSettingsModel.findOne({ id: 'global' });
    if (!settings) {
      settings = await PlatformSettingsModel.create({ id: 'global' });
    }
    res.locals.platform_settings = settings;
  } catch (err) {
    res.locals.platform_settings = { platform_name: 'CrackAI' };
  }

  res.locals.is_dashboard = false; // Default layout is public
  next();
});

// Authentication Guard Middlewares
function requireStudent(req: any, res: any, next: any) {
  if (res.locals.platform_settings && res.locals.platform_settings.maintenance_mode) {
    return res.redirect('/maintenance');
  }
  if (!res.locals.user) {
    return res.redirect('/auth/login');
  }
  if (res.locals.user.role !== 'student') {
    return res.redirect('/auth/login?error=unauthorized');
  }
  res.locals.is_dashboard = true;
  next();
}

function requireAdmin(req: any, res: any, next: any) {
  if (!res.locals.user) {
    return res.redirect('/auth/login');
  }
  if (res.locals.user.role !== 'admin') {
    return res.redirect('/auth/login?error=unauthorized_admin');
  }
  res.locals.is_dashboard = true;
  next();
}

function requireAuth(req: any, res: any, next: any) {
  if (res.locals.platform_settings && res.locals.platform_settings.maintenance_mode && res.locals.user?.role !== 'admin') {
    return res.redirect('/maintenance');
  }
  if (!res.locals.user) {
    return res.redirect('/auth/login');
  }
  res.locals.is_dashboard = true;
  next();
}

// Grading AI and Fallback logic
async function evaluateInterviewWithGemini(
  role: string,
  difficulty: string,
  questions_list: string[],
  user_answers: string[],
  resumeContext?: string
) {
  const ai = getAiClient();
  if (!ai) {
    throw new Error("No Gemini client configured");
  }

  let promptPrefix = `You are an expert technical interviewer and AI grader.
Evaluate the following candidate's answers for a ${role} (${difficulty}) mock interview.`;

  if (resumeContext) {
    promptPrefix += `\n\nThe candidate provided the following resume profile which you should use as context for their background and experience level:\n${resumeContext}`;
  }

  const contents = `
${promptPrefix}

Questions and Candidate Answers:
${questions_list.map((q, i) => `
Question ${i + 1}: ${q}
Candidate Answer ${i + 1}: ${user_answers[i] || "(No answer provided)"}
`).join("\n")}

Provide an objective assessment. Rate the overall candidate score from 0 to 100 based on accuracy, correct terminology, completeness, and structure.
For each question, compute the similarity score (how close their answer is to an ideal model answer) from 0 to 100, and provide constructive feedback and brief ideal model answer guidelines.
  `;

  const response = await ai.models.generateContent({
    model: "gemini-3.5-flash",
    contents: contents,
    config: {
      systemInstruction: "You are an objective engineering grader that evaluates candidate answers for structured, vocabulary-dense technical assessments. Always output responses matching the requested JSON schema exactly.",
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          score: { type: Type.INTEGER, description: "Overall score from 0 to 100." },
          strengths: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: "2 to 3 bullet points highlighting what the candidate explained well."
          },
          weaknesses: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: "2 to 3 bullet points highlighting conceptual gaps, omissions, or style flaws."
          },
          questions_feedback: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                question: { type: Type.STRING },
                user_answer: { type: Type.STRING },
                similarity: { type: Type.INTEGER, description: "Similarity match percentage from 0 to 100." },
                feedback: { type: Type.STRING, description: "Helpful suggestions to improve the candidate's answer." },
                ideal_guide: { type: Type.STRING, description: "Best-practice keywords, concept guides, or code patterns." }
              },
              required: ["question", "user_answer", "similarity", "feedback", "ideal_guide"]
            }
          }
        },
        required: ["score", "strengths", "weaknesses", "questions_feedback"]
      }
    }
  });

  if (!response.text) {
    throw new Error("Empty response from Gemini API");
  }

  return JSON.parse(response.text.trim());
}

async function fallbackEvaluateInterview(
  role: string,
  difficulty: string,
  questions_list: string[],
  user_answers: string[]
) {
  const questions_feedback = [];

  for (let i = 0; i < questions_list.length; i++) {
    const q = questions_list[i];
    const ans = user_answers[i] || "";
    const len = ans.trim().length;
    let similarity = 0;
    let feedback = "";
    let ideal_guide = "";

    // Find ideal guideline from MongoDB question repo
    const repoMatch = await QuestionModel.findOne({ text: q });
    ideal_guide = repoMatch ? repoMatch.ideal : "Should outline the core architectural layers, lifecycle hooks, optimization tricks, and standard use cases.";

    if (len === 0) {
      similarity = 0;
      feedback = "You did not provide an answer. In a real interview, even a partial or conversational explanation is better than silence. Try to state what you know or outline a basic strategy.";
    } else if (len < 50) {
      similarity = Math.floor(40 + Math.random() * 15);
      feedback = "Your response is extremely brief. While correct in tone, it lacks the technical density and detailed vocabulary expected for this role. Expand on your definitions with concrete scenarios.";
    } else {
      similarity = Math.min(95, Math.floor(65 + Math.random() * 25));
      feedback = "Solid effort. You laid out a clean logical sequence. To optimize further, speak more to complexity boundaries (Big O), edge cases, and real-world system testing.";
    }

    questions_feedback.push({
      question: q,
      user_answer: ans,
      similarity,
      feedback,
      ideal_guide
    });
  }

  const totalSim = questions_feedback.reduce((sum, item) => sum + item.similarity, 0);
  const score = questions_feedback.length > 0 ? Math.round(totalSim / questions_feedback.length) : 0;

  const strengths = [
    `Demonstrated good practical alignment with ${role} paradigms.`,
    "Constructed coherent logical flows for problem scenarios.",
    "Mentioned core execution lifecycles and component boundaries."
  ];

  const weaknesses = [
    "Could discuss memory layouts or big O performance metrics in deeper detail.",
    "Needs more concrete testing assertions and exception-handling coverage.",
    "Try to incorporate standard enterprise terminology more densely."
  ];

  return {
    score,
    strengths,
    weaknesses,
    questions_feedback
  };
}



app.get('/', (req, res) => {
  // If the user is already logged in, redirect them to their dashboard
  if (res.locals.user) {
    if (res.locals.user.role === 'admin') {
      return res.redirect('/admin/dashboard');
    }
    return res.redirect('/student/dashboard');
  }
  // Otherwise, show the public landing page
  res.render('index.html', {
    contact_success: req.query.contact_success === '1'
  });
});

// ROUTE 2: Authentication - Login
app.get('/auth/login', (req, res) => {
  let errorMsg = '';
  if (req.query.error === 'unauthorized') {
    errorMsg = 'Please log in as a student to access the dashboard.';
  } else if (req.query.error === 'unauthorized_admin') {
    errorMsg = 'Administrative credentials are required for that panel.';
  } else if (req.query.error === 'google_failed') {
    errorMsg = 'Google Sign-In failed. Please try again.';
  }
  res.render('auth/login.html', {
    error: errorMsg,
    google_client_id: process.env.GOOGLE_CLIENT_ID
  });
});

app.post('/auth/login', async (req, res) => {
  const { email, password } = req.body;
  try {
    if (process.env.ADMIN_EMAIL && email === process.env.ADMIN_EMAIL && password === process.env.ADMIN_PASSWORD) {
      res.cookie('auth_user', email, { httpOnly: true });
      return res.redirect('/admin/dashboard');
    }

    const user = await UserModel.findOne({ email });

    if (user) {
      const isMatch = await bcrypt.compare(password, user.password);
      
      if (!isMatch && user.password === password) {
        // Silent Migration: The password matches plaintext but isn't hashed yet
        const newHash = await bcrypt.hash(password, 10);
        await UserModel.findOneAndUpdate({ email }, { password: newHash });
        // Proceed with login
      } else if (!isMatch) {
        return res.render('auth/login.html', { error: 'Invalid email or password combination.', email });
      }

      if (user.is_suspended) {
        return res.render('auth/login.html', { error: 'Your account has been suspended. Please contact the administrator.', email });
      }
      res.cookie('auth_user', user.email, { httpOnly: true });
      if (user.role === 'admin') {
        res.redirect('/admin/dashboard');
      } else {
        res.redirect('/student/dashboard');
      }
    } else {
      res.render('auth/login.html', { error: 'Invalid email or password combination.', email });
    }
  } catch (err) {
    console.error(err);
    res.render('auth/login.html', { error: 'Internal server error.', email });
  }
});

// ROUTE: Authentication - Google Sign-In
app.post('/auth/google', async (req, res) => {
  const token = req.body.credential;
  if (!token) return res.redirect('/auth/login?error=invalid_token');

  try {
    const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);
    const ticket = await client.verifyIdToken({
      idToken: token,
      audience: process.env.GOOGLE_CLIENT_ID,
    });
    const payload = ticket.getPayload();
    if (!payload || !payload.email) throw new Error("Invalid token payload");

    const email = payload.email;
    const name = payload.name || 'Student';

    if (process.env.ADMIN_EMAIL && email === process.env.ADMIN_EMAIL) {
      res.cookie('auth_user', email, { httpOnly: true });
      return res.redirect('/admin/dashboard');
    }

    let user = await UserModel.findOne({ email });

    // Auto-register if user doesn't exist
    if (!user) {
      user = await UserModel.create({
        id: "user-google-" + Date.now(),
        name: name,
        email: email,
        password: '', // Blank password for OAuth users
        role: 'student',
        target_role: 'General',
        streak: 1,
        joined_date: new Date().toLocaleDateString()
      });
    }

    // Log the user in securely via cookies
    res.cookie('auth_user', user.email, { httpOnly: true });
    res.redirect('/student/dashboard');
  } catch (error) {
    console.error('Google Auth Error:', error);
    res.redirect('/auth/login?error=google_failed');
  }
});

// ROUTE 3: Authentication - Register
app.get('/auth/register', (req, res) => {
  res.render('auth/register.html', {
    google_client_id: process.env.GOOGLE_CLIENT_ID
  });
});

app.post('/auth/register', async (req, res) => {
  const { name, email, target_role, password } = req.body;
  try {
    const exists = await UserModel.findOne({ email });

    if (exists) {
      res.render('auth/register.html', { error: 'An account with that email already exists.', google_client_id: process.env.GOOGLE_CLIENT_ID });
    } else {
      const hashedPassword = await bcrypt.hash(password, 10);
      const newUser = await UserModel.create({
        id: "user-" + Date.now(),
        name,
        email,
        password: hashedPassword,
        role: 'student',
        target_role,
        streak: 1,
        last_login_date: new Date().toISOString().split('T')[0],
        joined_date: new Date().toISOString().split('T')[0]
      });
      res.cookie('auth_user', newUser.email, { httpOnly: true });
      res.redirect('/student/dashboard');
    }
  } catch (err) {
    console.error(err);
    res.render('auth/register.html', { error: 'Internal server error.' });
  }
});

// ROUTE: Forgot Password
app.get('/auth/forgot-password', (req, res) => {
  res.render('auth/forgot-password.html');
});

// ROUTE: Reset Password
app.get('/auth/reset-password', (req, res) => {
  res.render('auth/reset-password.html');
});

// ROUTE: Reset Password Success
app.get('/auth/reset-success', (req, res) => {
  res.render('auth/reset-success.html');
});

// ROUTE 4: Authentication - Logout
app.get('/logout', (req, res) => {
  res.clearCookie('auth_user');
  res.redirect('/');
});

app.get('/student/dashboard', requireStudent, async (req, res) => {
  const email = res.locals.user.email;
  try {
    const studentHistory = await InterviewAttemptModel.find({ user_email: email });
    const announcements = await AnnouncementModel.find({});

    // Calculate average score
    let avg_score = 0;
    if (studentHistory.length > 0) {
      const sum = studentHistory.reduce((s, h) => s + h.score, 0);
      avg_score = Math.round(sum / studentHistory.length);
    }

    // Find Best Role (highest score)
    let best_role = 'N/A';
    if (studentHistory.length > 0) {
      let topScore = -1;
      studentHistory.forEach(h => {
        if (h.score > topScore) {
          topScore = h.score;
          best_role = h.role;
        }
      });
    }

    const stats = {
      total_interviews: studentHistory.length,
      avg_score,
      best_role
    };

    // Compile line chart data points (recent 5 scores in chronological order)
    const orderedHistory = [...studentHistory].reverse(); // newest to oldest
    const chart_labels = orderedHistory.slice(0, 5).reverse().map(h => h.date);
    const chart_data = orderedHistory.slice(0, 5).reverse().map(h => h.score);

    res.render('student/dashboard.html', {
      active_page: 'dashboard',
      stats,
      history: orderedHistory,
      chart_labels,
      chart_data,
      announcements
    });
  } catch (err) {
    console.error(err);
    res.redirect('/auth/login');
  }
});

// ROUTE 6: Configure / Start Interview
app.get('/student/start', requireStudent, (req, res) => {
  res.render('student/start.html', { active_page: 'start_interview' });
});

// ROUTE 7: Active Interview Session Cockpit (renders after starting config)
app.post('/student/session', requireStudent, async (req, res) => {
  const { role, difficulty, num_questions } = req.body;
  const count = parseInt(num_questions) || 5;

  try {
    // Filter questions matching role and difficulty, fallback to matching role
    let matchedQs = await QuestionModel.find({ role, difficulty });
    if (matchedQs.length === 0) {
      matchedQs = await QuestionModel.find({ role });
    }
    if (matchedQs.length === 0) {
      matchedQs = await QuestionModel.find({});
    }

    // Shuffle & slice count
    const shuffled = [...matchedQs].sort(() => 0.5 - Math.random());
    const selectedQs = shuffled.slice(0, count).map(q => q.text);

    // Fallback if not enough matching questions in repository
    while (selectedQs.length < count) {
      selectedQs.push(`Discuss standard architectural trade-offs when optimizing a highly concurrent, memory-dense production service for ${role}.`);
    }

    res.render('student/session.html', {
      role,
      difficulty,
      num_questions: count,
      questions: selectedQs
    });
  } catch (err) {
    console.error(err);
    res.redirect('/student/dashboard');
  }
});

// ROUTE 8: Submit Interview Answers (processes grading & redirects to results)
app.post('/student/submit', requireStudent, async (req, res) => {
  const { role, difficulty, num_questions, answers } = req.body;
  const parsedAnswers = JSON.parse(answers || '[]');
  const finalRole = (role && String(role).trim()) ? String(role).trim() : 'General';
  const finalDiff = (difficulty && String(difficulty).trim()) ? String(difficulty).trim() : 'Medium';

  try {
    let matchedQs = await QuestionModel.find({ role: finalRole, difficulty: finalDiff });
    if (matchedQs.length === 0) {
      matchedQs = await QuestionModel.find({ role: finalRole });
    }
    if (matchedQs.length === 0) {
      matchedQs = await QuestionModel.find({});
    }

    // Reconstruct exact question text based on answers length
    const questions_list: string[] = [];
    for (let i = 0; i < parsedAnswers.length; i++) {
      questions_list.push(matchedQs[i % matchedQs.length]?.text || "Describe ideal architectures.");
    }

    let resultDetails;
    try {
      const ai = getAiClient();
      if (ai) {
        resultDetails = await evaluateInterviewWithGemini(finalRole, finalDiff, questions_list, parsedAnswers);
      } else {
        resultDetails = await fallbackEvaluateInterview(finalRole, finalDiff, questions_list, parsedAnswers);
      }
    } catch (err) {
      console.error("AI evaluation failed, falling back", err);
      resultDetails = await fallbackEvaluateInterview(finalRole, finalDiff, questions_list, parsedAnswers);
    }

    const newAttemptId = "attempt-" + Date.now();
    await InterviewAttemptModel.create({
      id: newAttemptId,
      user_email: res.locals.user.email,
      date: new Date().toISOString().split('T')[0],
      role: finalRole,
      difficulty: finalDiff,
      num_questions: parseInt(num_questions) || parsedAnswers.length || 5,
      duration: `${Math.floor(8 + Math.random() * 12)} mins`,
      score: resultDetails.score || 0,
      details: resultDetails
    });

    // Award streak increment (Removed - now handled daily on login)

    res.redirect(`/student/result?id=${newAttemptId}`);
  } catch (err) {
    console.error(err);
    res.redirect('/student/dashboard');
  }
});

// ROUTE 9: Interview Feedback / Result Page
app.get('/student/result', requireStudent, async (req, res) => {
  const attemptId = req.query.id as string;
  try {
    const attempt = await InterviewAttemptModel.findOne({ id: attemptId, user_email: res.locals.user.email });

    if (!attempt) {
      return res.redirect('/student/dashboard');
    }

    res.render('student/result.html', {
      result: attempt.details,
      attempt: attempt
    });
  } catch (err) {
    console.error(err);
    res.redirect('/student/dashboard');
  }
});

// ROUTE 10: Complete Historical List
app.get('/student/history', requireStudent, async (req, res) => {
  const email = res.locals.user.email;
  try {
    const studentHistory = await InterviewAttemptModel.find({ user_email: email });

    res.render('student/history.html', {
      active_page: 'interview_history',
      history: studentHistory.reverse()
    });
  } catch (err) {
    console.error(err);
    res.redirect('/student/dashboard');
  }
});

// ROUTE 11: Candidate Profile View / Edit Form
app.get('/student/profile', requireStudent, (req, res) => {
  res.render('student/profile.html', { active_page: 'profile' });
});

app.post('/student/profile', requireStudent, async (req, res) => {
  const { action, name, email, target_role, current_password, new_password, confirm_new_password } = req.body;
  const user = res.locals.user;

  try {
    if (action === 'update_profile') {
      // Check if email already in use by another user
      const exists = await UserModel.findOne({ email: email, id: { $ne: user.id } });
      if (exists) {
        return res.render('student/profile.html', { active_page: 'profile', error: 'An account with that email already exists.' });
      }

      // Update cookies/session email if changed
      const oldEmail = user.email;

      await UserModel.findOneAndUpdate(
        { id: user.id },
        { name, email, target_role }
      );

      if (oldEmail !== email) {
        // Migrate history logs too
        await InterviewAttemptModel.updateMany(
          { user_email: oldEmail },
          { user_email: email }
        );
        res.cookie('auth_user', email, { maxAge: 1000 * 60 * 60 * 24, httpOnly: true });
      }

      res.render('student/profile.html', { active_page: 'profile', success: 'Profile details saved successfully.' });
    } else if (action === 'update_password') {
      const isMatch = await bcrypt.compare(current_password, user.password);
      const isPlaintextMatch = user.password === current_password;

      if (!isMatch && !isPlaintextMatch) {
        return res.render('student/profile.html', { active_page: 'profile', error: 'Incorrect current password specified.' });
      }
      if (new_password.length < 6) {
        return res.render('student/profile.html', { active_page: 'profile', error: 'New password must be at least 6 characters long.' });
      }
      if (new_password !== confirm_new_password) {
        return res.render('student/profile.html', { active_page: 'profile', error: 'New passwords do not match.' });
      }

      const hashedNewPassword = await bcrypt.hash(new_password, 10);
      await UserModel.findOneAndUpdate({ id: user.id }, { password: hashedNewPassword });
      res.render('student/profile.html', { active_page: 'profile', success: 'Password updated successfully.' });
    } else {
      res.redirect('/student/profile');
    }
  } catch (err) {
    console.error(err);
    res.render('student/profile.html', { active_page: 'profile', error: 'Internal server error.' });
  }
});

// ROUTE 12: Admin Dashboard
app.get('/admin/dashboard', requireAdmin, async (req, res) => {
  try {
    const total_users = await UserModel.countDocuments();
    const history = await InterviewAttemptModel.find({});
    const total_interviews = history.length;
    const avg_score = total_interviews > 0 ? Math.round(history.reduce((s, h) => s + h.score, 0) / total_interviews) : 0;

    // Calculate popular role
    const roleCounts: Record<string, number> = {};
    history.forEach(h => {
      roleCounts[h.role] = (roleCounts[h.role] || 0) + 1;
    });
    let popular_role = 'Data Science';
    let maxCount = -1;
    Object.keys(roleCounts).forEach(role => {
      if (roleCounts[role] > maxCount) {
        maxCount = roleCounts[role];
        popular_role = role;
      }
    });

    // Real dynamic date-based calculations
    const today = new Date().toISOString().split('T')[0];

    // Active users: Users joined today OR users who took an interview today
    const usersJoinedToday = await UserModel.countDocuments({ joined_date: { $regex: '^' + today } });
    const interviewsTodayList = history.filter(h => h.date.startsWith(today));
    const activeUserEmails = new Set(interviewsTodayList.map(h => h.user_email));

    // Since users joined today might not have taken interviews, let's roughly approximate active users
    const active_users_today = Math.max(usersJoinedToday, activeUserEmails.size);
    const interviews_today = interviewsTodayList.length;

    const admin_stats = {
      total_users,
      total_interviews,
      popular_role,
      avg_score,
      active_users_today,
      interviews_today
    };

    // Compile Chart data
    const admin_chart_labels = ["Data Science", "Web Dev", "Python", "HR"];
    const admin_chart_data = admin_chart_labels.map(role => {
      return history.filter(h => h.role === role).length;
    });

    const recent_users = await UserModel.find({}).sort({ _id: -1 }).limit(10);

    res.render('admin/dashboard.html', {
      active_page: 'admin_dashboard',
      page_title: 'Dashboard',
      admin_stats,
      admin_chart_labels,
      admin_chart_data,
      recent_users
    });
  } catch (err) {
    console.error(err);
    res.redirect('/auth/login');
  }
});

// ROUTE 13: Admin Searchable Users List
app.get('/admin/users', requireAdmin, async (req, res) => {
  try {
    const users = await UserModel.find({});
    const history = await InterviewAttemptModel.find({});

    // Populate registration counts and averages for each user in list
    const usersWithStats = users.map(u => {
      const uHistory = history.filter(h => h.user_email === u.email);
      const total_interviews = uHistory.length;
      const avg_score = total_interviews > 0 ? Math.round(uHistory.reduce((s, h) => s + h.score, 0) / total_interviews) : 0;

      return {
        ...u.toObject(),
        total_interviews,
        avg_score: total_interviews > 0 ? avg_score : null
      };
    });

    res.render('admin/users.html', {
      active_page: 'admin_users',
      page_title: 'Users',
      users: usersWithStats
    });
  } catch (err) {
    console.error(err);
    res.redirect('/admin/dashboard');
  }
});

app.post('/admin/users/toggle-suspend', requireAdmin, async (req, res) => {
  try {
    const { id } = req.body;
    const user = await UserModel.findOne({ id });
    if (user) {
      await UserModel.findOneAndUpdate({ id }, { is_suspended: !user.is_suspended });
    }
    res.redirect('/admin/users');
  } catch (err) {
    console.error(err);
    res.redirect('/admin/users');
  }
});

app.post('/admin/users/delete', requireAdmin, async (req, res) => {
  try {
    const { id } = req.body;
    await UserModel.findOneAndDelete({ id });
    res.redirect('/admin/users');
  } catch (err) {
    console.error(err);
    res.redirect('/admin/users');
  }
});

app.get('/admin/users/export', requireAdmin, async (req, res) => {
  try {
    const users = await UserModel.find({});
    const history = await InterviewAttemptModel.find({});

    let csv = 'Name,Email,Role,Joined Date,Status,Total Interviews,Avg Score\n';
    users.forEach(u => {
      const uHistory = history.filter(h => h.user_email === u.email);
      const total_interviews = uHistory.length;
      const avg_score = total_interviews > 0 ? Math.round(uHistory.reduce((s, h) => s + h.score, 0) / total_interviews) : 0;
      const status = u.is_suspended ? 'Suspended' : 'Active';
      csv += `"${u.name}","${u.email}","${u.target_role || 'N/A'}","${u.joined_date}","${status}",${total_interviews},${avg_score}\n`;
    });

    res.header('Content-Type', 'text/csv');
    res.attachment('users_export.csv');
    return res.send(csv);
  } catch (err) {
    console.error(err);
    res.redirect('/admin/users');
  }
});

// ROUTE 14: Admin Questions Repository (Add / Edit / Filter View)
app.get('/admin/questions', requireAdmin, async (req, res) => {
  try {
    const questions = await QuestionModel.find({});
    const uploadedDatasets = await UploadedDatasetModel.find({});

    const categoryCounts: Record<string, number> = {};
    questions.forEach(q => {
      const role = q.role || 'Uncategorized';
      categoryCounts[role] = (categoryCounts[role] || 0) + 1;
    });

    const categoryCountsArray = Object.entries(categoryCounts)
      .map(([role, count]) => ({ role, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 3);

    res.render('admin/questions.html', {
      active_page: 'admin_questions',
      page_title: 'Question Bank',
      questions,
      uploadedDatasets,
      categoryCounts: categoryCountsArray
    });
  } catch (err) {
    console.error(err);
    res.redirect('/admin/dashboard');
  }
});

// Add / Edit save endpoint
app.post('/admin/questions/save', requireAdmin, async (req, res) => {
  const { id, role, difficulty, text, ideal } = req.body;

  try {
    if (id) {
      // Edit action
      await QuestionModel.findOneAndUpdate(
        { id },
        { role, difficulty, text, ideal }
      );
    } else {
      // Add action
      await QuestionModel.create({
        id: "q-" + Date.now(),
        role,
        difficulty,
        text,
        ideal
      });
    }
    res.redirect('/admin/questions');
  } catch (err) {
    console.error(err);
    res.redirect('/admin/questions');
  }
});

// Delete endpoint
app.post('/admin/questions/delete', requireAdmin, async (req, res) => {
  const { id } = req.body;
  try {
    await QuestionModel.deleteOne({ id });
    res.redirect('/admin/questions');
  } catch (err) {
    console.error(err);
    res.redirect('/admin/questions');
  }
});

// Admin Dataset Delete endpoint
app.post('/admin/datasets/delete', requireAdmin, async (req, res) => {
  const { id } = req.body;
  try {
    await UploadedDatasetModel.deleteOne({ id });
    await QuestionModel.deleteMany({ source_dataset_id: id });
    res.redirect('/admin/questions');
  } catch (err) {
    console.error(err);
    res.redirect('/admin/questions');
  }
});

// ROUTE: Admin Analytics
app.get('/admin/analytics', requireAdmin, async (req, res) => {
  try {
    const history = await InterviewAttemptModel.find({});

    // Total interview minutes
    let totalMinutes = 0;
    history.forEach(h => {
      const minMatch = h.duration.match(/(\d+)/);
      if (minMatch) totalMinutes += parseInt(minMatch[1], 10);
    });

    const avgDuration = history.length > 0 ? Math.round(totalMinutes / history.length) : 0;
    const completionRate = 92.4; // Static for now unless we track drops

    // Role chart
    const rolesData: Record<string, number> = {};
    history.forEach(h => {
      rolesData[h.role] = (rolesData[h.role] || 0) + 1;
    });
    const rolesLabels = Object.keys(rolesData);
    const rolesCounts = Object.values(rolesData);

    // Scores chart
    const scoreSum: Record<string, number> = {};
    const scoreCount: Record<string, number> = {};
    history.forEach(h => {
      scoreSum[h.role] = (scoreSum[h.role] || 0) + h.score;
      scoreCount[h.role] = (scoreCount[h.role] || 0) + 1;
    });
    const avgScores = rolesLabels.map(r => Math.round(scoreSum[r] / scoreCount[r]));

    res.render('admin/analytics.html', {
      active_page: 'admin_analytics',
      page_title: 'Analytics',
      totalMinutes,
      avgDuration,
      completionRate,
      rolesLabels,
      rolesCounts,
      avgScores
    });
  } catch (err) {
    console.error(err);
    res.redirect('/admin/dashboard');
  }
});

// ROUTE: Admin Announcements
app.get('/admin/announcements', requireAdmin, async (req, res) => {
  try {
    const announcements = await AnnouncementModel.find({}).sort({ _id: -1 });
    res.render('admin/announcements.html', {
      active_page: 'admin_announcements',
      page_title: 'Announcements',
      announcements
    });
  } catch (err) {
    console.error(err);
    res.redirect('/admin/dashboard');
  }
});

app.post('/admin/announcements/save', requireAdmin, express.urlencoded({ extended: true }), async (req, res) => {
  try {
    const { title, description, icon, is_new } = req.body;
    await AnnouncementModel.create({
      id: `ann-${Date.now()}`,
      title,
      description,
      icon: icon || 'megaphone',
      is_new: is_new === 'true',
      date: new Date().toLocaleDateString()
    });
    res.redirect('/admin/announcements');
  } catch (err) {
    console.error(err);
    res.redirect('/admin/announcements');
  }
});

app.post('/admin/announcements/delete', requireAdmin, express.urlencoded({ extended: true }), async (req, res) => {
  try {
    await AnnouncementModel.deleteOne({ id: req.body.id });
    res.redirect('/admin/announcements');
  } catch (err) {
    console.error(err);
    res.redirect('/admin/announcements');
  }
});

// ROUTE: Admin AI Settings
app.get('/admin/ai-settings', requireAdmin, (req, res) => {
  res.render('admin/ai-settings.html', {
    active_page: 'admin_ai_settings',
    page_title: 'AI Settings'
  });
});

app.post('/admin/ai-settings/save', requireAdmin, express.urlencoded({ extended: true }), async (req, res) => {
  try {
    const { groq_model, temperature, max_tokens } = req.body;

    let updateData: any = {};
    if (groq_model) updateData.groq_model = groq_model;
    if (temperature) updateData.temperature = parseFloat(temperature);
    if (max_tokens) updateData.max_tokens = parseInt(max_tokens, 10);

    await PlatformSettingsModel.findOneAndUpdate(
      { id: 'global' },
      updateData,
      { upsert: true }
    );

    res.redirect('/admin/ai-settings');
  } catch (err) {
    console.error('[AI SETTINGS] Error saving settings:', err);
    res.redirect('/admin/ai-settings');
  }
});

// ROUTE: Admin Feedback
app.get('/admin/feedback', requireAdmin, async (req, res) => {
  try {
    const feedback_items = await FeedbackModel.find({}).sort({ _id: -1 });
    res.render('admin/feedback.html', {
      active_page: 'admin_feedback',
      page_title: 'Feedback',
      feedback_items
    });
  } catch (err) {
    console.error(err);
    res.redirect('/admin/dashboard');
  }
});

app.post('/admin/feedback/resolve', requireAdmin, express.urlencoded({ extended: true }), async (req, res) => {
  try {
    await FeedbackModel.findOneAndUpdate({ id: req.body.id }, { status: 'Resolved' });
    res.redirect('/admin/feedback');
  } catch (err) {
    console.error(err);
    res.redirect('/admin/feedback');
  }
});

app.post('/admin/feedback/delete', requireAdmin, express.urlencoded({ extended: true }), async (req, res) => {
  try {
    await FeedbackModel.deleteOne({ id: req.body.id });
    res.redirect('/admin/feedback');
  } catch (err) {
    console.error(err);
    res.redirect('/admin/feedback');
  }
});

// ROUTE: Admin Settings
app.get('/admin/settings', requireAdmin, (req, res) => {
  res.render('admin/settings.html', {
    active_page: 'admin_settings',
    page_title: 'Settings'
  });
});

const logoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 } // 2 MB max
});

app.post('/admin/settings/save', requireAdmin, logoUpload.single('logo_file'), async (req, res) => {
  try {
    const { platform_name, maintenance_mode } = req.body;

    let updateData: any = {};
    if (platform_name) updateData.platform_name = platform_name;
    updateData.maintenance_mode = maintenance_mode === 'true';

    // Handle logo upload
    if (req.file) {
      const base64Data = req.file.buffer.toString('base64');
      const mimeType = req.file.mimetype;
      updateData.logo_base64 = `data:${mimeType};base64,${base64Data}`;
    }

    await PlatformSettingsModel.findOneAndUpdate(
      { id: 'global' },
      updateData,
      { upsert: true }
    );

    res.redirect('/admin/settings');
  } catch (err) {
    console.error('[SETTINGS] Error saving settings:', err);
    res.redirect('/admin/settings');
  }
});

app.get('/admin/settings/remove-logo', requireAdmin, async (req, res) => {
  try {
    await PlatformSettingsModel.findOneAndUpdate(
      { id: 'global' },
      { $unset: { logo_base64: 1 } }
    );
    res.redirect('/admin/settings');
  } catch (err) {
    console.error('[SETTINGS] Error removing logo:', err);
    res.redirect('/admin/settings');
  }
});

// ROUTE 15: Public Contact Form Submission
app.post('/contact', express.urlencoded({ extended: true }), async (req, res) => {
  const { name, email, message } = req.body;
  console.log(`[CONTACT RECEIVED] Name: ${name}, Email: ${email}, Msg: ${message}`);

  try {
    await FeedbackModel.create({
      id: `fb-${Date.now()}`,
      user_email: email || name || 'Anonymous',
      type: 'Contact Form',
      message: message,
      date: new Date().toLocaleDateString(),
      status: 'Pending'
    });
  } catch (err) {
    console.error('[CONTACT] Failed to save feedback:', err);
  }

  res.redirect('/?contact_success=1#contact');
});

// ROUTE 17: Fetch Single Interview Feedback
app.get('/api/student/interview/:id', requireStudent, async (req, res) => {
  const attemptId = req.params.id;
  try {
    const attempt = await InterviewAttemptModel.findOne({ id: attemptId, user_email: res.locals.user.email });
    if (!attempt) {
      return res.status(404).json({ error: "Interview attempt not found" });
    }
    res.json(attempt);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ROUTE 18: Google Drive Student Hub
app.get('/student/drive', requireStudent, async (req, res) => {
  const email = res.locals.user.email;
  try {
    const studentHistory = await InterviewAttemptModel.find({ user_email: email }).sort({ _id: -1 });
    res.render('student/drive.html', {
      active_page: 'drive',
      history: studentHistory,
      google_client_id: process.env.GOOGLE_CLIENT_ID
    });
  } catch (err) {
    console.error(err);
    res.redirect('/student/dashboard');
  }
});

// ROUTE: Generate AI Study Plan for Google Sheets
app.get('/api/student/generate-study-plan', requireStudent, async (req, res) => {
  try {
    const history = await InterviewAttemptModel.find({ user_email: res.locals.user.email });
    if (!history || history.length === 0) {
      return res.status(400).json({ error: "No interview history found to generate a study plan." });
    }

    let allWeaknesses: string[] = [];
    history.forEach(h => {
      if (h.details && h.details.weaknesses) allWeaknesses.push(...h.details.weaknesses);
      if (h.details && h.details.lacking) allWeaknesses.push(...h.details.lacking);
    });

    const uniqueWeaknesses = [...new Set(allWeaknesses)].slice(0, 15).join(', ') || "General technical concepts";

    let planData;
    try {
      const ai = getAiClient();
      if (!ai) throw new Error("No Gemini client configured");
      const response = await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents: `Generate a 7-day technical study plan to address these weaknesses: ${uniqueWeaknesses}.`,
        config: {
          systemInstruction: "You are an expert technical tutor.",
          responseMimeType: "application/json",
          responseSchema: {
            type: "object",
            properties: {
              plan: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    day: { type: "integer" },
                    topic: { type: "string" },
                    concept: { type: "string" },
                    action: { type: "string" }
                  },
                  required: ["day", "topic", "concept", "action"]
                }
              }
            },
            required: ["plan"]
          }
        }
      });
      planData = JSON.parse(response.text());
    } catch (geminiErr) {
      console.error('Gemini study plan failed, trying Groq...', geminiErr);
      try {
        planData = await callGroqAPI([
          { role: 'system', content: 'You are an expert technical tutor. Always output valid JSON.' },
          { role: 'user', content: `Generate a 7-day technical study plan to address these weaknesses: ${uniqueWeaknesses}. Return JSON: {"plan": [{"day": <number>, "topic": "<string>", "concept": "<string>", "action": "<string>"}]}` }
        ]);
      } catch (err) {
        console.error('Groq study plan failed, using fallback', err);
        planData = {
          plan: [
            { day: 1, topic: "Fundamentals", concept: "Review basic concepts", action: "Read documentation" },
            { day: 2, topic: "Practice", concept: "Apply concepts", action: "Solve 2 problems" }
          ]
        };
      }
    }

    // Convert to CSV with proper escaping for quotes and newlines
    const escapeCsv = (str: any) => {
      if (str === null || str === undefined) return '""';
      const s = String(str);
      // Double up any quotes to escape them in CSV, and replace newlines with spaces
      return `"${s.replace(/"/g, '""').replace(/\n/g, ' ')}"`;
    };

    let csv = "Day,Topic,Concept to Review,Action Item\n";
    planData.plan.forEach((p: any) => {
      csv += `${p.day},${escapeCsv(p.topic)},${escapeCsv(p.concept)},${escapeCsv(p.action)}\n`;
    });

    res.send(csv);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ROUTE: Generate Proof of Skill Portfolio for Google Docs
app.get('/api/student/generate-portfolio', requireStudent, async (req, res) => {
  try {
    const history = await InterviewAttemptModel.find({ user_email: res.locals.user.email });
    if (!history || history.length === 0) {
      return res.status(400).json({ error: "No interviews found." });
    }

    const topInterviews = history.filter(h => h.score >= 70).sort((a, b) => b.score - a.score).slice(0, 3);
    if (topInterviews.length === 0) {
      return res.status(400).json({ error: "Need at least one interview with score >= 70 to generate a portfolio." });
    }

    const roles = [...new Set(topInterviews.map(h => h.role))].join(', ');
    const avgScore = Math.round(topInterviews.reduce((a, b) => a + b.score, 0) / topInterviews.length);

    let html = `
      <div style="font-family: 'Inter', 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 800px; margin: 0 auto; padding: 40px; color: #1f2937; line-height: 1.6;">
        <div style="text-align: center; border-bottom: 2px solid #4f46e5; padding-bottom: 20px; margin-bottom: 30px;">
          <h1 style="color: #4f46e5; font-size: 28px; margin: 0 0 10px 0;">Proof of Skill: Technical Portfolio</h1>
          <p style="font-size: 18px; margin: 0;"><strong>Candidate:</strong> ${res.locals.user.name}</p>
        </div>
        
        <div style="background-color: #f3f4f6; padding: 20px; border-radius: 8px; margin-bottom: 30px;">
          <h2 style="margin-top: 0; color: #374151; font-size: 18px; border-bottom: 1px solid #d1d5db; padding-bottom: 10px;">Executive Summary</h2>
          <table style="width: 100%; border-collapse: collapse; margin-top: 15px;">
            <tr>
              <td style="padding: 8px 0; font-weight: 600; width: 40%;">Primary Roles Assessed:</td>
              <td style="padding: 8px 0;">${roles}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; font-weight: 600;">Top Performance Average:</td>
              <td style="padding: 8px 0;"><span style="background-color: #dcfce7; color: #166534; padding: 4px 10px; border-radius: 12px; font-weight: bold;">${avgScore}%</span></td>
            </tr>
            <tr>
              <td style="padding: 8px 0; font-weight: 600;">Total Assessments Passed:</td>
              <td style="padding: 8px 0;">${topInterviews.length}</td>
            </tr>
          </table>
        </div>

        <h2 style="color: #111827; font-size: 22px; border-bottom: 2px solid #e5e7eb; padding-bottom: 10px; margin-bottom: 20px;">Verified Competencies & Detailed Feedback</h2>
    `;

    topInterviews.forEach(attempt => {
      html += `
        <div style="margin-bottom: 30px; padding: 25px; border: 1px solid #e5e7eb; border-radius: 10px; box-shadow: 0 2px 4px rgba(0,0,0,0.05); background-color: #ffffff;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 15px; border-bottom: 1px solid #f3f4f6; padding-bottom: 15px;">
            <h3 style="margin: 0; color: #4f46e5; font-size: 20px;">${attempt.role}</h3>
            <span style="background-color: #f3f4f6; padding: 4px 12px; border-radius: 12px; font-size: 14px; font-weight: 600; color: #4b5563;">Score: ${attempt.score}%</span>
          </div>
          <p style="font-size: 14px; color: #6b7280; margin-top: 0;"><strong>Date Assessed:</strong> ${new Date(attempt.date).toLocaleDateString()} &nbsp;|&nbsp; <strong>Difficulty:</strong> ${attempt.difficulty}</p>
          
          <div style="margin-top: 20px;">
            <h4 style="color: #059669; font-size: 16px; margin-bottom: 10px;">✅ Demonstrated Strengths</h4>
            <ul style="margin-top: 0; padding-left: 20px; color: #374151;">
              ${(attempt.details?.strengths || []).map((s: string) => `<li style="margin-bottom: 5px;">${s}</li>`).join('')}
            </ul>
          </div>

          <div style="margin-top: 20px;">
            <h4 style="color: #d97706; font-size: 16px; margin-bottom: 10px;">🎯 Areas for Growth</h4>
            <ul style="margin-top: 0; padding-left: 20px; color: #374151;">
              ${(attempt.details?.improvements || attempt.details?.lacking || []).map((s: string) => `<li style="margin-bottom: 5px;">${s}</li>`).join('')}
            </ul>
          </div>

          <div style="margin-top: 20px; background-color: #f8fafc; padding: 15px; border-left: 4px solid #3b82f6; border-radius: 4px;">
            <h4 style="color: #1e40af; font-size: 14px; margin: 0 0 5px 0;">AI Strategic Suggestion</h4>
            <p style="margin: 0; font-size: 14px; color: #334155;">${attempt.details?.suggestion || 'Continue practicing complex technical scenarios to build confidence.'}</p>
          </div>
        </div>
      `;
    });

    html += `
        <div style="text-align: center; margin-top: 40px; padding-top: 20px; border-top: 1px solid #e5e7eb;">
          <p style="font-size: 12px; color: #9ca3af; margin: 0;"><em>This document is an official transcript of technical competencies verified by the AI Mock Interview Platform.</em></p>
          <p style="font-size: 12px; color: #9ca3af; margin: 5px 0 0 0;">Generated on ${new Date().toLocaleDateString()}</p>
        </div>
      </div>
    `;

    res.send(html);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ============================================
// DATASET AND ML ENDPOINTS REPLACED BY MONGODB
// ============================================

// ============================================
// GROQ API INTEGRATION
// ============================================

const GROQ_API_KEY = process.env.GROQ_API_KEY || '';
const GROQ_PREFERRED_MODELS = [
  'llama-3.3-70b-versatile',
  'llama-3.1-8b-instant',
  'llama-3.1-70b-versatile',
  'gemma2-9b-it',
  'llama-3.2-3b-preview',
  'llama-3.2-1b-preview',
  'qwen-2.5-32b'
];

let cachedWorkingModel: string | null = null;

async function getWorkingGroqModel(): Promise<string> {
  if (cachedWorkingModel) return cachedWorkingModel;

  try {
    const res = await fetch('https://api.groq.com/openai/v1/models', {
      headers: { 'Authorization': `Bearer ${GROQ_API_KEY}` }
    });
    if (res.ok) {
      const data = await res.json();
      const available: string[] = (data.data || []).map((m: any) => m.id);

      // Find first preferred model that is available
      for (const pref of GROQ_PREFERRED_MODELS) {
        if (available.includes(pref)) {
          cachedWorkingModel = pref;
          console.log(`[GROQ] Selected supported chat model: ${cachedWorkingModel}`);
          return cachedWorkingModel;
        }
      }

      // Otherwise, filter for any valid chat-completion model (exclude whisper, guard, vision, tts, audio, embed)
      const validChatModel = available.find((id: string) =>
        !id.includes('whisper') &&
        !id.includes('guard') &&
        !id.includes('vision') &&
        !id.includes('orpheus') &&
        !id.includes('tts') &&
        !id.includes('embed') &&
        !id.includes('safeguard')
      );
      if (validChatModel) {
        cachedWorkingModel = validChatModel;
        console.log(`[GROQ] Fallback to available chat model: ${cachedWorkingModel}`);
        return cachedWorkingModel;
      }
    }
  } catch (err) {
    console.error('[GROQ] Model discovery error:', err);
  }

  cachedWorkingModel = 'llama-3.1-8b-instant';
  return cachedWorkingModel;
}

async function callGroqAPI(messages: { role: string; content: string }[], maxTokens = 1500): Promise<any> {
  if (!GROQ_API_KEY) {
    throw new Error('Groq API key not configured');
  }

  // Load Admin Platform Settings for overrides
  let model = await getWorkingGroqModel();
  let temp = 0.7;
  let tokens = maxTokens;
  try {
    const settings = await PlatformSettingsModel.findOne({ id: 'global' });
    if (settings) {
      // Validate model exists in available before overriding
      if (settings.groq_model && settings.groq_model !== 'llama-3.3-70b-versatile') {
        model = settings.groq_model;
      }
      if (settings.temperature) temp = settings.temperature;
      if (settings.max_tokens) tokens = settings.max_tokens;
    }
  } catch (err) {
    console.error('[GROQ] Failed to load PlatformSettingsModel', err);
  }

  console.log(`[GROQ] Calling Groq API with Model: ${model} | Temp: ${temp} | Tokens: ${tokens}`);

  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${GROQ_API_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: temp,
      max_tokens: tokens
    })
  });

  if (!response.ok) {
    const errorText = await response.text();
    const err = `Groq API error ${response.status} (${model}): ${errorText}`;
    fs.writeFileSync('groq_error.log', err);
    // Reset cache so we try discovery again next time
    cachedWorkingModel = null;
    throw new Error(err);
  }

  const data = await response.json();
  let content = data.choices?.[0]?.message?.content;
  if (!content) {
    fs.writeFileSync('groq_error.log', 'Empty response from Groq');
    throw new Error('Empty response from Groq');
  }

  // 1. Remove <think> blocks completely by splitting on the closing tag
  if (content.toLowerCase().includes('</think>')) {
    content = content.split(/<\/think>/i).pop() || content;
  }

  // 2. Bulletproof extraction: find the first { that results in valid JSON
  let parsed = null;
  let searchStartIndex = 0;
  let parseErrorToLog = null;
  
  while (searchStartIndex < content.length) {
    const startIdx = content.indexOf('{', searchStartIndex);
    if (startIdx === -1) break;
    
    const endIdx = content.lastIndexOf('}');
    if (endIdx > startIdx) {
      try {
        const potentialJson = content.substring(startIdx, endIdx + 1);
        parsed = JSON.parse(potentialJson);
        break; // Found a valid JSON object!
      } catch (e: any) {
        parseErrorToLog = e.message;
        searchStartIndex = startIdx + 1;
      }
    } else {
      break;
    }
  }

  if (parsed) {
    return parsed;
  } else {
    // If we get here, no valid JSON was found
    fs.writeFileSync('groq_error.log', `Failed to parse JSON: ${parseErrorToLog}\nContent:\n${content}`);
    console.error('[GROQ] Failed to parse JSON response:', content);
    throw new Error('Could not find valid JSON in response');
  }
}

// Extract profile from resume text using Groq
async function extractResumeProfile(resumeText: string, fallbackRole: string = 'Software Engineer'): Promise<any> {
  try {
    const result = await callGroqAPI([
      {
        role: 'system',
        content: 'You are an expert technical recruiter. Analyze the provided resume text and extract the candidate profile. Respond in valid JSON.'
      },
      {
        role: 'user',
        content: `Extract the following information from this resume:
1. Candidate's primary role/title (e.g., Frontend Developer, Data Scientist)
2. Years of experience (e.g., fresher, junior, mid, senior)
3. Key technical skills (up to 10)
4. Most notable projects or achievements (up to 3)

Resume Text:
${resumeText.substring(0, 15000)}

Return JSON exactly like this:
{
  "detected_role": "String",
  "experience_level": "fresher|junior|mid|senior",
  "key_skills": ["Skill1", "Skill2"],
  "notable_highlights": ["Highlight1", "Highlight2"]
}`
      }
    ]);
    return result;
  } catch (err) {
    console.error('[GROQ] Resume extraction failed:', err);
    return {
      detected_role: fallbackRole,
      experience_level: 'mid',
      key_skills: ['General Software Engineering'],
      notable_highlights: ['Reviewed resume']
    };
  }
}

// Generate Resume interview questions using Groq
async function generateResumeInterviewQuestions(
  role: string,
  resumeText: string,
  count: number = 5
): Promise<string[]> {
  try {
    const userPrompt = `Generate exactly ${count} unique interview questions based strictly on the candidate's resume below.
The questions must be highly tailored to the specific projects, technologies, and experiences mentioned in the resume. 

Ensure a well-rounded interview by providing a MIX of question types:
- At least 2 Technical/Project questions (e.g. diving into specific tech they used).
- At least 1 HR/Behavioral question (e.g. teamwork, conflict resolution, or leadership based on their experience).
- At least 1 Situational/Problem-solving question.

Candidate's Detected Role: ${role}

Resume Text:
${resumeText.substring(0, 15000)}

CRITICAL RULES:
- Generate EXACTLY ${count} questions.
- Tie the questions directly to the candidate's stated skills and highlights. For example, "I see you used [Skill] in [Project]. How did you handle..." or "You mentioned [Achievement], what was your approach to..."
- Do NOT ask generic questions that could apply to anyone.
- Return ONLY valid JSON: {"questions": ["Question 1?", "Question 2?", ...]}`;

    const result = await callGroqAPI([
      {
        role: 'system',
        content: 'You are an elite, world-class technical interviewer. You craft precise, realistic, and highly relevant interview questions tailored strictly to the candidate\'s resume. Always respond in valid JSON.'
      },
      {
        role: 'user',
        content: userPrompt
      }
    ]);

    if (result.questions && Array.isArray(result.questions) && result.questions.length > 0) {
      console.log(`[GROQ] Generated ${result.questions.length} strict resume-based questions for Role="${role}"`);
      return result.questions.slice(0, count);
    }
    throw new Error('Groq returned empty questions array');
  } catch (err) {
    console.error('[GROQ] Resume question generation failed:', err);
    const fallback = [
      `Could you elaborate on your experience with the key skills listed on your resume?`,
      `Describe a challenging problem you faced in one of your past projects and how you solved it.`,
      `How do you keep your technical skills current?`,
      `What is the most complex system you have worked on?`,
      `Can you discuss a time when a project didn't go as planned and what you learned?`
    ];
    return fallback.slice(0, count);
  }
}

// Generate AI Hint with Groq
async function getAIHint(question: string, role: string): Promise<string> {
  try {
    const result = await callGroqAPI([
      {
        role: 'system',
        content: 'You are a helpful interview coach. Give a brief, insightful 1-2 sentence hint that guides the candidate toward the key concepts without giving away the full answer directly. Always respond in valid JSON.'
      },
      {
        role: 'user',
        content: `Question (${role}): "${question}"\n\nReturn JSON: {"hint": "your 1-2 sentence hint here"}`
      }
    ]);
    return result.hint || 'Think about the core mechanics and trade-offs of this concept.';
  } catch (err) {
    console.error('[GROQ] Hint generation failed:', err);
    return 'Consider the foundational principles, key trade-offs, and practical use cases of this topic.';
  }
}

// Generate AI Follow-up Question with Groq
async function getAIFollowup(question: string, answer: string, role: string, difficulty: string): Promise<string> {
  try {
    const result = await callGroqAPI([
      {
        role: 'system',
        content: 'You are an active technical interviewer. Based on the candidate answer, generate one sharp, natural follow-up question to probe deeper on a technical detail, edge case, or trade-off. Always respond in valid JSON.'
      },
      {
        role: 'user',
        content: `Role: ${role} (${difficulty})\nOriginal Question: "${question}"\nCandidate Answer: "${answer}"\n\nReturn JSON: {"followup": "one concise follow-up question"}`
      }
    ]);
    return result.followup || `How would this approach change if you had to scale or optimize this solution?`;
  } catch (err) {
    console.error('[GROQ] Follow-up generation failed:', err);
    return `Can you explain the trade-offs of this approach and how you would handle potential edge cases?`;
  }
}

// Evaluate a single answer with Groq
async function evaluateSingleAnswer(
  question: string,
  answer: string,
  role: string,
  difficulty: string,
  experience: string = 'fresher',
  company: string = 'General',
  style: string = 'technical'
): Promise<any> {
  try {
    return await callGroqAPI([
      {
        role: 'system',
        content: 'You are an expert technical interviewer and grader. Evaluate the candidate answer objectively based on domain accuracy, depth, structure, and clarity. Always respond with valid JSON.'
      },
      {
        role: 'user',
        content: `Evaluate this interview answer:
- Target Role: ${role}
- Experience Level: ${experience}
- Difficulty: ${difficulty}
- Interview Style: ${style}
${company && company !== 'General' ? `- Target Company Context: ${company}` : ''}

Question: ${question}
Candidate Answer: ${answer}

Provide a detailed, constructive assessment. Return JSON:
{
  "score": <number 0-100>,
  "strengths": ["1-2 specific strengths in this answer"],
  "improvements": ["1-2 specific areas for improvement"],
  "suggestion": "Concise model approach to answer this question effectively",
  "lacking": "Key missing concepts or technical terminology"
}`
      }
    ]);
  } catch (err) {
    console.error('[GROQ] Single evaluation failed:', err);
    // Fallback evaluation
    const len = answer.trim().length;
    return {
      score: len === 0 ? 10 : len < 50 ? 40 : Math.min(85, 55 + Math.floor(Math.random() * 25)),
      strengths: ['You attempted to answer the question.'],
      improvements: ['Provide more technical depth and specific examples.'],
      suggestion: 'A strong answer should cover core concepts, use proper terminology, and include real-world examples.',
      lacking: 'AI evaluation unavailable — focus on technical depth and structured reasoning.'
    };
  }
}

// Comprehensive final assessment with Groq
async function comprehensiveAssessment(
  role: string,
  difficulty: string,
  experience: string,
  company: string = 'General',
  style: string = 'technical',
  questionsArr: string[],
  answersArr: string[],
  perQuestionFeedback: any[],
  resumeContext?: any
): Promise<any> {
  try {
    const qaPairs = questionsArr.map((q, i) =>
      `Q${i + 1}: ${q}\nA${i + 1}: ${answersArr[i] || '(No answer)'}`
    ).join('\n\n');

    let resumeGuidance = '';
    if (resumeContext) {
      resumeGuidance = `
Candidate Resume Context:
- Skills: ${(resumeContext.key_skills || []).join(', ')}
- Highlights: ${(resumeContext.notable_highlights || []).join('; ')}
(Use this context to evaluate if their answers align with their stated experience.)
`;
    }

    return await callGroqAPI([
      {
        role: 'system',
        content: 'You are an expert technical interviewer providing a comprehensive assessment report. Always respond with valid JSON.'
      },
      {
        role: 'user',
        content: `Provide a comprehensive interview assessment report for a candidate with the following profile:
- Role: ${role}
- Experience Level: ${experience}
- Difficulty Level: ${difficulty}
- Interview Style: ${style}
${company && company !== 'General' ? `- Target Company: ${company}` : ''}
${resumeGuidance}

Questions and Candidate Answers:
${qaPairs}

Return JSON:
{
  "score": <overall score 0-100>,
  "strengths": ["2-3 overall strengths"],
  "weaknesses": ["2-3 overall weaknesses"],
  "improvements": ["2-3 actionable improvement suggestions"],
  "lacking": ["2-3 critical missing concepts or skills"],
  "questions_feedback": [
    {
      "question": "<question text>",
      "user_answer": "<answer text>",
      "score": <0-100>,
      "strengths": ["strengths in this answer"],
      "improvements": ["improvements for this answer"],
      "suggestion": "ideal approach"
    }
  ]
}`
      }
    ]);
  } catch (err) {
    console.error('[GROQ] Comprehensive assessment failed:', err);
    // Build from per-question feedback
    const scores = perQuestionFeedback.map(f => f.score || 50);
    const avgScore = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);

    return {
      score: avgScore,
      strengths: ['Completed all questions in the interview.', `Demonstrated interest in ${role} concepts.`],
      weaknesses: ['Needs more technical depth in answers.', 'Could provide more specific examples.'],
      improvements: ['Study core fundamentals more deeply.', 'Practice explaining concepts out loud.', 'Use the STAR method for behavioral questions.'],
      lacking: ['Advanced topic coverage.', 'Real-world application examples.', 'Industry-standard terminology.'],
      questions_feedback: questionsArr.map((q, i) => ({
        question: q,
        user_answer: answersArr[i] || '',
        score: perQuestionFeedback[i]?.score || 50,
        strengths: perQuestionFeedback[i]?.strengths || ['Attempted the question.'],
        improvements: perQuestionFeedback[i]?.improvements || ['Add more detail.'],
        suggestion: perQuestionFeedback[i]?.suggestion || 'Provide a comprehensive answer with examples.'
      }))
    };
  }
}

// ============================================
// DEVELOPER & NOTICES PAGES
// ============================================

app.get('/student/developer', requireStudent, (req, res) => {
  res.render('student/developer.html', {
    active_page: 'developer'
  });
});

app.get('/student/notices', requireStudent, (req, res) => {
  res.render('student/notices.html', {
    active_page: 'notices'
  });
});

// ============================================
// DATASET PRACTICE ROUTES
// ============================================

// Config Page
app.get('/student/practice', requireStudent, async (req, res) => {
  try {
    const categories = await QuestionModel.distinct('role', { uploaded_by: { $in: [null, res.locals.user.email] } });
    const total_dataset_questions = await QuestionModel.countDocuments({ uploaded_by: { $in: [null, res.locals.user.email] } });
    const datasets = await UploadedDatasetModel.find({ uploaded_by: res.locals.user.email });
    res.render('student/practice.html', {
      active_page: 'skill_drills',
      categories,
      total_dataset_questions,
      datasets
    });
  } catch (err) {
    console.error(err);
    res.redirect('/student/dashboard');
  }
});

// Session Page
app.post('/student/practice/session', requireStudent, async (req, res) => {
  const { role, difficulty, num_questions, dataset_id } = req.body;
  const count = parseInt(num_questions) || 5;

  try {
    let matchedQs: any[] = [];
    let sessionRole = (role && String(role).trim()) ? String(role).trim() : '';
    let sessionDifficulty = (difficulty && String(difficulty).trim()) ? String(difficulty).trim() : '';

    if (!dataset_id) {
      // Since dataset is now strictly required, if they somehow bypass the HTML required attribute, redirect back.
      return res.redirect('/student/practice?error=' + encodeURIComponent('Please select a valid dataset to start Skill Drills.'));
    }

    matchedQs = await QuestionModel.find({ source_dataset_id: dataset_id });
    
    if (matchedQs.length === 0) {
      return res.redirect('/student/practice?error=' + encodeURIComponent('The selected dataset is empty.'));
    }
    
    if (!sessionRole) sessionRole = matchedQs[0].role || 'Skill Drills';
    if (!sessionDifficulty) sessionDifficulty = matchedQs[0].difficulty || 'Medium';

    sessionRole = sessionRole || 'Skill Drills';
    sessionDifficulty = sessionDifficulty || 'Medium';

    const shuffled = [...matchedQs].sort(() => 0.5 - Math.random());
    const selected = shuffled.slice(0, count);

    const selectedTexts = selected.map(q => q.text);
    const selectedIdeals = selected.map(q => q.ideal);

    res.render('student/practice-session.html', {
      role: sessionRole,
      difficulty: sessionDifficulty,
      num_questions: selectedTexts.length,
      questions: selectedTexts,
      ideals: selectedIdeals
    });
  } catch (err) {
    console.error(err);
    res.redirect('/student/dashboard');
  }
});

// Submit Practice
app.post('/student/practice/submit', requireStudent, async (req, res) => {
  const { role, difficulty, num_questions, answers, questions_text } = req.body;
  const parsedAnswers = JSON.parse(answers || '[]');
  const parsedQuestions = JSON.parse(questions_text || '[]');
  const finalRole = (role && String(role).trim()) ? String(role).trim() : 'Skill Drills';
  const finalDiff = (difficulty && String(difficulty).trim()) ? String(difficulty).trim() : 'Medium';

  let resultDetails;
  try {
    const ai = getAiClient();
    if (ai) {
      resultDetails = await evaluateInterviewWithGemini(finalRole, finalDiff, parsedQuestions, parsedAnswers);
    } else {
      resultDetails = await fallbackEvaluateInterview(finalRole, finalDiff, parsedQuestions, parsedAnswers);
    }
  } catch (err) {
    console.error('Practice evaluation failed:', err);
    resultDetails = await fallbackEvaluateInterview(finalRole, finalDiff, parsedQuestions, parsedAnswers);
  }

  const newAttemptId = 'attempt-' + Date.now();
  await InterviewAttemptModel.create({
    id: newAttemptId,
    user_email: res.locals.user.email,
    date: new Date().toISOString().split('T')[0],
    role: finalRole,
    difficulty: finalDiff,
    num_questions: parseInt(num_questions) || parsedAnswers.length || 5,
    duration: `${Math.floor(8 + Math.random() * 12)} mins`,
    score: resultDetails.score || 0,
    details: resultDetails
  });

  await UserModel.findOneAndUpdate(
    { email: res.locals.user.email },
    { $inc: { streak: 1 } }
  );

  res.redirect(`/student/practice/result?id=${newAttemptId}`);
});

// Practice Result
app.get('/student/practice/result', requireStudent, async (req, res) => {
  const attemptId = req.query.id as string;
  try {
    const attempt = await InterviewAttemptModel.findOne({ id: attemptId, user_email: res.locals.user.email });
    if (!attempt) return res.redirect('/student/dashboard');

    res.render('student/practice-result.html', {
      active_page: 'skill_drills',
      result: attempt.details,
      attempt
    });
  } catch (err) {
    console.error(err);
    res.redirect('/student/dashboard');
  }
});

// ============================================
// AI INTERVIEW ROUTES
// ============================================

app.get('/api/test-groq', async (req, res) => {
  try {
    const result = await callGroqAPI([
      { role: 'system', content: 'You are a bot. Return JSON.' },
      { role: 'user', content: 'Say {"test": "ok"}' }
    ]);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message, stack: err.stack });
  }
});

// Resume Analyzer Feature
app.get('/student/resume-analyzer', requireStudent, (req, res) => {
  res.render('student/resume-analyzer.html', {
    active_page: 'resume_analyzer'
  });
});

app.post('/student/resume-analyzer/analyze', requireStudent, upload.single('resume'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No resume file uploaded.' });
    }

    // Parse PDF
    const parser = new PDFParse({ data: req.file.buffer });
    const data = await parser.getText();
    const resumeText = data.text;

    const targetRole = res.locals.user.target_role || 'General Software Engineering';

    const systemPrompt = `You are an expert ATS (Applicant Tracking System) software and Technical Recruiter.
Analyze the following resume text against the target role of "${targetRole}".
You must respond strictly in valid JSON format containing exactly these keys:
{
  "ats_score": number (0-100 indicating compatibility with the target role),
  "strengths": string[] (3-5 key strengths),
  "weaknesses": string[] (2-4 missing skills or formatting issues),
  "suggestions": string[] (3-5 actionable steps to improve the resume for this specific role)
}
Return ONLY the JSON. No markdown wrappers like \`\`\`json.`;

    const parsedResult = await callGroqAPI([
      { role: 'system', content: systemPrompt },
      { role: 'user', content: resumeText.substring(0, 5000) } // Prevent massive token usage
    ]);

    res.json(parsedResult);
  } catch (err: any) {
    console.error('[Resume Analyzer] Error:', err);
    res.status(500).json({ error: 'Failed to analyze resume.' });
  }
});

// Config Page
app.get('/student/resume-interview', requireStudent, (req, res) => {
  res.render('student/resume-interview.html', {
    active_page: 'resume_interview'
  });
});

// Upload Resume & Generate Questions
app.post('/student/resume-interview/upload', requireStudent, upload.single('resume'), async (req, res) => {
  try {
    const { enable_followups, enable_voice } = req.body;

    if (!req.file) {
      return res.status(400).send('No resume file uploaded.');
    }

    // Parse PDF
    const parser = new PDFParse({ data: req.file.buffer });
    const data = await parser.getText();
    const resumeText = data.text;

    // 1. Extract Profile (for scoring context)
    const profile = await extractResumeProfile(resumeText, req.user?.target || 'Software Engineer');
    const targetRole = profile.detected_role || req.user?.target || 'Candidate';

    // 2. Generate strictly resume-based Questions
    const count = 5;
    const aiQuestions = await generateResumeInterviewQuestions(
      targetRole,
      resumeText,
      count
    );

    res.render('student/resume-session.html', {
      active_page: 'resume_interview',
      role: targetRole,
      difficulty: 'Dynamic',
      experience: profile.experience_level || 'mid',
      num_questions: aiQuestions.length,
      questions: aiQuestions,
      company: 'General',
      style: 'Resume-Driven',
      enable_followups: enable_followups === 'on',
      enable_voice: enable_voice === 'on',
      resumeContext: JSON.stringify(profile)
    });
  } catch (err) {
    console.error('[Resume Interview] Setup error:', err);
    res.redirect('/student/resume-interview');
  }
});

// AJAX — Get AI Hint
app.post('/api/resume-interview/hint', requireStudent, async (req, res) => {
  const { question, role } = req.body;
  try {
    const hint = await getAIHint(question || '', role || 'General');
    res.json({ hint });
  } catch (err) {
    console.error('[AI] Hint route error:', err);
    res.json({ hint: 'Think about foundational principles and how to structure your response.' });
  }
});

// AJAX — Get AI Follow-up Question
app.post('/api/resume-interview/followup', requireStudent, async (req, res) => {
  const { question, answer, role, difficulty } = req.body;
  try {
    const followup = await getAIFollowup(question || '', answer || '', role || 'General', difficulty || 'Medium');
    res.json({ followup });
  } catch (err) {
    console.error('[AI] Follow-up route error:', err);
    res.json({ followup: 'Can you elaborate on how you would test or optimize this solution?' });
  }
});

// AJAX — Evaluate single answer
app.post('/api/resume-interview/evaluate', requireStudent, async (req, res) => {
  const { question, answer, role, difficulty, experience, company, style } = req.body;

  try {
    const feedback = await evaluateSingleAnswer(
      question || '',
      answer || '',
      role || 'General',
      difficulty || 'Medium',
      experience || 'fresher',
      company || 'General',
      style || 'technical'
    );
    res.json(feedback);
  } catch (err) {
    console.error('[AI] Evaluation error:', err);
    res.json({
      score: 50,
      strengths: ['You provided an answer to the question.'],
      improvements: ['Try to include more technical depth.'],
      suggestion: 'Focus on core concepts with specific examples.',
      lacking: 'Evaluation unavailable — check your answer against standard references.'
    });
  }
});

// Final Submit — Comprehensive Assessment
app.post('/student/resume-interview/submit', requireStudent, async (req, res) => {
  try {
    const { role, difficulty, experience, company, style, num_questions, questions: questionsStr, answers: answersStr, feedback_history: feedbackStr, resumeContext: resumeContextStr } = req.body;

    const safeParse = (val: any, fallback: any = []) => {
      if (Array.isArray(val)) return val;
      if (typeof val !== 'string') return fallback;
      try { return JSON.parse(val); } catch (e) { return fallback; }
    };

    const toArray = (val: any): string[] => {
      if (Array.isArray(val)) return val.map(String);
      if (typeof val === 'string' && val.trim()) return [val.trim()];
      return [];
    };

    const parsedQuestions = safeParse(questionsStr, []);
    const parsedAnswers = safeParse(answersStr, []);
    const perQuestionFeedback = safeParse(feedbackStr, []);

    const finalRole = (role && String(role).trim()) ? String(role).trim() : 'Resume Interview';
    const finalDiff = (difficulty && String(difficulty).trim()) ? String(difficulty).trim() : 'Medium';

    const assessment = await comprehensiveAssessment(
      finalRole,
      finalDiff,
      experience || 'fresher',
      company || 'General',
      style || 'technical',
      parsedQuestions,
      parsedAnswers,
      perQuestionFeedback,
      safeParse(resumeContextStr, null)
    );

    const safeQuestionsFeedback = (assessment.questions_feedback || []).map((qf: any, i: number) => {
      const improvements = toArray(qf.improvements);
      const strengths = toArray(qf.strengths);
      const feedbackText = improvements.length > 0 ? improvements.join(' ') : (typeof qf.feedback === 'string' ? qf.feedback : 'Good effort.');
      return {
        question: qf.question || parsedQuestions[i] || `Question ${i + 1}`,
        user_answer: qf.user_answer || parsedAnswers[i] || '',
        score: typeof qf.score === 'number' ? qf.score : 50,
        similarity: typeof qf.score === 'number' ? qf.score : 50,
        strengths,
        improvements,
        feedback: feedbackText,
        ideal_guide: qf.suggestion || qf.ideal_guide || 'Focus on core principles and structure.',
        suggestion: qf.suggestion || qf.ideal_guide || 'Focus on core principles and structure.'
      };
    });

    // Build result details matching InterviewAttempt format
    const resultDetails = {
      score: assessment.score || 0,
      strengths: toArray(assessment.strengths),
      weaknesses: toArray(assessment.weaknesses),
      questions_feedback: safeQuestionsFeedback
    };

    const newAttemptId = 'attempt-' + Date.now();
    try {
      await InterviewAttemptModel.create({
        id: newAttemptId,
        user_email: res.locals.user.email,
        date: new Date().toISOString().split('T')[0],
        role: finalRole,
        difficulty: finalDiff,
        num_questions: parseInt(num_questions) || parsedQuestions.length || 5,
        duration: `${Math.floor(8 + Math.random() * 15)} mins`,
        score: assessment.score || 0,
        details: resultDetails,
        source: 'Resume Interviewer'
      });

      // Award streak increment (Removed - now handled daily on login)
    } catch (dbErr) {
      console.error('[Resume Submit] Database save error (continuing to render):', dbErr);
    }

    // Build question_scores for the chart
    const question_scores = safeQuestionsFeedback.map((qf: any) => qf.score || 0);

    res.render('student/resume-result.html', {
      active_page: 'resume_interview',
      result: {
        score: assessment.score || 0,
        strengths: toArray(assessment.strengths),
        weaknesses: toArray(assessment.weaknesses),
        improvements: toArray(assessment.improvements),
        lacking: toArray(assessment.lacking),
        questions_feedback: safeQuestionsFeedback
      },
      attempt: {
        id: newAttemptId,
        user_email: res.locals.user.email,
        date: new Date().toISOString().split('T')[0],
        role: finalRole,
        difficulty: finalDiff,
        num_questions: parseInt(num_questions) || parsedQuestions.length || 5,
        score: assessment.score || 0,
        experience: experience || 'fresher'
      },
      question_scores
    });
  } catch (err) {
    console.error('[Resume Submit] Unhandled submit error:', err);
    res.redirect('/student/dashboard');
  }
});

// ============================================
// STUDENT DATASET UPLOAD ROUTES (CSV, JSON, PDF)
// ============================================

// Memory storage for file uploads handled at the top of the file
function autoCategorizeQuestion(text: string, ideal: string = ''): { role: string, difficulty: string } {
  const lower = (text + ' ' + ideal).toLowerCase();
  let role = 'Software';

  // Data Science keywords check FIRST and comprehensively
  if (lower.match(/\b(data|machine learning|deep learning|neural|neural network|model|regression|sql|database|ai|analytics|regularization|predict|predictor|variance|overfit|dimension|dimensionality|time series|relu|activation function|dataset|cluster|classification|nlp|algorithm|statistics|probability|feature|accuracy|precision|recall|f1|tensor|math|matrix|cleaning|processing|visualization|pandas|numpy|scipy|scikit|matplotlib|xgboost|gradient|boosting)\b/)) {
    role = 'Data Science';
  }
  // Web Dev next
  else if (lower.match(/\b(react|html|css|dom|javascript|frontend|vue|angular|node|express|api|rest|graphql|browser|client|server-side|spa|http|web)\b/)) {
    role = 'Web Dev';
  }
  // Python fallback (if it's not DS but has Python terms)
  else if (lower.match(/\b(python|django|flask|list comprehension|gil|decorator|generator|tuple)\b/)) {
    role = 'Python';
  }
  // HR check
  else if (lower.match(/\b(culture|conflict|manager|team|hr|behavioral|situation|weakness|strength|challenge|disagree|leadership|values)\b/)) {
    role = 'HR';
  }

  let difficulty = 'Medium';
  if (lower.match(/\b(what is|define|explain the concept|how do you|name|briefly|list)\b/)) difficulty = 'Easy';
  else if (lower.match(/\b(design|architecture|scale|optimize|complex|system|trade-off|advanced|concurrency|scalability)\b/)) difficulty = 'Hard';
  else if (lower.match(/\b(implement|difference between|write a function|how would you|compare)\b/)) difficulty = 'Medium';

  return { role, difficulty };
}

app.post('/student/datasets/upload', requireAuth, upload.single('dataset'), async (req, res) => {
  if (!req.file) return res.status(400).json({ message: 'No file uploaded' });

  const file = req.file;
  const ext = path.extname(file.originalname).toLowerCase();

  try {
    const uploadId = `upload-${Date.now()}`;
    const tempQs: Question[] = [];

    if (ext === '.csv') {
      const csvContent = file.buffer.toString('utf-8');
      const cleanContent = csvContent.replace(/^\uFEFF/, '').trim();

      // Full CSV Parser supporting multiline fields in quotes, tab/semicolon/comma delimiters
      const parseCSV = (content: string) => {
        if (!content) return [];
        const firstLine = content.split(/\r?\n/)[0] || '';
        let delimiter = ',';
        if (firstLine.includes('\t') && !firstLine.includes(',')) delimiter = '\t';
        else if (firstLine.includes(';') && !firstLine.includes(',')) delimiter = ';';

        const rows: string[][] = [];
        let currentRow: string[] = [];
        let currentField = '';
        let inQuotes = false;

        for (let i = 0; i < content.length; i++) {
          const char = content[i];
          const nextChar = content[i + 1];

          if (char === '"') {
            if (inQuotes && nextChar === '"') {
              currentField += '"';
              i++;
            } else {
              inQuotes = !inQuotes;
            }
          } else if (char === delimiter && !inQuotes) {
            currentRow.push(currentField.trim());
            currentField = '';
          } else if ((char === '\r' || char === '\n') && !inQuotes) {
            if (char === '\r' && nextChar === '\n') i++;
            currentRow.push(currentField.trim());
            if (currentRow.some(cell => cell.length > 0)) {
              rows.push(currentRow);
            }
            currentRow = [];
            currentField = '';
          } else {
            currentField += char;
          }
        }
        if (currentField || currentRow.length > 0) {
          currentRow.push(currentField.trim());
          if (currentRow.some(cell => cell.length > 0)) {
            rows.push(currentRow);
          }
        }
        return rows;
      };

      const rows = parseCSV(cleanContent);

      if (rows.length > 0) {
        const firstRowLower = rows[0].map(c => c.toLowerCase().replace(/^"|"$/g, '').trim());

        // Smart Header Identification: Exclude number/ID columns from being picked as question text
        const isIndexOrNumberHeader = (h: string) => {
          return /^(question[\s_]*no|question[\s_]*number|q[\s_]*no|q[\s_]*#|sr[\s_]*no|s[\s_]*no|serial|id|#|num|number|index)$/i.test(h.trim()) ||
            h.includes('number') || h.includes('_id') || h === 'id' || h === 'no' || h === '#';
        };

        // 1. First priority: Exact match for question text columns (excluding number/ID columns)
        let qIdx = firstRowLower.findIndex(h => {
          if (isIndexOrNumberHeader(h)) return false;
          return h === 'question' || h === 'questions' || h === 'prompt' || h === 'query' || h === 'problem' || h === 'question_text' || h === 'question text' || h === 'title';
        });

        // 2. Second priority: substring match but NOT number/id column
        if (qIdx === -1) {
          qIdx = firstRowLower.findIndex(h => {
            if (isIndexOrNumberHeader(h)) return false;
            return h.includes('question') || h.includes('prompt') || h.includes('text') || h.includes('query') || h.includes('problem');
          });
        }

        // Answer column identification
        let aIdx = firstRowLower.findIndex(h => {
          return h === 'answer' || h === 'answers' || h === 'ideal' || h === 'ideal answer' || h === 'ideal_answer' || h === 'response' || h === 'solution' || h === 'explanation';
        });
        if (aIdx === -1) {
          aIdx = firstRowLower.findIndex((h, idx) => {
            if (idx === qIdx) return false;
            return h.includes('answer') || h.includes('ideal') || h.includes('response') || h.includes('solution') || h.includes('explanation');
          });
        }

        let catIdx = firstRowLower.findIndex(h => h.includes('category') || h.includes('topic') || h.includes('role') || h.includes('domain') || h.includes('subject'));
        let diffIdx = firstRowLower.findIndex(h => h.includes('difficulty') || h.includes('level'));

        let startRow = 1;
        // If header wasn't explicitly matched, determine if row 0 is header or data
        if (qIdx === -1 && aIdx === -1) {
          const firstRowLooksLikeQuestions = rows[0].some(c => c && c.length > 25);
          if (firstRowLooksLikeQuestions) {
            startRow = 0;
            qIdx = 0;
            aIdx = rows[0].length > 1 ? 1 : -1;
          } else {
            startRow = 1;
            if (rows.length > 1) {
              const row1 = rows[1];
              const sortedCols = row1.map((val, idx) => ({ idx, len: val.length })).sort((a, b) => b.len - a.len);
              qIdx = sortedCols[0]?.idx ?? 0;
              aIdx = sortedCols[1]?.idx ?? -1;
            } else {
              qIdx = 0;
              aIdx = 1;
            }
          }
        } else {
          if (qIdx === -1) {
            qIdx = firstRowLower.findIndex(h => !isIndexOrNumberHeader(h));
            if (qIdx === -1) qIdx = 0;
          }
          if (aIdx === -1) {
            aIdx = firstRowLower.findIndex((h, idx) => idx !== qIdx && !isIndexOrNumberHeader(h));
          }
        }

        for (let i = startRow; i < rows.length; i++) {
          const cols = rows[i];
          if (!cols || cols.length === 0) continue;

          let questionText = (qIdx >= 0 && cols[qIdx]) ? cols[qIdx] : '';
          let answerText = (aIdx >= 0 && cols[aIdx]) ? cols[aIdx] : '';

          // Clean quotes
          questionText = questionText.replace(/^"|"$/g, '').trim();
          answerText = answerText.replace(/^"|"$/g, '').trim();

          // If questionText is purely numeric (e.g. "1", "2") or too short, look for the actual text column in this row!
          if (!questionText || /^\d+$/.test(questionText) || questionText.length < 4) {
            const textCol = cols.find((c, cIdx) => cIdx !== aIdx && c && c.replace(/^"|"$/g, '').trim().length > 3 && !/^\d+$/.test(c.replace(/^"|"$/g, '').trim()));
            if (textCol) {
              questionText = textCol.replace(/^"|"$/g, '').trim();
            }
          }

          // If answer is empty or same as question, look for a second long column
          if (!answerText || answerText === questionText) {
            const secondTextCol = cols.find((c, cIdx) => c && c.replace(/^"|"$/g, '').trim() !== questionText && c.replace(/^"|"$/g, '').trim().length > 3 && !/^\d+$/.test(c.replace(/^"|"$/g, '').trim()));
            if (secondTextCol) {
              answerText = secondTextCol.replace(/^"|"$/g, '').trim();
            }
          }

          const category = (catIdx >= 0 && cols[catIdx]) ? cols[catIdx].replace(/^"|"$/g, '').trim() : 'Software';
          const diff = (diffIdx >= 0 && cols[diffIdx]) ? cols[diffIdx].replace(/^"|"$/g, '').trim() : 'Medium';

          if (questionText && questionText.length > 3 && !/^\d+$/.test(questionText)) {
            const autoCat = autoCategorizeQuestion(questionText, answerText);
            const finalRole = (category && category !== 'Software') ? category : autoCat.role;
            const finalDiff = (diff && diff !== 'Medium' && ['Easy', 'Medium', 'Hard'].includes(diff)) ? diff : autoCat.difficulty;

            tempQs.push({
              id: `csv-upload-${Date.now()}-${i}`,
              role: finalRole,
              difficulty: finalDiff,
              text: questionText,
              ideal: answerText || 'Provide a comprehensive answer covering key concepts.',
            });
          }
        }
      }

      console.log(`[CSV] Parsed ${rows.length} rows, extracted ${tempQs.length} questions`);
      if (rows.length > 0) {
        console.log(`[CSV] First row (header?):`, JSON.stringify(rows[0]));
        if (rows.length > 1) console.log(`[CSV] Second row (data?):`, JSON.stringify(rows[1]));
      }

      pendingUploads.set(uploadId, tempQs);
      return res.json({
        type: 'draft',
        uploadId: uploadId,
        filename: file.originalname,
        message: `Parsed ${tempQs.length} questions from CSV. Please review the first 50 below.`,
        drafts: tempQs.slice(0, 50),
        total: tempQs.length
      });
    }
    else if (ext === '.json') {
      let objBuffer = '';
      let braceCount = 0;
      let inString = false;
      let escapeNext = false;

      // Simulate stream from buffer for compatibility with our JSON parser
      const streamChunks = [file.buffer.toString('utf-8')];

      for (const chunk of streamChunks) {
        for (let i = 0; i < chunk.length; i++) {
          const char = chunk[i];

          if (escapeNext) {
            escapeNext = false;
            if (braceCount > 0) objBuffer += char;
            continue;
          }
          if (char === '\\') {
            escapeNext = true;
            if (braceCount > 0) objBuffer += char;
            continue;
          }
          if (char === '"') {
            inString = !inString;
            if (braceCount > 0) objBuffer += char;
            continue;
          }

          if (!inString) {
            if (char === '{') {
              braceCount++;
              if (braceCount === 1) {
                // start of an object
                objBuffer = '{';
                continue;
              }
            } else if (char === '}') {
              braceCount--;
              if (braceCount === 0 && objBuffer.length > 0) {
                objBuffer += '}';
                // Parse the complete object!
                try {
                  const item = JSON.parse(objBuffer);
                  if (item.question && item.question.length > 10) {
                    const answerText = String(item.ideal_answer || item.answer || 'Demonstrate thorough understanding.').substring(0, 1500);
                    const autoCat = autoCategorizeQuestion(String(item.question), answerText);
                    const rawRole = item.role || item.category;
                    const rawDiff = item.difficulty;

                    const finalRole = (rawRole && rawRole !== 'Software') ? rawRole : autoCat.role;
                    const finalDiff = (rawDiff && rawDiff !== 'Medium' && ['Easy', 'Medium', 'Hard'].includes(rawDiff)) ? String(rawDiff) : autoCat.difficulty;

                    tempQs.push({
                      id: `json-upload-${Date.now()}-${tempQs.length}`,
                      role: finalRole,
                      difficulty: finalDiff,
                      text: String(item.question).substring(0, 600),
                      ideal: answerText,
                    });
                  }
                } catch (e) {
                  // ignore malformed blocks
                }

                objBuffer = '';

                // Hard limit to prevent server memory exhaustion (100k questions = ~50MB RAM)
                if (tempQs.length >= 100000) {
                  break;
                }
                continue; // Skip adding '}' to objBuffer again
              }
            }
          }

          if (braceCount > 0) {
            objBuffer += char;
            // Failsafe: if the outer JSON is a single 1GB object rather than an array, break to prevent OOM
            if (objBuffer.length > 10 * 1024 * 1024) {
              break;
            }
          }
        }
        if (tempQs.length >= 100000) break;
      }

      pendingUploads.set(uploadId, tempQs);
      return res.json({
        type: 'draft',
        uploadId: uploadId,
        filename: file.originalname,
        message: `Parsed ${tempQs.length} questions from JSON. Please review the first 50 below.`,
        drafts: tempQs.slice(0, 50),
        total: tempQs.length
      });
    }
    else if (ext === '.pdf') {
      // Parse PDF
      const dataBuffer = file.buffer;

      const parser = new PDFParse({ data: dataBuffer });
      const data = await parser.getText();
      let text = data.text;

      // Aggressively clean up PDF pagination artifacts (like "-- 7 of 82 --", "Page 7", or standalone numbers)
      // This will strip any entire line that contains "number of number" to catch weird formatting
      text = text.replace(/[^\n]*\b\d+\s*of\s*\d+\b[^\n]*/gi, '');
      text = text.replace(/(?:^|\n)\s*Page\s*\d+\s*(?:\n|$)/gi, '\n');
      text = text.replace(/(?:^|\n)\s*\d+\s*(?:\n|$)/g, '\n');
      text = text.replace(/(?:^|\n)\s*[-_–—]+\s*(?:\n|$)/g, '\n');

      // Strategy: Find all numbered question headings ("1. ...", "2. ...", "Q1. ...") 
      // and split the text into blocks. Each block = one Q&A pair.
      const headingRegex = /(?:^|\n)\s*(?:(?:Q(?:uestion)?\s*)?\d+\s*[.):]\s*)/gi;
      const headingMatches: { index: number; length: number }[] = [];
      let m;
      while ((m = headingRegex.exec(text)) !== null) {
        headingMatches.push({ index: m.index, length: m[0].length });
      }

      const drafts: any[] = [];

      if (headingMatches.length >= 2) {
        // We have structured numbered questions
        for (let i = 0; i < headingMatches.length; i++) {
          const start = headingMatches[i].index + headingMatches[i].length;
          const end = (i + 1 < headingMatches.length) ? headingMatches[i + 1].index : text.length;
          const block = text.substring(start, end).trim();

          if (block.length < 10) continue;

          // The first line (up to the first ? or first \n) is the question title.
          // Everything after that is the answer/ideal.
          let qText = '';
          let aText = '';

          // Try splitting at first '?' 
          const qMarkIdx = block.indexOf('?');
          if (qMarkIdx !== -1 && qMarkIdx < 300) {
            qText = block.substring(0, qMarkIdx + 1).trim();
            aText = block.substring(qMarkIdx + 1).trim();
          } else {
            // No question mark — split at first newline (question title is the first line)
            const nlIdx = block.indexOf('\n');
            if (nlIdx !== -1 && nlIdx < 300) {
              qText = block.substring(0, nlIdx).trim();
              aText = block.substring(nlIdx + 1).trim();
            } else {
              qText = block.substring(0, Math.min(200, block.length)).trim();
              aText = block.length > 200 ? block.substring(200).trim() : '';
            }
          }

          // Clean leading punctuation/whitespace
          qText = qText.replace(/^[\s,.)-]+/, '').trim();

          if (qText.length > 5) {
            const autoCat = autoCategorizeQuestion(qText, aText);
            drafts.push({
              role: autoCat.role,
              difficulty: autoCat.difficulty,
              text: qText.substring(0, 600),
              ideal: aText.length > 5 ? aText.substring(0, 1500) : 'Provide a structured, detailed response based on standard best practices.'
            });
          }
        }
      } else {
        // Fallback: try splitting by double newlines for unstructured PDFs
        const paragraphs = text.split(/\n\s*\n/).filter(p => p.trim().length > 15);
        for (const para of paragraphs) {
          const qMarkIdx = para.indexOf('?');
          let qText = '';
          let aText = '';

          if (qMarkIdx !== -1 && qMarkIdx < 300) {
            qText = para.substring(0, qMarkIdx + 1).trim();
            aText = para.substring(qMarkIdx + 1).trim();
          } else {
            const nlIdx = para.indexOf('\n');
            if (nlIdx !== -1 && nlIdx < 200) {
              qText = para.substring(0, nlIdx).trim();
              aText = para.substring(nlIdx + 1).trim();
            } else {
              continue; // Skip paragraphs with no clear question
            }
          }

          qText = qText.replace(/^[\s,.)-]+/, '').replace(/^\d+[.):]\s*/, '').trim();

          if (qText.length > 5) {
            const autoCat = autoCategorizeQuestion(qText, aText);
            drafts.push({
              role: autoCat.role,
              difficulty: autoCat.difficulty,
              text: qText.substring(0, 600),
              ideal: aText.length > 5 ? aText.substring(0, 1500) : 'Provide a structured, detailed response based on standard best practices.'
            });
          }
        }
      }

      console.log(`[PDF] Extracted ${drafts.length} questions from PDF`);

      return res.json({
        type: 'draft',
        message: `PDF parsed. Extracted ${drafts.length} questions. Please review the drafted questions.`,
        drafts: drafts
      });
    }
    else {
      return res.status(400).json({ message: 'Unsupported file type. Please upload CSV, JSON, or PDF.' });
    }
  } catch (err) {
    console.error('[UPLOAD] Error processing file:', err);
    return res.status(500).json({ message: 'Failed to process file: ' + err.message });
  } finally {
    // Clean up uploaded file if it was saved to disk (fallback)
    if (file.path && fs.existsSync(file.path)) {
      fs.unlinkSync(file.path);
    }
  }
});

app.post('/student/datasets/approve-draft', requireAuth, express.json({ limit: '50mb' }), async (req, res) => {
  const { drafts, uploadId, filename } = req.body;

  try {
    if (uploadId && pendingUploads.has(uploadId)) {
      const qs = pendingUploads.get(uploadId) || [];

      const datasetId = `dataset-${Date.now()}`;
      await UploadedDatasetModel.create({
        id: datasetId,
        filename: filename || 'Uploaded Dataset',
        date: new Date().toISOString().split('T')[0],
        count: qs.length,
        uploaded_by: res.locals.user.email
      });

      const docs = qs.map(q => ({
        id: q.id,
        role: q.role,
        difficulty: q.difficulty,
        text: q.text,
        ideal: q.ideal,
        source_dataset_id: datasetId,
        uploaded_by: res.locals.user.email
      }));
      await QuestionModel.insertMany(docs);

      pendingUploads.delete(uploadId);
      return res.json({ message: `Successfully saved ${qs.length} questions from ${filename || 'dataset'}.` });
    }

    if (!drafts || !Array.isArray(drafts)) {
      return res.status(400).json({ message: 'Invalid draft data' });
    }

    const datasetId = `dataset-pdf-${Date.now()}`;

    const validDrafts = drafts.filter((draft: any) => draft.text && draft.text.length > 10);

    await UploadedDatasetModel.create({
      id: datasetId,
      filename: filename || 'PDF Dataset',
      date: new Date().toISOString().split('T')[0],
      count: validDrafts.length,
      uploaded_by: res.locals.user.email
    });

    const docs = validDrafts.map((draft: any, idx: number) => ({
      id: `pdf-draft-${Date.now()}-${idx}`,
      role: draft.role || 'Software',
      difficulty: draft.difficulty || 'Medium',
      text: draft.text,
      ideal: draft.ideal || 'Standard correct answer required.',
      source_dataset_id: datasetId,
      uploaded_by: res.locals.user.email
    }));
    if (docs.length > 0) {
      await QuestionModel.insertMany(docs);
    }

    return res.json({ message: `Successfully saved ${docs.length} questions from PDF.` });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'Failed to approve drafts.' });
  }
});

app.post('/student/datasets/delete', requireStudent, async (req, res) => {
  const { id } = req.body;
  try {
    await UploadedDatasetModel.deleteOne({ id, uploaded_by: res.locals.user.email });
    await QuestionModel.deleteMany({ source_dataset_id: id, uploaded_by: res.locals.user.email });
    res.redirect('/student/practice');
  } catch (err) {
    console.error(err);
    res.redirect('/student/practice');
  }
});

// ============================================
// EXPORT ENDPOINTS & MAINTENANCE
// ============================================

app.get('/admin/dashboard/export-users', requireAdmin, (req, res) => {
  res.redirect('/admin/users/export');
});

app.get('/admin/dashboard/export-interviews', requireAdmin, async (req, res) => {
  try {
    const history = await InterviewAttemptModel.find({});
    let csv = 'Interview ID,User Email,Role,Difficulty,Score,Date\n';
    history.forEach(h => {
      csv += `"${h.id}","${h.user_email}","${h.role}","${h.difficulty}",${h.score},"${h.date}"\n`;
    });
    res.header('Content-Type', 'text/csv');
    res.attachment('interviews_export.csv');
    return res.send(csv);
  } catch (err) {
    console.error(err);
    res.redirect('/admin/dashboard');
  }
});

app.get('/admin/analytics/export', requireAdmin, (req, res) => {
  res.redirect('/admin/dashboard/export-interviews');
});

app.get('/admin/feedback/export', requireAdmin, async (req, res) => {
  try {
    const feedback = await FeedbackModel.find({});
    let csv = 'Feedback ID,User Email,Type,Message,Status,Date\n';
    feedback.forEach(f => {
      csv += `"${f.id}","${f.user_email}","${f.type}","${f.message.replace(/"/g, '""')}","${f.status}","${f.date}"\n`;
    });
    res.header('Content-Type', 'text/csv');
    res.attachment('feedback_export.csv');
    return res.send(csv);
  } catch (err) {
    console.error(err);
    res.redirect('/admin/feedback');
  }
});

app.get('/admin/announcements/export', requireAdmin, async (req, res) => {
  try {
    const announcements = await AnnouncementModel.find({});
    let csv = 'ID,Title,Message,Status,Date\n';
    announcements.forEach(a => {
      const status = a.is_new ? 'Active' : 'Expired';
      csv += `"${a.id}","${a.title.replace(/"/g, '""')}","${a.message.replace(/"/g, '""')}","${status}","${a.date}"\n`;
    });
    res.header('Content-Type', 'text/csv');
    res.attachment('announcements_export.csv');
    return res.send(csv);
  } catch (err) {
    console.error(err);
    res.redirect('/admin/announcements');
  }
});

app.get('/admin/settings', requireAdmin, async (req, res) => {
  try {
    let settings = await PlatformSettingsModel.findOne({ id: 'global' });
    if (!settings) settings = await PlatformSettingsModel.create({ id: 'global' });
    res.render('admin/settings.html', {
      active_page: 'admin_settings',
      page_title: 'Settings',
      platform_settings: settings
    });
  } catch (err) {
    console.error(err);
    res.redirect('/admin/dashboard');
  }
});

app.post('/admin/settings/save', requireAdmin, async (req, res) => {
  try {
    const { platform_name, maintenance_mode } = req.body;
    let settings = await PlatformSettingsModel.findOne({ id: 'global' });
    if (!settings) settings = new PlatformSettingsModel({ id: 'global' });

    settings.platform_name = platform_name || 'CrackAI';
    settings.maintenance_mode = maintenance_mode === 'true' || maintenance_mode === 'on';

    await settings.save();
    res.redirect('/admin/settings');
  } catch (err) {
    console.error(err);
    res.redirect('/admin/settings');
  }
});

app.get('/maintenance', (req, res) => {
  res.sendFile(path.join(process.cwd(), 'templates', 'errors', 'maintenance.html'));
});

// ============================================
// EXISTING ROUTES (Error Pages, etc.)
// ============================================

// ROUTE: Error Page Previews (for testing)
app.get('/test/500', (req, res) => {
  res.status(500).sendFile(path.join(process.cwd(), 'templates', 'errors', '500.html'));
});

app.get('/test/maintenance', (req, res) => {
  res.sendFile(path.join(process.cwd(), 'templates', 'errors', 'maintenance.html'));
});

// 404 Catch-All (must be last route)
app.use((req, res) => {
  res.status(404).sendFile(path.join(process.cwd(), 'templates', 'errors', '404.html'));
});

// Launch Server locally if not running in Vercel
if (process.env.VERCEL !== '1') {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running at http://localhost:${PORT}`);
  });
}

// Export the app for Vercel Serverless
export default app;
