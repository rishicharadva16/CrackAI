import express from 'express';
import path from 'path';
import fs from 'fs';
import cookieParser from 'cookie-parser';
import nunjucks from 'nunjucks';
import { GoogleGenAI, Type } from "@google/genai";
import multer from 'multer';
import { PDFParse } from 'pdf-parse';
import dotenv from 'dotenv';
import { connectDB } from './backend/db.js';
import { User as UserModel, QuestionModel, UploadedDatasetModel, InterviewAttemptModel, AnnouncementModel } from './backend/models.js';

// Load backend .env for Groq API key
dotenv.config({ path: path.join(process.cwd(), 'backend', '.env') });

// Connect to MongoDB
connectDB();

const app = express();
const PORT = 3000;

// Body Parsers & Cookie Parser
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use(express.json({ limit: '50mb' }));
app.use(cookieParser());

// Serve Static Assets from /public
app.use('/public', express.static(path.join(process.cwd(), 'public')));

// Set up Nunjucks (Jinja2 equivalent for Express)
const env = nunjucks.configure('templates', {
  autoescape: true,
  express: app,
  noCache: true
});

// Register missing 'tojson' filter used by Student Dashboard templates
env.addFilter('tojson', function(val: any) {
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
    'dataset_practice': '/student/practice',
    'ai_interview': '/student/ai-interview',
    'interview_session': '/student/session',
    'interview_result': '/student/result',
    'interview_history': '/student/history',
    'profile': '/student/profile',
    'drive': '/student/drive',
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
    try {
      const user = await UserModel.findOne({ email: authUserEmail });
      res.locals.user = user;
    } catch (err) {
      console.error('Session resolver error:', err);
      res.locals.user = null;
    }
  } else {
    res.locals.user = null;
  }
  res.locals.is_dashboard = false; // Default layout is public
  next();
});

// Authentication Guard Middlewares
function requireStudent(req: any, res: any, next: any) {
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

// Grading AI and Fallback logic
async function evaluateInterviewWithGemini(
  role: string,
  difficulty: string,
  questions_list: string[],
  user_answers: string[]
) {
  const ai = getAiClient();
  if (!ai) {
    throw new Error("No Gemini client configured");
  }

  const contents = `
You are an expert technical interviewer and AI grader.
Evaluate the following candidate's answers for a ${role} (${difficulty}) mock interview.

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

// ROUTE 1: Landing Page
app.get('/', (req, res) => {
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
  }
  res.render('auth/login.html', { error: errorMsg });
});

app.post('/auth/login', async (req, res) => {
  const { email, password } = req.body;
  try {
    const user = await UserModel.findOne({ email, password });
    
    if (user) {
      res.cookie('auth_user', user.email, { maxAge: 1000 * 60 * 60 * 24, httpOnly: true });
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

// ROUTE 3: Authentication - Register
app.get('/auth/register', (req, res) => {
  res.render('auth/register.html');
});

app.post('/auth/register', async (req, res) => {
  const { name, email, target_role, password } = req.body;
  try {
    const exists = await UserModel.findOne({ email });
    
    if (exists) {
      res.render('auth/register.html', { error: 'An account with that email already exists.' });
    } else {
      const newUser = await UserModel.create({
        id: "user-" + Date.now(),
        name,
        email,
        password,
        role: 'student',
        target_role,
        streak: 1,
        joined_date: new Date().toISOString().split('T')[0]
      });
      res.cookie('auth_user', newUser.email, { maxAge: 1000 * 60 * 60 * 24, httpOnly: true });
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
    const orderedHistory = [...studentHistory].reverse(); // oldest to newest
    const chart_labels = orderedHistory.slice(-5).map(h => h.date);
    const chart_data = orderedHistory.slice(-5).map(h => h.score);

    res.render('student/dashboard.html', {
      active_page: 'dashboard',
      stats,
      history: studentHistory,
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
    
    // Award streak increment
    await UserModel.findOneAndUpdate(
      { email: res.locals.user.email },
      { $inc: { streak: 1 } }
    );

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
      if (user.password !== current_password) {
        return res.render('student/profile.html', { active_page: 'profile', error: 'Incorrect current password specified.' });
      }
      if (new_password.length < 6) {
        return res.render('student/profile.html', { active_page: 'profile', error: 'New password must be at least 6 characters long.' });
      }
      if (new_password !== confirm_new_password) {
        return res.render('student/profile.html', { active_page: 'profile', error: 'New passwords do not match.' });
      }

      await UserModel.findOneAndUpdate({ id: user.id }, { password: new_password });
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

    const admin_stats = {
      total_users,
      total_interviews,
      popular_role,
      avg_score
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

// ROUTE 14: Admin Questions Repository (Add / Edit / Filter View)
app.get('/admin/questions', requireAdmin, async (req, res) => {
  try {
    const questions = await QuestionModel.find({});
    const uploadedDatasets = await UploadedDatasetModel.find({});
    
    res.render('admin/questions.html', {
      active_page: 'admin_questions',
      page_title: 'Question Bank',
      questions,
      uploadedDatasets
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

// ROUTE: Admin Analytics
app.get('/admin/analytics', requireAdmin, (req, res) => {
  res.render('admin/analytics.html', {
    active_page: 'admin_analytics',
    page_title: 'Analytics'
  });
});

// ROUTE: Admin Announcements
app.get('/admin/announcements', requireAdmin, (req, res) => {
  res.render('admin/announcements.html', {
    active_page: 'admin_announcements',
    page_title: 'Announcements'
  });
});

// ROUTE: Admin AI Settings
app.get('/admin/ai-settings', requireAdmin, (req, res) => {
  res.render('admin/ai-settings.html', {
    active_page: 'admin_ai_settings',
    page_title: 'AI Settings'
  });
});

// ROUTE: Admin Feedback
app.get('/admin/feedback', requireAdmin, (req, res) => {
  res.render('admin/feedback.html', {
    active_page: 'admin_feedback',
    page_title: 'Feedback'
  });
});

// ROUTE: Admin Settings
app.get('/admin/settings', requireAdmin, (req, res) => {
  res.render('admin/settings.html', {
    active_page: 'admin_settings',
    page_title: 'Settings'
  });
});

// ROUTE 15: Public Contact Form Submission
app.post('/contact', (req, res) => {
  const { name, email, message } = req.body;
  console.log(`[CONTACT RECEIVED] Name: ${name}, Email: ${email}, Msg: ${message}`);
  res.redirect('/?contact_success=1#contact');
});

// ROUTE 16: Serve Firebase Config
app.get('/api/firebase-config', (req, res) => {
  try {
    const configPath = path.join(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const configData = fs.readFileSync(configPath, 'utf8');
      res.json(JSON.parse(configData));
    } else {
      res.status(404).json({ error: "Firebase config file not found" });
    }
  } catch (err) {
    console.error("Failed to read firebase config", err);
    res.status(500).json({ error: "Internal server error" });
  }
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
    const studentHistory = await InterviewAttemptModel.find({ user_email: email });
    res.render('student/drive.html', {
      active_page: 'drive',
      history: studentHistory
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
    
    // Ask Groq to generate a 7-day plan
    let planData;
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
    
    // Convert to CSV
    let csv = "Day,Topic,Concept to Review,Action Item\n";
    planData.plan.forEach((p: any) => {
      csv += `${p.day},"${p.topic}","${p.concept}","${p.action}"\n`;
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
      <h1 style="color: #4f46e5;">Proof of Skill: Technical Portfolio</h1>
      <p><strong>Candidate:</strong> ${res.locals.user.name}</p>
      <p><strong>Roles Assessed:</strong> ${roles}</p>
      <p><strong>Top Performance Average:</strong> ${avgScore}%</p>
      <hr/>
      <h2>Verified Competencies</h2>
    `;
    
    topInterviews.forEach(attempt => {
      html += `
        <div style="margin-bottom: 20px; padding: 15px; border: 1px solid #ccc; border-radius: 5px;">
          <h3>Role: ${attempt.role} (${attempt.difficulty}) - Score: ${attempt.score}%</h3>
          <p><strong>Date:</strong> ${attempt.date}</p>
          <p><strong>Demonstrated Strengths:</strong></p>
          <ul>
            ${(attempt.details?.strengths || []).map((s: string) => `<li>${s}</li>`).join('')}
          </ul>
        </div>
      `;
    });
    
    html += `<p style="font-size: 12px; color: #666; margin-top: 30px;"><em>Generated automatically by AI Mock Interview Platform</em></p>`;
    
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
const GROQ_MODEL = 'llama-3.3-70b-versatile';

async function callGroqAPI(messages: {role: string; content: string}[]): Promise<any> {
  if (!GROQ_API_KEY) {
    throw new Error('Groq API key not configured');
  }

  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${GROQ_API_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: GROQ_MODEL,
      messages,
      temperature: 0.7,
      max_tokens: 2048,
      response_format: { type: 'json_object' }
    })
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Groq API error ${response.status}: ${errorText}`);
  }

  const data = await response.json();
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error('Empty response from Groq');
  return JSON.parse(content);
}

// Generate AI interview questions using Groq incorporating all 6 dropdown parameters
async function generateAIQuestions(
  role: string,
  difficulty: string,
  experience: string,
  count: number,
  company: string = 'General',
  style: string = 'technical'
): Promise<string[]> {
  try {
    // 1. Company guidance
    let companyGuidance = '';
    if (company && company !== 'General') {
      const companyMap: Record<string, string> = {
        Google: 'Style: Google Interview — Focus heavily on algorithmic rigor, time/space complexity optimization, scalable system architectures, and Google engineering standards.',
        Amazon: 'Style: Amazon Interview — Strongly incorporate Amazon 16 Leadership Principles (Customer Obsession, Ownership, Bias for Action, Dive Deep, Deliver Results) along with operational excellence.',
        Meta: 'Style: Meta Interview — Focus on rapid product execution, high-concurrency systems, client-server performance, and live design trade-offs.',
        Microsoft: 'Style: Microsoft Interview — Focus on solid object-oriented design, maintainable enterprise architecture, and pragmatic problem-solving.',
        Apple: 'Style: Apple Interview — Emphasize extreme attention to detail, privacy, low-level optimization, and elegant software craftsmanship.',
        Netflix: 'Style: Netflix Interview — Focus on high-throughput microservices, cloud resilience, chaos testing, and freedom & responsibility culture.'
      };
      companyGuidance = companyMap[company] || `Style: ${company} standard interview expectations.`;
    }

    // 2. Style guidance
    const styleMap: Record<string, string> = {
      technical: 'Focus exclusively on technical mechanics, domain depth, coding concepts, frameworks, databases, and APIs.',
      behavioral: 'Focus on behavioral/leadership scenarios using the STAR method (Situation, Task, Action, Result), conflict resolution, teamwork, and ownership.',
      system_design: 'Focus on high-level system design, distributed architectures, microservices, caching, load balancing, databases, and scalability.',
      mixed: 'Provide a balanced mix: 60% core technical questions, 20% system design, and 20% behavioral/situational scenarios.'
    };
    const styleGuidance = styleMap[style] || styleMap.technical;

    // 3. Experience guidance
    const expMap: Record<string, string> = {
      fresher: 'Target Candidate: Fresher / Entry Level (0-1 years) — Test foundational principles, core concepts, and academic understanding without requiring production war-stories.',
      junior: 'Target Candidate: Junior Engineer (1-3 years) — Test practical day-to-day coding, unit testing, framework patterns, and debugging.',
      mid: 'Target Candidate: Mid-Level Engineer (3-5 years) — Test architectural decisions, trade-offs, performance optimization, best practices, and independent feature delivery.',
      senior: 'Target Candidate: Senior Engineer (5+ years) — Test end-to-end technical strategy, distributed architectures, mentoring, high-level trade-offs, and failure recovery.'
    };
    const expGuidance = expMap[experience] || expMap.fresher;

    // 4. Difficulty guidance
    const diffMap: Record<string, string> = {
      Easy: 'Difficulty: Easy — Fundamental definitions, core syntax, and basic conceptual explanations.',
      Medium: 'Difficulty: Medium — Practical scenario application, trade-offs between approaches, debugging real-world scenarios.',
      Hard: 'Difficulty: Hard — Complex edge cases, deep internal mechanics, concurrency bottlenecks, and high-scale failure modes.'
    };
    const diffGuidance = diffMap[difficulty] || diffMap.Medium;

    // 5. Role domain context
    const roleDomains: Record<string, string> = {
      'Data Science': 'Data Science (Machine Learning algorithms, Statistics, Pandas/NumPy, SQL, Feature Engineering, Deep Learning, Model Evaluation)',
      'Web Dev': 'Web Development (JavaScript/TypeScript, React, HTML5/CSS3, Node.js/Express, REST/GraphQL APIs, Frontend/Backend Architecture, State Management)',
      'Python': 'Python Engineering (Python Internals, Memory Management, AsyncIO, OOP, Decorators/Generators, Data Structures, Algorithms, Backend Frameworks)',
      'HR': 'Human Resources & Behavioral (Leadership, Communication, Conflict Resolution, Teamwork, Workplace Ethics, Motivation, Culture Alignment)',
      'DevOps': 'DevOps & Cloud (CI/CD Pipelines, Docker, Kubernetes, Linux, AWS/Cloud, Terraform, Infrastructure as Code, Observability)',
      'System Design': 'System Design & Distributed Systems (Scalability, Caching, Sharding, Message Queues, Microservices, CAP Theorem, Fault Tolerance)'
    };
    const roleDomain = roleDomains[role] || role;

    const userPrompt = `Generate exactly ${count} unique interview questions adhering strictly to ALL the following parameters:

1. Target Domain: ${roleDomain}
2. Difficulty: ${difficulty} — ${diffGuidance}
3. Experience Level: ${experience} — ${expGuidance}
4. Interview Style: ${style} — ${styleGuidance}
${companyGuidance ? `5. Company Context: ${company} — ${companyGuidance}` : ''}

CRITICAL RULES:
- You must generate EXACTLY ${count} questions.
- Every question MUST be 100% directly relevant to ${role}. Never generate questions from unrelated domains.
- Match the selected style (${style}) and experience level (${experience}) accurately.
- Return ONLY valid JSON: {"questions": ["Question 1?", "Question 2?", ...]}`;

    const result = await callGroqAPI([
      {
        role: 'system',
        content: 'You are an elite, world-class technical interviewer. You craft precise, realistic, and highly relevant interview questions tailored to the candidate profile. Always respond in valid JSON.'
      },
      {
        role: 'user',
        content: userPrompt
      }
    ]);

    if (result.questions && Array.isArray(result.questions) && result.questions.length > 0) {
      console.log(`[GROQ] Generated ${result.questions.length} questions for Role="${role}", Company="${company}", Diff="${difficulty}", Style="${style}", Exp="${experience}"`);
      return result.questions.slice(0, count);
    }
    throw new Error('Groq returned empty questions array');
  } catch (err) {
    console.error('[GROQ] Question generation failed, using database fallback:', err);
    let qs = await QuestionModel.find({ role, difficulty });
    if (qs.length === 0) {
      qs = await QuestionModel.find({ role });
    }
    if (qs.length === 0) {
      qs = await QuestionModel.find({});
    }
    const fallback = qs
      .sort(() => 0.5 - Math.random())
      .slice(0, count)
      .map(q => q.text);
    
    while (fallback.length < count) {
      fallback.push(`Explain key principles and best practices for ${role} at a ${difficulty} level.`);
    }
    return fallback;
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
  perQuestionFeedback: any[]
): Promise<any> {
  try {
    const qaPairs = questionsArr.map((q, i) => 
      `Q${i+1}: ${q}\nA${i+1}: ${answersArr[i] || '(No answer)'}`
    ).join('\n\n');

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
// DATASET PRACTICE ROUTES
// ============================================

// Config Page
app.get('/student/practice', requireStudent, async (req, res) => {
  try {
    const categories = await QuestionModel.distinct('role', { uploaded_by: { $in: [null, res.locals.user.email] } });
    const total_dataset_questions = await QuestionModel.countDocuments({ uploaded_by: { $in: [null, res.locals.user.email] } });
    const datasets = await UploadedDatasetModel.find({ uploaded_by: res.locals.user.email });
    res.render('student/practice.html', {
      active_page: 'dataset_practice',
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

    if (dataset_id) {
      matchedQs = await QuestionModel.find({ source_dataset_id: dataset_id });
      if (!sessionRole && matchedQs.length > 0) {
        sessionRole = matchedQs[0].role || 'Dataset Practice';
      }
      if (!sessionDifficulty && matchedQs.length > 0) {
        sessionDifficulty = matchedQs[0].difficulty || 'Medium';
      }
    } else {
      matchedQs = await QuestionModel.find({ role: sessionRole || 'Software', difficulty: sessionDifficulty || 'Medium' });
      if (matchedQs.length === 0) {
        matchedQs = await QuestionModel.find({ role: sessionRole || 'Software' });
      }
      if (matchedQs.length === 0) {
        matchedQs = await QuestionModel.find({});
      }
    }

    sessionRole = sessionRole || 'Dataset Practice';
    sessionDifficulty = sessionDifficulty || 'Medium';

    const shuffled = [...matchedQs].sort(() => 0.5 - Math.random());
    const selected = shuffled.slice(0, count);
    
    const selectedTexts = selected.map(q => q.text);
    const selectedIdeals = selected.map(q => q.ideal);

    while (selectedTexts.length < count) {
      selectedTexts.push(`Discuss standard architectural trade-offs when optimizing a production service for ${sessionRole}.`);
      selectedIdeals.push('Cover core design patterns, scalability considerations, and performance optimization techniques.');
    }

    res.render('student/practice-session.html', {
      role: sessionRole,
      difficulty: sessionDifficulty,
      num_questions: count,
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
  const finalRole = (role && String(role).trim()) ? String(role).trim() : 'Dataset Practice';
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
      active_page: 'dataset_practice',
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

// Config Page
app.get('/student/ai-interview', requireStudent, (req, res) => {
  res.render('student/ai-interview.html', {
    active_page: 'ai_interview'
  });
});

// Session Page — Generate questions with Groq using all 6 configuration parameters
app.post('/student/ai-interview/session', requireStudent, async (req, res) => {
  const { role, difficulty, experience, num_questions, company, style, enable_followups, enable_voice } = req.body;
  const count = parseInt(num_questions) || 5;

  const aiQuestions = await generateAIQuestions(
    role || 'Software',
    difficulty || 'Medium',
    experience || 'fresher',
    count,
    company || 'General',
    style || 'technical'
  );

  res.render('student/ai-session.html', {
    active_page: 'ai_interview',
    role: role || 'Software',
    difficulty: difficulty || 'Medium',
    experience: experience || 'fresher',
    num_questions: aiQuestions.length,
    questions: aiQuestions,
    company: company || 'General',
    style: style || 'technical',
    enable_followups: enable_followups === 'on',
    enable_voice: enable_voice === 'on'
  });
});

// AJAX — Get AI Hint
app.post('/api/ai-interview/hint', requireStudent, async (req, res) => {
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
app.post('/api/ai-interview/followup', requireStudent, async (req, res) => {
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
app.post('/api/ai-interview/evaluate', requireStudent, async (req, res) => {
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
app.post('/student/ai-interview/submit', requireStudent, async (req, res) => {
  const { role, difficulty, experience, company, style, num_questions, questions: questionsStr, answers: answersStr, feedback_history: feedbackStr } = req.body;
  const parsedQuestions = JSON.parse(questionsStr || '[]');
  const parsedAnswers = JSON.parse(answersStr || '[]');
  const perQuestionFeedback = JSON.parse(feedbackStr || '[]');

  const finalRole = (role && String(role).trim()) ? String(role).trim() : 'AI Interview';
  const finalDiff = (difficulty && String(difficulty).trim()) ? String(difficulty).trim() : 'Medium';

  const assessment = await comprehensiveAssessment(
    finalRole,
    finalDiff,
    experience || 'fresher',
    company || 'General',
    style || 'technical',
    parsedQuestions,
    parsedAnswers,
    perQuestionFeedback
  );

  // Build result details matching InterviewAttempt format
  const resultDetails = {
    score: assessment.score || 0,
    strengths: assessment.strengths || [],
    weaknesses: assessment.weaknesses || [],
    questions_feedback: (assessment.questions_feedback || []).map((qf: any, i: number) => ({
      question: qf.question || parsedQuestions[i] || '',
      user_answer: qf.user_answer || parsedAnswers[i] || '',
      similarity: qf.score || 0,
      feedback: (qf.improvements || []).join(' '),
      ideal_guide: qf.suggestion || ''
    }))
  };

  const newAttemptId = 'attempt-' + Date.now();
  await InterviewAttemptModel.create({
    id: newAttemptId,
    user_email: res.locals.user.email,
    date: new Date().toISOString().split('T')[0],
    role: finalRole,
    difficulty: finalDiff,
    num_questions: parseInt(num_questions) || parsedQuestions.length || 5,
    duration: `${Math.floor(8 + Math.random() * 15)} mins`,
    score: assessment.score || 0,
    details: resultDetails
  });

  await UserModel.findOneAndUpdate(
    { email: res.locals.user.email },
    { $inc: { streak: 1 } }
  );

  // Build question_scores for the chart
  const question_scores = assessment.questions_feedback 
    ? assessment.questions_feedback.map((qf: any) => qf.score || 0)
    : perQuestionFeedback.map((f: any) => f.score || 0);

  res.render('student/ai-result.html', {
    active_page: 'ai_interview',
    result: {
      score: assessment.score || 0,
      strengths: assessment.strengths || [],
      weaknesses: assessment.weaknesses || [],
      improvements: assessment.improvements || [],
      lacking: assessment.lacking || [],
      questions_feedback: (assessment.questions_feedback || []).map((qf: any, i: number) => ({
        question: qf.question || parsedQuestions[i] || '',
        user_answer: qf.user_answer || parsedAnswers[i] || '',
        score: qf.score || 0,
        strengths: qf.strengths || [],
        improvements: qf.improvements || [],
        suggestion: qf.suggestion || ''
      }))
    },
    attempt: {
      id: newAttemptId,
      user_email: res.locals.user.email,
      date: new Date().toISOString().split('T')[0],
      role,
      difficulty,
      num_questions: parseInt(num_questions) || parsedQuestions.length,
      score: assessment.score || 0,
      experience: experience || 'fresher'
    },
    question_scores
  });
});

// ============================================
// STUDENT DATASET UPLOAD ROUTES (CSV, JSON, PDF)
// ============================================

const uploadDir = path.join(process.cwd(), 'backend', 'datasets', 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}
// Add 2GB file size limit to handle massive dataset files like 1.12 GB JSONs
const upload = multer({ 
  dest: uploadDir,
  limits: { fileSize: 2 * 1024 * 1024 * 1024 } // 2 GB max
});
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

app.post('/student/datasets/upload', requireStudent, upload.single('dataset'), async (req, res) => {
  if (!req.file) return res.status(400).json({ message: 'No file uploaded' });
  
  const file = req.file;
  const ext = path.extname(file.originalname).toLowerCase();
  
  try {
    const uploadId = `upload-${Date.now()}`;
    const tempQs: Question[] = [];

    if (ext === '.csv') {
      const csvContent = fs.readFileSync(file.path, 'utf-8');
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
      
      // Streaming parser for massive (1GB+) JSON files
      const stream = fs.createReadStream(file.path, { encoding: 'utf-8' });
      
      for await (const chunk of stream) {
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
                } catch(e) {
                  // ignore malformed blocks
                }
                
                objBuffer = '';
                
                // Hard limit to prevent server memory exhaustion (100k questions = ~50MB RAM)
                if (tempQs.length >= 100000) {
                  stream.destroy();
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
               stream.destroy();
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
      const dataBuffer = fs.readFileSync(file.path);
      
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
    // Clean up uploaded file
    if (fs.existsSync(file.path)) {
      fs.unlinkSync(file.path);
    }
  }
});

app.post('/student/datasets/approve-draft', requireStudent, express.json({ limit: '50mb' }), async (req, res) => {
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

// Launch Server
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
