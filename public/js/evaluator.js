/**
 * Feature 5: Answer Evaluator
 * Grades student answers, highlights strengths & misconceptions, and provides model answers
 */

const EvaluatorModule = {
  isEvaluating: false,
  loadedRequestKey: null,

  init() {
    this.questionInput = document.getElementById('eval-question-input');
    this.answerInput = document.getElementById('eval-answer-input');
    this.submitBtn = document.getElementById('eval-submit-btn');
    this.clearBtn = document.getElementById('eval-clear-btn');
    this.outputContainer = document.getElementById('eval-output');
    this.emptyState = document.getElementById('eval-empty-state');
    this.loadingState = document.getElementById('eval-loading-state');
    this.sampleChips = document.querySelectorAll('.eval-sample-chip');

    if (!this.questionInput || !this.submitBtn) return;

    this.submitBtn.addEventListener('click', () => this.handleEvaluate());
    this.clearBtn?.addEventListener('click', () => this.handleClear());

    // Sample chips
    this.sampleChips.forEach(chip => {
      chip.addEventListener('click', () => {
        const q = chip.getAttribute('data-q');
        const a = chip.getAttribute('data-a');
        if (q) this.questionInput.value = q;
        if (a) this.answerInput.value = a;
        this.handleEvaluate();
      });
    });
  },

  async handleEvaluate() {
    if (this.isEvaluating) return;

    const question = this.questionInput.value.trim();
    const answer = this.answerInput.value.trim();

    if (!question) {
      alert('Please enter the question or assignment prompt.');
      this.questionInput.focus();
      return;
    }

    if (!answer) {
      alert('Please write or paste your answer for evaluation.');
      this.answerInput.focus();
      return;
    }
    const requestKey = JSON.stringify({ question, answer });
    if (this.loadedRequestKey && this.loadedRequestKey !== requestKey) {
      Portal.activeRecordIds.evaluator = null;
      this.loadedRequestKey = null;
    }

    this.isEvaluating = true;
    this.submitBtn.disabled = true;
    this.emptyState?.classList.add('hidden');
    this.outputContainer?.classList.add('hidden');
    this.loadingState?.classList.remove('hidden');

    const prompt = `Please evaluate the following student response:

QUESTION / PROMPT:
${question}

STUDENT'S ANSWER:
${answer}`;

    try {
      const response = await API.sendChat({
        feature: 'evaluator',
        message: prompt
      });

      const feedback = response.data?.reply;
      this.renderFeedback(question, answer, feedback);
      await Portal.saveRecord('evaluator', question, { question, answer, feedback });
      this.loadedRequestKey = requestKey;

    } catch (err) {
      console.error('Evaluator error:', err);
      let errorMsg = err.message || 'Evaluation failed.';
      this.renderError(errorMsg);
    } finally {
      this.isEvaluating = false;
      this.submitBtn.disabled = false;
      this.loadingState?.classList.add('hidden');
    }
  },

  renderFeedback(question, answer, feedbackText) {
    this.outputContainer.classList.remove('hidden');

    const formattedHtml = API.formatContent(feedbackText);

    this.outputContainer.innerHTML = `
      <div class="bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
        
        <div class="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-700">
          <div class="flex items-center gap-2">
            <span class="w-3 h-3 rounded-full bg-emerald-500"></span>
            <span class="text-xs font-bold text-slate-500 uppercase tracking-wider">Evaluation Completed</span>
          </div>
          <button id="eval-copy-btn" class="text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 flex items-center gap-1 transition">
            <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>
            <span>Copy Feedback</span>
          </button>
        </div>

        <!-- Student Submission Summary -->
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div class="p-4 bg-slate-50 dark:bg-slate-900/60 rounded-2xl border border-slate-100 dark:border-slate-800">
            <span class="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 uppercase tracking-wider block mb-1">Question Prompt</span>
            <p class="text-xs text-slate-800 dark:text-slate-200 font-semibold leading-relaxed">${this.escapeHTML(question)}</p>
          </div>
          <div class="p-4 bg-slate-50 dark:bg-slate-900/60 rounded-2xl border border-slate-100 dark:border-slate-800">
            <span class="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Your Submission</span>
            <p class="text-xs text-slate-700 dark:text-slate-300 leading-relaxed italic">"${this.escapeHTML(answer)}"</p>
          </div>
        </div>

        <!-- AI Evaluation Feedback Breakdown -->
        <div class="border-t border-slate-100 dark:border-slate-700/80 pt-4">
          <div class="markdown-content text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
            ${formattedHtml}
          </div>
        </div>

      </div>
    `;

    const copyBtn = document.getElementById('eval-copy-btn');
    if (copyBtn) {
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(feedbackText);
          copyBtn.innerHTML = `
            <svg class="w-3.5 h-3.5 text-emerald-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg>
            <span class="text-emerald-600 font-medium">Copied!</span>
          `;
          setTimeout(() => {
            copyBtn.innerHTML = `
              <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>
              <span>Copy Feedback</span>
            `;
          }, 2000);
        } catch (e) {
          console.error(e);
        }
      });
    }

    API.renderMath(this.outputContainer);
  },

  renderError(errorMsg) {
    this.outputContainer.classList.remove('hidden');
    this.outputContainer.innerHTML = `
      <div class="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/80 rounded-2xl p-6 text-amber-800 dark:text-amber-200 shadow-sm">
        <p class="font-bold text-sm mb-1">Evaluation Notice</p>
        <p class="text-xs leading-relaxed">${this.escapeHTML(errorMsg)}</p>
      </div>
    `;
  },

  handleClear() {
    if (this.isEvaluating) return;
    this.questionInput.value = '';
    this.answerInput.value = '';
    this.outputContainer.innerHTML = '';
    this.outputContainer.classList.add('hidden');
    this.loadingState?.classList.add('hidden');
    this.emptyState?.classList.remove('hidden');
    if (window.Portal) {
      Portal.activeRecordIds.evaluator = null;
      Portal.renderHistory('evaluator');
    }
    this.loadedRequestKey = null;
    this.questionInput.focus();
  },

  restoreRecord(payload) {
    this.questionInput.value = payload.question || '';
    this.answerInput.value = payload.answer || '';
    this.loadedRequestKey = JSON.stringify({ question: payload.question || '', answer: payload.answer || '' });
    this.emptyState?.classList.add('hidden');
    this.renderFeedback(payload.question || '', payload.answer || '', payload.feedback || '');
  },

  escapeHTML(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }
};

window.EvaluatorModule = EvaluatorModule;
