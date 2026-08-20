import { connectDB } from './db.js';
import { User, QuestionModel, UploadedDatasetModel, InterviewAttemptModel, AnnouncementModel } from './models.js';
import mongoose from 'mongoose';

const seedData = async () => {
  await connectDB();
  console.log('Clearing existing data...');
  await User.deleteMany({});
  await QuestionModel.deleteMany({});
  await UploadedDatasetModel.deleteMany({});
  await InterviewAttemptModel.deleteMany({});
  await AnnouncementModel.deleteMany({});

  console.log('Seeding users...');
  await User.create([
    { id: "user-1", name: "Jane Doe", email: "student@example.com", password: "student", role: "student", target_role: "Data Science", streak: 5, joined_date: "2026-01-10" },
    { id: "user-2", name: "Alex Smith", email: "admin@example.com", password: "admin", role: "admin", joined_date: "2025-11-20" }
  ]);

  console.log('Seeding questions...');
  await QuestionModel.create([
    { id: "q-1", role: "Data Science", difficulty: "Medium", text: "What is the difference between supervised and unsupervised learning, and when would you use each?", ideal: "Supervised learning uses labeled training data to learn mapping from inputs to outputs (e.g. classification, regression). Unsupervised learning models unlabeled data to find hidden patterns, groupings, or structures (e.g. clustering, PCA). Mention labels, clustering, and regressions." },
    { id: "q-2", role: "Data Science", difficulty: "Medium", text: "Explain the bias-variance trade-off in machine learning and how to address high variance.", ideal: "Bias is error from erroneous assumptions (underfitting). Variance is error from sensitivity to small fluctuations in training set (overfitting). Addressing high variance: collect more data, apply regularization (L1/L2), prune decision trees, simplify features, or use ensemble models." },
    { id: "q-3", role: "Data Science", difficulty: "Hard", text: "How does a Random Forest classifier work, and what are its key advantages over a single decision tree?", ideal: "Random Forest is an ensemble learning method that constructs a multitude of decision trees during training. It uses bootstrap aggregating (bagging) and random feature selection. Advantages: reduces overfitting, highly accurate, handles missing data well, and provides feature importance metrics." },
    { id: "q-4", role: "Web Dev", difficulty: "Medium", text: "Explain the differences between client-side rendering (CSR), server-side rendering (SSR), and static site generation (SSG).", ideal: "CSR loads blank HTML and boots React/JS in the browser (flickering, poor SEO). SSR compiles HTML on the server for every incoming request (better SEO, slower server load). SSG pre-compiles all HTML pages at build time (fastest load times, static hosting, great SEO)." },
    { id: "q-5", role: "Web Dev", difficulty: "Medium", text: "How does the virtual DOM work in React, and how does React optimize rendering performance?", ideal: "Virtual DOM is a lightweight JS representation of the real DOM. On state change, React creates a new virtual tree, performs diffing with the previous tree, and updates only the changed elements in the real DOM (reconciliation). Mention batching and keys." },
    { id: "q-6", role: "Web Dev", difficulty: "Hard", text: "What are web security threats like XSS and CSRF, and how can they be prevented in modern web apps?", ideal: "XSS involves injecting malicious scripts into trusted websites (prevent via escaping, sanitization, CSP). CSRF forces authenticated users to submit unwanted web actions (prevent using anti-CSRF tokens, SameSite cookie attributes, and secure headers)." },
    { id: "q-7", role: "Python", difficulty: "Easy", text: "What are generators in Python, how do they differ from regular list comprehensions, and what are their benefits?", ideal: "Generators are iterators defined with the yield keyword. Unlike lists that store all elements in memory, generators compute values on-the-fly (lazy evaluation), which saves RAM and improves speed for massive datasets." },
    { id: "q-8", role: "Python", difficulty: "Medium", text: "Explain the difference between deep copy and shallow copy in Python, and give examples of when to use each.", ideal: "Shallow copy creates a new object but inserts references to the original nested objects (modifying inner lists affects both). Deep copy recursively copies everything, including nested structures, creating completely independent data nodes." },
    { id: "q-9", role: "Python", difficulty: "Hard", text: "What is the Global Interpreter Lock (GIL) in Python, how does it affect multi-threaded programs, and how do you bypass it?", ideal: "GIL is a mutex that protects Python objects, allowing only one thread to execute bytecode at a time. It prevents true CPU-bound parallelism in threads. Bypass via multiprocessing module, using alternative engines (Jython/PyPy), or writing C extensions." },
    { id: "q-10", role: "HR", difficulty: "Medium", text: "Tell me about a time you faced a major technical challenge or conflict in a team. How did you resolve it?", ideal: "Use STAR format (Situation, Task, Action, Result). Focus on active collaboration, objective reasoning, professional empathy, structural alignment, and successful project delivery." },
    { id: "q-11", role: "HR", difficulty: "Medium", text: "Why do you want to join our company, and how does your previous background align with our culture and engineering values?", ideal: "Demonstrate company research, align goals with team mission, highlight collaborative growth, mention tech stack compatibility, and indicate a desire to solve impactful problems." },
    { id: "q-12", role: "HR", difficulty: "Easy", text: "How do you prioritize your tasks when working under tight deadlines with competing deliverables?", ideal: "Explain task triage methodologies (e.g., Eisenhower Matrix, Kanban), active stakeholder communication, incremental shipping, boundary limits, and keeping focus on core high-value objectives." }
  ]);

  console.log('Seeding history...');
  await InterviewAttemptModel.create([
    {
      id: "attempt-1",
      user_email: "student@example.com",
      date: "2026-07-02",
      role: "Data Science",
      difficulty: "Medium",
      num_questions: 2,
      duration: "12 mins",
      score: 68,
      details: {
        score: 68,
        strengths: ["Clear differentiation of supervised models vs unsupervised models.", "Demonstrated a strong logical narrative when explaining regularizations."],
        weaknesses: ["Missed detail on ensemble random forest feature vectors.", "Needs more focus on explaining Big-O bounds for gradient descents."],
        questions_feedback: [
          { question: "What is the difference between supervised and unsupervised learning, and when would you use each?", user_answer: "Supervised learning is when you have labels like classification. Unsupervised is when you don't have labels like clustering things.", similarity: 78, feedback: "Great general grasp, but you should mention regression under supervised, and PCA or dimensional reduction under unsupervised.", ideal_guide: "Explain labeled mapping, regression, unlabeled patterns, clustering, and standard examples." },
          { question: "Explain the bias-variance trade-off in machine learning and how to address high variance.", user_answer: "Bias is training error and variance is testing error. To fix variance you simplify stuff or get more data.", similarity: 58, feedback: "A bit simplistic. Define bias as underfitting assumptions and variance as sensitivity to training fluctuations. Mention regularization specifically.", ideal_guide: "Explain underfitting/overfitting trade-offs, regularization methods (L1/L2), and data expansion." }
        ]
      }
    },
    {
      id: "attempt-2",
      user_email: "student@example.com",
      date: "2026-07-06",
      role: "Python",
      difficulty: "Easy",
      num_questions: 1,
      duration: "10 mins",
      score: 84,
      details: {
        score: 84,
        strengths: ["Excellent conceptual grasp of generators and memory consumption.", "Accurate syntax references and deep yield explanations."],
        weaknesses: ["Could mention the StopIteration exception bounds during generator exhaustions."],
        questions_feedback: [
          { question: "What are generators in Python, how do they differ from regular list comprehensions, and what are their benefits?", user_answer: "Generators use yield to yield items one by one instead of loading everything in memory. Regular lists allocate the entire list in memory, which can crash for large data.", similarity: 84, feedback: "Perfect description of memory efficiency and lazy evaluation! Mentioning list exhaustions would make this flawless.", ideal_guide: "Contrast lists vs iterators, explain lazy evaluation, yield syntax, and RAM optimization benefits." }
        ]
      }
    },
    {
      id: "attempt-3",
      user_email: "student@example.com",
      date: "2026-07-11",
      role: "Web Dev",
      difficulty: "Medium",
      num_questions: 1,
      duration: "15 mins",
      score: 74,
      details: {
        score: 74,
        strengths: ["Clear outline of React's reconciliation virtual nodes.", "Good description of reconciliation diffs."],
        weaknesses: ["Did not discuss key optimization guidelines clearly."],
        questions_feedback: [
          { question: "How does the virtual DOM work in React, and how does React optimize rendering performance?", user_answer: "React keeps a virtual DOM representation. When state updates, it compares the new virtual DOM to the old one and only updates the actual changed nodes.", similarity: 74, feedback: "Very good! You described reconciliation correctly. Expand on the batching of state updates and how React uses element keys during the diff algorithm.", ideal_guide: "Explain representation nodes, reconciliation diffs, batch state updates, and key elements." }
        ]
      }
    }
  ]);

  console.log('Seeding announcements...');
  await AnnouncementModel.create([
    { id: 'ann-1', title: 'New Interview Roles Added!', description: 'We\'ve expanded our question bank to include Product Management and System Design roles. Try them out now!', date: '2026-07-17', icon: 'fa-solid fa-bolt', is_new: true },
    { id: 'ann-2', title: 'Scheduled Maintenance — Sunday 2 AM', description: 'The platform will be undergoing scheduled maintenance this Sunday from 2:00 AM to 4:00 AM EST.', date: '2026-07-15', icon: 'fa-solid fa-wrench', is_new: true },
    { id: 'ann-3', title: 'Score Algorithm Improvements', description: 'We\'ve tuned our AI grading engine for more accurate and fair scoring. Your past scores are unaffected.', date: '2026-07-10', icon: 'fa-solid fa-chart-line', is_new: false }
  ]);

  console.log('Seeding complete!');
  process.exit(0);
};

seedData().catch((err) => {
  console.error(err);
  process.exit(1);
});
