/**
 * Feature B: Math Solver
 */

const MathModule = {
  isSolving: false,
  loadedProblem: null,

  init() {
    this.input = document.getElementById('math-input');
    this.solveBtn = document.getElementById('math-solve-btn');
    this.clearBtn = document.getElementById('math-clear-btn');
    this.outputContainer = document.getElementById('math-output');
    this.emptyState = document.getElementById('math-empty-state');
    this.loadingState = document.getElementById('math-loading-state');

    if (!this.input || !this.solveBtn) return;

    this.solveBtn.addEventListener('click', () => this.handleSolve());
    this.clearBtn.addEventListener('click', () => this.handleClear());

    // Enter to solve (if not shift+enter)
    this.input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        this.handleSolve();
      }
    });

    // Example problem chips
    const exampleChips = document.querySelectorAll('.math-example-chip');
    exampleChips.forEach(chip => {
      chip.addEventListener('click', () => {
        const problem = chip.getAttribute('data-problem') || chip.textContent.trim();
        this.input.value = problem;
        this.handleSolve();
      });
    });
  },

  async handleSolve() {
    if (this.isSolving) return;
    const problem = this.input.value.trim();
    if (!problem) {
      this.input.focus();
      return;
    }
    if (this.loadedProblem && this.loadedProblem !== problem) {
      Portal.activeRecordIds.math = null;
      this.loadedProblem = null;
    }

    this.isSolving = true;
    this.solveBtn.disabled = true;
    this.emptyState.classList.add('hidden');
    this.outputContainer.classList.add('hidden');
    this.loadingState.classList.remove('hidden');

    try {
      const response = await API.sendChat({
        feature: 'math',
        message: `Solve this mathematical problem step-by-step with clear explanations and highlight the final answer:\n\n${problem}`
      });

      const solution = response.data?.reply;
      this.renderSolution(problem, solution);
      await Portal.saveRecord('math', problem, { problem, solution });
      this.loadedProblem = problem;

    } catch (err) {
      console.error('Math solver error:', err);
      let errorMsg = err.message || 'Failed to solve problem.';
      if (err.code === 'MISSING_API_KEY') {
        errorMsg = '⚠️ OpenAI API key is not configured. Please add your `OPENAI_API_KEY` in the `.env` file and restart the server to use the Math Solver.';
      }
      this.renderError(problem, errorMsg);
    } finally {
      this.isSolving = false;
      this.solveBtn.disabled = false;
      this.loadingState.classList.add('hidden');
    }
  },

  renderSolution(problem, solutionText) {
    this.outputContainer.classList.remove('hidden');

    const formattedContent = API.formatContent(solutionText);

    this.outputContainer.innerHTML = `
      <div class="bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 rounded-2xl p-6 shadow-sm mb-6">
        <div class="flex items-center justify-between border-b border-slate-100 dark:border-slate-700 pb-3 mb-4">
          <div class="flex items-center gap-2">
            <span class="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
            <span class="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Problem Submitted</span>
          </div>
          <button id="math-copy-btn" class="text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 flex items-center gap-1 transition">
            <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>
            <span>Copy Solution</span>
          </button>
        </div>
        <div class="text-base font-semibold text-slate-900 dark:text-white mb-6 p-3 bg-slate-50 dark:bg-slate-900/60 rounded-xl border border-slate-100 dark:border-slate-800">
          ${this.escapeHTML(problem)}
        </div>

        <div class="border-t border-slate-100 dark:border-slate-700/60 pt-4">
          <div class="flex items-center gap-2 mb-3">
            <div class="w-6 h-6 rounded-lg bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-bold text-xs">
              Σ
            </div>
            <h4 class="text-sm font-bold text-slate-800 dark:text-slate-200">Step-by-Step Breakdown & Solution</h4>
          </div>
          <div class="markdown-content text-sm text-slate-700 dark:text-slate-300 leading-relaxed math-solution-body">
            ${formattedContent}
          </div>
        </div>
      </div>
    `;

    // Copy solution listener
    const copyBtn = document.getElementById('math-copy-btn');
    if (copyBtn) {
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(solutionText);
          copyBtn.innerHTML = `
            <svg class="w-3.5 h-3.5 text-emerald-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg>
            <span class="text-emerald-600 font-medium">Copied!</span>
          `;
          setTimeout(() => {
            copyBtn.innerHTML = `
              <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>
              <span>Copy Solution</span>
            `;
          }, 2000);
        } catch (e) {
          console.error(e);
        }
      });
    }

    // Render KaTeX math in solution
    API.renderMath(this.outputContainer);
  },

  renderError(problem, errorMsg) {
    this.outputContainer.classList.remove('hidden');
    this.outputContainer.innerHTML = `
      <div class="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/80 rounded-2xl p-6 text-amber-800 dark:text-amber-200 shadow-sm">
        <div class="flex items-center gap-2 mb-2 font-bold text-sm">
          <svg class="w-5 h-5 text-amber-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
          Notice
        </div>
        <p class="text-sm leading-relaxed">${this.escapeHTML(errorMsg)}</p>
      </div>
    `;
  },

  handleClear() {
    if (this.isSolving) return;
    this.input.value = '';
    this.outputContainer.innerHTML = '';
    this.outputContainer.classList.add('hidden');
    this.loadingState.classList.add('hidden');
    this.emptyState.classList.remove('hidden');
    if (window.Portal) {
      Portal.activeRecordIds.math = null;
      Portal.renderHistory('math');
    }
    this.loadedProblem = null;
    this.input.focus();
  },

  restoreRecord(payload) {
    this.loadedProblem = payload.problem || '';
    this.input.value = payload.problem || '';
    this.emptyState.classList.add('hidden');
    this.renderSolution(payload.problem || '', payload.solution || '');
  },

  escapeHTML(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }
};

window.MathModule = MathModule;
