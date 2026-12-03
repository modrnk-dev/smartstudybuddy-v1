/**
 * Feature A: AI Study Assistant
 */

const AssistantModule = {
  history: [],
  isThinking: false,

  init() {
    this.chatMessages = document.getElementById('assistant-messages');
    this.chatInput = document.getElementById('assistant-input');
    this.sendBtn = document.getElementById('assistant-send-btn');
    this.clearBtn = document.getElementById('assistant-clear-btn');
    this.suggestionsContainer = document.getElementById('assistant-suggestions');

    if (!this.chatInput || !this.sendBtn) return;

    // Send button click
    this.sendBtn.addEventListener('click', () => this.handleSend());

    // Enter to send, Shift+Enter for newline
    this.chatInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        this.handleSend();
      }
    });

    // Auto-expand textarea height
    this.chatInput.addEventListener('input', () => {
      this.chatInput.style.height = 'auto';
      this.chatInput.style.height = Math.min(this.chatInput.scrollHeight, 180) + 'px';
    });

    // Clear conversation
    if (this.clearBtn) {
      this.clearBtn.addEventListener('click', () => this.clearChat());
    }

    // Suggested questions chips
    const suggestionChips = document.querySelectorAll('.assistant-prompt-chip');
    suggestionChips.forEach(chip => {
      chip.addEventListener('click', () => {
        const prompt = chip.getAttribute('data-prompt') || chip.textContent.trim();
        this.chatInput.value = prompt;
        this.chatInput.style.height = 'auto';
        this.handleSend();
      });
    });
  },

  async handleSend() {
    if (this.isThinking) return;
    const text = this.chatInput.value.trim();
    if (!text) return;

    // Reset input
    this.chatInput.value = '';
    this.chatInput.style.height = 'auto';

    // Hide suggestions once chat starts
    if (this.suggestionsContainer) {
      this.suggestionsContainer.classList.add('hidden');
    }

    // 1. Render User Message
    this.appendMessage('user', text);
    this.history.push({ role: 'user', content: text });

    // 2. Show Thinking Indicator
    this.isThinking = true;
    this.sendBtn.disabled = true;
    const thinkingEl = this.showThinking();

    try {
      const response = await API.sendChat({
        feature: 'assistant',
        message: text,
        history: this.history.slice(0, -1).slice(-8) // The current prompt is sent separately by the server.
      });

      // Remove thinking indicator
      thinkingEl.remove();

      const aiReply = response.data?.reply || 'I could not generate an answer. Please try again.';
      this.history.push({ role: 'assistant', content: aiReply });
      this.appendMessage('assistant', aiReply);
      await Portal.saveRecord('assistant', this.history.find(message => message.role === 'user')?.content || 'Study chat', { messages: this.history });

    } catch (err) {
      thinkingEl.remove();
      console.error('Assistant error:', err);
      let errorMsg = err.message || 'An error occurred while connecting to StudyBuddy.';
      if (err.code === 'MISSING_API_KEY') {
        errorMsg = '⚠️ OpenAI API key is not configured. Please add your `OPENAI_API_KEY` in the `.env` file and restart the server to chat with the AI Study Assistant.';
      }
      this.appendErrorMessage(errorMsg);
    } finally {
      this.isThinking = false;
      this.sendBtn.disabled = false;
      this.chatInput.focus();
    }
  },

  appendMessage(role, content) {
    const isUser = role === 'user';
    const msgDiv = document.createElement('div');
    msgDiv.className = `flex gap-3 mb-4 animate-bubble ${isUser ? 'justify-end' : 'justify-start'}`;

    if (isUser) {
      msgDiv.innerHTML = `
        <div class="max-w-[85%] md:max-w-[75%] bg-[#3B52E8] text-white rounded-2xl rounded-tr-sm px-4 py-3 shadow-sm">
          <p class="text-sm whitespace-pre-wrap">${this.escapeHTML(content)}</p>
        </div>
        <div class="w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold text-xs shrink-0 self-end shadow-sm">
          You
        </div>
      `;
    } else {
      const formattedHtml = API.formatContent(content);
      msgDiv.innerHTML = `
        <div class="w-8 h-8 rounded-xl bg-gradient-to-tr from-indigo-600 to-purple-600 text-white flex items-center justify-center font-bold text-xs shrink-0 self-start shadow-sm mt-0.5">
          <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
        </div>
        <div class="max-w-[90%] md:max-w-[80%] bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 rounded-2xl rounded-tl-sm px-5 py-4 shadow-sm text-slate-800 dark:text-slate-100">
          <div class="flex items-center justify-between gap-4 mb-2 pb-1.5 border-b border-slate-100 dark:border-slate-700/60">
            <span class="text-xs font-semibold text-indigo-600 dark:text-indigo-400 flex items-center gap-1.5">
              <span>StudyBuddy Tutor</span>
            </span>
            <button class="copy-btn text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition flex items-center gap-1" title="Copy response">
              <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>
              <span>Copy</span>
            </button>
          </div>
          <div class="markdown-content text-sm leading-relaxed">${formattedHtml}</div>
        </div>
      `;

      // Copy button handler
      const copyBtn = msgDiv.querySelector('.copy-btn');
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
                <span>Copy</span>
              `;
            }, 2000);
          } catch (e) {
            console.error('Clipboard copy failed:', e);
          }
        });
      }
    }

    this.chatMessages.appendChild(msgDiv);
    API.renderMath(msgDiv);
    this.scrollToBottom();
  },

  showThinking() {
    const div = document.createElement('div');
    div.className = 'flex gap-3 mb-4 animate-bubble';
    div.innerHTML = `
      <div class="w-8 h-8 rounded-xl bg-gradient-to-tr from-indigo-600 to-purple-600 text-white flex items-center justify-center font-bold text-xs shrink-0 self-start shadow-sm mt-0.5">
        <svg class="w-4 h-4 animate-pulse" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/></svg>
      </div>
      <div class="bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 rounded-2xl rounded-tl-sm px-4 py-3 shadow-sm flex items-center gap-2">
        <span class="text-xs text-slate-500 font-medium">StudyBuddy is thinking</span>
        <div class="flex gap-1 ml-1 items-center">
          <div class="w-1.5 h-1.5 bg-indigo-600 rounded-full typing-dot"></div>
          <div class="w-1.5 h-1.5 bg-indigo-600 rounded-full typing-dot"></div>
          <div class="w-1.5 h-1.5 bg-indigo-600 rounded-full typing-dot"></div>
        </div>
      </div>
    `;
    this.chatMessages.appendChild(div);
    this.scrollToBottom();
    return div;
  },

  appendErrorMessage(text) {
    const div = document.createElement('div');
    div.className = 'flex gap-3 mb-4 animate-bubble justify-start';
    div.innerHTML = `
      <div class="w-8 h-8 rounded-xl bg-amber-500 text-white flex items-center justify-center font-bold text-xs shrink-0 self-start shadow-sm">
        !
      </div>
      <div class="max-w-[85%] bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-2xl rounded-tl-sm px-4 py-3 text-amber-800 dark:text-amber-200 text-sm">
        <p class="font-semibold mb-1">Notice</p>
        <p class="text-xs leading-relaxed">${this.escapeHTML(text)}</p>
      </div>
    `;
    this.chatMessages.appendChild(div);
    this.scrollToBottom();
  },

  clearChat() {
    if (this.isThinking) return;
    this.history = [];
    this.chatMessages.innerHTML = '';
    if (window.Portal) {
      Portal.activeRecordIds.assistant = null;
      Portal.renderHistory('assistant');
    }
    if (this.suggestionsContainer) {
      this.suggestionsContainer.classList.remove('hidden');
    }
  },

  restoreRecord(payload) {
    this.history = Array.isArray(payload.messages) ? payload.messages : [];
    this.chatMessages.replaceChildren();
    if (!this.history.length && this.suggestionsContainer) this.suggestionsContainer.classList.remove('hidden');
    else this.suggestionsContainer?.classList.add('hidden');
    this.history.forEach(message => this.appendMessage(message.role, message.content));
    this.scrollToBottom();
  },

  scrollToBottom() {
    this.chatMessages.scrollTop = this.chatMessages.scrollHeight;
  },

  escapeHTML(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }
};

window.AssistantModule = AssistantModule;
