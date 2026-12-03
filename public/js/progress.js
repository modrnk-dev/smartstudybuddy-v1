/** Per-student progress is calculated from that student's server-side history. */
const ProgressManager = {
  data: { streakDays: 0, totalQuizzes: 0, totalQuizQuestions: 0, totalQuizCorrect: 0, mathSolvedCount: 0, langPracticedCount: 0, answersEvaluatedCount: 0, subjects: {}, activityLog: [] },

  async init() {
    document.getElementById('progress-reset-btn')?.addEventListener('click', async () => {
      if (!confirm('Are you sure you want to clear all your saved study history and progress?')) return;
      try {
        await Portal.clearRecords();
        Portal.activeRecordIds = {};
        Object.keys(Portal.featureNames).forEach(feature => Portal.newRecord(feature));
        await this.refresh();
        Object.keys(Portal.featureNames).forEach(feature => Portal.renderHistory(feature));
      } catch (error) { alert(error.message); }
    });
    await this.refresh();
  },

  async refresh() {
    if (!Portal.user) return;
    try {
      const records = await Portal.listRecords();
      const activities = records.filter(record => record.feature !== 'assistant' || (record.payload.messages || []).some(message => message.role === 'assistant'));
      const quizzes = records.filter(record => record.feature === 'quiz' && record.payload.completed);
      const subjects = {
        Mathematics: { attempted: 0, correct: 0 }, Science: { attempted: 0, correct: 0 },
        'Computer Science': { attempted: 0, correct: 0 }, Physics: { attempted: 0, correct: 0 },
        Chemistry: { attempted: 0, correct: 0 }, Biology: { attempted: 0, correct: 0 },
        'General Knowledge': { attempted: 0, correct: 0 }
      };
      quizzes.forEach(record => {
        const payload = record.payload;
        const subject = payload.subject || 'Other';
        subjects[subject] ||= { attempted: 0, correct: 0 };
        subjects[subject].attempted += Number(payload.total) || 0;
        subjects[subject].correct += Number(payload.score) || 0;
      });
      const days = [...new Set(activities.map(record => new Date(record.createdAt).toISOString().slice(0, 10)))].sort().reverse();
      let streakDays = 0;
      if (days.length) {
        const today = new Date().toISOString().slice(0, 10);
        const cursor = new Date(`${days[0]}T00:00:00Z`);
        if (days[0] === today || days[0] === new Date(Date.now() - 86400000).toISOString().slice(0, 10)) {
          streakDays = 1;
          for (let i = 1; i < days.length; i++) {
            cursor.setUTCDate(cursor.getUTCDate() - 1);
            if (days[i] !== cursor.toISOString().slice(0, 10)) break;
            streakDays++;
          }
        }
      }
      this.data = {
        streakDays,
        totalQuizzes: quizzes.length,
        totalQuizQuestions: quizzes.reduce((sum, record) => sum + (Number(record.payload.total) || 0), 0),
        totalQuizCorrect: quizzes.reduce((sum, record) => sum + (Number(record.payload.score) || 0), 0),
        mathSolvedCount: records.filter(record => record.feature === 'math').length,
        langPracticedCount: records.filter(record => record.feature === 'language').length,
        answersEvaluatedCount: records.filter(record => record.feature === 'evaluator').length,
        subjects,
        activityLog: activities
      };
      this.render();
    } catch (error) { console.warn('Could not load student progress:', error); }
  },

  render() {
    const set = (id, value) => { const element = document.getElementById(id); if (element) element.textContent = value; };
    set('progress-streak-count', `${this.data.streakDays} Day${this.data.streakDays === 1 ? '' : 's'}`);
    set('progress-quiz-count', this.data.totalQuizzes);
    const accuracy = this.data.totalQuizQuestions ? Math.round(this.data.totalQuizCorrect / this.data.totalQuizQuestions * 100) : 0;
    set('progress-quiz-accuracy', `${accuracy}%`);
    set('progress-math-count', this.data.mathSolvedCount);
    set('progress-lang-count', this.data.langPracticedCount);
    set('progress-eval-count', this.data.answersEvaluatedCount);

    const subjectsEl = document.getElementById('progress-subject-list');
    if (subjectsEl) {
      subjectsEl.replaceChildren();
      Object.entries(this.data.subjects).forEach(([name, info]) => {
        const percent = info.attempted ? Math.round(info.correct / info.attempted * 100) : 0;
        const row = document.createElement('div'); row.className = 'space-y-1.5';
        const label = document.createElement('div'); label.className = 'flex items-center justify-between text-xs font-semibold';
        const subject = document.createElement('span'); subject.className = 'text-slate-700 dark:text-slate-300'; subject.textContent = name;
        const score = document.createElement('span'); score.className = 'text-slate-500 dark:text-slate-400'; score.textContent = `${info.correct}/${info.attempted} (${percent}%)`;
        label.append(subject, score);
        const track = document.createElement('div'); track.className = 'w-full bg-slate-100 dark:bg-slate-700 h-2 rounded-full overflow-hidden';
        const bar = document.createElement('div'); bar.className = 'bg-indigo-600 h-full rounded-full transition-all duration-300'; bar.style.width = `${percent}%`;
        track.appendChild(bar); row.append(label, track); subjectsEl.appendChild(row);
      });
    }

    const activityEl = document.getElementById('progress-activity-list');
    if (activityEl) {
      activityEl.replaceChildren();
      if (!this.data.activityLog.length) {
        const empty = document.createElement('p'); empty.className = 'p-8 text-center text-xs text-slate-400'; empty.textContent = 'No study activity recorded yet. Try one of the learning tools!'; activityEl.appendChild(empty);
      }
      this.data.activityLog.slice(0, 10).forEach(record => {
        const payload = record.payload || {};
        const row = document.createElement('div'); row.className = 'p-3.5 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 flex items-center justify-between gap-3 text-xs';
        const text = document.createElement('div');
        const title = document.createElement('p'); title.className = 'font-bold text-slate-800 dark:text-slate-200'; title.textContent = record.title;
        const detail = document.createElement('p'); detail.className = 'text-slate-400 truncate max-w-xs md:max-w-md';
        detail.textContent = payload.problem || payload.question || payload.text || payload.subject || (payload.messages || []).find(message => message.role === 'user')?.content || this.featureLabel(record.feature);
        const date = document.createElement('span'); date.className = 'text-[11px] text-slate-400 shrink-0 font-medium'; date.textContent = new Date(record.updatedAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
        text.append(title, detail); row.append(text, date); activityEl.appendChild(row);
      });
    }
    if (window.lucide) window.lucide.createIcons();
  },

  featureLabel(feature) { return ({ assistant: 'Study Assistant', math: 'Math Solver', language: 'Language Practice', quiz: 'Quiz', evaluator: 'Answer Evaluation' })[feature] || 'Study activity'; }
};
window.ProgressManager = ProgressManager;
