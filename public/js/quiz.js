/**
 * Feature D: MCQs & Quizzes
 */

const QuizModule = {
  currentQuiz: null,
  currentIndex: 0,
  userAnswers: {}, // { questionIndex: chosenOptionIndex }
  isGenerating: false,
  isSubmitted: false,
  recordTitle() {
    return `${this.currentQuiz?.subject || 'Quiz'}${this.isSubmitted ? ` · ${this.currentQuiz?.score}/${this.currentQuiz?.questions.length}` : ''}`;
  },

  async persistCurrentQuiz(completed = this.isSubmitted) {
    if (!this.currentQuiz) return;
    const payload = {
      subject: this.currentQuiz.subject,
      difficulty: this.currentQuiz.difficulty,
      questions: this.currentQuiz.questions,
      userAnswers: this.userAnswers,
      currentIndex: this.currentIndex,
      completed,
      score: this.currentQuiz.score || 0,
      total: this.currentQuiz.questions.length
    };
    try { await Portal.saveRecord('quiz', this.recordTitle(), payload); }
    catch (error) { console.warn('Could not save quiz history:', error); }
  },

  init() {
    this.configView = document.getElementById('quiz-config-view');
    this.sessionView = document.getElementById('quiz-session-view');
    this.resultsView = document.getElementById('quiz-results-view');
    this.loadingView = document.getElementById('quiz-loading-view');

    this.errorBanner = document.getElementById('quiz-error-banner');
    this.errorText = document.getElementById('quiz-error-text');

    // Config form elements
    this.subjectSelect = document.getElementById('quiz-subject-select');
    this.difficultySelect = document.getElementById('quiz-difficulty-select');
    this.countSelect = document.getElementById('quiz-count-select');
    this.detailsInput = document.getElementById('quiz-details-input');
    this.generateBtn = document.getElementById('quiz-generate-btn');

    // Preset chips
    const sampleChips = document.querySelectorAll('.quiz-sample-topic-chip');
    sampleChips.forEach(chip => {
      chip.addEventListener('click', () => {
        const sub = chip.getAttribute('data-sub');
        const diff = chip.getAttribute('data-diff');
        const count = chip.getAttribute('data-count');
        const details = chip.getAttribute('data-details');

        if (sub && this.subjectSelect) this.subjectSelect.value = sub;
        if (diff && this.difficultySelect) this.difficultySelect.value = diff;
        if (count && this.countSelect) this.countSelect.value = count;
        if (details && this.detailsInput) this.detailsInput.value = details;
      });
    });

    // Session controls
    this.prevBtn = document.getElementById('quiz-prev-btn');
    this.nextBtn = document.getElementById('quiz-next-btn');
    this.submitBtn = document.getElementById('quiz-submit-btn');

    // Warning Modal
    this.warningModal = document.getElementById('quiz-warning-modal');
    this.warningText = document.getElementById('quiz-warning-text');
    this.warningCancelBtn = document.getElementById('quiz-warning-cancel');
    this.warningConfirmBtn = document.getElementById('quiz-warning-confirm');

    // Results controls
    this.retryBtn = document.getElementById('quiz-retry-btn');
    this.newQuizBtn = document.getElementById('quiz-new-btn');
    this.shareBtn = document.getElementById('quiz-share-btn');

    if (!this.generateBtn) return;

    // Start generating quiz
    this.generateBtn.addEventListener('click', () => this.generateQuiz());

    // Navigation buttons
    this.prevBtn?.addEventListener('click', () => this.goToPrev());
    this.nextBtn?.addEventListener('click', () => this.goToNext());
    this.submitBtn?.addEventListener('click', () => this.promptSubmit());

    // Warning modal actions
    this.warningCancelBtn?.addEventListener('click', () => {
      this.warningModal.classList.add('hidden');
    });
    this.warningConfirmBtn?.addEventListener('click', () => {
      this.warningModal.classList.add('hidden');
      this.evaluateAndShowResults();
    });

    // Results buttons
    this.retryBtn?.addEventListener('click', () => this.retryQuiz());
    this.newQuizBtn?.addEventListener('click', () => this.resetToConfig());
    this.shareBtn?.addEventListener('click', () => this.shareResults());
  },

  async generateQuiz() {
    if (this.isGenerating) return;

    const subject = this.subjectSelect ? this.subjectSelect.value : 'Mathematics';
    const difficulty = this.difficultySelect ? this.difficultySelect.value : 'Medium';
    const questionCount = this.countSelect ? parseInt(this.countSelect.value, 10) : 5;
    const details = this.detailsInput ? this.detailsInput.value.trim() : '';
    Portal.activeRecordIds.quiz = null;

    let topicName = subject;
    if (details) {
      topicName = `${subject}: ${details.length > 60 ? details.slice(0, 60) + '...' : details}`;
    }

    this.isGenerating = true;
    if (this.errorBanner) this.errorBanner.classList.add('hidden');
    this.configView.classList.add('hidden');
    this.sessionView.classList.add('hidden');
    this.resultsView.classList.add('hidden');
    this.loadingView.classList.remove('hidden');

    let prompt = `Generate an academic quiz with EXACTLY ${questionCount} multiple-choice questions.
Subject: ${subject}
Difficulty Level: ${difficulty}
`;

    if (details) {
      prompt += `Specific Quiz Details, Chapters, Concepts & Requirements provided by the student:
"${details}"
`;
    }

    prompt += `
Remember:
- Return valid JSON with a "questions" array containing exactly ${questionCount} items.
- Each item MUST contain "question" (string), "options" (array of exactly 4 distinct strings), "correctIndex" (integer 0, 1, 2, or 3), and "explanation" (string explaining why the correct answer is right).
- Never reveal answers before submission.`;

    try {
      const response = await API.sendChat({
        feature: 'quiz',
        message: prompt,
        options: {
          subject: topicName,
          difficulty,
          questionCount,
          details
        }
      });

      const quizData = response.data;
      if (!quizData || !Array.isArray(quizData.questions) || quizData.questions.length === 0) {
        throw new Error('Failed to generate valid quiz questions.');
      }

      this.currentQuiz = {
        subject: topicName,
        difficulty,
        questions: quizData.questions
      };
      this.currentIndex = 0;
      this.userAnswers = {};
      this.isSubmitted = false;

      this.loadingView.classList.add('hidden');
      this.sessionView.classList.remove('hidden');
      this.renderQuestion(0);
      await this.persistCurrentQuiz(false);

    } catch (err) {
      console.error('Quiz generation error:', err);
      this.loadingView.classList.add('hidden');
      this.configView.classList.remove('hidden');

      let errorMsg = err.message || 'Quiz generation failed.';
      if (err.code === 'MISSING_API_KEY') {
        errorMsg = '⚠️ OpenAI API key is not configured. Please add your OPENAI_API_KEY in the .env file and restart the server to generate AI Quizzes.';
      }

      if (this.errorBanner && this.errorText) {
        this.errorText.innerHTML = `<strong>Quiz Generation Notice:</strong><br>${this.escapeHTML(errorMsg)}`;
        this.errorBanner.classList.remove('hidden');
        if (window.lucide) window.lucide.createIcons();
      } else {
        alert(errorMsg);
      }
    } finally {
      this.isGenerating = false;
    }
  },

  renderQuestion(index) {
    if (!this.currentQuiz || !this.currentQuiz.questions[index]) return;

    this.currentIndex = index;
    const q = this.currentQuiz.questions[index];
    const total = this.currentQuiz.questions.length;

    // Header info
    document.getElementById('quiz-topic-badge').textContent = this.currentQuiz.subject;
    document.getElementById('quiz-difficulty-badge').textContent = this.currentQuiz.difficulty;
    document.getElementById('quiz-progress-label').textContent = `Question ${index + 1} of ${total}`;

    // Progress bar percentage
    const percent = Math.round(((index + 1) / total) * 100);
    document.getElementById('quiz-progress-bar').style.width = `${percent}%`;

    // Render Question Navigator Pills
    const navContainer = document.getElementById('quiz-question-pills');
    if (navContainer) {
      navContainer.innerHTML = '';
      for (let i = 0; i < total; i++) {
        const isAnswered = this.userAnswers[i] !== undefined;
        const isCurrent = i === index;
        const pill = document.createElement('button');
        pill.type = 'button';
        pill.className = `w-8 h-8 rounded-lg text-xs font-semibold flex items-center justify-center transition ${
          isCurrent
            ? 'ring-2 ring-indigo-600 bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300'
            : isAnswered
            ? 'bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300 font-bold'
            : 'bg-slate-100 dark:bg-slate-800 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700'
        }`;
        pill.textContent = i + 1;
        pill.title = isAnswered ? `Question ${i + 1} (Answered)` : `Question ${i + 1} (Unanswered)`;
        pill.addEventListener('click', () => this.renderQuestion(i));
        navContainer.appendChild(pill);
      }
    }

    // Question statement
    const qTextEl = document.getElementById('quiz-question-text');
    qTextEl.textContent = q.question;
    API.renderMath(qTextEl);

    // Options container
    const optionsContainer = document.getElementById('quiz-options-container');
    optionsContainer.innerHTML = '';

    const letters = ['A', 'B', 'C', 'D'];
    const chosenIndex = this.userAnswers[index];

    q.options.forEach((optText, optIdx) => {
      const isSelected = chosenIndex === optIdx;
      const optBtn = document.createElement('button');
      optBtn.type = 'button';
      optBtn.className = `w-full text-left p-4 rounded-xl border transition flex items-center gap-3.5 group ${
        isSelected
          ? 'border-indigo-600 bg-indigo-50/80 dark:bg-indigo-950/50 shadow-sm'
          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-indigo-300 dark:hover:border-slate-600'
      }`;

      optBtn.innerHTML = `
        <div class="w-8 h-8 rounded-lg flex items-center justify-center font-bold text-xs shrink-0 transition ${
          isSelected
            ? 'bg-indigo-600 text-white'
            : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 group-hover:bg-indigo-100 dark:group-hover:bg-slate-600'
        }">
          ${letters[optIdx]}
        </div>
        <span class="text-sm font-medium text-slate-800 dark:text-slate-200 flex-1 leading-snug">
          ${this.escapeHTML(optText)}
        </span>
        <div class="w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${
          isSelected ? 'border-indigo-600 bg-indigo-600' : 'border-slate-300 dark:border-slate-600'
        }">
          ${isSelected ? '<div class="w-2 h-2 rounded-full bg-white"></div>' : ''}
        </div>
      `;

      optBtn.addEventListener('click', () => {
        this.selectOption(index, optIdx);
      });

      optionsContainer.appendChild(optBtn);
    });

    API.renderMath(optionsContainer);

    // Update Previous/Next/Submit button states
    this.prevBtn.disabled = index === 0;

    if (index === total - 1) {
      this.nextBtn.classList.add('hidden');
      this.submitBtn.classList.remove('hidden');
    } else {
      this.nextBtn.classList.remove('hidden');
      this.submitBtn.classList.add('hidden');
    }
  },

  selectOption(qIndex, optIndex) {
    this.userAnswers[qIndex] = optIndex;
    this.renderQuestion(qIndex);
    this.persistCurrentQuiz(false);
  },

  goToPrev() {
    if (this.currentIndex > 0) {
      this.renderQuestion(this.currentIndex - 1);
    }
  },

  goToNext() {
    if (this.currentQuiz && this.currentIndex < this.currentQuiz.questions.length - 1) {
      this.renderQuestion(this.currentIndex + 1);
    }
  },

  promptSubmit() {
    if (!this.currentQuiz) return;
    const total = this.currentQuiz.questions.length;
    const answeredCount = Object.keys(this.userAnswers).length;
    const unansweredCount = total - answeredCount;

    if (unansweredCount > 0) {
      this.warningText.textContent = `You have ${unansweredCount} unanswered question${unansweredCount > 1 ? 's' : ''} out of ${total}. Are you sure you want to submit your quiz now?`;
      this.warningModal.classList.remove('hidden');
    } else {
      this.evaluateAndShowResults();
    }
  },

  async evaluateAndShowResults(restoring = false) {
    if (!this.currentQuiz) return;
    this.isSubmitted = true;

    const total = this.currentQuiz.questions.length;
    let correctCount = 0;

    this.currentQuiz.questions.forEach((q, idx) => {
      const userChoice = this.userAnswers[idx];
      if (userChoice !== undefined && userChoice === q.correctIndex) {
        correctCount++;
      }
    });

    const percent = Math.round((correctCount / total) * 100);
    this.currentQuiz.score = correctCount;

    // Hide session, show results view
    this.sessionView.classList.add('hidden');
    this.resultsView.classList.remove('hidden');

    // Populate score cards
    document.getElementById('quiz-result-score').textContent = `${correctCount} / ${total}`;
    document.getElementById('quiz-result-percent').textContent = `${percent}%`;
    document.getElementById('quiz-result-correct').textContent = correctCount;
    document.getElementById('quiz-result-incorrect').textContent = total - correctCount;

    // Motivational badge
    const badgeEl = document.getElementById('quiz-result-badge');
    if (percent === 100) {
      badgeEl.innerHTML = '🏆 Perfect Score! You mastered this topic.';
      badgeEl.className = 'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800';
    } else if (percent >= 80) {
      badgeEl.innerHTML = '🌟 Outstanding Job! Great conceptual grasp.';
      badgeEl.className = 'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-indigo-100 text-indigo-800';
    } else if (percent >= 60) {
      badgeEl.innerHTML = '👍 Good Effort! Review the explanations below to improve.';
      badgeEl.className = 'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800';
    } else {
      badgeEl.innerHTML = '📚 Keep Practicing! Learn from the detailed steps below.';
      badgeEl.className = 'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-rose-100 text-rose-800';
    }

    // Render detailed review for each question
    this.renderReviewList();
    if (!restoring) await this.persistCurrentQuiz(true);
  },

  renderReviewList() {
    const reviewContainer = document.getElementById('quiz-review-list');
    reviewContainer.innerHTML = '';

    const letters = ['A', 'B', 'C', 'D'];

    this.currentQuiz.questions.forEach((q, idx) => {
      const userChoice = this.userAnswers[idx];
      const isAnswered = userChoice !== undefined;
      const isCorrect = isAnswered && userChoice === q.correctIndex;

      const card = document.createElement('div');
      card.className = `border rounded-2xl p-5 mb-4 shadow-sm bg-white dark:bg-slate-800 ${
        isCorrect
          ? 'border-emerald-200 dark:border-emerald-900/60'
          : 'border-rose-200 dark:border-rose-900/60'
      }`;

      let statusBadge = '';
      if (!isAnswered) {
        statusBadge = `<span class="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-600">Unanswered</span>`;
      } else if (isCorrect) {
        statusBadge = `<span class="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-700">✓ Correct (+1)</span>`;
      } else {
        statusBadge = `<span class="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-100 text-rose-700">✗ Incorrect</span>`;
      }

      // Build options HTML
      let optionsHtml = '<div class="space-y-2 mt-3 mb-4">';
      q.options.forEach((opt, optIdx) => {
        let optStyle = 'border-slate-100 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-900/40 text-slate-700 dark:text-slate-300';
        let iconTag = '';

        if (optIdx === q.correctIndex) {
          optStyle = 'border-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 font-semibold';
          iconTag = '<span class="text-xs font-bold text-emerald-600 shrink-0 ml-auto">Correct Answer</span>';
        } else if (optIdx === userChoice && !isCorrect) {
          optStyle = 'border-rose-300 bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200 line-through';
          iconTag = '<span class="text-xs font-bold text-rose-600 shrink-0 ml-auto">Your Choice</span>';
        }

        optionsHtml += `
          <div class="p-3 rounded-xl border flex items-center gap-3 text-xs md:text-sm ${optStyle}">
            <span class="w-6 h-6 rounded-md bg-white dark:bg-slate-800 border flex items-center justify-center font-bold text-xs shrink-0">${letters[optIdx]}</span>
            <span>${this.escapeHTML(opt)}</span>
            ${iconTag}
          </div>
        `;
      });
      optionsHtml += '</div>';

      card.innerHTML = `
        <div class="flex items-center justify-between gap-3 mb-2">
          <span class="text-xs font-bold text-slate-400 uppercase tracking-wider">Question ${idx + 1}</span>
          ${statusBadge}
        </div>
        <p class="text-sm font-semibold text-slate-900 dark:text-white leading-relaxed mb-1 question-statement">
          ${this.escapeHTML(q.question)}
        </p>
        ${optionsHtml}
        <div class="bg-indigo-50/60 dark:bg-slate-900/60 border border-indigo-100/80 dark:border-slate-700/60 rounded-xl p-3.5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          <p class="font-bold text-indigo-700 dark:text-indigo-400 mb-1 flex items-center gap-1.5">
            <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>
            Explanation
          </p>
          <p class="markdown-content">${API.formatContent(q.explanation)}</p>
        </div>
      `;

      reviewContainer.appendChild(card);
    });

    API.renderMath(reviewContainer);
  },

  retryQuiz() {
    this.userAnswers = {};
    this.isSubmitted = false;
    this.currentQuiz.score = 0;
    Portal.activeRecordIds.quiz = null;
    this.resultsView.classList.add('hidden');
    this.sessionView.classList.remove('hidden');
    this.renderQuestion(0);
    this.persistCurrentQuiz(false);
  },

  resetToConfig() {
    if (this.isGenerating) return;
    this.currentQuiz = null;
    this.userAnswers = {};
    this.isSubmitted = false;
    this.resultsView.classList.add('hidden');
    this.sessionView.classList.add('hidden');
    this.configView.classList.remove('hidden');
    if (window.Portal) {
      Portal.activeRecordIds.quiz = null;
      Portal.renderHistory('quiz');
    }
  },

  restoreRecord(payload) {
    this.currentQuiz = { subject: payload.subject, difficulty: payload.difficulty, questions: payload.questions, score: payload.score || 0 };
    this.userAnswers = payload.userAnswers || {};
    this.currentIndex = Math.min(payload.currentIndex || 0, this.currentQuiz.questions.length - 1);
    this.isSubmitted = Boolean(payload.completed);
    this.configView.classList.add('hidden');
    this.loadingView.classList.add('hidden');
    if (this.isSubmitted) {
      this.sessionView.classList.add('hidden');
      this.resultsView.classList.remove('hidden');
      this.evaluateAndShowResults(true);
    } else {
      this.resultsView.classList.add('hidden');
      this.sessionView.classList.remove('hidden');
      this.renderQuestion(this.currentIndex);
    }
  },

  async shareResults() {
    if (!this.currentQuiz) return;
    const total = this.currentQuiz.questions.length;
    let correct = 0;
    this.currentQuiz.questions.forEach((q, idx) => {
      if (this.userAnswers[idx] === q.correctIndex) correct++;
    });
    const percent = Math.round((correct / total) * 100);

    const shareText = `🎓 I just scored ${percent}% (${correct}/${total}) on the ${this.currentQuiz.subject} quiz on StudyBuddy! 🚀\nLevel: ${this.currentQuiz.difficulty}`;

    if (navigator.share) {
      try {
        await navigator.share({
          title: 'StudyBuddy Quiz Results',
          text: shareText
        });
        return;
      } catch (e) {
        // Fallback to clipboard
      }
    }

    try {
      await navigator.clipboard.writeText(shareText);
      const toast = document.createElement('div');
      toast.className = 'fixed bottom-6 right-6 bg-slate-900 text-white px-4 py-2.5 rounded-xl text-xs font-semibold shadow-lg z-50 animate-bubble flex items-center gap-2';
      toast.innerHTML = '<span>Results copied to clipboard!</span> ✨';
      document.body.appendChild(toast);
      setTimeout(() => toast.remove(), 2500);
    } catch (clipErr) {
      alert('Result:\n\n' + shareText);
    }
  },

  escapeHTML(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }
};

window.QuizModule = QuizModule;
