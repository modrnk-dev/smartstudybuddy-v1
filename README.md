# StudyBuddy — Smart AI Study Companion 🎓✨

**StudyBuddy** is a modern, responsive, AI-powered educational web application built for the STEAM competition. Designed with a clean SaaS aesthetic inspired by professional educational platforms, it provides students with six essential academic and learning tools in a single unified workspace.

---

## 🌟 The 6 Learning Tools

### 1. 🤖 AI Study Assistant
- **Interactive Chat Interface**: Clean message bubbles with real-time response generation.
- **Pedagogical Explanations**: Breaks complex topics down into intuitive, bite-sized steps using analogies and real-world examples.
- **Suggested Academic Prompts**: Instant one-click academic prompts (photosynthesis, black holes, cell division, Newton's laws).
- **Rich Markdown & LaTeX**: Supports formatted headings, lists, code blocks, and KaTeX mathematical notation.
- **Session Controls**: Clear chat history, auto-expanding textarea, Enter-to-send (Shift+Enter for newline), and one-click copy.

### 2. 📐 Math Solver
- **Comprehensive Coverage**: Arithmetic, Algebra, Fractions, Percentages, Linear & Quadratic equations, Geometry, Trigonometry, and Basic Calculus.
- **Step-by-Step Derivations**: Explains the mathematical principles and intermediate logic at every step, not just the raw answer.
- **Prominent Final Answer**: Clearly highlighted final answer card with boxed LaTeX rendering.
- **Quick Problem Presets**: Instant chips for quadratics, derivatives, fraction operations, geometry, and percentages.
- **KaTeX Integration**: Crisp mathematical typography for formulas and symbols.

### 3. 🌐 Urdu & Sindhi Language Learning
- **Dedicated Dual-Language Engine**: Strictly tailored for Urdu and Sindhi linguistics.
- **Authentic Native Scripts**: Displays Urdu (Nastaliq style) and Sindhi (52-letter Sindhi-Arabic alphabet with distinct characters like ڄ, ڃ, ڇ, ڌ, ڍ, ڙ, ڦ, ڳ, ڱ, ڻ) in proper right-to-left (`dir="rtl"`) orientation. Never substitutes native scripts with English transliteration alone.
- **Four Learning Modes**:
  - **Translation (ترجمو / ترجمہ)**: Bidirectional translation with instant direction swap (`Urdu ⇄ Sindhi`).
  - **Vocabulary & Meaning (لفظن جا معنيٰ)**: In-depth root word meanings, grammatical classifications, synonyms, and antonyms.
  - **Grammar & Rules (گرامر ۽ اصطلاح)**: Comparative syntax, verbal inflections, and pronominal suffixes.
  - **Sentence Builder (جملن جي بناوٽ)**: Sentence construction variations and cultural expressions.
- **Native Script Samples**: Pre-loaded authentic sentences in both Urdu and Sindhi.

### 4. 📝 MCQs & Quizzes
- **Customizable Assessments**:
  - **Subjects**: Mathematics, Science, Computer Science, Physics, Chemistry, Biology, General Knowledge, or any **Custom Topic**.
  - **Difficulty Levels**: Easy (foundations), Medium (application), Hard (advanced analysis).
  - **Question Count**: 5, 10, or 15 questions.
- **Interactive In-Memory Engine**:
  - Four distinct options per question with single correct answer.
  - Question navigator bar with answered/unanswered progress indicators.
  - Preserves answers during back-and-forth navigation.
  - **Unanswered Warning Modal**: Prevents accidental submissions.
  - **Zero Pre-Submission Leaks**: Correct answers are strictly hidden until submission.
- **Comprehensive Results Review**:
  - Accuracy percentage, total score, and motivational achievement badges.
  - Full question-by-question breakdown showing student choice, correct answer, and detailed conceptual explanation.
  - **Retry Quiz**: Retake the exact quiz to reinforce learning.
  - **Share Results**: Web Share API with instant clipboard fallback.

### 5. ✅ Answer Evaluator (From Reference Image 1)
- **Personalized Exam Grading**: Paste any exam question or assignment prompt alongside your written answer.
- **Rubric-Based Score**: Receives an objective score out of 10.
- **Strengths Analysis**: Highlights exact key concepts, terminology, and logical reasoning included.
- **Identified Gaps**: Pinpoints missing elements, factual omissions, or misconceptions.
- **Exemplary Model Answer**: Provides a high-scoring sample response demonstrating ideal structure.
- **Exam Tips**: Actionable advice tailored for test-taking.

### 6. 📊 My Progress (From Reference Image 1)
- **Student Accounts and Guest Access**: Students can create an account, sign in, or continue as a guest. A guest session can make five AI requests total; guest history stays in the current browser and does not sync to an account.
- **Private Student Accounts**: Account passwords are stored as salted scrypt hashes and sessions use HTTP-only cookies.
- **Student Profile**: Students can view their account details and saved activity totals and update their display name. Profiles are created only when real students sign up; no sample accounts are seeded.
- **Private Feature History**: Each of the five learning tools has its own history panel. Students can reopen saved chats, solutions, language practice, quizzes, and evaluations.
- **Learning Streak Tracker**: Monitors continuous daily study activity.
- **Stat Cards**: Tracks total quizzes taken, overall accuracy %, math problems solved, vocabulary practiced, and answers evaluated.
- **Subject Mastery Bars**: Visual progress bars showing accuracy breakdown by subject (Mathematics, Physics, Chemistry, Biology, Science, etc.).
- **Recent Activity Feed**: Chronological log of recent quizzes, calculations, and evaluations with timestamps.
- **Student-Specific Progress**: Progress is calculated from the signed-in student's saved learning history.

---

## 🛠️ Technology Stack

- **Frontend**: HTML5, CSS3, Tailwind CSS, Vanilla JavaScript.
- **Backend**: Node.js, Express (REST API, Dotenv, cookie-based student sessions).
- **AI SDK**: Official OpenAI JavaScript SDK (`openai`).
- **Math Engine**: KaTeX (`katex.min.js`, `auto-render.min.js`).
- **Icons**: Lucide Icons (`lucide.createIcons()`).
- **Markdown**: Marked.js.
- **Storage**: Local JSON database in the ignored `data/` folder. Passwords are salted and hashed; session tokens are stored only as hashes. Theme preference remains in browser `localStorage`.

---

## 🚀 How to Run & Share with Friends

### Option A: Super-Fast One-Click (Windows)
Double-click `run.bat`!  
It automatically verifies Node.js, installs packages if needed, launches the server, and opens **http://localhost:5000** in your browser.

### Option B: Terminal / Command Line
```bash
# 1. Install dependencies (only needed once)
npm install

# 2. Start the development server
npm run dev
# or: npm start
```

Visit the application in your browser:
👉 **[http://localhost:5000](http://localhost:5000)** for the public landing page, then choose **Use the tool**. The learning workspace is also available directly at **[http://localhost:5000/app](http://localhost:5000/app)**.

### Sharing with Friends:
- **Sharing the full folder with your key**: If you copy this folder directly to your friend with `.env` included, they can simply type `npm run dev` (or double-click `run.bat`) and it will run instantly with your API key.
- **Sharing without your key**: Share `StudyBuddy.zip`. Your friend extracts it, runs `npm install`, adds their `OPENAI_API_KEY` to `.env`, and runs `npm run dev`.

---

## 📁 Project Architecture

```
StudyBuddy/
├── .env                      # Active environment configuration
├── .env.example              # Template environment file
├── .gitignore                # Protects secrets & node_modules
├── README.md                 # Complete documentation
├── run.bat                   # 1-click Windows launcher
├── package.json              # Project scripts & dependencies
├── server.js                 # Express server, accounts, and OpenAI API integration
└── public/                   # Static frontend application
    ├── landing.html          # Public product landing page
    ├── index.html            # Main SPA dashboard & feature layouts
    ├── css/
    │   ├── landing.css       # Landing page design
    │   └── styles.css        # Custom styles, fonts, KaTeX & RTL overrides
    └── js/
        ├── portal.js         # Student sign-in, private history, and saved sessions
        ├── api.js            # API client & KaTeX/Markdown formatters
        ├── app.js            # Application router, theme toggle, mobile drawer
        ├── progress.js       # Feature 6: Per-student progress from saved history
        ├── assistant.js      # Feature 1: AI Study Assistant logic
        ├── math.js           # Feature 2: Math Solver logic
        ├── language.js       # Feature 3: Urdu & Sindhi Language Learning logic
        ├── quiz.js           # Feature 4: MCQs & Quizzes engine
        └── evaluator.js      # Feature 5: Answer Evaluator logic
```

### Student data and deployment

Student accounts and their learning history are stored in `data/studybuddy.json`, which is excluded from Git. Back up this file to preserve student accounts and history. Guest history stays in browser storage and is not automatically transferred if a guest creates an account. This file-based store is intended for a single local Node server; use a managed database before deploying multiple server instances or a public production service. Serve production traffic over HTTPS so session cookies are protected in transit. Account recovery and email verification are not included yet.
