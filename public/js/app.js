/**
 * StudyBuddy Main Application Controller
 */

const App = {
  activeView: 'dashboard',
  authenticatedStarted: false,

  async init() {
    const authenticated = await Portal.init();
    if (!authenticated) return;

    await this.startAuthenticated();
  },

  async startAuthenticated() {
    if (this.authenticatedStarted) return;
    this.authenticatedStarted = true;
    console.log('🚀 Initializing StudyBuddy...');

    // 1. Initialize Theme
    this.initTheme();

    // 2. Initialize Navigation
    this.initNavigation();

    // 3. Initialize Sidebar
    this.initMobileSidebar();

    // 4. Initialize Feature Modules
    if (window.ProgressManager) await ProgressManager.init();
    AssistantModule.init();
    MathModule.init();
    LanguageModule.init();
    QuizModule.init();
    if (window.EvaluatorModule) EvaluatorModule.init();
    if (window.TeacherModule) TeacherModule.init();

    // 5. Initialize Lucide Icons
    this.renderIcons();

    // 6. Check Server & OpenAI Config Status
    await this.checkSystemStatus();

    // 7. Route based on initial URL hash
    this.handleRouteFromHash();
    window.addEventListener('hashchange', () => this.handleRouteFromHash());
  },

  initTheme() {
    const savedTheme = localStorage.getItem('studybuddy_theme') || 'light';

    if (savedTheme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }

    const themeToggleBtn = document.getElementById('theme-toggle-btn');

    if (themeToggleBtn) {
      themeToggleBtn.addEventListener('click', () => {
        const isDark = document.documentElement.classList.toggle('dark');
        localStorage.setItem('studybuddy_theme', isDark ? 'dark' : 'light');
        this.renderIcons();
      });
    }
  },

  initNavigation() {
    const navLinks = document.querySelectorAll('[data-view-target]');

    navLinks.forEach(link => {
      link.addEventListener('click', event => {
        event.preventDefault();
        const targetView = link.getAttribute('data-view-target');
        this.navigateTo(targetView);
      });
    });
  },

  initMobileSidebar() {
    const mobileMenuBtn = document.getElementById('mobile-menu-btn');
    const sidebar = document.getElementById('app-sidebar');
    const overlay = document.getElementById('sidebar-overlay');
    const closeSidebarBtn = document.getElementById('close-sidebar-btn');

    if (!mobileMenuBtn || !sidebar) return;

    const openSidebar = () => {
      sidebar.classList.remove('-translate-x-full');
      overlay?.classList.remove('hidden');
    };

    const closeSidebar = () => {
      sidebar.classList.add('-translate-x-full');
      overlay?.classList.add('hidden');
    };

    mobileMenuBtn.addEventListener('click', openSidebar);
    overlay?.addEventListener('click', closeSidebar);
    closeSidebarBtn?.addEventListener('click', closeSidebar);

    const sidebarLinks = sidebar.querySelectorAll('[data-view-target]');

    sidebarLinks.forEach(link => {
      link.addEventListener('click', () => {
        if (window.innerWidth < 1024) {
          closeSidebar();
        }
      });
    });
  },

  syncRolePath(role = window.Portal?.user?.role || window.Portal?.authRole) {
    const canonicalPath = role === 'teacher' ? '/teacher' : '/app';
    if (window.location.pathname === canonicalPath) return;

    const nextUrl = `${canonicalPath}${window.location.search}${window.location.hash}`;
    window.history.replaceState(window.history.state, '', nextUrl);
  },

  navigateTo(viewName) {
    const validViews = [
      'dashboard',
      'assistant',
      'math',
      'language',
      'quiz',
      'evaluator',
      'progress',
      'profile',
      'teacher'
    ];

    if (!validViews.includes(viewName)) {
      viewName = 'dashboard';
    }

    if (viewName === 'teacher' && window.Portal?.user?.role !== 'teacher') {
      viewName = 'dashboard';
    }

    if (window.Portal?.user?.role === 'teacher') {
      window.Portal.teacherAsStudent = viewName !== 'teacher';
      window.Portal.syncSidebarMode();
    }

    this.syncRolePath();
    this.activeView = viewName;
    window.location.hash = viewName;

    if (viewName === 'progress' && window.ProgressManager) {
      window.ProgressManager.refresh();
    }

    if (viewName === 'profile' && window.Portal) {
      window.Portal.renderProfile();
    }

    if (viewName === 'teacher' && window.TeacherModule) {
      window.TeacherModule.setTab(window.TeacherModule.activeTab || 'overview');
      window.TeacherModule.refresh();
    }

    if (
      window.Portal &&
      window.Portal.user &&
      ['assistant', 'math', 'language', 'quiz', 'evaluator'].includes(viewName)
    ) {
      window.Portal.openFeature(viewName);
    }

    const panels = document.querySelectorAll('.view-panel');

    panels.forEach(panel => {
      panel.classList.remove('active');
      panel.style.display = 'none';
    });

    const targetPanel = document.getElementById(`view-${viewName}`);

    if (targetPanel) {
      targetPanel.style.display = 'block';
      targetPanel.classList.remove('active');
      void targetPanel.offsetWidth;
      targetPanel.classList.add('active');
    }

    const navItems = document.querySelectorAll('[data-view-target]');

    navItems.forEach(item => {
      const target = item.getAttribute('data-view-target');

      if (target === viewName) {
        item.classList.add(
          'bg-slate-100',
          'dark:bg-slate-800',
          'text-indigo-600',
          'dark:text-indigo-400',
          'font-semibold'
        );

        item.classList.remove('text-slate-600', 'dark:text-slate-400');
      } else {
        item.classList.remove(
          'bg-slate-100',
          'dark:bg-slate-800',
          'text-indigo-600',
          'dark:text-indigo-400',
          'font-semibold'
        );

        item.classList.add('text-slate-600', 'dark:text-slate-400');
      }
    });

    const breadcrumbCurrent = document.getElementById('breadcrumb-current');

    if (breadcrumbCurrent) {
      const names = {
        dashboard: 'Dashboard',
        assistant: 'AI Study Assistant',
        math: 'Math Solver',
        language: 'Urdu & Sindhi',
        quiz: 'MCQs & Quizzes',
        evaluator: 'Answer Evaluator',
        progress: 'My Progress',
        profile: 'Student Profile',
        teacher: 'Teacher Portal'
      };

      if (viewName === 'teacher' && window.TeacherModule) {
        const teacherTabNames = {
          overview: 'Teacher Portal · Overview & Analytics',
          topics: 'Teacher Portal · Most Searched Topics',
          students: 'Teacher Portal · Registered Students',
          searches: 'Teacher Portal · Student Searches',
          profile: 'Teacher Portal · Teacher Profile'
        };
        breadcrumbCurrent.textContent = teacherTabNames[window.TeacherModule.activeTab] || 'Teacher Portal';
      } else {
        breadcrumbCurrent.textContent = names[viewName] || 'Dashboard';
      }
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
    this.renderIcons();
  },

  handleRouteFromHash() {
    const hash = window.location.hash.replace('#', '');
    const isTeacher = window.Portal?.user?.role === 'teacher';

    if (
      hash &&
      ['dashboard', 'assistant', 'math', 'language', 'quiz', 'evaluator', 'progress', 'profile', 'teacher'].includes(hash)
    ) {
      this.navigateTo(hash);
    } else if (isTeacher && (!hash || window.location.pathname === '/teacher')) {
      this.navigateTo('teacher');
    } else {
      this.navigateTo('dashboard');
    }
  },

  async checkSystemStatus() {
    const status = await API.checkStatus();
    const alertBanner = document.getElementById('api-key-alert');

    if (!status.configured && alertBanner) {
      alertBanner.classList.remove('hidden');
    } else if (alertBanner) {
      alertBanner.classList.add('hidden');
    }
  },

  renderIcons(attempt = 0) {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
      return;
    }

    // Loads a reliable fallback on a first visit if the original CDN is slow.
    if (attempt === 0 && !document.getElementById('lucide-fallback')) {
      const iconScript = document.createElement('script');
      iconScript.id = 'lucide-fallback';
      iconScript.src =
        'https://cdn.jsdelivr.net/npm/lucide@0.468.0/dist/umd/lucide.min.js';

      iconScript.onload = () => this.renderIcons();
      document.head.appendChild(iconScript);
    }

    // Retry briefly while the icon library downloads.
    if (attempt < 60) {
      window.setTimeout(() => this.renderIcons(attempt + 1), 100);
    }
  }
};

// Portal modules call this controller through window.App after sign-in or guest entry.
window.App = App;

document.addEventListener('DOMContentLoaded', () => {
  App.init();
});
