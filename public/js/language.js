/**
 * Feature C: Urdu & Sindhi Language Learning
 */

const LanguageModule = {
  direction: 'urdu-to-sindhi', // or 'sindhi-to-urdu'
  mode: 'translate', // 'translate' | 'vocabulary' | 'grammar' | 'sentences'
  isProcessing: false,
  loadedRequestKey: null,

  init() {
    this.sourceInput = document.getElementById('lang-input');
    this.actionBtn = document.getElementById('lang-action-btn');
    this.clearBtn = document.getElementById('lang-clear-btn');
    this.swapBtn = document.getElementById('lang-swap-btn');
    this.sourceLabel = document.getElementById('lang-source-label');
    this.targetLabel = document.getElementById('lang-target-label');
    this.resultsContainer = document.getElementById('lang-output');
    this.emptyState = document.getElementById('lang-empty-state');
    this.loadingState = document.getElementById('lang-loading-state');
    this.modeTabs = document.querySelectorAll('.lang-mode-tab');
    this.sampleChips = document.querySelectorAll('.lang-sample-chip');

    if (!this.sourceInput || !this.actionBtn) return;

    this.actionBtn.addEventListener('click', () => this.handleAction());
    this.clearBtn?.addEventListener('click', () => this.handleClear());
    this.swapBtn?.addEventListener('click', () => this.handleSwapDirection());

    // Mode tabs
    this.modeTabs.forEach(tab => {
      tab.addEventListener('click', () => {
        const selectedMode = tab.getAttribute('data-mode');
        this.setMode(selectedMode);
      });
    });

    // Sample chips
    this.sampleChips.forEach(chip => {
      chip.addEventListener('click', () => {
        const text = chip.getAttribute('data-text') || chip.textContent.trim();
        const dir = chip.getAttribute('data-dir');
        if (dir && dir !== this.direction) {
          this.setDirection(dir);
        }
        this.sourceInput.value = text;
        this.handleAction();
      });
    });

    // Update typography dynamically based on initial direction
    this.updateInputScriptStyle();
  },

  setDirection(newDirection) {
    this.direction = newDirection;
    if (this.direction === 'urdu-to-sindhi') {
      this.sourceLabel.textContent = 'Urdu (اردو)';
      this.targetLabel.textContent = 'Sindhi (سنڌي)';
      this.sourceInput.placeholder = 'اردو عبارت، جملہ یا لفظ یہاں لکھیں...';
    } else {
      this.sourceLabel.textContent = 'Sindhi (سنڌي)';
      this.targetLabel.textContent = 'Urdu (اردو)';
      this.sourceInput.placeholder = 'سنڌي عبارت، جملو يا لفظ هتي لکو...';
    }
    this.updateInputScriptStyle();
  },

  handleSwapDirection() {
    const newDir = this.direction === 'urdu-to-sindhi' ? 'sindhi-to-urdu' : 'urdu-to-sindhi';
    this.setDirection(newDir);
  },

  setMode(mode) {
    this.mode = mode;
    this.modeTabs.forEach(t => {
      if (t.getAttribute('data-mode') === mode) {
        t.className = 'lang-mode-tab px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 text-white shadow-sm transition';
      } else {
        t.className = 'lang-mode-tab px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition';
      }
    });

    // Update button text according to mode
    if (mode === 'translate') {
      this.actionBtn.innerHTML = `<span>Translate & Analyze</span><svg class="w-4 h-4 ml-1.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m5 12 7-7 7 7"/><path d="M12 19V5"/></svg>`;
    } else if (mode === 'vocabulary') {
      this.actionBtn.innerHTML = `<span>Analyze Vocabulary</span><svg class="w-4 h-4 ml-1.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m5 12 7-7 7 7"/><path d="M12 19V5"/></svg>`;
    } else if (mode === 'grammar') {
      this.actionBtn.innerHTML = `<span>Explain Grammar</span><svg class="w-4 h-4 ml-1.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m5 12 7-7 7 7"/><path d="M12 19V5"/></svg>`;
    } else {
      this.actionBtn.innerHTML = `<span>Construct Sentences</span><svg class="w-4 h-4 ml-1.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m5 12 7-7 7 7"/><path d="M12 19V5"/></svg>`;
    }
  },

  updateInputScriptStyle() {
    if (this.direction === 'urdu-to-sindhi') {
      this.sourceInput.classList.remove('font-sindhi');
      this.sourceInput.classList.add('font-urdu');
    } else {
      this.sourceInput.classList.remove('font-urdu');
      this.sourceInput.classList.add('font-sindhi');
    }
  },

  async handleAction() {
    if (this.isProcessing) return;
    const text = this.sourceInput.value.trim();
    if (!text) {
      this.sourceInput.focus();
      return;
    }
    const requestKey = JSON.stringify({ text, direction: this.direction, mode: this.mode });
    if (this.loadedRequestKey && this.loadedRequestKey !== requestKey) {
      Portal.activeRecordIds.language = null;
      this.loadedRequestKey = null;
    }

    this.isProcessing = true;
    this.actionBtn.disabled = true;
    this.emptyState.classList.add('hidden');
    this.resultsContainer.classList.add('hidden');
    this.loadingState.classList.remove('hidden');

    const sourceLang = this.direction === 'urdu-to-sindhi' ? 'Urdu' : 'Sindhi';
    const targetLang = this.direction === 'urdu-to-sindhi' ? 'Sindhi' : 'Urdu';

    let prompt = '';
    if (this.mode === 'translate') {
      prompt = `Task: Translate the following text from ${sourceLang} to ${targetLang}.
Source Text (${sourceLang}):
"${text}"

Provide a comprehensive learning breakdown in the following structure:
1. Native ${targetLang} Translation (written strictly in authentic native script with right-to-left layout)
2. Word-by-Word Vocabulary & Meaning Breakdown (Root, Part of Speech, Meaning)
3. Grammar and Syntax comparison between ${sourceLang} and ${targetLang} (explain verb endings, pronominal suffixes or postpositions)
4. Contextual Example Sentences in both ${sourceLang} and ${targetLang}`;
    } else if (this.mode === 'vocabulary') {
      prompt = `Task: Detailed Vocabulary and Meaning Analysis for the following word/phrase in ${sourceLang}:
"${text}"

Provide:
1. Authentic Native Script spelling in ${sourceLang} and its equivalent in ${targetLang}
2. Core definition and nuances
3. Synonyms (مترادفات) and Antonyms (متضاد) in both languages
4. Example sentences showing usage in both ${sourceLang} and ${targetLang}`;
    } else if (this.mode === 'grammar') {
      prompt = `Task: In-depth Grammatical and Structural Explanation of:
"${text}"
Analyze:
1. Parts of speech and sentence structure in ${sourceLang}
2. Comparative grammatical rules between Urdu and Sindhi (e.g. Sindhi pronominal suffixes vs Urdu compound verbs)
3. Practical rules and common student mistakes to avoid`;
    } else {
      prompt = `Task: Sentence Builder and Phrase Mastery for:
"${text}"
Provide:
1. 3 to 4 variations of sentences using this term in both Urdu and Sindhi native scripts
2. Formal and conversational variations
3. Idiomatic expressions or proverbs related to it in both cultures`;
    }

    try {
      const response = await API.sendChat({
        feature: 'language',
        message: prompt,
        options: {
          direction: this.direction,
          mode: this.mode,
          sourceLang,
          targetLang
        }
      });

      const result = response.data?.reply;
      this.renderOutput(text, result, sourceLang, targetLang);
      await Portal.saveRecord('language', text, { text, content: result, direction: this.direction, mode: this.mode, sourceLang, targetLang });
      this.loadedRequestKey = requestKey;

    } catch (err) {
      console.error('Language error:', err);
      let errorMsg = err.message || 'Failed to process language request.';
      if (err.code === 'MISSING_API_KEY') {
        errorMsg = '⚠️ OpenAI API key is not configured. Please add your `OPENAI_API_KEY` in the `.env` file and restart the server to use Urdu & Sindhi Language Learning.';
      }
      this.renderError(errorMsg);
    } finally {
      this.isProcessing = false;
      this.actionBtn.disabled = false;
      this.loadingState.classList.add('hidden');
    }
  },

  renderOutput(sourceText, content, sourceLang, targetLang) {
    this.resultsContainer.classList.remove('hidden');

    const formattedHtml = API.formatContent(content);

    this.resultsContainer.innerHTML = `
      <div class="bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 rounded-2xl p-6 shadow-sm">
        <div class="flex items-center justify-between border-b border-slate-100 dark:border-slate-700 pb-3 mb-4">
          <div class="flex items-center gap-2">
            <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-900/40">
              <span>${sourceLang}</span>
              <span>→</span>
              <span>${targetLang}</span>
            </span>
            <span class="text-xs text-slate-400 capitalize">• ${this.mode} Mode</span>
          </div>
          <button id="lang-copy-btn" class="text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 flex items-center gap-1 transition">
            <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>
            <span>Copy Text</span>
          </button>
        </div>

        <!-- Source preview -->
        <div class="mb-5 p-3.5 bg-slate-50 dark:bg-slate-900/60 rounded-xl border border-slate-100 dark:border-slate-800" dir="rtl">
          <span class="block text-[11px] font-semibold text-slate-400 mb-1 text-left" dir="ltr">Original Input (${sourceLang}):</span>
          <p class="${sourceLang === 'Urdu' ? 'font-urdu' : 'font-sindhi'} text-base text-slate-800 dark:text-slate-200">
            ${this.escapeHTML(sourceText)}
          </p>
        </div>

        <!-- AI Language Output -->
        <div class="border-t border-slate-100 dark:border-slate-700/60 pt-4">
          <div class="markdown-content text-sm text-slate-700 dark:text-slate-300 leading-relaxed font-sans">
            ${formattedHtml}
          </div>
        </div>
      </div>
    `;

    const copyBtn = document.getElementById('lang-copy-btn');
    if (copyBtn) {
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(content);
          copyBtn.innerHTML = `
            <svg class="w-3.5 h-3.5 text-emerald-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg>
            <span class="text-emerald-600 font-medium">Copied!</span>
          `;
          setTimeout(() => {
            copyBtn.innerHTML = `
              <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>
              <span>Copy Text</span>
            `;
          }, 2000);
        } catch (e) {
          console.error(e);
        }
      });
    }
  },

  renderError(errorMsg) {
    this.resultsContainer.classList.remove('hidden');
    this.resultsContainer.innerHTML = `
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
    if (this.isProcessing) return;
    this.sourceInput.value = '';
    this.resultsContainer.innerHTML = '';
    this.resultsContainer.classList.add('hidden');
    this.loadingState.classList.add('hidden');
    this.emptyState.classList.remove('hidden');
    if (window.Portal) {
      Portal.activeRecordIds.language = null;
      Portal.renderHistory('language');
    }
    this.loadedRequestKey = null;
    this.sourceInput.focus();
  },

  restoreRecord(payload) {
    this.setDirection(payload.direction || 'urdu-to-sindhi');
    this.setMode(payload.mode || 'translate');
    this.sourceInput.value = payload.text || '';
    this.loadedRequestKey = JSON.stringify({ text: payload.text || '', direction: payload.direction || 'urdu-to-sindhi', mode: payload.mode || 'translate' });
    this.emptyState.classList.add('hidden');
    this.renderOutput(payload.text || '', payload.content || '', payload.sourceLang || 'Urdu', payload.targetLang || 'Sindhi');
  },

  escapeHTML(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }
};

window.LanguageModule = LanguageModule;
