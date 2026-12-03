/**
 * Teacher Portal: Student searches, class analytics, subject mastery, and session inspection.
 */
const TeacherModule = {
  overview: null,
  isLoading: false,
  activeTab: 'overview',
  filters: {
    query: '',
    studentId: 'all',
    feature: 'all'
  },

  init() {
    this.refreshBtn = document.getElementById('teacher-refresh-btn');
    this.exportBtn = document.getElementById('teacher-export-btn');
    this.searchInput = document.getElementById('teacher-search-input');
    this.studentSelect = document.getElementById('teacher-student-filter');
    this.featureSelect = document.getElementById('teacher-feature-filter');
    this.clearFiltersBtn = document.getElementById('teacher-clear-filters-btn');
    this.errorBanner = document.getElementById('teacher-error-banner');
    this.modal = document.getElementById('teacher-record-modal');
    this.modalCloseBtn = document.getElementById('teacher-modal-close');

    if (!this.searchInput) return;

    document.querySelectorAll('[data-teacher-tab]').forEach(tabBtn => {
      tabBtn.addEventListener('click', () => {
        const tab = tabBtn.getAttribute('data-teacher-tab') || 'overview';
        if (window.Portal) {
          Portal.teacherAsStudent = false;
          Portal.syncSidebarMode();
        }
        if (window.App && App.activeView !== 'teacher') App.navigateTo('teacher');
        this.setTab(tab);
        if (window.innerWidth < 1024) {
          document.getElementById('app-sidebar')?.classList.add('-translate-x-full');
          document.getElementById('sidebar-overlay')?.classList.add('hidden');
        }
      });
    });
    this.setTab(this.activeTab);

    this.refreshBtn?.addEventListener('click', () => this.refresh());
    this.exportBtn?.addEventListener('click', () => this.exportCsv());

    this.searchInput.addEventListener('input', () => {
      this.filters.query = this.searchInput.value.trim();
      this.renderActivities();
    });

    this.studentSelect?.addEventListener('change', () => {
      this.filters.studentId = this.studentSelect.value;
      this.renderActivities();
    });

    this.featureSelect?.addEventListener('change', () => {
      this.filters.feature = this.featureSelect.value;
      this.renderActivities();
    });

    this.clearFiltersBtn?.addEventListener('click', () => {
      this.filters = { query: '', studentId: 'all', feature: 'all' };
      this.searchInput.value = '';
      if (this.studentSelect) this.studentSelect.value = 'all';
      if (this.featureSelect) this.featureSelect.value = 'all';
      this.renderActivities();
    });

    this.modalCloseBtn?.addEventListener('click', () => this.closeModal());
    this.modal?.addEventListener('click', event => {
      if (event.target === this.modal) this.closeModal();
    });
    document.getElementById('teacher-profile-form')?.addEventListener('submit', event => this.updateTeacherProfile(event));
    document.getElementById('teacher-password-form')?.addEventListener('submit', event => this.changeTeacherPassword(event));
    document.querySelectorAll('[data-teacher-profile-jump]').forEach(btn => {
      btn.addEventListener('click', () => this.setTab(btn.getAttribute('data-teacher-profile-jump') || 'overview'));
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && this.modal && !this.modal.classList.contains('hidden')) {
        this.closeModal();
      }
    });
  },

  async refresh() {
    if (!window.Portal?.user || Portal.user.role !== 'teacher' || this.isLoading) return;
    this.isLoading = true;
    this.setLoadingState(true);
    this.hideError();

    try {
      const data = await Portal.request('/api/teacher/overview');
      this.overview = data;
      this.populateStudentSelect();
      this.renderAll();
    } catch (error) {
      this.showError(error.message || 'Could not load teacher analytics.');
    } finally {
      this.isLoading = false;
      this.setLoadingState(false);
    }
  },

  setLoadingState(loading) {
    if (!this.refreshBtn) return;
    this.refreshBtn.disabled = loading;
    const label = this.refreshBtn.querySelector('span');
    if (label) label.textContent = loading ? 'Refreshing…' : 'Refresh';
  },

  showError(message) {
    if (!this.errorBanner) return;
    this.errorBanner.textContent = message;
    this.errorBanner.classList.remove('hidden');
  },

  hideError() {
    if (!this.errorBanner) return;
    this.errorBanner.textContent = '';
    this.errorBanner.classList.add('hidden');
  },

  populateStudentSelect() {
    if (!this.studentSelect || !this.overview) return;
    const current = this.filters.studentId;
    this.studentSelect.replaceChildren();
    const allOpt = document.createElement('option');
    allOpt.value = 'all';
    allOpt.textContent = 'All students';
    this.studentSelect.appendChild(allOpt);

    this.overview.students.forEach(student => {
      const opt = document.createElement('option');
      opt.value = student.id;
      opt.textContent = `${student.name} (${student.email})`;
      this.studentSelect.appendChild(opt);
    });

    const stillExists = this.overview.students.some(s => s.id === current);
    this.filters.studentId = stillExists ? current : 'all';
    this.studentSelect.value = this.filters.studentId;
  },

  renderAll() {
    if (!this.overview) return;
    this.renderSummary();
    this.renderTopTopics();
    this.renderSubjectMastery();
    this.renderToolBreakdown();
    this.renderStudents();
    this.renderActivities();
    this.renderProfilePanel();
    if (window.lucide) window.lucide.createIcons();
  },

  renderSummary() {
    const s = this.overview.summary || {};
    const set = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };
    set('teacher-stat-students', s.totalStudents ?? 0);
    set('teacher-stat-active', s.activeStudents7d ?? 0);
    set('teacher-stat-searches', s.totalSearches ?? 0);
    set('teacher-stat-quizzes', s.totalQuizzesCompleted ?? 0);
    set('teacher-stat-accuracy', `${s.overallQuizAccuracy ?? 0}%`);
    set('teacher-stat-struggling', s.strugglingSubjectCount ?? 0);
  },

  renderTopTopics() {
    const container = document.getElementById('teacher-top-topics');
    if (!container) return;
    container.replaceChildren();
    const topics = this.overview.topTopics || [];

    if (!topics.length) {
      const empty = document.createElement('p');
      empty.className = 'text-xs text-slate-400 py-6 text-center';
      empty.textContent = 'No student search queries recorded yet.';
      container.appendChild(empty);
      return;
    }

    topics.forEach((topic, index) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'w-full text-left p-3 rounded-xl border border-slate-100 dark:border-slate-700/80 bg-slate-50/60 dark:bg-slate-900/50 hover:border-indigo-300 dark:hover:border-indigo-700 hover:bg-indigo-50/40 dark:hover:bg-indigo-950/30 transition flex items-center justify-between gap-3';
      btn.title = 'Click to filter searches by this topic';

      const left = document.createElement('div');
      left.className = 'min-w-0 flex items-center gap-2.5';

      const rank = document.createElement('span');
      rank.className = 'w-6 h-6 rounded-lg bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-[11px] font-extrabold flex items-center justify-center shrink-0';
      rank.textContent = index + 1;

      const textWrap = document.createElement('div');
      textWrap.className = 'min-w-0';
      const qEl = document.createElement('p');
      qEl.className = 'text-xs font-bold text-slate-800 dark:text-slate-100 truncate';
      qEl.textContent = topic.query;
      const meta = document.createElement('p');
      meta.className = 'text-[11px] text-slate-400';
      meta.textContent = `${topic.studentCount} student${topic.studentCount === 1 ? '' : 's'} · ${topic.features.map(f => this.shortFeatureLabel(f)).join(', ')}`;
      textWrap.append(qEl, meta);
      left.append(rank, textWrap);

      const badge = document.createElement('span');
      badge.className = 'px-2.5 py-1 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-600 dark:text-slate-300 shrink-0';
      badge.textContent = `${topic.count}×`;

      btn.append(left, badge);
      btn.addEventListener('click', () => {
        this.filters.query = topic.query.replace(/\.\.\.$/, '');
        if (this.searchInput) this.searchInput.value = this.filters.query;
        this.renderActivities();
        this.setTab('searches');
      });
      container.appendChild(btn);
    });
  },

  renderSubjectMastery() {
    const container = document.getElementById('teacher-subject-mastery');
    if (!container) return;
    container.replaceChildren();
    const subjects = this.overview.subjectAnalytics || [];

    if (!subjects.length) {
      const empty = document.createElement('p');
      empty.className = 'text-xs text-slate-400 py-6 text-center';
      empty.textContent = 'No subject quiz attempts yet.';
      container.appendChild(empty);
      return;
    }

    subjects.forEach(item => {
      const row = document.createElement('div');
      row.className = 'space-y-1.5';

      const header = document.createElement('div');
      header.className = 'flex items-center justify-between gap-2 text-xs';

      const nameWrap = document.createElement('div');
      nameWrap.className = 'flex items-center gap-2 min-w-0';
      const name = document.createElement('span');
      name.className = 'font-bold text-slate-700 dark:text-slate-200 truncate';
      name.textContent = item.subject;
      nameWrap.appendChild(name);

      if (item.needsAttention) {
        const warn = document.createElement('span');
        warn.className = 'px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 text-[10px] font-bold shrink-0';
        warn.textContent = 'Struggling';
        nameWrap.appendChild(warn);
      }

      const score = document.createElement('span');
      score.className = 'text-slate-500 dark:text-slate-400 font-semibold shrink-0';
      score.textContent = item.attempted
        ? `${item.correct}/${item.attempted} (${item.accuracy}%)`
        : 'No quizzes yet';

      header.append(nameWrap, score);

      const track = document.createElement('div');
      track.className = 'w-full bg-slate-100 dark:bg-slate-700 h-2 rounded-full overflow-hidden';
      const bar = document.createElement('div');
      const pct = item.accuracy ?? 0;
      const barColor = item.attempted === 0
        ? 'bg-slate-300 dark:bg-slate-600'
        : item.needsAttention
          ? 'bg-rose-500'
          : pct >= 80
            ? 'bg-emerald-500'
            : 'bg-indigo-600';
      bar.className = `${barColor} h-full rounded-full transition-all duration-300`;
      bar.style.width = `${pct}%`;
      track.appendChild(bar);

      row.append(header, track);
      container.appendChild(row);
    });
  },

  renderToolBreakdown() {
    const container = document.getElementById('teacher-tool-breakdown');
    if (!container) return;
    container.replaceChildren();
    const counts = this.overview.summary?.featureCounts || {};
    const tools = [
      { key: 'assistant', label: 'AI Study Assistant', color: 'text-rose-600 bg-rose-50 dark:bg-rose-950/50 border-rose-200/80 dark:border-rose-900/50' },
      { key: 'math', label: 'Math Solver', color: 'text-indigo-600 bg-indigo-50 dark:bg-indigo-950/50 border-indigo-200/80 dark:border-indigo-900/50' },
      { key: 'language', label: 'Urdu & Sindhi', color: 'text-amber-600 bg-amber-50 dark:bg-amber-950/50 border-amber-200/80 dark:border-amber-900/50' },
      { key: 'quiz', label: 'MCQs & Quizzes', color: 'text-sky-600 bg-sky-50 dark:bg-sky-950/50 border-sky-200/80 dark:border-sky-900/50' },
      { key: 'evaluator', label: 'Answer Evaluator', color: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200/80 dark:border-emerald-900/50' }
    ];

    tools.forEach(tool => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-2 transition hover:scale-[1.02] ${tool.color}`;
      const label = document.createElement('span');
      label.textContent = tool.label;
      const count = document.createElement('span');
      count.className = 'px-2 py-0.5 rounded-full bg-white/80 dark:bg-slate-900/60 text-slate-800 dark:text-slate-100 text-[11px]';
      count.textContent = counts[tool.key] || 0;
      btn.append(label, count);
      btn.addEventListener('click', () => {
        this.filters.feature = tool.key;
        if (this.featureSelect) this.featureSelect.value = tool.key;
        this.renderActivities();
        this.setTab('searches');
      });
      container.appendChild(btn);
    });
  },

  renderStudents() {
    const tbody = document.getElementById('teacher-students-tbody');
    if (!tbody) return;
    tbody.replaceChildren();
    const students = this.overview.students || [];

    if (!students.length) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 6;
      td.className = 'py-8 text-center text-xs text-slate-400';
      td.textContent = 'No student accounts have registered yet.';
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    students.forEach(student => {
      const tr = document.createElement('tr');
      tr.className = 'border-t border-slate-100 dark:border-slate-700/70 hover:bg-slate-50/70 dark:hover:bg-slate-900/40 transition';

      const nameTd = document.createElement('td');
      nameTd.className = 'py-3.5 pr-4';
      const nameEl = document.createElement('p');
      nameEl.className = 'font-bold text-xs text-slate-800 dark:text-slate-100';
      nameEl.textContent = student.name;
      const emailEl = document.createElement('p');
      emailEl.className = 'text-[11px] text-slate-400';
      emailEl.textContent = student.email;
      nameTd.append(nameEl, emailEl);

      const streakTd = document.createElement('td');
      streakTd.className = 'py-3.5 px-3 text-xs font-semibold text-indigo-600 dark:text-indigo-400 whitespace-nowrap';
      streakTd.textContent = `${student.streakDays} day${student.streakDays === 1 ? '' : 's'}`;

      const searchTd = document.createElement('td');
      searchTd.className = 'py-3.5 px-3 text-xs font-bold text-slate-700 dark:text-slate-200 whitespace-nowrap';
      searchTd.textContent = `${student.totalSearches} (${student.totalRecords} sessions)`;

      const quizTd = document.createElement('td');
      quizTd.className = 'py-3.5 px-3 text-xs whitespace-nowrap';
      quizTd.textContent = student.quizzesCompleted
        ? `${student.quizzesCompleted} · ${student.quizAccuracy}%`
        : '—';

      const weakTd = document.createElement('td');
      weakTd.className = 'py-3.5 px-3 text-xs';
      if (student.weakestSubject && student.weakestSubject.accuracy < 70) {
        const badge = document.createElement('span');
        badge.className = 'inline-flex px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 text-[11px] font-bold';
        badge.textContent = `${student.weakestSubject.subject} (${student.weakestSubject.accuracy}%)`;
        weakTd.appendChild(badge);
      } else if (student.weakestSubject) {
        weakTd.className += ' text-slate-500 dark:text-slate-400';
        weakTd.textContent = `${student.weakestSubject.subject} (${student.weakestSubject.accuracy}%)`;
      } else {
        weakTd.className += ' text-slate-400';
        weakTd.textContent = '—';
      }

      const actionTd = document.createElement('td');
      actionTd.className = 'py-3.5 pl-3 text-right whitespace-nowrap';
      const actionWrap = document.createElement('div');
      actionWrap.className = 'inline-flex items-center gap-1.5';

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'px-3 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold transition';
      btn.textContent = 'View searches';
      btn.addEventListener('click', () => {
        this.filters.studentId = student.id;
        if (this.studentSelect) this.studentSelect.value = student.id;
        this.renderActivities();
        this.setTab('searches');
      });

      const resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-amber-50 dark:hover:bg-amber-950/50 text-slate-700 dark:text-slate-200 hover:text-amber-700 dark:hover:text-amber-300 text-[11px] font-bold transition';
      resetBtn.textContent = 'Reset code';
      resetBtn.title = 'Generate a 15-minute password reset code for this student';
      resetBtn.addEventListener('click', () => this.issueStudentResetCode(student, resetBtn));

      actionWrap.append(btn, resetBtn);
      actionTd.appendChild(actionWrap);

      tr.append(nameTd, streakTd, searchTd, quizTd, weakTd, actionTd);
      tbody.appendChild(tr);
    });
  },

  getFilteredActivities() {
    const activities = this.overview?.activities || [];
    const q = this.filters.query.toLowerCase();
    return activities.filter(item => {
      if (this.filters.studentId !== 'all' && item.studentId !== this.filters.studentId) return false;
      if (this.filters.feature !== 'all' && item.feature !== this.filters.feature) return false;
      if (q) {
        const haystack = [
          item.studentName,
          item.studentEmail,
          item.title,
          item.primarySearch,
          ...(item.searchTerms || []),
          item.preview
        ].join(' ').toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  },

  renderActivities() {
    const list = document.getElementById('teacher-activity-list');
    const countLabel = document.getElementById('teacher-activity-count');
    if (!list) return;
    list.replaceChildren();

    const filtered = this.getFilteredActivities();
    if (countLabel) {
      countLabel.textContent = `${filtered.length} result${filtered.length === 1 ? '' : 's'}`;
    }

    if (!filtered.length) {
      const empty = document.createElement('p');
      empty.className = 'py-10 text-center text-xs text-slate-400';
      empty.textContent = 'No student searches match the current filters.';
      list.appendChild(empty);
      return;
    }

    filtered.forEach(item => {
      const row = document.createElement('div');
      row.className = 'p-4 rounded-2xl border border-slate-100 dark:border-slate-700/80 bg-slate-50/50 dark:bg-slate-900/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3';

      const main = document.createElement('div');
      main.className = 'min-w-0 space-y-1.5';

      const badges = document.createElement('div');
      badges.className = 'flex flex-wrap items-center gap-2';

      const studentBadge = document.createElement('span');
      studentBadge.className = 'px-2.5 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold';
      studentBadge.textContent = item.studentName;

      const featureBadge = document.createElement('span');
      featureBadge.className = 'px-2.5 py-0.5 rounded-full bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[11px] font-semibold';
      featureBadge.textContent = item.featureLabel;

      const timeEl = document.createElement('span');
      timeEl.className = 'text-[11px] text-slate-400 font-medium';
      timeEl.textContent = new Date(item.updatedAt).toLocaleString([], {
        month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
      });

      badges.append(studentBadge, featureBadge, timeEl);

      const queryEl = document.createElement('p');
      queryEl.className = 'text-xs font-bold text-slate-900 dark:text-slate-100 break-words';
      queryEl.textContent = `Searched: "${item.primarySearch}"`;

      main.append(badges, queryEl);

      if (item.searchTerms && item.searchTerms.length > 1) {
        const promptsWrap = document.createElement('p');
        promptsWrap.className = 'text-[11px] text-slate-500 dark:text-slate-400 break-words';
        promptsWrap.textContent = `Follow-ups (${item.searchTerms.length} total): ${item.searchTerms.slice(1, 4).join(' · ')}${item.searchTerms.length > 4 ? ' …' : ''}`;
        main.appendChild(promptsWrap);
      } else if (item.preview && item.preview !== item.primarySearch) {
        const previewEl = document.createElement('p');
        previewEl.className = 'text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-2xl';
        previewEl.textContent = item.preview;
        main.appendChild(previewEl);
      }

      const inspectBtn = document.createElement('button');
      inspectBtn.type = 'button';
      inspectBtn.className = 'px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-indigo-400 text-xs font-bold text-slate-700 dark:text-slate-200 shrink-0 transition';
      inspectBtn.textContent = 'Inspect full session';
      inspectBtn.addEventListener('click', () => this.openRecordModal(item.recordId));

      row.append(main, inspectBtn);
      list.appendChild(row);
    });
  },

  async openRecordModal(recordId) {
    if (!this.modal) return;
    const titleEl = document.getElementById('teacher-modal-title');
    const subtitleEl = document.getElementById('teacher-modal-subtitle');
    const bodyEl = document.getElementById('teacher-modal-body');

    if (titleEl) titleEl.textContent = 'Loading session…';
    if (subtitleEl) subtitleEl.textContent = '';
    if (bodyEl) bodyEl.innerHTML = '<p class="text-xs text-slate-400 py-8 text-center">Fetching student session details…</p>';
    this.modal.classList.remove('hidden');

    try {
      const data = await Portal.request(`/api/teacher/records/${encodeURIComponent(recordId)}`);
      const { record, student } = data;
      if (titleEl) titleEl.textContent = `${student.name} · ${this.shortFeatureLabel(record.feature)}`;
      if (subtitleEl) {
        subtitleEl.textContent = `${student.email} · Updated ${new Date(record.updatedAt).toLocaleString()}`;
      }
      if (bodyEl) {
        bodyEl.replaceChildren();
        bodyEl.appendChild(this.buildModalContent(record));
        API.renderMath(bodyEl);
      }
    } catch (error) {
      if (titleEl) titleEl.textContent = 'Could not load session';
      if (bodyEl) {
        const errP = document.createElement('p');
        errP.className = 'text-xs text-rose-600 py-6 text-center';
        errP.textContent = error.message || 'Unable to load record.';
        bodyEl.replaceChildren(errP);
      }
    }
  },

  buildModalContent(record) {
    const wrapper = document.createElement('div');
    wrapper.className = 'space-y-4';
    const payload = record.payload || {};

    if (record.feature === 'assistant') {
      const messages = Array.isArray(payload.messages) ? payload.messages : [];
      if (!messages.length) {
        const empty = document.createElement('p');
        empty.className = 'text-xs text-slate-400';
        empty.textContent = 'No messages saved in this chat.';
        wrapper.appendChild(empty);
        return wrapper;
      }
      messages.forEach(msg => {
        const isUser = msg.role === 'user';
        const box = document.createElement('div');
        box.className = isUser
          ? 'p-3.5 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-100 dark:border-indigo-900/50'
          : 'p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-700';

        const roleLabel = document.createElement('p');
        roleLabel.className = `text-[11px] font-bold uppercase tracking-wider mb-1 ${isUser ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-400'}`;
        roleLabel.textContent = isUser ? 'Student Search / Prompt' : 'StudyBuddy AI Response';

        const content = document.createElement('div');
        content.className = isUser
          ? 'text-xs text-slate-800 dark:text-slate-100 whitespace-pre-wrap'
          : 'markdown-content text-xs text-slate-700 dark:text-slate-200 leading-relaxed';
        if (isUser) content.textContent = msg.content || '';
        else content.innerHTML = API.formatContent(msg.content || '');

        box.append(roleLabel, content);
        wrapper.appendChild(box);
      });
      return wrapper;
    }

    if (record.feature === 'math') {
      wrapper.appendChild(this.buildLabeledTextBlock('Math Problem Searched', payload.problem || record.title));
      wrapper.appendChild(this.buildLabeledHtmlBlock('Step-by-Step AI Solution', API.formatContent(payload.solution || '')));
      return wrapper;
    }

    if (record.feature === 'language') {
      const meta = `${payload.sourceLang || 'Urdu'} → ${payload.targetLang || 'Sindhi'} (${payload.mode || 'translate'} mode)`;
      wrapper.appendChild(this.buildLabeledTextBlock(`Input Searched (${meta})`, payload.text || record.title, true));
      wrapper.appendChild(this.buildLabeledHtmlBlock('Language Breakdown', API.formatContent(payload.content || '')));
      return wrapper;
    }

    if (record.feature === 'evaluator') {
      wrapper.appendChild(this.buildLabeledTextBlock('Question / Prompt', payload.question || record.title));
      wrapper.appendChild(this.buildLabeledTextBlock("Student's Written Answer", payload.answer || ''));
      wrapper.appendChild(this.buildLabeledHtmlBlock('AI Evaluation Feedback', API.formatContent(payload.feedback || '')));
      return wrapper;
    }

    if (record.feature === 'quiz') {
      const header = document.createElement('div');
      header.className = 'p-3.5 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-100 dark:border-indigo-900/50 flex flex-wrap items-center justify-between gap-2 text-xs';
      const topicSpan = document.createElement('strong');
      topicSpan.className = 'text-indigo-900 dark:text-indigo-200';
      topicSpan.textContent = `${payload.subject || 'Quiz'} (${payload.difficulty || 'Medium'})`;
      const scoreSpan = document.createElement('span');
      scoreSpan.className = 'font-bold text-indigo-700 dark:text-indigo-300';
      scoreSpan.textContent = payload.completed
        ? `Completed · Score ${payload.score || 0}/${payload.total || 0}`
        : `In progress · ${payload.total || 0} questions`;
      header.append(topicSpan, scoreSpan);
      wrapper.appendChild(header);

      const questions = Array.isArray(payload.questions) ? payload.questions : [];
      const userAnswers = payload.userAnswers || {};
      const letters = ['A', 'B', 'C', 'D'];

      questions.forEach((q, idx) => {
        const chosen = userAnswers[idx];
        const isCorrect = chosen !== undefined && chosen === q.correctIndex;
        const card = document.createElement('div');
        card.className = 'p-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/50 space-y-2';

        const qTitle = document.createElement('p');
        qTitle.className = 'text-xs font-bold text-slate-900 dark:text-white';
        qTitle.textContent = `Q${idx + 1}. ${q.question}`;

        const choiceP = document.createElement('p');
        choiceP.className = `text-[11px] font-semibold ${chosen === undefined ? 'text-slate-400' : isCorrect ? 'text-emerald-600' : 'text-rose-600'}`;
        choiceP.textContent = chosen === undefined
          ? `Unanswered · Correct: ${letters[q.correctIndex]} (${q.options[q.correctIndex]})`
          : `Student answered: ${letters[chosen]} (${q.options[chosen]}) · Correct: ${letters[q.correctIndex]} (${q.options[q.correctIndex]})`;

        const exp = document.createElement('div');
        exp.className = 'markdown-content text-[11px] text-slate-600 dark:text-slate-300 pt-1';
        exp.innerHTML = API.formatContent(q.explanation || '');

        card.append(qTitle, choiceP, exp);
        wrapper.appendChild(card);
      });
      return wrapper;
    }

    wrapper.appendChild(this.buildLabeledTextBlock('Session Title', record.title || 'Activity'));
    return wrapper;
  },

  buildLabeledTextBlock(label, text, rtl = false) {
    const box = document.createElement('div');
    box.className = 'p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-700';
    const title = document.createElement('p');
    title.className = 'text-[11px] font-bold text-indigo-600 dark:text-indigo-400 uppercase tracking-wider mb-1.5';
    title.textContent = label;
    const body = document.createElement('p');
    body.className = 'text-xs text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed';
    if (rtl) body.dir = 'rtl';
    body.textContent = text || '';
    box.append(title, body);
    return box;
  },

  buildLabeledHtmlBlock(label, html) {
    const box = document.createElement('div');
    box.className = 'p-4 rounded-2xl bg-white dark:bg-slate-900/40 border border-slate-200/80 dark:border-slate-700';
    const title = document.createElement('p');
    title.className = 'text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2';
    title.textContent = label;
    const body = document.createElement('div');
    body.className = 'markdown-content text-xs text-slate-700 dark:text-slate-200 leading-relaxed';
    body.innerHTML = html || '';
    box.append(title, body);
    return box;
  },

  setTab(tabName) {
    const valid = ['overview', 'topics', 'students', 'searches', 'profile'];
    this.activeTab = valid.includes(tabName) ? tabName : 'overview';

    document.querySelectorAll('[data-teacher-panel]').forEach(panel => {
      panel.classList.toggle('hidden', panel.getAttribute('data-teacher-panel') !== this.activeTab);
    });

    const activeCls = 'teacher-nav-item w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition bg-slate-100 dark:bg-slate-800 text-indigo-600 dark:text-indigo-400';
    const idleCls = 'teacher-nav-item w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100 transition';
    document.querySelectorAll('[data-teacher-tab]').forEach(btn => {
      btn.className = btn.getAttribute('data-teacher-tab') === this.activeTab ? activeCls : idleCls;
    });

    if (this.activeTab === 'profile') this.renderProfilePanel();

    if (window.App?.activeView === 'teacher') {
      const breadcrumb = document.getElementById('breadcrumb-current');
      if (breadcrumb) {
        const labels = {
          overview: 'Teacher Portal · Overview & Analytics',
          topics: 'Teacher Portal · Most Searched Topics',
          students: 'Teacher Portal · Registered Students',
          searches: 'Teacher Portal · Student Searches',
          profile: 'Teacher Portal · Teacher Profile'
        };
        breadcrumb.textContent = labels[this.activeTab] || 'Teacher Portal';
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  },

  renderProfilePanel() {
    const user = window.Portal?.user;
    if (!user) return;
    const set = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };
    set('teacher-profile-display-name', user.name);
    set('teacher-profile-email', user.email || '—');
    set('teacher-profile-created-at', user.createdAt ? new Date(user.createdAt).toLocaleDateString() : '—');
    const initials = user.name.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
    set('teacher-profile-initials', initials);
    const nameInput = document.getElementById('teacher-profile-name-input');
    if (nameInput && document.activeElement !== nameInput) nameInput.value = user.name;

    const s = this.overview?.summary || {};
    set('teacher-profile-metric-students', s.totalStudents ?? 0);
    set('teacher-profile-metric-active', s.activeStudents7d ?? 0);
    set('teacher-profile-metric-searches', s.totalSearches ?? 0);
    set('teacher-profile-metric-quizzes', s.totalQuizzesCompleted ?? 0);
    set('teacher-profile-metric-accuracy', `${s.overallQuizAccuracy ?? 0}%`);
    set('teacher-profile-metric-struggling', s.strugglingSubjectCount ?? 0);

    const topicsEl = document.getElementById('teacher-profile-top-topics');
    if (topicsEl) {
      topicsEl.replaceChildren();
      const top = (this.overview?.topTopics || []).slice(0, 5);
      if (!top.length) {
        const empty = document.createElement('p');
        empty.className = 'text-slate-400';
        empty.textContent = 'No student searches recorded yet.';
        topicsEl.appendChild(empty);
      } else {
        top.forEach(item => {
          const row = document.createElement('div');
          row.className = 'flex items-center justify-between gap-2';
          const q = document.createElement('span');
          q.className = 'truncate text-slate-700 dark:text-slate-300';
          q.textContent = item.query;
          const cnt = document.createElement('strong');
          cnt.className = 'text-indigo-600 dark:text-indigo-400 shrink-0';
          cnt.textContent = `${item.count}×`;
          row.append(q, cnt);
          topicsEl.appendChild(row);
        });
      }
    }
  },

  async updateTeacherProfile(event) {
    event.preventDefault();
    const button = document.getElementById('teacher-profile-save-btn');
    const message = document.getElementById('teacher-profile-save-message');
    button.disabled = true;
    message.textContent = '';
    try {
      const data = await Portal.request('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({ name: document.getElementById('teacher-profile-name-input').value })
      });
      Portal.setUser(data.user);
      message.textContent = 'Profile updated.';
      this.renderProfilePanel();
    } catch (error) {
      message.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  },

  async changeTeacherPassword(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const currentPassword = document.getElementById('teacher-current-password').value;
    const newPassword = document.getElementById('teacher-new-password').value;
    const confirmation = document.getElementById('teacher-confirm-password').value;
    const button = document.getElementById('teacher-password-save-btn');
    const message = document.getElementById('teacher-password-message');
    message.className = 'text-xs';
    message.textContent = '';
    if (newPassword !== confirmation) {
      message.classList.add('text-rose-600');
      message.textContent = 'New passwords do not match.';
      return;
    }
    button.disabled = true;
    button.textContent = 'Changing password…';
    try {
      const data = await Portal.request('/api/profile/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword })
      });
      form?.reset();
      message.classList.add('text-emerald-600');
      message.textContent = data.message || 'Password changed.';
    } catch (error) {
      message.classList.add('text-rose-600');
      message.textContent = error.message;
    } finally {
      button.disabled = false;
      button.textContent = 'Change password';
    }
  },

  closeModal() {
    this.modal?.classList.add('hidden');
  },

  async issueStudentResetCode(student, button) {
    const banner = document.getElementById('teacher-reset-code-banner');
    const textEl = document.getElementById('teacher-reset-code-text');
    const copyBtn = document.getElementById('teacher-reset-code-copy');
    const original = button.textContent;
    button.disabled = true;
    button.textContent = 'Generating…';
    try {
      const data = await Portal.request(`/api/teacher/students/${encodeURIComponent(student.id)}/reset-code`, {
        method: 'POST'
      });
      if (banner && textEl) {
        textEl.textContent = `Password reset code for ${data.studentName} (${data.studentEmail}): ${data.code} — valid for ${data.expiresInMinutes} minutes.`;
        banner.classList.remove('hidden');
      }
      if (copyBtn) {
        copyBtn.textContent = 'Copy code';
        copyBtn.onclick = async () => {
          try {
            await navigator.clipboard.writeText(data.code);
            copyBtn.textContent = 'Copied!';
          } catch {
            copyBtn.textContent = data.code;
          }
        };
      }
    } catch (error) {
      this.showError(error.message || 'Could not generate reset code.');
    } finally {
      button.disabled = false;
      button.textContent = original;
    }
  },

  shortFeatureLabel(feature) {
    return ({
      assistant: 'Study Assistant',
      math: 'Math Solver',
      language: 'Urdu & Sindhi',
      quiz: 'Quiz',
      evaluator: 'Answer Evaluator'
    })[feature] || feature;
  },

  exportCsv() {
    const rows = this.getFilteredActivities();
    if (!rows.length) {
      alert('No student activity rows to export.');
      return;
    }
    const safeCell = value => {
      let str = String(value ?? '');
      if (/^[=+\-@\t\r]/.test(str)) str = `'${str}`;
      return `"${str.replace(/"/g, '""')}"`;
    };
    const header = ['Student Name', 'Student Email', 'Tool', 'Searched Query / Topic', 'Details', 'Updated At'];
    const lines = [header.map(safeCell).join(',')];
    rows.forEach(item => {
      lines.push([
        item.studentName,
        item.studentEmail,
        item.featureLabel,
        item.searchTerms?.length ? item.searchTerms.join(' | ') : item.primarySearch,
        item.preview,
        new Date(item.updatedAt).toISOString()
      ].map(safeCell).join(','));
    });

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `smartstudybuddy-student-activity-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }
};

window.TeacherModule = TeacherModule;
