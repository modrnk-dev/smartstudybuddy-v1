/** Student accounts, private activity history, and feature history panels. */
const Portal = {
  user: null,
  teacherAsStudent: false,
  activeRecordIds: {},
  saveQueues: {},
  pendingSaves: {},
  GUEST_MODE_KEY: 'studybuddy_guest_mode',
  GUEST_RECORDS_KEY: 'studybuddy_guest_records',
  featureNames: {
    assistant: 'AI Study Assistant',
    math: 'Math Solver',
    language: 'Urdu & Sindhi',
    quiz: 'Quizzes',
    evaluator: 'Answer Evaluator'
  },

  async init() {
    this.mountHistoryPanels();
    this.bindAuthForm();
    document.getElementById('portal-logout-btn')?.addEventListener('click', () => this.logout());
    document.getElementById('header-logout-btn')?.addEventListener('click', () => this.logout());
    document.getElementById('teacher-use-as-student-btn')?.addEventListener('click', () => {
      this.teacherAsStudent = true;
      this.syncSidebarMode();
      if (window.App) App.navigateTo('dashboard');
      if (window.innerWidth < 1024) {
        document.getElementById('app-sidebar')?.classList.add('-translate-x-full');
        document.getElementById('sidebar-overlay')?.classList.add('hidden');
      }
    });
    document.getElementById('student-back-to-teacher-btn')?.addEventListener('click', () => {
      this.teacherAsStudent = false;
      this.syncSidebarMode();
      if (window.App) App.navigateTo('teacher');
      if (window.TeacherModule) TeacherModule.setTab('overview');
      if (window.innerWidth < 1024) {
        document.getElementById('app-sidebar')?.classList.add('-translate-x-full');
        document.getElementById('sidebar-overlay')?.classList.add('hidden');
      }
    });
    try {
      const response = await fetch('/api/auth/me');
      if (response.ok) {
        const data = await response.json();
        this.setUser(data.user);
        return true;
      }
    } catch (error) {
      console.warn('Could not check student sign-in:', error);
    }
    if (localStorage.getItem(this.GUEST_MODE_KEY) === 'true') {
      try {
        const response = await fetch('/api/guest/session', { method: 'POST' });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Could not restore guest access.');
        this.setUser({ id: 'guest', name: 'Guest', isGuest: true });
        this.updateGuestQuota(data.remaining);
        return true;
      } catch (error) {
        console.warn('Could not restore guest session:', error);
        localStorage.removeItem(this.GUEST_MODE_KEY);
      }
    }
    this.showAuthGate();
    return false;
  },

  mountHistoryPanels() {
    Object.keys(this.featureNames).forEach(feature => {
      const section = document.getElementById(`view-${feature}`);
      if (!section || section.querySelector('.portal-feature-layout')) return;
      const layout = document.createElement('div');
      layout.className = 'portal-feature-layout';
      const content = document.createElement('div');
      content.className = 'portal-feature-content space-y-6';
      const history = document.createElement('aside');
      history.className = 'portal-history-panel';
      history.innerHTML = `
        <div class="flex items-center justify-between gap-2 mb-3">
          <div><p class="text-sm font-bold text-slate-800 dark:text-slate-100">History</p><p class="portal-history-note text-[11px] text-slate-400">Private to your account</p></div>
          <button type="button" class="portal-new-record text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:text-indigo-800" aria-label="Start new ${this.featureNames[feature]} session">+ New</button>
        </div>
        <div class="portal-history-list space-y-1" aria-live="polite"></div>`;
      while (section.firstChild) content.appendChild(section.firstChild);
      layout.append(history, content);
      section.appendChild(layout);
      history.querySelector('.portal-new-record').addEventListener('click', () => this.newRecord(feature));
    });
  },

  bindAuthForm() {
    this.authForm = document.getElementById('portal-auth-form');
    this.authError = document.getElementById('portal-auth-error');
    this.authSubmit = document.getElementById('portal-auth-submit');
    this.authRole = window.location.pathname === '/teacher' ? 'teacher' : 'student';
    document.getElementById('portal-role-student')?.addEventListener('click', () => this.setAuthRole('student'));
    document.getElementById('portal-role-teacher')?.addEventListener('click', () => this.setAuthRole('teacher'));
    document.getElementById('portal-auth-switch')?.addEventListener('click', () => this.setAuthMode(this.authMode === 'login' ? 'register' : 'login'));
    document.getElementById('portal-forgot-btn')?.addEventListener('click', () => this.setAuthMode('reset'));
    document.getElementById('portal-reset-back')?.addEventListener('click', () => this.setAuthMode('login'));
    this.authForm?.addEventListener('submit', event => this.submitAuth(event));
    document.getElementById('portal-reset-form')?.addEventListener('submit', event => this.submitResetPassword(event));
    document.getElementById('portal-guest-btn')?.addEventListener('click', () => this.enterGuest());
    document.getElementById('portal-profile-form')?.addEventListener('submit', event => this.updateProfile(event));
    document.getElementById('portal-password-form')?.addEventListener('submit', event => this.changePassword(event));
    document.getElementById('portal-profile-signup')?.addEventListener('click', () => this.beginAccountSignup());
    document.getElementById('header-profile-btn')?.addEventListener('click', () => {
      if (this.user?.role === 'teacher' && !this.teacherAsStudent) {
        App.navigateTo('teacher');
        window.TeacherModule?.setTab('profile');
      } else {
        App.navigateTo('profile');
      }
    });
    document.getElementById('app-status-pill')?.addEventListener('click', () => {
      if (this.user?.isGuest) App.navigateTo('profile');
    });
    this.setAuthRole(this.authRole);
    this.setAuthMode('login');
  },

  setAuthRole(role) {
    this.authRole = role === 'teacher' ? 'teacher' : 'student';
    window.App?.syncRolePath(this.authRole);
    const isTeacher = this.authRole === 'teacher';
    const studentBtn = document.getElementById('portal-role-student');
    const teacherBtn = document.getElementById('portal-role-teacher');
    const activeCls = 'px-3 py-1.5 rounded-lg bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-sm transition';
    const idleCls = 'px-3 py-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition';
    if (studentBtn) studentBtn.className = isTeacher ? idleCls : activeCls;
    if (teacherBtn) teacherBtn.className = isTeacher ? activeCls : idleCls;
    document.getElementById('portal-guest-section')?.classList.toggle('hidden', isTeacher || this.authMode === 'reset');
    this.updateAuthCopy(true);
  },

  setAuthMode(mode) {
    this.authMode = mode;
    this.updateAuthCopy(true);
  },

  updateAuthCopy(clearError = false) {
    const isReset = this.authMode === 'reset';
    const register = this.authMode === 'register';
    const isTeacher = this.authRole === 'teacher';

    this.authForm?.classList.toggle('hidden', isReset);
    document.getElementById('portal-reset-form')?.classList.toggle('hidden', !isReset);
    document.getElementById('portal-auth-switch-wrap')?.classList.toggle('hidden', isReset);
    document.getElementById('portal-guest-section')?.classList.toggle('hidden', isTeacher || isReset);
    document.getElementById('portal-forgot-btn')?.classList.toggle('hidden', register || isReset);

    if (isReset) {
      document.getElementById('portal-auth-heading').textContent = 'Reset your password';
      document.getElementById('portal-auth-subtitle').textContent = 'Enter your email, a reset or teacher access code, and your new password.';
      const loginEmail = document.getElementById('portal-auth-email')?.value?.trim();
      const resetEmail = document.getElementById('portal-reset-email');
      if (resetEmail && loginEmail && !resetEmail.value) resetEmail.value = loginEmail;
      if (clearError) {
        const resetErr = document.getElementById('portal-reset-error');
        if (resetErr) resetErr.textContent = '';
      }
      return;
    }

    document.getElementById('portal-name-field')?.classList.toggle('hidden', !register);
    document.getElementById('portal-teacher-code-field')?.classList.toggle('hidden', !(register && isTeacher));
    const heading = isTeacher
      ? (register ? 'Create your teacher account' : 'Teacher Portal sign in')
      : (register ? 'Create your student account' : 'Welcome back');
    const subtitle = isTeacher
      ? (register ? 'Register with your staff access code to monitor student searches and class analytics.' : 'Sign in to view student searches, quiz mastery, and class analytics.')
      : (register ? 'Save your learning history and progress in your own private portal.' : 'Sign in to continue to your learning workspace.');
    document.getElementById('portal-auth-heading').textContent = heading;
    document.getElementById('portal-auth-subtitle').textContent = subtitle;
    this.authSubmit.textContent = register ? (isTeacher ? 'Create teacher account' : 'Create account') : 'Sign in';
    document.getElementById('portal-auth-password').autocomplete = register ? 'new-password' : 'current-password';
    document.getElementById('portal-auth-switch-label').textContent = register ? 'Already have an account?' : 'New to StudyBuddy?';
    document.getElementById('portal-auth-switch').textContent = register ? 'Sign in' : (isTeacher ? 'Create teacher account' : 'Create an account');
    document.getElementById('portal-name-input').required = register;
    const codeInput = document.getElementById('portal-teacher-code-input');
    if (codeInput) codeInput.required = register && isTeacher;
    if (clearError) {
      this.authError.className = 'min-h-5 text-xs text-rose-600';
      this.authError.textContent = '';
    }
  },

  showAuthGate() {
    document.getElementById('portal-auth-gate')?.classList.remove('hidden');
    document.getElementById('portal-auth-email')?.focus();
  },

  async submitAuth(event) {
    event.preventDefault();
    this.authSubmit.disabled = true;
    this.authSubmit.textContent = 'Please wait…';
    this.authError.textContent = '';
    const register = this.authMode === 'register';
    const body = {
      email: document.getElementById('portal-auth-email').value,
      password: document.getElementById('portal-auth-password').value
    };
    if (register) {
      body.name = document.getElementById('portal-name-input').value;
      body.role = this.authRole;
      if (this.authRole === 'teacher') {
        body.teacherCode = document.getElementById('portal-teacher-code-input')?.value || '';
      }
    }
    try {
      const response = await fetch(`/api/auth/${register ? 'register' : 'login'}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not sign in.');
      this.setUser(data.user);
      document.getElementById('portal-auth-gate').classList.add('hidden');
      if (window.App?.authenticatedStarted) {
        await this.refreshAccountViews();
        if (data.user.role === 'teacher') App.navigateTo('teacher');
        else App.handleRouteFromHash();
      } else if (window.App) {
        await App.startAuthenticated();
      }
    } catch (error) {
      this.authError.className = 'min-h-5 text-xs text-rose-600';
      this.authError.textContent = error.message;
    } finally {
      this.authSubmit.disabled = false;
      this.updateAuthCopy(false);
    }
  },

  async submitResetPassword(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const email = document.getElementById('portal-reset-email').value.trim();
    const code = document.getElementById('portal-reset-code').value.trim();
    const newPassword = document.getElementById('portal-reset-password').value;
    const confirmPassword = document.getElementById('portal-reset-confirm').value;
    const errorEl = document.getElementById('portal-reset-error');
    const submitBtn = document.getElementById('portal-reset-submit');
    errorEl.textContent = '';

    if (newPassword !== confirmPassword) {
      errorEl.textContent = 'New passwords do not match.';
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Resetting password…';
    try {
      const response = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, code, newPassword })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not reset password.');
      form?.reset();
      const loginEmail = document.getElementById('portal-auth-email');
      if (loginEmail) loginEmail.value = email;
      this.setAuthMode('login');
      this.authError.className = 'min-h-5 text-xs text-emerald-600 font-semibold';
      this.authError.textContent = data.message || 'Password updated! Sign in with your new password.';
    } catch (error) {
      errorEl.textContent = error.message;
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Reset password';
    }
  },

  async enterGuest() {
    const button = document.getElementById('portal-guest-btn');
    button.disabled = true;
    button.textContent = 'Starting guest session…';
    this.authError.textContent = '';
    try {
      const response = await fetch('/api/guest/session', { method: 'POST' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not start guest access.');
      localStorage.setItem(this.GUEST_MODE_KEY, 'true');
      this.activeRecordIds = {};
      this.setUser({ id: 'guest', name: 'Guest', isGuest: true });
      this.updateGuestQuota(data.remaining);
      document.getElementById('portal-auth-gate').classList.add('hidden');
      if (window.App) await App.startAuthenticated();
    } catch (error) {
      this.authError.textContent = error.message;
    } finally {
      button.disabled = false;
      button.textContent = 'Continue as guest';
    }
  },

  setUser(user) {
    if (this.user && (this.user.id !== user.id || Boolean(this.user.isGuest) !== Boolean(user.isGuest))) {
      this.activeRecordIds = {};
    }
    this.user = user;
    if (!user.isGuest) localStorage.removeItem(this.GUEST_MODE_KEY);
    // Old progress was stored globally in this browser and must not be shown to another student.
    localStorage.removeItem('studybuddy_user_progress');
    const name = document.getElementById('portal-user-name');
    const initials = document.getElementById('portal-user-initials');
    const headerName = document.getElementById('header-profile-name');
    const headerInitials = document.getElementById('header-profile-initials');
    if (name) name.textContent = user.name;
    const userInitials = user.name.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
    if (initials) initials.textContent = userInitials;
    if (headerName) headerName.textContent = user.name;
    if (headerInitials) headerInitials.textContent = userInitials;
    const subtitle = document.querySelector('#portal-user-name + p');
    if (subtitle) subtitle.textContent = user.isGuest ? 'Guest · saved in this browser' : (user.role === 'teacher' ? 'Teacher portal' : 'Student portal');
    if (user.role !== 'teacher') this.teacherAsStudent = false;
    this.syncSidebarMode();
    const logoutButton = document.getElementById('portal-logout-btn');
    if (logoutButton) logoutButton.textContent = user.isGuest ? 'Exit guest' : 'Sign out';
    const headerLogoutLabel = document.getElementById('header-logout-label');
    if (headerLogoutLabel) headerLogoutLabel.textContent = user.isGuest ? 'Exit guest' : 'Sign out';
    const statusPill = document.getElementById('app-status-pill');
    if (statusPill && !user.isGuest) {
      const label = document.getElementById('app-status-label');
      if (label) label.textContent = 'AI Ready';
      statusPill.classList.remove('bg-amber-50', 'dark:bg-amber-950/60', 'border-amber-200', 'dark:border-amber-900/40', 'text-amber-700', 'dark:text-amber-400');
      statusPill.classList.add('bg-emerald-50', 'dark:bg-emerald-950/60', 'border-emerald-200', 'dark:border-emerald-900/40', 'text-emerald-700', 'dark:text-emerald-400');
    }
    document.querySelectorAll('.portal-history-note').forEach(note => {
      note.textContent = user.isGuest ? 'Saved only in this browser' : 'Private to your account';
    });
  },

  syncSidebarMode() {
    const isTeacher = this.user?.role === 'teacher';
    const showTeacherSidebar = isTeacher && !this.teacherAsStudent;
    document.getElementById('sidebar-teacher-nav')?.classList.toggle('hidden', !showTeacherSidebar);
    document.getElementById('sidebar-student-nav')?.classList.toggle('hidden', showTeacherSidebar);
    document.getElementById('student-back-to-teacher-btn')?.classList.toggle('hidden', !(isTeacher && this.teacherAsStudent));
    document.getElementById('header-profile-btn')?.classList.remove('hidden');
    const subtitle = document.querySelector('#portal-user-name + p');
    if (subtitle && this.user && !this.user.isGuest) {
      subtitle.textContent = showTeacherSidebar ? 'Teacher portal' : (isTeacher ? 'Student mode (Teacher)' : 'Student portal');
    }
  },

  async logout() {
    if (this.user?.isGuest) {
      localStorage.removeItem(this.GUEST_MODE_KEY);
      try { await fetch('/api/guest/logout', { method: 'POST' }); } catch (error) { console.warn(error); }
    } else {
      try { await fetch('/api/auth/logout', { method: 'POST' }); } catch (error) { console.warn(error); }
    }
    window.location.reload();
  },

  async request(url, options = {}) {
    const response = await fetch(url, { ...options, headers: { 'Content-Type': 'application/json', ...(options.headers || {}) } });
    const data = await response.json();
    if (response.status === 401) {
      this.showAuthGate();
      throw new Error('Your session expired. Sign in again to continue.');
    }
    if (!response.ok) throw new Error(data.error || 'Could not save your study history.');
    return data;
  },

  async listRecords(feature) {
    if (this.user?.isGuest) return this.getGuestRecords().filter(record => !feature || record.feature === feature).sort((a, b) => b.updatedAt - a.updatedAt);
    const query = feature ? `?feature=${encodeURIComponent(feature)}` : '';
    const data = await this.request(`/api/portal/records${query}`);
    return data.records;
  },

  async saveRecord(feature, title, payload, id = this.activeRecordIds[feature]) {
    this.pendingSaves[feature] = (this.pendingSaves[feature] || 0) + 1;
    const previous = this.saveQueues[feature] || Promise.resolve();
    const saving = previous.catch(() => {}).then(() => this.user?.isGuest
      ? { record: this.saveGuestRecord(feature, title, payload, id || this.activeRecordIds[feature]) }
      : this.request('/api/portal/records', { method: 'POST', body: JSON.stringify({ id: id || this.activeRecordIds[feature] || undefined, feature, title: title.slice(0, 120), payload }) }));
    this.saveQueues[feature] = saving;
    try {
      const data = await saving;
      this.activeRecordIds[feature] = data.record.id;
      await this.renderHistory(feature);
      if (window.ProgressManager) await ProgressManager.refresh();
      return data.record;
    } catch (error) {
      this.showNotice(`Your result is ready, but its history could not be saved: ${error.message}`);
      return null;
    } finally {
      this.pendingSaves[feature] = Math.max(0, this.pendingSaves[feature] - 1);
    }
  },

  getGuestRecords() {
    try {
      const records = JSON.parse(localStorage.getItem(this.GUEST_RECORDS_KEY) || '[]');
      return Array.isArray(records) ? records : [];
    } catch { return []; }
  },

  saveGuestRecord(feature, title, payload, id) {
    const records = this.getGuestRecords();
    const existing = id && records.find(record => record.id === id && record.feature === feature);
    const record = existing || { id: crypto.randomUUID(), feature, createdAt: Date.now() };
    record.title = title.slice(0, 120);
    record.payload = payload;
    record.updatedAt = Date.now();
    if (!existing) records.push(record);
    const serialized = JSON.stringify(records);
    if (serialized.length > 4_000_000) throw new Error('Guest history is full. Clear some saved sessions or create an account to continue saving.');
    localStorage.setItem(this.GUEST_RECORDS_KEY, serialized);
    return record;
  },

  async clearRecords() {
    if (this.user?.isGuest) {
      localStorage.removeItem(this.GUEST_RECORDS_KEY);
      return;
    }
    await this.request('/api/portal/records', { method: 'DELETE' });
  },

  updateGuestQuota(remaining) {
    if (typeof remaining !== 'number') return;
    this.guestRemaining = remaining;
    const statusPill = document.getElementById('app-status-pill');
    const label = document.getElementById('app-status-label');
    if (!statusPill || !label || !this.user?.isGuest) return;
    label.textContent = remaining > 0 ? `Guest · ${remaining} AI uses left` : 'Guest limit reached · create account';
    statusPill.classList.remove('bg-emerald-50', 'dark:bg-emerald-950/60', 'border-emerald-200', 'dark:border-emerald-900/40', 'text-emerald-700', 'dark:text-emerald-400');
    statusPill.classList.add('bg-amber-50', 'dark:bg-amber-950/60', 'border-amber-200', 'dark:border-amber-900/40', 'text-amber-700', 'dark:text-amber-400');
    statusPill.title = remaining === 0 ? 'Create a student account to keep using AI features.' : 'Guest access is limited to five AI requests in this session.';
  },

  async refreshAccountViews() {
    Object.keys(this.featureNames).forEach(feature => this.renderHistory(feature));
    if (window.ProgressManager) await ProgressManager.refresh();
    await this.renderProfile();
  },

  async renderProfile() {
    if (!this.user) return;
    const user = this.user;
    const guest = Boolean(user.isGuest);
    const name = document.getElementById('profile-display-name');
    const email = document.getElementById('profile-email');
    const accountType = document.getElementById('profile-account-type');
    const createdAt = document.getElementById('profile-created-at');
    const initials = document.getElementById('profile-initials');
    const nameInput = document.getElementById('profile-name-input');
    if (name) name.textContent = user.name;
    if (email) email.textContent = guest ? 'Not linked to an account' : user.email;
    if (accountType) accountType.textContent = guest ? 'Guest session' : (user.role === 'teacher' ? 'Teacher account' : 'Student account');
    if (createdAt) createdAt.textContent = guest ? 'Temporary browser session' : (user.createdAt ? new Date(user.createdAt).toLocaleDateString() : '—');
    if (initials) initials.textContent = user.name.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
    if (nameInput && document.activeElement !== nameInput) nameInput.value = user.name;
    document.getElementById('profile-name-field')?.classList.toggle('hidden', guest);
    document.getElementById('profile-upgrade-card')?.classList.toggle('hidden', !guest);
    document.getElementById('profile-account-card')?.classList.toggle('hidden', guest);
    document.getElementById('profile-security-card')?.classList.toggle('hidden', guest);
    const counts = Object.fromEntries(Object.keys(this.featureNames).map(feature => [feature, 0]));
    try {
      const records = await this.listRecords();
      records.forEach(record => { if (Object.hasOwn(counts, record.feature)) counts[record.feature] += 1; });
    } catch (error) { console.warn('Could not load profile history totals:', error); }
    Object.entries(counts).forEach(([feature, count]) => {
      const element = document.getElementById(`profile-count-${feature}`);
      if (element) element.textContent = count;
    });
  },

  async updateProfile(event) {
    event.preventDefault();
    const button = document.getElementById('profile-save-btn');
    const message = document.getElementById('profile-save-message');
    button.disabled = true;
    message.textContent = '';
    try {
      const data = await this.request('/api/profile', {
        method: 'PATCH', body: JSON.stringify({ name: document.getElementById('profile-name-input').value })
      });
      this.setUser(data.user);
      message.textContent = 'Profile updated.';
      await this.renderProfile();
    } catch (error) { message.textContent = error.message; }
    finally { button.disabled = false; }
  },

  async changePassword(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const currentPassword = document.getElementById('profile-current-password').value;
    const newPassword = document.getElementById('profile-new-password').value;
    const confirmation = document.getElementById('profile-confirm-password').value;
    const button = document.getElementById('profile-password-save-btn');
    const message = document.getElementById('profile-password-message');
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
      const data = await this.request('/api/profile/change-password', {
        method: 'POST', body: JSON.stringify({ currentPassword, newPassword })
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

  beginAccountSignup() {
    this.setAuthRole('student');
    this.setAuthMode('register');
    this.showAuthGate();
  },

  showNotice(message) {
    let notice = document.getElementById('portal-save-notice');
    if (!notice) {
      notice = document.createElement('div');
      notice.id = 'portal-save-notice';
      notice.className = 'portal-save-notice';
      notice.setAttribute('role', 'status');
      document.body.appendChild(notice);
    }
    notice.textContent = message;
    notice.classList.add('is-visible');
    clearTimeout(this.noticeTimer);
    this.noticeTimer = setTimeout(() => notice.classList.remove('is-visible'), 5000);
  },

  async renderHistory(feature) {
    const panel = document.querySelector(`#view-${feature} .portal-history-list`);
    if (!panel || !this.user) return;
    try {
      const records = await this.listRecords(feature);
      panel.replaceChildren();
      if (!records.length) {
        panel.innerHTML = '<p class="portal-history-empty">Your saved sessions will appear here.</p>';
        return;
      }
      records.forEach(record => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `portal-history-item${this.activeRecordIds[feature] === record.id ? ' is-active' : ''}`;
        button.textContent = record.title;
        button.title = `${record.title} · ${new Date(record.updatedAt).toLocaleString()}`;
        button.addEventListener('click', () => this.openRecord(feature, record));
        panel.appendChild(button);
      });
    } catch (error) {
      panel.innerHTML = `<p class="portal-history-empty">${this.escapeHTML(error.message)}</p>`;
    }
  },

  async openFeature(feature) { await this.renderHistory(feature); },

  async openRecord(feature, record) {
    this.activeRecordIds[feature] = record.id;
    const moduleName = { assistant: 'AssistantModule', math: 'MathModule', language: 'LanguageModule', quiz: 'QuizModule', evaluator: 'EvaluatorModule' }[feature];
    window[moduleName]?.restoreRecord?.(record.payload);
    await this.renderHistory(feature);
  },

  newRecord(feature) {
    const moduleName = { assistant: 'AssistantModule', math: 'MathModule', language: 'LanguageModule', quiz: 'QuizModule', evaluator: 'EvaluatorModule' }[feature];
    const module = window[moduleName];
    if (this.pendingSaves[feature] || module?.isThinking || module?.isSolving || module?.isProcessing || module?.isGenerating || module?.isEvaluating) return;
    this.activeRecordIds[feature] = null;
    if (feature === 'assistant') module?.clearChat();
    else if (feature === 'quiz') module?.resetToConfig();
    else module?.handleClear?.();
    this.renderHistory(feature);
  },

  escapeHTML(value) {
    const element = document.createElement('div');
    element.textContent = value;
    return element.innerHTML;
  }
};
window.Portal = Portal;
