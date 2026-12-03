/**
 * StudyBuddy API Client & Utilities
 */

const API = {
  // Check backend and OpenAI key status
  async checkStatus() {
    try {
      const response = await fetch('/api/status');
      if (!response.ok) {
        throw new Error(`Server returned HTTP ${response.status}`);
      }
      return await response.json();
    } catch (err) {
      console.warn('Could not check server status:', err);
      return { success: false, configured: false, error: err.message };
    }
  },

  // Send request to /api/chat
  async sendChat({ feature, message, history = [], options = {} }) {
    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          feature,
          message,
          history,
          options
        })
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        const errorMsg = data.error || `Request failed with HTTP ${response.status}`;
        const err = new Error(errorMsg);
        err.code = data.code;
        err.status = response.status;
        if (err.code === 'GUEST_LIMIT_REACHED' && window.Portal) Portal.updateGuestQuota(0);
        throw err;
      }

      if (typeof data.guestRemaining === 'number' && window.Portal) Portal.updateGuestQuota(data.guestRemaining);

      return data;
    } catch (err) {
      console.error(`API Error [${feature}]:`, err);
      throw err;
    }
  },

  // Helper to render KaTeX math notation inside an element
  renderMath(element) {
    if (window.renderMathInElement && element) {
      try {
        window.renderMathInElement(element, {
          delimiters: [
            { left: '$$', right: '$$', display: true },
            { left: '$', right: '$', display: false },
            { left: '\\[', right: '\\]', display: true },
            { left: '\\(', right: '\\)', display: false }
          ],
          throwOnError: false
        });
      } catch (err) {
        console.warn('KaTeX rendering error:', err);
      }
    }
  },

  // Helper to format text with Markdown and KaTeX math
  formatContent(text) {
    if (!text) return '';
    let html = '';
    if (window.marked && typeof window.marked.parse === 'function') {
      try {
        html = window.marked.parse(text);
      } catch (e) {
        html = text.replace(/\n/g, '<br/>');
      }
    } else {
      html = text.replace(/\n/g, '<br/>');
    }
    // AI output and saved student records are content, not trusted HTML.
    const parsed = new DOMParser().parseFromString(html, 'text/html');
    const allowedTags = new Set(['P', 'BR', 'H1', 'H2', 'H3', 'H4', 'UL', 'OL', 'LI', 'STRONG', 'EM', 'B', 'I', 'CODE', 'PRE', 'BLOCKQUOTE', 'A', 'HR', 'DEL', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD']);
    const allElements = [...parsed.body.querySelectorAll('*')];
    allElements.forEach(element => {
      if (!allowedTags.has(element.tagName)) {
        if (['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'SVG', 'MATH'].includes(element.tagName)) element.remove();
        else element.replaceWith(...element.childNodes);
        return;
      }
      const safeHref = element.tagName === 'A' ? element.getAttribute('href') : null;
      [...element.attributes].forEach(attribute => element.removeAttribute(attribute.name));
      if (safeHref && /^https?:\/\//i.test(safeHref)) {
          element.href = safeHref;
          element.rel = 'noopener noreferrer';
          element.target = '_blank';
      }
    });
    return parsed.body.innerHTML;
  }
};

window.API = API;
