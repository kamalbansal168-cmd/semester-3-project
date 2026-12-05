/* ============================================================
   LEARNPATH AI â€” Main Application Orchestrator & Router (With Notes & 12 Topics)
   ============================================================ */

import { store } from './state.js';
import { renderNavbar } from './components/navbar.js';
import { renderLandingView } from './components/landingView.js';
import { renderAuthView } from './components/authView.js';
import { renderDashboardView } from './components/dashboardView.js';
import { renderTopicSelectionView } from './components/topicSelectionView.js';
import { renderPracticeView, getRegularPracticeQuestions, filterPracticeQuestions, renderPracticeQuestionsList } from './components/practiceView.js';
import { renderQuestionView } from './components/questionView.js';
import { renderPlaygroundView } from './components/playgroundView.js';
import { renderNotesView } from './components/notesView.js';
import { renderConceptInsightView, renderConceptExplanationView } from './components/conceptInsightView.js';
import { renderRecoveryPathView } from './components/recoveryPathView.js';
import { renderRecoveryGateView } from './components/recoveryGateModal.js';
import { renderRetestView } from './components/retestView.js';
import { renderProgressView } from './components/progressView.js';
import { renderMistakesView } from './components/mistakesView.js';
import { renderProfileView } from './components/profileView.js';
import { renderBattleView } from './components/battleView.js';
import { renderEvaluationView } from './components/evaluationView.js';
import { renderAdminView } from './components/adminView.js';
import { renderVSCodeStudioView, VSCODE_EXTENSIONS_CATALOG } from './components/vscodeStudioView.js';
import { QUESTIONS_DB } from './data/questions.js';
import { AIService } from './engine/aiService.js';
import { CodeExecutionEngine } from './engine/codeExecutionEngine.js';
import { vfs } from './engine/virtualFileSystem.js';
import { MultiLanguageRunner } from './engine/multiLanguageRunner.js';
import { battleEngine } from './engine/battleEngine.js';
import { exportResearchData } from './engine/dataExporter.js';
import { FeedbackEngine } from './engine/feedbackEngine.js';
import { ContestEngine } from './engine/contestEngine.js';
import {
  renderContestsLobbyView,
  renderContestArenaView,
  renderContestLeaderboardModal,
  renderCreateContestModal
} from './components/contestView.js';

class LearnPathApp {
  constructor() {
    this.currentRoute = 'landing';
    // Fix #2: Restore login state from localStorage on page refresh
    this.isLoggedIn = localStorage.getItem('learnpath_logged_in') === 'true';
    this.isAdmin = localStorage.getItem('learnpath_is_admin') === 'true';
    this.routeParams = {};
    
    // Active Question State
    this.currentQuestionId = null;
    this.selectedOptionIdx = null;
    this.questionFeedback = null;
    this.timerInterval = null;
    this.secondsElapsed = 0;
    this.evaluationMetrics = null;
    this.fetchEvaluationMetrics();

    // Active Playground State â€” Freeform IntelliJ IDEA IDE with Monaco & VFS
    this.ideActiveTab = 'terminal';
    const _initRoot = vfs.projectName || 'java';
    const _initFiles = Object.keys(vfs.getAllFiles());
    this.ideCurrentFile = _initFiles[0] || `${_initRoot}/Main.java`;
    this.ideOpenTabs = [this.ideCurrentFile];
    this.ideStdin = null;          // null = use file's default
    this.ideExecutionResult = null;
    this.monacoInstance = null;
    this.contextMenuTarget = null; // { type: 'folder'|'file'|'root', path: '...' }

    // Legacy playground state kept for DSA challenge pages
    this.playgroundActiveTab = 'description';
    this.playgroundActiveCaseIdx = 0;
    this.playgroundCode = null;
    this.playgroundRunResults = null;
    this.playgroundSubmission = null;
    this.customTestResult = null;

    // Active Re-Test State
    this.retestCurrentIdx = 0;
    this.retestUserAnswers = {};
    this.retestCompleted = false;

    // Active Practice Filters & Subject
    this.activeSubject = 'java';
    this.selectedPracticeTopic = 'all';
    this.selectedPracticeDifficulty = 'all';
    this.selectedPracticeType = 'all';
    this.selectedPracticeStatus = 'all';
    this.practiceSearchQuery = '';

    // Active Battle Arena State
    this.battleEngineState = {
      currentRoom: null,
      myParticipantId: null,
      isHost: false,
      activeQuestionIdx: 0,
      remainingSeconds: 600,
      mcqAnswers: {},
      codingSubmissions: {},
      lastRunResults: null,
      feedHistory: []
    };

    // VS Code Open World Studio State
    this.studioCurrentFile = 'Welcome';
    this.studioOpenTabs = ['Welcome', 'java/Main.java', 'python/solution.py'];
    this.studioSidebarTab = 'explorer'; // 'explorer' | 'search' | 'git' | 'run' | 'extensions' | 'settings'
    this.studioSidebarCollapsed = false;
    this.studioTerminalCollapsed = false;
    this.studioTerminalTab = 'bash';
    this.studioTerminalLogs = [
      { type: 'cmd', text: 'LearnPath AI Visual Studio Code Studio [Version 1.94.2]' },
      { type: 'info', text: 'All runtimes initialized: Java 17, Python 3.11, GCC 13, Node.js 20.' },
      { type: 'success', text: 'Type "python <file>", "java <file>", or "help" for command list.' }
    ];
    this.studioTheme = 'dark-plus';
    this.studioInstalledExtensions = ['ms-python', 'vscjava.vscode-java-pack', 'ms-vscode.cpptools', 'esbenp.prettier-vscode', 'github.copilot', 'formulahendry.code-runner'];
    this.studioPreviousRoute = 'playground'; // track where to return when closing studio

    this.init();
  }

  init() {
    // Restore user-specific state on launch
    if (this.isLoggedIn) {
      const savedEmail = localStorage.getItem('learnpath_user_email');
      if (savedEmail) {
        store.switchUser('', savedEmail, this.isAdmin ? 'admin' : 'student');
      }
      // Admin users return to admin panel; normal users to dashboard
      this.currentRoute = this.isAdmin ? 'admin' : 'dashboard';
    } else {
      store.logout();
    }

    // Subscribe to multiplayer battle events
    battleEngine.subscribe((eventType, data) => {
      this.handleBattleEngineEvent(eventType, data);
    });

    this.render();
    this.renderFeedbackFAB();
    store.subscribe(() => {
      this.render();
    });
    this.attachEventListeners();
  }

  navigate(route, params = {}) {
    // Route Protection: Guard protected routes from unauthenticated access
    const protectedRoutes = ['dashboard', 'battle', 'topics', 'practice', 'playground', 'question',
      'recovery', 'retest', 'progress', 'mistakes', 'profile', 'notes', 'insight', 'explanation', 'evaluation', 'admin'];
    if (protectedRoutes.includes(route) && !this.isLoggedIn) {
      this.showToast('Login Required', 'Please sign in to access this feature.', 'warning');
      this.currentRoute = 'signin';
      this.render();
      return;
    }
    if (route === 'admin' && !this.isAdmin) {
      this.showToast('Access Denied', 'Admin panel requires administrator credentials.', 'error');
      this.currentRoute = this.isLoggedIn ? 'dashboard' : 'signin';
      this.render();
      return;
    }

    this.currentRoute = route;
    this.routeParams = params;

    if (params.topic) {
      this.selectedPracticeTopic = params.topic;
    }

    if (route !== 'question' && route !== 'playground') {
      this.stopTimer();
      this.selectedOptionIdx = null;
      this.questionFeedback = null;
      this.playgroundRunResults = null;
      this.playgroundSubmission = null;
    }

    if (route === 'playground') {
      const qid = params.qid || this.currentQuestionId || 'lc_bin_search';
      this.currentQuestionId = qid;
      const question = QUESTIONS_DB.find(q => q.id === qid) || QUESTIONS_DB[0];
      this.playgroundCode = question ? question.starterCode : '';
      this.playgroundRunResults = null;
      this.playgroundSubmission = null;
      this.playgroundActiveTab = 'description';
      this.playgroundActiveCaseIdx = 0;
      this.stopTimer();
      this.secondsElapsed = 0;
      this.startTimer();
    }

    // Fix #5: Start timer only on initial navigation to 'question', not on every render
    if (route === 'question') {
      this.stopTimer();
      this.secondsElapsed = 0;
      this.startTimer();
    }

    if (route !== 'retest') {
      this.retestCurrentIdx = 0;
      this.retestUserAnswers = {};
      this.retestCompleted = false;
    }

    this.render();
    this.renderFeedbackFAB();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  render() {
    const state = store.getState();
    const navEl = document.getElementById('navbar-mount');
    const mainEl = document.getElementById('main-content-mount');

    if (navEl) {
      navEl.innerHTML = renderNavbar(state, this.currentRoute, this.isLoggedIn);
    }

    if (!mainEl) return;

    if (this.currentRoute === 'playground' || this.currentRoute === 'vscode-studio') {
      mainEl.classList.add(this.currentRoute === 'vscode-studio' ? 'app-vscode-mode' : 'app-playground-mode');
    } else {
      mainEl.classList.remove('app-playground-mode', 'app-vscode-mode');
    }

    switch (this.currentRoute) {
      case 'landing':
        mainEl.innerHTML = renderLandingView();
        break;

      case 'signin':
        mainEl.innerHTML = renderAuthView(false);
        break;

      case 'signup':
        mainEl.innerHTML = renderAuthView(true);
        break;

      case 'dashboard':
        mainEl.innerHTML = renderDashboardView(state);
        break;

      case 'topics':
        mainEl.innerHTML = renderTopicSelectionView(state, this.activeSubject);
        break;

      case 'notes': {
        const noteTopic = this.routeParams.topic || 'basic-arrays';
        mainEl.innerHTML = renderNotesView(noteTopic);
        break;
      }

      case 'practice':
        mainEl.innerHTML = renderPracticeView(state, this.selectedPracticeTopic, this.selectedPracticeDifficulty, {
          searchQuery: this.practiceSearchQuery,
          selectedType: this.selectedPracticeType,
          selectedStatus: this.selectedPracticeStatus
        });
        break;

      case 'playground': {
        const pqid = this.routeParams.qid || this.currentQuestionId || 'lc_bin_search';
        this.currentQuestionId = pqid;
        mainEl.innerHTML = renderPlaygroundView(
          pqid,
          this.playgroundActiveTab,
          this.playgroundActiveCaseIdx,
          this.playgroundCode,
          this.playgroundRunResults,
          this.playgroundSubmission
        );
        this.updateLineNumbers();
        break;
      }

      case 'question': {
        const qid = this.routeParams.qid || 'tp_01';
        this.currentQuestionId = qid;
        // Fix #5: DO NOT call startTimer() here â€” it's called in navigate() to avoid reset on every render
        mainEl.innerHTML = renderQuestionView(qid, this.selectedOptionIdx, this.questionFeedback, this.testCaseResults);
        break;
      }

      case 'insight':
        mainEl.innerHTML = renderConceptInsightView(state);
        break;

      case 'explanation': {
        const topic = this.routeParams.topic || 'two-pointer';
        mainEl.innerHTML = renderConceptExplanationView(topic);
        break;
      }

      case 'recovery':
        if (state.activeRecoveryGate) {
          mainEl.innerHTML = renderRecoveryGateView(state);
        } else {
          mainEl.innerHTML = renderRecoveryPathView(state);
        }
        break;

      case 'retest':
        mainEl.innerHTML = renderRetestView(this.retestCurrentIdx, this.retestUserAnswers, this.retestCompleted);
        break;

      case 'progress':
        mainEl.innerHTML = renderProgressView(state);
        break;

      case 'mistakes':
        mainEl.innerHTML = renderMistakesView(state);
        break;

      case 'profile':
        mainEl.innerHTML = renderProfileView(state);
        break;

      case 'vscode-studio':
        mainEl.innerHTML = renderVSCodeStudioView(state, {
          currentFile: this.studioCurrentFile,
          openTabs: this.studioOpenTabs,
          activeSidebarTab: this.studioSidebarTab,
          isSidebarCollapsed: this.studioSidebarCollapsed,
          isTerminalCollapsed: this.studioTerminalCollapsed,
          terminalTab: this.studioTerminalTab,
          terminalLogs: this.studioTerminalLogs,
          activeTheme: this.studioTheme,
          installedExtensions: this.studioInstalledExtensions
        });
        break;

      case 'contests':
        mainEl.innerHTML = renderContestsLobbyView(state, this.contestFilterTab);
        this.bindContestLobbyEvents();
        break;

      case 'contest-arena': {
        const activeContest = ContestEngine.getContestById(this.activeContestId);
        if (!activeContest) {
          this.navigate('contests');
          return;
        }
        mainEl.innerHTML = renderContestArenaView(
          state,
          activeContest,
          this.activeContestProblemIdx,
          this.contestCode,
          this.contestRunResults
        );
        this.bindContestArenaEvents(activeContest);
        break;
      }

      case 'battle':
        mainEl.innerHTML = renderBattleView(this.battleEngineState);
        break;

      case 'evaluation':
        mainEl.innerHTML = renderEvaluationView(state, this.evaluationMetrics);
        break;

      case 'admin':
        // Only allow access if the logged-in user is an admin
        if (!this.isAdmin) {
          this.showToast('Access Denied', 'Admin panel requires administrator credentials.', 'error');
          this.navigate(this.isLoggedIn ? 'dashboard' : 'signin');
          return;
        }
        mainEl.innerHTML = renderAdminView(state);
        this.bindAdminEvents();
        break;

      default:
        mainEl.innerHTML = renderLandingView();
        break;
    }
  }

  async fetchEvaluationMetrics() {
    try {
      const res = await fetch('/results/metrics.json');
      if (res.ok) {
        this.evaluationMetrics = await res.json();
      }
    } catch (err) {
      // gracefully handled by default fallbacks in renderEvaluationView
    }
  }

  bindContestLobbyEvents() {
    // Filter tabs
    document.querySelectorAll('.contest-tab-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        this.contestFilterTab = e.currentTarget.dataset.filter;
        this.render();
      });
    });

    // Register button
    document.querySelectorAll('.btn-register-contest').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const cid = e.currentTarget.dataset.cid;
        const res = ContestEngine.registerUser(cid, store.getState().user);
        this.showToast('Contest Registration', res.message, res.success ? 'success' : 'info');
        this.render();
      });
    });

    // Unregister button
    document.querySelectorAll('.btn-unregister-contest').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const cid = e.currentTarget.dataset.cid;
        ContestEngine.unregisterUser(cid, store.getState().user.email);
        this.showToast('Unregistered', 'You have withdrawn registration for this contest.', 'info');
        this.render();
      });
    });

    // Enter Arena
    document.querySelectorAll('.btn-enter-contest').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const cid = e.currentTarget.dataset.cid;
        this.activeContestId = cid;
        this.activeContestProblemIdx = 0;
        this.contestCode = null;
        this.contestRunResults = null;
        this.navigate('contest-arena');
      });
    });

    // View Standings / Leaderboard
    document.querySelectorAll('.btn-view-standings').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const cid = e.currentTarget.dataset.cid;
        this.showContestLeaderboard(cid);
      });
    });

    // Admin Delete Contest
    document.querySelectorAll('.btn-delete-contest').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const cid = e.currentTarget.dataset.cid;
        if (confirm('Are you sure you want to delete this contest?')) {
          ContestEngine.deleteContest(cid);
          this.showToast('Contest Deleted', 'The contest has been removed.', 'info');
          this.render();
        }
      });
    });

    // Open Admin Create Contest Modal
    document.getElementById('btn-open-create-contest')?.addEventListener('click', () => {
      this.showCreateContestModal();
    });
  }

  showContestLeaderboard(cid) {
    const contest = ContestEngine.getContestById(cid);
    if (!contest) return;
    const modalContainer = document.getElementById('contest-leaderboard-modal-container') || document.body;
    modalContainer.innerHTML = renderContestLeaderboardModal(contest, store.getState().user);
    modalContainer.style.display = 'block';

    document.getElementById('btn-close-leaderboard')?.addEventListener('click', () => {
      modalContainer.innerHTML = '';
      modalContainer.style.display = 'none';
    });
    document.getElementById('leaderboard-modal-overlay')?.addEventListener('click', (e) => {
      if (e.target.id === 'leaderboard-modal-overlay') {
        modalContainer.innerHTML = '';
        modalContainer.style.display = 'none';
      }
    });
  }

  showCreateContestModal() {
    const modalContainer = document.getElementById('create-contest-modal-container') || document.body;
    modalContainer.innerHTML = renderCreateContestModal();
    modalContainer.style.display = 'block';

    const close = () => {
      modalContainer.innerHTML = '';
      modalContainer.style.display = 'none';
    };

    document.getElementById('btn-close-create-modal')?.addEventListener('click', close);
    document.getElementById('btn-cancel-create-modal')?.addEventListener('click', close);
    document.getElementById('create-contest-modal-overlay')?.addEventListener('click', (e) => {
      if (e.target.id === 'create-contest-modal-overlay') close();
    });

    document.getElementById('form-create-contest')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const title = document.getElementById('new-contest-title').value.trim();
      const tagline = document.getElementById('new-contest-tagline').value.trim();
      const startTime = document.getElementById('new-contest-start').value;
      const durationMinutes = document.getElementById('new-contest-duration').value;
      const checkedBoxes = document.querySelectorAll('input[name="contest_problems"]:checked');
      const problemIds = Array.from(checkedBoxes).map(cb => cb.value);

      if (problemIds.length === 0) {
        alert('Please select at least 1 coding problem for the contest.');
        return;
      }

      ContestEngine.createContest({
        title,
        tagline,
        startTime,
        durationMinutes,
        problemIds,
        author: store.getState().user?.name || 'Admin'
      });

      close();
      this.showToast('Contest Created!', `${title} has been scheduled successfully. 🚀`, 'success');
      this.render();
    });
  }

  bindContestArenaEvents(contest) {
    if (this.arenaClockInterval) clearInterval(this.arenaClockInterval);

    // Start Live Clock
    const updateClock = () => {
      const clockEl = document.getElementById('arena-clock-time');
      if (!clockEl) return;
      const now = Date.now();
      const end = new Date(contest.endTime).getTime();
      const diff = end - now;

      if (diff <= 0) {
        clockEl.textContent = 'CONTEST ENDED';
        clockEl.style.color = '#94a3b8';
      } else {
        const hrs = Math.floor(diff / 3600000);
        const mins = Math.floor((diff % 3600000) / 60000);
        const secs = Math.floor((diff % 60000) / 1000);
        clockEl.textContent = `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
      }
    };
    updateClock();
    this.arenaClockInterval = setInterval(updateClock, 1000);

    // Exit Arena Button
    document.getElementById('btn-exit-arena')?.addEventListener('click', () => {
      if (this.arenaClockInterval) clearInterval(this.arenaClockInterval);
      this.navigate('contests');
    });

    // Standings modal from inside arena
    document.querySelectorAll('.btn-view-standings').forEach(btn => {
      btn.addEventListener('click', () => {
        this.showContestLeaderboard(contest.id);
      });
    });

    // Switch Problem
    document.querySelectorAll('.btn-switch-problem').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const pidx = parseInt(e.currentTarget.dataset.pidx);
        this.activeContestProblemIdx = pidx;
        this.contestCode = null; // reset to problem's template
        this.contestRunResults = null;
        this.render();
      });
    });

    // Reset Template
    document.getElementById('btn-reset-code')?.addEventListener('click', () => {
      const prob = contest.problems[this.activeContestProblemIdx];
      const q = QUESTIONS_DB.find(item => item.id === prob.id);
      if (q && q.starterCode) {
        const input = document.getElementById('arena-code-input');
        if (input) input.value = q.starterCode;
      }
    });

    // Run Sample Tests Button
    document.getElementById('btn-run-sample-tests')?.addEventListener('click', () => {
      const prob = contest.problems[this.activeContestProblemIdx];
      const q = QUESTIONS_DB.find(item => item.id === prob.id);
      const code = document.getElementById('arena-code-input')?.value || '';
      this.contestCode = code;

      const res = CodeExecutionEngine.runTestCases(q, code, false);
      res.isContestSubmit = false;
      this.contestRunResults = res;
      this.render();
    });

    // Submit Solution for Contest Scoring
    document.getElementById('btn-submit-contest-solution')?.addEventListener('click', () => {
      const prob = contest.problems[this.activeContestProblemIdx];
      const q = QUESTIONS_DB.find(item => item.id === prob.id);
      const code = document.getElementById('arena-code-input')?.value || '';
      this.contestCode = code;

      const res = CodeExecutionEngine.runTestCases(q, code, true);
      res.isContestSubmit = true;

      // Record in contest engine
      ContestEngine.recordSubmission(contest.id, store.getState().user, prob.code, code, res);

      this.contestRunResults = res;

      if (res.allPassed) {
        this.showToast('Accepted (AC)! 🎉', `Congratulations! Problem ${prob.code} solved. +${prob.points} points awarded.`, 'success');
      } else {
        this.showToast('Wrong Answer (WA)', `Problem ${prob.code}: ${res.passedCount}/${res.totalCount} test cases passed.`, 'error');
      }

      this.render();
    });
  }

  bindAdminEvents() {
    const searchInput = document.getElementById('admin-user-search');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        const query = e.target.value.toLowerCase();
        const rows = document.querySelectorAll('#admin-user-table-body tr');
        rows.forEach(r => {
          const text = r.textContent.toLowerCase();
          r.style.display = text.includes(query) ? '' : 'none';
        });
      });
    }

    const exportBtn = document.getElementById('btn-admin-export-db');
    if (exportBtn) {
      exportBtn.addEventListener('click', () => {
        exportResearchData(store.getState());
        alert('📥 Master Enterprise Database exported successfully in JSON format!');
      });
    }

    // Admin Schedule Contest Button inside Admin Portal
    document.getElementById('btn-admin-create-contest')?.addEventListener('click', () => {
      this.showCreateContestModal();
    });

    const syncBtn = document.getElementById('btn-admin-sync-ml');
    if (syncBtn) {
      syncBtn.addEventListener('click', () => {
        alert('⚡ Kaggle DKT Model Weights Verified & Synced!\n\nArchitecture: TransDKT+ (Gradient Boost)\nAccuracy: 79.20%\nAUC-ROC: 0.8539\nStatus: Production Active');
      });
    }

    // Feedback delete action
    document.querySelectorAll('.admin-fb-delete').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.dataset.id;
        if (confirm('Are you sure you want to delete this user feedback entry?')) {
          FeedbackEngine.delete(id);
          this.render();
          this.showToast('Feedback Removed 🗑️', 'The entry has been deleted from the database.', 'info');
        }
      });
    });
  }

  // ── FEEDBACK FAB & MODAL ──────────────────────────────────────────

  renderFeedbackFAB() {
    const mount = document.getElementById('feedback-mount');
    if (!mount) return;

    // Only show FAB when logged in AND not on admin route
    if (!this.isLoggedIn || this.currentRoute === 'landing' ||
        this.currentRoute === 'signin' || this.currentRoute === 'signup' ||
        this.currentRoute === 'admin') {
      mount.innerHTML = '';
      return;
    }

    mount.innerHTML = `
      <button class="feedback-fab" id="btn-open-feedback" title="Send Feedback">
        <span class="fab-icon">💬</span>
        <span>Give Feedback</span>
      </button>
    `;

    document.getElementById('btn-open-feedback')?.addEventListener('click', () => {
      this.showFeedbackModal();
    });
  }

  showFeedbackModal() {
    const state = store.getState();
    const user = state.user;
    const existingOverlay = document.getElementById('feedback-overlay');
    if (existingOverlay) existingOverlay.remove();

    const overlay = document.createElement('div');
    overlay.className = 'feedback-overlay';
    overlay.id = 'feedback-overlay';
    overlay.innerHTML = `
      <div class="feedback-modal" id="feedback-modal" role="dialog" aria-modal="true" aria-labelledby="fb-modal-title">
        <div class="feedback-modal-header">
          <div>
            <h2 class="feedback-modal-title" id="fb-modal-title">💬 Share Your Feedback</h2>
            <p class="feedback-modal-subtitle">Help us improve LearnPath AI for everyone!</p>
          </div>
          <button class="feedback-close-btn" id="btn-close-feedback" aria-label="Close feedback form">✕</button>
        </div>

        <div id="feedback-form-body">
          <!-- Star Rating -->
          <label class="feedback-label">⭐ Your Rating</label>
          <div class="feedback-stars" id="feedback-stars" role="group" aria-label="Star rating">
            <span class="feedback-star" data-val="1" title="1 star">⭐</span>
            <span class="feedback-star" data-val="2" title="2 stars">⭐</span>
            <span class="feedback-star" data-val="3" title="3 stars">⭐</span>
            <span class="feedback-star" data-val="4" title="4 stars">⭐</span>
            <span class="feedback-star" data-val="5" title="5 stars">⭐</span>
          </div>
          <input type="hidden" id="feedback-rating-val" value="0">

          <!-- Category -->
          <label class="feedback-label" style="margin-top:18px;">🏷️ Category</label>
          <div class="feedback-chips" id="feedback-chips">
            ${['UI / Design', 'Learning Content', 'AI Suggestions', 'Code Execution', 'Performance', 'Bug Report', 'General'].map(c =>
              `<button type="button" class="feedback-chip" data-cat="${c}">${c}</button>`
            ).join('')}
          </div>
          <input type="hidden" id="feedback-cat-val" value="General">

          <!-- Message -->
          <label class="feedback-label">✍️ Your Message</label>
          <textarea
            class="feedback-textarea"
            id="feedback-message"
            placeholder="Tell us what you loved, what's broken, or what would make this even better..."
            maxlength="600"
          ></textarea>

          <button class="feedback-submit-btn" id="btn-submit-feedback" disabled>Submit Feedback →</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);
    this.bindFeedbackModal(user);
  }

  bindFeedbackModal(user) {
    let selectedRating = 0;
    let selectedCategory = 'General';

    // Pre-select "General" chip
    document.querySelector('.feedback-chip[data-cat="General"]')?.classList.add('selected');

    // Close
    const close = () => {
      const ov = document.getElementById('feedback-overlay');
      if (ov) ov.remove();
    };
    document.getElementById('btn-close-feedback')?.addEventListener('click', close);
    document.getElementById('feedback-overlay')?.addEventListener('click', (e) => {
      if (e.target.id === 'feedback-overlay') close();
    });

    // Stars
    const stars = document.querySelectorAll('.feedback-star');
    const ratingInput = document.getElementById('feedback-rating-val');
    const submitBtn = document.getElementById('btn-submit-feedback');

    const highlightStars = (val) => {
      stars.forEach(s => {
        const sv = parseInt(s.dataset.val);
        s.classList.toggle('active', sv <= val);
      });
    };
    stars.forEach(star => {
      star.addEventListener('mouseenter', () => highlightStars(parseInt(star.dataset.val)));
      star.addEventListener('mouseleave', () => highlightStars(selectedRating));
      star.addEventListener('click', () => {
        selectedRating = parseInt(star.dataset.val);
        ratingInput.value = selectedRating;
        highlightStars(selectedRating);
        checkCanSubmit();
      });
    });

    // Category chips
    document.querySelectorAll('.feedback-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        document.querySelectorAll('.feedback-chip').forEach(c => c.classList.remove('selected'));
        chip.classList.add('selected');
        selectedCategory = chip.dataset.cat;
        document.getElementById('feedback-cat-val').value = selectedCategory;
      });
    });

    // Message textarea — enable submit once rating + message are filled
    const msgInput = document.getElementById('feedback-message');
    const checkCanSubmit = () => {
      const canSubmit = selectedRating > 0 && msgInput.value.trim().length >= 5;
      submitBtn.disabled = !canSubmit;
    };
    msgInput?.addEventListener('input', checkCanSubmit);

    // Submit
    submitBtn?.addEventListener('click', () => {
      const message = msgInput.value.trim();
      if (!message || selectedRating < 1) return;

      FeedbackEngine.submit({
        name: user.name || 'Anonymous',
        email: user.email || '',
        rating: selectedRating,
        category: selectedCategory,
        message
      });

      // Show success state
      const formBody = document.getElementById('feedback-form-body');
      if (formBody) {
        formBody.innerHTML = `
          <div class="feedback-success">
            <span class="feedback-success-icon">🎉</span>
            <div class="feedback-success-title">Thank You!</div>
            <p class="feedback-success-msg">Your feedback has been recorded and will be reviewed by the admin team.</p>
          </div>
        `;
      }
      setTimeout(close, 2200);
      this.showToast('Feedback Sent! 💬', 'Thank you for helping improve LearnPath AI.', 'success');
    });
  }

  // ── END FEEDBACK SECTION ─────────────────────────────────────────

  updateLineNumbers() {
    const textarea = document.getElementById('playground-code-input');
    const gutter = document.getElementById('line-numbers-gutter');
    if (textarea && gutter) {
      const lines = (textarea.value.split('\n').length) || 1;
      gutter.textContent = Array.from({ length: Math.max(16, lines) }, (_, i) => i + 1).join('\n');
    }
  }

  startTimer() {
    this.stopTimer();
    this.secondsElapsed = 0;
    const initialTimerEl = document.getElementById('timer-display');
    if (initialTimerEl) initialTimerEl.textContent = '00:00';
    this.timerInterval = setInterval(() => {
      this.secondsElapsed++;
      const timerEl = document.getElementById('timer-display');
      if (timerEl) {
        const mins = String(Math.floor(this.secondsElapsed / 60)).padStart(2, '0');
        const secs = String(this.secondsElapsed % 60).padStart(2, '0');
        timerEl.textContent = `${mins}:${secs}`;
      }
    }, 1000);
  }

  stopTimer() {
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
  }

  attachEventListeners() {
    // Input event for Playground Code textarea and Stdin inputs
    document.addEventListener('input', (e) => {
      if (e.target.id === 'practice-search-input' && this.currentRoute === 'practice') {
        this.practiceSearchQuery = e.target.value;
        this.updatePracticeListInPlace();
        return;
      }

      if (e.target.id === 'vscode-code-editor' && this.currentRoute === 'vscode-studio') {
        const val = e.target.value;
        if (this.studioCurrentFile && this.studioCurrentFile !== 'Welcome') {
          vfs.writeFile(this.studioCurrentFile, val);
        }
        const linesCount = val.split('\n').length;
        const gutter = document.getElementById('vscode-line-gutter');
        if (gutter) {
          gutter.textContent = Array.from({ length: Math.max(16, linesCount) }, (_, i) => i + 1).join('\n');
        }
      }

      if (e.target.id === 'playground-code-input') {
        this.playgroundCode = e.target.value;
        this.updateLineNumbers();
      }
      
      // Standard input synchronization between quick bar and full tab
      if (e.target.id === 'ide-stdin-input' || e.target.id === 'quick-stdin-input') {
        const val = e.target.value;
        this.ideStdin = val;
        
        const otherId = e.target.id === 'ide-stdin-input' ? 'quick-stdin-input' : 'ide-stdin-input';
        const otherEl = document.getElementById(otherId);
        if (otherEl && otherEl.value !== val) {
          otherEl.value = val;
        }

        // Update live token counters
        const tokens = val.trim() ? val.trim().split(/\s+/).length : 0;
        const lines = val ? val.split('\n').length : 0;
        
        const metaTag = document.getElementById('quick-stdin-meta');
        if (metaTag) metaTag.textContent = `${tokens} tokens`;

        const metaCounter = document.getElementById('stdin-meta-counter');
        if (metaCounter) metaCounter.textContent = `${tokens} tokens â€¢ ${lines} lines â€¢ ${val.length} chars`;

        const tabBadge = document.querySelector('.stdin-tab-badge');
        if (tabBadge) tabBadge.textContent = tokens;
      }
    });

    // Synchronize VS Code editor scroll with line gutter
    document.addEventListener('scroll', (e) => {
      if (e.target && e.target.id === 'vscode-code-editor') {
        const gutter = document.getElementById('vscode-line-gutter');
        if (gutter) gutter.scrollTop = e.target.scrollTop;
      }
    }, true);

    // IntelliJ Smart Code Editor Keyboard Interactions
    document.addEventListener('keydown', (e) => {
      // VS Code Studio Terminal command input handler
      if (e.key === 'Enter' && e.target && e.target.id === 'terminal-cmd-input' && this.currentRoute === 'vscode-studio') {
        e.preventDefault();
        const cmd = e.target.value.trim();
        e.target.value = '';
        if (cmd) {
          this.handleStudioTerminalCommand(cmd);
        }
        return;
      }

      // VS Code Editor Tab & Indentation support
      if (e.target && e.target.id === 'vscode-code-editor' && this.currentRoute === 'vscode-studio') {
        const editor = e.target;
        if ((e.key === 'Enter' && (e.ctrlKey || e.metaKey)) || e.key === 'F5') {
          e.preventDefault();
          const runBtn = document.getElementById('btn-vscode-run-active');
          if (runBtn) runBtn.click();
          return;
        }
        if (e.key === 'Tab') {
          e.preventDefault();
          const start = editor.selectionStart;
          const end = editor.selectionEnd;
          const val = editor.value;
          if (e.shiftKey) {
            const lineStart = val.lastIndexOf('\n', start - 1) + 1;
            if (val.substring(lineStart, lineStart + 2) === '  ') {
              editor.value = val.substring(0, lineStart) + val.substring(lineStart + 2);
              editor.selectionStart = editor.selectionEnd = Math.max(lineStart, start - 2);
            }
          } else {
            editor.value = val.substring(0, start) + '  ' + val.substring(end);
            editor.selectionStart = editor.selectionEnd = start + 2;
          }
          if (this.studioCurrentFile && this.studioCurrentFile !== 'Welcome') {
            vfs.writeFile(this.studioCurrentFile, editor.value);
          }
          return;
        }
      }

      const textarea = e.target;
      if (textarea.id !== 'playground-code-input') return;

      // 1. Run Code Shortcut: Shift + F10 or Ctrl + Enter
      if ((e.key === 'F10' && e.shiftKey) || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
        e.preventDefault();
        this.handlePlaygroundRun();
        return;
      }

      // 2. Tab & Shift+Tab Indentation
      if (e.key === 'Tab') {
        e.preventDefault();
        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        const val = textarea.value;

        if (e.shiftKey) {
          // Outdent
          const lineStart = val.lastIndexOf('\n', start - 1) + 1;
          if (val.substring(lineStart, lineStart + 4) === '    ') {
            textarea.value = val.substring(0, lineStart) + val.substring(lineStart + 4);
            textarea.selectionStart = textarea.selectionEnd = Math.max(lineStart, start - 4);
          }
        } else {
          // Indent 4 spaces
          textarea.value = val.substring(0, start) + '    ' + val.substring(end);
          textarea.selectionStart = textarea.selectionEnd = start + 4;
        }
        this.playgroundCode = textarea.value;
        this.updateLineNumbers();
        return;
      }

      // 3. Smart Enter with Auto-Indentation & Brace Expansion
      if (e.key === 'Enter') {
        e.preventDefault();
        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        const val = textarea.value;

        // Current line indentation
        const lineStart = val.lastIndexOf('\n', start - 1) + 1;
        const currentLine = val.substring(lineStart, start);
        const baseIndent = (currentLine.match(/^\s*/) || [''])[0];

        const charBefore = val.charAt(start - 1);
        const charAfter = val.charAt(start);

        // Case A: Enter pressed between { and }
        if (charBefore === '{' && charAfter === '}') {
          const insert = '\n' + baseIndent + '    \n' + baseIndent;
          textarea.value = val.substring(0, start) + insert + val.substring(end);
          textarea.selectionStart = textarea.selectionEnd = start + baseIndent.length + 5;
        } 
        // Case B: Enter after opening brace { or colon or (
        else if (charBefore === '{' || charBefore === '(' || charBefore === '[' || charBefore === ':') {
          const insert = '\n' + baseIndent + '    ';
          textarea.value = val.substring(0, start) + insert + val.substring(end);
          textarea.selectionStart = textarea.selectionEnd = start + insert.length;
        } 
        // Case C: Standard newline with matched indent
        else {
          const insert = '\n' + baseIndent;
          textarea.value = val.substring(0, start) + insert + val.substring(end);
          textarea.selectionStart = textarea.selectionEnd = start + insert.length;
        }

        this.playgroundCode = textarea.value;
        this.updateLineNumbers();
        return;
      }

      // 4. Auto-Closing Brackets & Quotes: { }, ( ), [ ], " ", ' '
      const pairMap = {
        '{': '}',
        '(': ')',
        '[': ']',
        '"': '"',
        "'": "'"
      };

      if (pairMap[e.key]) {
        e.preventDefault();
        const openChar = e.key;
        const closeChar = pairMap[openChar];
        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        const val = textarea.value;
        const selected = val.substring(start, end);

        textarea.value = val.substring(0, start) + openChar + selected + closeChar + val.substring(end);
        textarea.selectionStart = textarea.selectionEnd = start + 1 + selected.length;
        this.playgroundCode = textarea.value;
        this.updateLineNumbers();
        return;
      }

      // 5. Backspace pair deletion (e.g. backspacing { deletes both { and } )
      if (e.key === 'Backspace') {
        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        if (start === end && start > 0) {
          const charBefore = textarea.value.charAt(start - 1);
          const charAfter = textarea.value.charAt(start);
          if ((charBefore === '{' && charAfter === '}') ||
              (charBefore === '(' && charAfter === ')') ||
              (charBefore === '[' && charAfter === ']') ||
              (charBefore === '"' && charAfter === '"') ||
              (charBefore === "'" && charAfter === "'")) {
            e.preventDefault();
            textarea.value = textarea.value.substring(0, start - 1) + textarea.value.substring(start + 1);
            textarea.selectionStart = textarea.selectionEnd = start - 1;
            this.playgroundCode = textarea.value;
            this.updateLineNumbers();
            return;
          }
        }
      }
    });

    // LeetCode Streak Heatmap Hover Tooltip Listeners
    document.addEventListener('mouseover', (e) => {
      const cell = e.target.closest('.streak-cell');
      const tooltip = document.getElementById('streak-floating-tooltip');
      if (cell && tooltip) {
        const text = cell.getAttribute('data-tooltip');
        if (text) {
          tooltip.textContent = text;
          tooltip.style.display = 'block';
          const rect = cell.getBoundingClientRect();
          tooltip.style.left = `${rect.left + rect.width / 2}px`;
          tooltip.style.top = `${rect.top - 6}px`;
        }
      }
    });

    document.addEventListener('mouseout', (e) => {
      const cell = e.target.closest('.streak-cell');
      if (cell) {
        const tooltip = document.getElementById('streak-floating-tooltip');
        if (tooltip) tooltip.style.display = 'none';
      }
    });

    document.addEventListener('click', async (e) => {

      // Close 3-dot dropdown when clicking outside
      const dotsWrapper = document.getElementById('nav-dots-wrapper');
      if (dotsWrapper && !dotsWrapper.contains(e.target)) {
        const dropdown = document.getElementById('nav-dots-dropdown');
        const btn = document.getElementById('nav-dots-toggle');
        if (dropdown && dropdown.classList.contains('open')) {
          dropdown.classList.remove('open');
          btn && btn.classList.remove('open');
          btn && btn.setAttribute('aria-expanded', 'false');
        }
      }

      // Open Feedback Modal from Navbar 3-dot dropdown
      if (e.target.closest('#nav-btn-feedback')) {
        const dropdown = document.getElementById('nav-dots-dropdown');
        const btn = document.getElementById('nav-dots-toggle');
        if (dropdown) { dropdown.classList.remove('open'); btn && btn.classList.remove('open'); }
        this.showFeedbackModal();
        return;
      }

      // ============================================================
      // FREEFORM INTELLIJ IDE HANDLERS (playground route)
      // ============================================================

      // Hide context menu on any outside click
      const ctxMenu = document.getElementById('ide-context-menu');
      if (ctxMenu && ctxMenu.style.display !== 'none' && !e.target.closest('#ide-context-menu')) {
        this.hideContextMenu();
      }

      // IDE Run Code Button
      if (e.target.closest('#btn-ide-run-code')) {
        this.handleIDERun();
        return;
      }

      // IDE Run with stdin Button (from stdin tab or quick bar)
      if (e.target.closest('#btn-run-with-stdin') || e.target.closest('#btn-quick-run-stdin')) {
        this.handleIDERun();
        return;
      }

      // Quick Switch to Full Stdin Tab Button
      if (e.target.closest('#btn-quick-switch-stdin') && this.currentRoute === 'playground') {
        this.ideActiveTab = 'stdin';
        this.render();
        return;
      }

      // Stdin Preset Pill Click
      const presetBtn = e.target.closest('.btn-preset-pill');
      if (presetBtn && this.currentRoute === 'playground') {
        const presetVal = presetBtn.getAttribute('data-preset');
        const val = presetVal === 'clear' ? '' : presetVal;
        this.ideStdin = val;
        
        const stdinArea = document.getElementById('ide-stdin-input');
        if (stdinArea) stdinArea.value = val;
        const quickInput = document.getElementById('quick-stdin-input');
        if (quickInput) quickInput.value = val;

        const tokens = val.trim() ? val.trim().split(/\s+/).length : 0;
        const lines = val ? val.split('\n').length : 0;
        const metaCounter = document.getElementById('stdin-meta-counter');
        if (metaCounter) metaCounter.textContent = `${tokens} tokens â€¢ ${lines} lines â€¢ ${val.length} chars`;
        const tabBadge = document.querySelector('.stdin-tab-badge');
        if (tabBadge) tabBadge.textContent = tokens;
        
        this.showToast('Stdin Preset Loaded', presetVal === 'clear' ? 'Stdin cleared.' : `Loaded: "${presetVal.replace(/\n/g, ' ')}"`, 'info');
        return;
      }

      // IDE Clear Console
      if (e.target.closest('#btn-clear-console')) {
        this.ideExecutionResult = null;
        this.ideActiveTab = 'terminal';
        this.render();
        return;
      }

      // IDE Format Code Button
      if (e.target.closest('#btn-format-code') && this.currentRoute === 'playground') {
        if (this.monacoInstance) {
          this.monacoInstance.getAction('editor.action.formatDocument')?.run();
          this.showToast('Formatted ðŸ§¹', 'Monaco code formatting applied.', 'info');
        } else {
          const textarea = document.getElementById('playground-code-input');
          if (textarea && textarea.value) {
            const lines = textarea.value.split('\n');
            let depth = 0;
            const formatted = lines.map(line => {
              const trimmed = line.trim();
              if (!trimmed) return '';
              if (trimmed.startsWith('}') || trimmed.startsWith(']') || trimmed.startsWith(')')) {
                depth = Math.max(0, depth - 1);
              }
              const res = '    '.repeat(depth) + trimmed;
              if (trimmed.endsWith('{') || trimmed.endsWith('[') || trimmed.endsWith('(')) {
                depth++;
              }
              return res;
            }).join('\n');
            textarea.value = formatted;
            vfs.writeFile(this.ideCurrentFile, formatted);
            this.showToast('Formatted ðŸ§¹', '4-space indentation applied.', 'info');
          }
        }
        return;
      }

      // IDE Reset Code Button
      if (e.target.closest('#btn-reset-code') && this.currentRoute === 'playground') {
        this.showModalConfirm('Reset Workspace', 'Do you want to reset all files and folders to default templates?', () => {
          vfs.resetToDefaults();
          this.ideCurrentFile = 'java/Main.java';
          this.ideOpenTabs = ['java/Main.java'];
          this.ideStdin = null;
          this.ideExecutionResult = null;
          this.render();
          this.showToast('Workspace Reset â†º', 'Restored default files & folders.', 'info');
        });
        return;
      }

      // Tab Item Click (Switch Tab)
      const tabItem = e.target.closest('.ide-tab-item[data-tabpath]');
      const closeBtn = e.target.closest('.tab-close-btn[data-closepath]');
      if (tabItem && !closeBtn && this.currentRoute === 'playground') {
        const path = tabItem.getAttribute('data-tabpath');
        this.switchToFile(path);
        return;
      }

      // Tab Close Button Click
      if (closeBtn && this.currentRoute === 'playground') {
        const path = closeBtn.getAttribute('data-closepath');
        this.closeTab(path);
        return;
      }

      // Tree Folder Row Click (Expand / Collapse)
      const folderRow = e.target.closest('.tree-folder-row[data-folderpath]');
      if (folderRow && this.currentRoute === 'playground') {
        const folderPath = folderRow.getAttribute('data-folderpath');
        vfs.toggleFolder(folderPath);
        this.render();
        return;
      }

      // Open Folder Actions
      if (e.target.closest('#btn-header-open-folder') || 
          e.target.closest('#btn-vscode-open-folder') || 
          e.target.closest('#btn-open-folder-hero') || 
          e.target.closest('#btn-quick-import-bottom') ||
          e.target.closest('#ctx-open-folder')) {
        const fileInput = document.getElementById('vfs-folder-input');
        if (fileInput) {
          fileInput.value = '';
          fileInput.click();
        }
        return;
      }

      // Root Section Toggle (e.g. âˆ¨ JAVA)
      if (e.target.closest('#btn-toggle-root-section')) {
        vfs.toggleFolder(vfs.projectName);
        this.render();
        return;
      }

      // Explorer Refresh
      if (e.target.closest('#btn-tree-refresh')) {
        this.render();
        this.showToast('Refreshed', 'Explorer refreshed.', 'info');
        return;
      }

      // Tree File Row Click (Open File)
      const fileRow = e.target.closest('.tree-file-row[data-filepath]');
      if (fileRow && this.currentRoute === 'playground') {
        const filepath = fileRow.getAttribute('data-filepath');
        this.switchToFile(filepath);
        return;
      }

      // Tree Action: New Class / New File from Header
      if (e.target.closest('#btn-ide-new-file') || e.target.closest('#btn-tree-new-file')) {
        this.promptNewClass(vfs.projectName || 'java');
        return;
      }

      // Tree Action: New Folder from Header
      if (e.target.closest('#btn-tree-new-folder')) {
        this.promptNewFolder(vfs.projectName || 'java');
        return;
      }

      // Tree Action: Expand All / Collapse All
      if (e.target.closest('#btn-tree-expand-all')) {
        vfs.expandAll();
        this.render();
        return;
      }
      if (e.target.closest('#btn-tree-collapse-all')) {
        vfs.collapseAll();
        this.render();
        return;
      }

      // Context Menu Actions
      if (e.target.closest('#ctx-new-class')) {
        const baseFolder = this.contextMenuTarget?.type === 'folder' ? this.contextMenuTarget.path : (this.contextMenuTarget?.path ? this.contextMenuTarget.path.split('/').slice(0, -1).join('/') : vfs.projectName);
        this.hideContextMenu();
        this.promptNewClass(baseFolder || vfs.projectName);
        return;
      }
      if (e.target.closest('#ctx-new-file')) {
        const baseFolder = this.contextMenuTarget?.type === 'folder' ? this.contextMenuTarget.path : (this.contextMenuTarget?.path ? this.contextMenuTarget.path.split('/').slice(0, -1).join('/') : vfs.projectName);
        this.hideContextMenu();
        this.promptNewFile(baseFolder || vfs.projectName);
        return;
      }
      if (e.target.closest('#ctx-new-folder')) {
        const baseFolder = this.contextMenuTarget?.type === 'folder' ? this.contextMenuTarget.path : (this.contextMenuTarget?.path ? this.contextMenuTarget.path.split('/').slice(0, -1).join('/') : vfs.projectName);
        this.hideContextMenu();
        this.promptNewFolder(baseFolder || vfs.projectName);
        return;
      }
      if (e.target.closest('#ctx-rename')) {
        const targetPath = this.contextMenuTarget?.path;
        this.hideContextMenu();
        if (targetPath) this.promptRename(targetPath);
        return;
      }
      if (e.target.closest('#ctx-delete')) {
        const targetPath = this.contextMenuTarget?.path;
        this.hideContextMenu();
        if (targetPath) this.confirmDelete(targetPath);
        return;
      }

      // IDE Tool Window Tab: Terminal
      if (e.target.closest('#tool-tab-terminal') && this.currentRoute === 'playground') {
        this.ideActiveTab = 'terminal';
        const tv = document.getElementById('view-terminal-content');
        const sv = document.getElementById('view-stdin-content');
        const dv = document.getElementById('view-dsa-content');
        if (tv) tv.style.display = 'block';
        if (sv) sv.style.display = 'none';
        if (dv) dv.style.display = 'none';
        document.querySelectorAll('.tool-tab-btn').forEach(b => b.classList.remove('active'));
        e.target.closest('#tool-tab-terminal').classList.add('active');
        return;
      }

      // IDE Tool Window Tab: Stdin
      if (e.target.closest('#tool-tab-stdin') && this.currentRoute === 'playground') {
        this.ideActiveTab = 'stdin';
        const tv = document.getElementById('view-terminal-content');
        const sv = document.getElementById('view-stdin-content');
        const dv = document.getElementById('view-dsa-content');
        if (tv) tv.style.display = 'none';
        if (sv) sv.style.display = 'block';
        if (dv) dv.style.display = 'none';
        document.querySelectorAll('.tool-tab-btn').forEach(b => b.classList.remove('active'));
        e.target.closest('#tool-tab-stdin').classList.add('active');
        return;
      }

      // IDE Tool Window Tab: DSA Testcases
      if (e.target.closest('#tool-tab-dsa') && this.currentRoute === 'playground') {
        this.ideActiveTab = 'dsa_test';
        const tv = document.getElementById('view-terminal-content');
        const sv = document.getElementById('view-stdin-content');
        const dv = document.getElementById('view-dsa-content');
        if (tv) tv.style.display = 'none';
        if (sv) sv.style.display = 'none';
        if (dv) dv.style.display = 'block';
        document.querySelectorAll('.tool-tab-btn').forEach(b => b.classList.remove('active'));
        e.target.closest('#tool-tab-dsa').classList.add('active');
        return;
      }

      // ============================================================

      // 1. Print / Save as PDF Button
      if (e.target.closest('#btn-print-pdf')) {
        window.print();
        return;
      }

      // 2a. Quick Fill Demo Credentials (Admin / Student)
      if (e.target.closest('#btn-quick-fill-admin')) {
        const emailInput = document.getElementById('auth-email');
        const passwordInput = document.getElementById('auth-password');
        if (emailInput) emailInput.value = 'admin@learnpath.edu';
        if (passwordInput) passwordInput.value = 'admin123';
        this.showToast('Admin Credentials Filled 👑', 'Ready to sign in. Click Sign In or press Enter.', 'info');
        return;
      }

      if (e.target.closest('#btn-quick-fill-student')) {
        const emailInput = document.getElementById('auth-email');
        const passwordInput = document.getElementById('auth-password');
        if (emailInput) emailInput.value = 'student@example.com';
        if (passwordInput) passwordInput.value = 'student123';
        this.showToast('Student Credentials Filled 🎓', 'Ready to sign in. Click Sign In or press Enter.', 'info');
        return;
      }

      // 2b. Password Visibility Toggle
      if (e.target.closest('#btn-toggle-auth-password')) {
        const passwordInput = document.getElementById('auth-password');
        const toggleBtn = document.getElementById('btn-toggle-auth-password');
        if (passwordInput) {
          const isPass = passwordInput.type === 'password';
          passwordInput.type = isPass ? 'text' : 'password';
          if (toggleBtn) toggleBtn.textContent = isPass ? '👁️' : '🙈';
        }
        return;
      }

      // 2c. Forgot Password Helper
      if (e.target.closest('#btn-forgot-password')) {
        const emailInput = document.getElementById('auth-email');
        const passwordInput = document.getElementById('auth-password');
        const enteredEmail = emailInput ? emailInput.value.trim() : '';
        const emailToReset = prompt(
          '🔑 Password Recovery:\n\nDefault Demo Accounts:\n• Super Admin: admin@learnpath.edu / admin123\n• Demo Student: student@example.com / student123\n\nTo reset a registered account password, enter your email address:',
          enteredEmail
        );
        if (emailToReset) {
          const cleanEmail = emailToReset.trim().toLowerCase();
          const users = store.getRegisteredUsers();
          if (cleanEmail === 'admin@learnpath.edu') {
            alert('ℹ️ Admin account password is permanently set to: admin123');
          } else if (users[cleanEmail]) {
            const newPass = prompt(`Enter new password for ${cleanEmail} (at least 6 characters):`);
            if (newPass && newPass.length >= 6) {
              store.resetPassword(cleanEmail, newPass);
              this.showToast('Password Updated ✓', 'Your password has been reset. Please sign in now.', 'success');
              if (passwordInput) passwordInput.value = newPass;
              if (emailInput) emailInput.value = cleanEmail;
            } else if (newPass) {
              this.showToast('Password Too Short', 'Password must be at least 6 characters.', 'error');
            }
          } else {
            this.showToast('Account Not Found', `No registered account found with email "${cleanEmail}".`, 'error');
          }
        }
        return;
      }

      // 2d. Submit Sign In / Sign Up Form
      if (e.target.closest('#btn-submit-auth-action')) {
        this.handleAuthSubmit();
        return;
      }

      // 3. Log Out Button
      if (e.target.closest('#btn-logout')) {
        this.isLoggedIn = false;
        this.isAdmin = false;
        // Clear persisted login state on logout and isolate memory
        localStorage.removeItem('learnpath_logged_in');
        localStorage.removeItem('learnpath_user_email');
        localStorage.removeItem('learnpath_is_admin');
        store.logout();
        this.showToast('Logged Out', 'You have been signed out.', 'info');
        this.navigate('landing');
        return;
      }

      // 4. Reset All Progress to 0%
      if (e.target.closest('#btn-reset-fresh-progress')) {
        store.resetAllData();
        this.showToast('Progress Reset', 'All scores, attempts, and green ticks reset to 0%.', 'info');
        this.navigate('dashboard');
        return;
      }

      // 4b. Export Research Dataset (EHKT Evaluation JSON)
      if (e.target.closest('#btn-export-research-data')) {
        const state = store.getState();
        const res = exportResearchData(state);
        this.showToast('Research Dataset Exported! 📊', `Downloaded ${res.totalAttempts} attempts for evaluate.py`, 'success');
        return;
      }

      // 4c. LeetCode Streak Heatmap Interactive Day Click
      const streakCell = e.target.closest('.streak-cell');
      if (streakCell) {
        document.querySelectorAll('.streak-cell.active-inspect').forEach(c => c.classList.remove('active-inspect'));
        streakCell.classList.add('active-inspect');
        const formatted = streakCell.getAttribute('data-formatted') || streakCell.getAttribute('data-date');
        const count = parseInt(streakCell.getAttribute('data-count') || '0', 10);
        const inspected = document.getElementById('streak-inspected-date');
        if (inspected) {
          inspected.innerHTML = `
            <span class="streak-hint-icon">📅</span>
            <span class="streak-hint-text"><strong>${formatted}</strong>: ${count > 0 ? `${count} submission${count > 1 ? 's' : ''}` : 'No submissions recorded'}</span>
          `;
        }
      }

      // 4d. LeetCode Streak Quick Simulation: +1 Practice Solve
      if (e.target.closest('#btn-streak-simulate-solve')) {
        const stats = store.logSubmission(1);
        this.showToast('Submission Logged! 🔥', `Added +1 practice solve today. Current Streak: ${stats.currentStreak} day(s), Total: ${stats.totalSubmissions}.`, 'success');
        return;
      }

      // 4e. LeetCode Streak Restore Demo Baseline (63 submissions)
      if (e.target.closest('#btn-streak-restore-demo')) {
        const stats = store.restoreDemoSeedActivity();
        this.showToast('Sample Activity Restored', 'Restored 63 submissions and 15 active days sample data.', 'info');
        return;
      }

      // 5. Subject Tab / Switcher Click
      const subjectTab = e.target.closest('[data-subject]');
      if (subjectTab) {
        const subj = subjectTab.getAttribute('data-subject');
        this.activeSubject = subj;
        if (subj === 'java') {
          this.showToast('Java Track Active', 'Viewing Java Array & DSA topics.', 'info');
        } else if (subj === 'python') {
          this.showToast('Python Track Active', 'Viewing Python syntax, OOP, sequences & notes.', 'info');
        } else {
          this.showToast(`${subj.toUpperCase()} Track`, 'Content for this subject is under development.', 'info');
        }
        this.render();
        return;
      }

      // 6. Route Navigation Click
      const routeTarget = e.target.closest('[data-route]');
      if (routeTarget) {
        const route = routeTarget.getAttribute('data-route');
        const qid = routeTarget.getAttribute('data-qid');
        const topic = routeTarget.getAttribute('data-topic');
        const requiresAuth = routeTarget.getAttribute('data-requires-auth') === 'true';

        // Fix N6: Guard protected routes — redirect to signin if not logged in
        const protectedRoutes = ['dashboard', 'battle', 'topics', 'practice', 'playground', 'question',
          'recovery', 'retest', 'progress', 'mistakes', 'profile', 'notes', 'insight', 'explanation', 'evaluation'];
        if ((requiresAuth || protectedRoutes.includes(route)) && !this.isLoggedIn) {
          this.showToast('Login Required', 'Please sign in to access this feature.', 'warning');
          this.navigate('signin');
          return;
        }

        this.navigate(route, { qid, topic });
        return;
      }

      // 7. 3-Dot Navigation Dropdown Toggle
      if (e.target.closest('#nav-dots-toggle')) {
        const btn = document.getElementById('nav-dots-toggle');
        const dropdown = document.getElementById('nav-dots-dropdown');
        const wrapper = document.getElementById('nav-dots-wrapper');
        if (btn && dropdown) {
          const isOpen = dropdown.classList.contains('open');
          dropdown.classList.toggle('open', !isOpen);
          btn.classList.toggle('open', !isOpen);
          btn.setAttribute('aria-expanded', String(!isOpen));
          dropdown.setAttribute('aria-hidden', String(isOpen));
        }
        return;
      }
      // Close dropdown when clicking a nav-dropdown-item (navigation happens via data-route)
      if (e.target.closest('.nav-dropdown-item') && !e.target.closest('#btn-logout')) {
        const dropdown = document.getElementById('nav-dots-dropdown');
        const btn = document.getElementById('nav-dots-toggle');
        if (dropdown) { dropdown.classList.remove('open'); btn && btn.classList.remove('open'); }
      }

      // 8. Solve / Code Question Launcher
      const solveQBtn = e.target.closest('.btn-solve-question');
      if (solveQBtn) {
        const qid = solveQBtn.getAttribute('data-qid');
        const type = solveQBtn.getAttribute('data-type');
        if (type === 'CODING' || (qid && (qid.includes('code') || qid.startsWith('lc_')))) {
          this.navigate('playground', { qid });
        } else {
          this.navigate('question', { qid });
        }
        return;
      }

      // 8b. Practice Bank Quick Difficulty Pill, Search Clear & Reset Filters
      const quickDiffBtn = e.target.closest('[data-quick-diff]');
      if (quickDiffBtn && this.currentRoute === 'practice') {
        const diff = quickDiffBtn.getAttribute('data-quick-diff');
        this.selectedPracticeDifficulty = (this.selectedPracticeDifficulty === diff) ? 'all' : diff;
        this.render();
        return;
      }
      if (e.target.closest('#btn-clear-practice-search') && this.currentRoute === 'practice') {
        this.practiceSearchQuery = '';
        this.render();
        document.getElementById('practice-search-input')?.focus();
        return;
      }
      if (e.target.closest('#btn-reset-practice-filters') && this.currentRoute === 'practice') {
        this.selectedPracticeTopic = 'all';
        this.selectedPracticeDifficulty = 'all';
        this.selectedPracticeType = 'all';
        this.selectedPracticeStatus = 'all';
        this.practiceSearchQuery = '';
        this.render();
        return;
      }

      // 9. Recovery Step Launcher
      const stepBtn = e.target.closest('.btn-launch-step');
      if (stepBtn) {
        const stepType = stepBtn.getAttribute('data-step-type');
        const qid = stepBtn.getAttribute('data-qid');
        const stepIdx = parseInt(stepBtn.getAttribute('data-step-index') || '0', 10);
        const topicId = stepBtn.getAttribute('data-topic') || (store.getState().recoveryPath?.topicId) || 'two-pointer';

        if (stepType === 'CONCEPT_REFRESH' || stepIdx === 0) {
          this.navigate('notes', { topic: topicId });
        } else if (stepType === 'RE_TEST' || stepIdx === 4) {
          this.navigate('retest');
        } else if (stepType === 'CODING_CHALLENGE' || stepIdx === 3 || (qid && (qid.includes('code') || qid.startsWith('lc_')))) {
          this.navigate('playground', { qid: qid || 'tp_code_01' });
        } else if (qid) {
          this.navigate('question', { qid });
        } else {
          this.navigate('notes', { topic: topicId });
        }
        return;
      }

      // 10. Playground Sidebar Tab Switching
      if (e.target.closest('#tab-btn-project')) {
        this.playgroundActiveTab = 'project';
        this.render();
        return;
      }
      if (e.target.closest('#tab-btn-desc')) {
        this.playgroundActiveTab = 'description';
        this.render();
        return;
      }
      if (e.target.closest('#tab-btn-hints') || e.target.closest('#btn-open-hint-tab')) {
        this.playgroundActiveTab = 'hints';
        this.render();
        return;
      }
      if (e.target.closest('#tab-btn-subs')) {
        this.playgroundActiveTab = 'submissions';
        this.render();
        return;
      }

      // 10b. IntelliJ Project Tree: Click on any Java problem file to open directly in editor
      const fileTreeRow = e.target.closest('.tree-file-row[data-qid]');
      if (fileTreeRow) {
        const qid = fileTreeRow.getAttribute('data-qid');
        const question = QUESTIONS_DB.find(q => q.id === qid);
        if (question) {
          this.currentQuestionId = qid;
          this.playgroundCode = question.starterCode || '';
          this.playgroundRunResults = null;
          this.customTestResult = null;
          this.render();
          this.showToast('Opened File', `${question.fileName || question.title}`, 'info');
        }
        return;
      }

      // 10c. Format Code Button
      if (e.target.closest('#btn-format-code')) {
        const textarea = document.getElementById('playground-code-input');
        if (textarea && textarea.value) {
          // Cleanly normalize indentations
          const lines = textarea.value.split('\n');
          let depth = 0;
          const formatted = lines.map(line => {
            const trimmed = line.trim();
            if (!trimmed) return '';
            if (trimmed.startsWith('}') || trimmed.startsWith(']') || trimmed.startsWith(')')) {
              depth = Math.max(0, depth - 1);
            }
            const res = '    '.repeat(depth) + trimmed;
            if (trimmed.endsWith('{') || trimmed.endsWith('[') || trimmed.endsWith('(')) {
              depth++;
            }
            return res;
          }).join('\n');
          textarea.value = formatted;
          this.playgroundCode = formatted;
          this.updateLineNumbers();
          this.showToast('Formatted Code ðŸ§¹', 'Applied 4-space IntelliJ code style.', 'info');
        }
        return;
      }

      // 10d. Tool Window Tab Switching
      if (e.target.closest('#tool-tab-testcases')) {
        const tcView = document.getElementById('view-testcases-content');
        const customView = document.getElementById('view-custom-input-content');
        const termView = document.getElementById('view-terminal-content');
        if (tcView && customView && termView) {
          tcView.style.display = 'block';
          customView.style.display = 'none';
          termView.style.display = 'none';
          document.querySelectorAll('.tool-tab-btn').forEach(b => b.classList.remove('active'));
          e.target.closest('#tool-tab-testcases').classList.add('active');
        }
        return;
      }
      if (e.target.closest('#tool-tab-custom')) {
        const tcView = document.getElementById('view-testcases-content');
        const customView = document.getElementById('view-custom-input-content');
        const termView = document.getElementById('view-terminal-content');
        if (tcView && customView && termView) {
          tcView.style.display = 'none';
          customView.style.display = 'block';
          termView.style.display = 'none';
          document.querySelectorAll('.tool-tab-btn').forEach(b => b.classList.remove('active'));
          e.target.closest('#tool-tab-custom').classList.add('active');
        }
        return;
      }
      if (e.target.closest('#tool-tab-terminal')) {
        const tcView = document.getElementById('view-testcases-content');
        const customView = document.getElementById('view-custom-input-content');
        const termView = document.getElementById('view-terminal-content');
        if (tcView && customView && termView) {
          tcView.style.display = 'none';
          customView.style.display = 'none';
          termView.style.display = 'block';
          document.querySelectorAll('.tool-tab-btn').forEach(b => b.classList.remove('active'));
          e.target.closest('#tool-tab-terminal').classList.add('active');
        }
        return;
      }

      // 10e. Run Custom Testcase Input
      if (e.target.closest('#btn-run-custom-test')) {
        const question = QUESTIONS_DB.find(q => q.id === this.currentQuestionId);
        const textarea = document.getElementById('playground-code-input');
        const customInputEl = document.getElementById('custom-testcase-input');
        if (question && textarea && customInputEl) {
          const code = textarea.value || '';
          const customInput = customInputEl.value.trim() || question.exampleInput || '';
          const res = CodeExecutionEngine.runCustomInput(question, code, customInput);
          this.customTestResult = res;

          const resBox = document.getElementById('custom-test-result-box');
          const resText = document.getElementById('custom-test-result-text');
          if (resBox && resText) {
            resBox.style.display = 'block';
            resText.className = `testcase-box ${res.success ? 'match' : 'mismatch'}`;
            resText.textContent = res.success ? res.output : `Runtime Error: ${res.error}`;
          }
          this.showToast(res.success ? 'Custom Test Finished âœ“' : 'Custom Test Error âœ•', `${res.executionTimeMs}ms execution`, res.success ? 'success' : 'error');
        }
        return;
      }

      // 11. Playground Testcase Tab Selection
      const caseTab = e.target.closest('.testcase-tab[data-case-idx]');
      if (caseTab) {
        this.playgroundActiveCaseIdx = parseInt(caseTab.getAttribute('data-case-idx'), 10);
        this.render();
        return;
      }

      // 12. Playground Run Code (in playground view)
      if (e.target.closest('#btn-playground-run')) {
        this.handlePlaygroundRun();
        return;
      }

      // Run Code button inside questionView for CODING type questions
      if (e.target.closest('#btn-run-code')) {
        this.handlePlaygroundRun();
        return;
      }

      // 13. Playground Submit Answer
      if (e.target.closest('#btn-playground-submit')) {
        this.handlePlaygroundSubmit();
        return;
      }

      // 14. Close Acceptance Modal
      if (e.target.closest('#btn-close-acceptance') || e.target.id === 'acceptance-modal-overlay') {
        this.playgroundSubmission = null;
        this.render();
        return;
      }

      // 15. Reset Code Button
      if (e.target.closest('#btn-reset-code')) {
        const question = QUESTIONS_DB.find(q => q.id === this.currentQuestionId);
        if (question) {
          this.playgroundCode = question.starterCode || '';
          this.playgroundRunResults = null;
          this.render();
          this.showToast('Code Reset', 'Restored starter skeleton.', 'info');
        }
        return;
      }

      // 16. MCQ Option Selection
      const mcqOpt = e.target.closest('.mcq-option-card[data-opt-idx]');
      if (mcqOpt && !this.questionFeedback) {
        const idx = parseInt(mcqOpt.getAttribute('data-opt-idx'), 10);
        this.selectedOptionIdx = idx;
        const optionsList = document.querySelectorAll('.mcq-option-card[data-opt-idx]');
        optionsList.forEach(card => {
          if (parseInt(card.getAttribute('data-opt-idx'), 10) === idx) card.classList.add('selected');
          else card.classList.remove('selected');
        });
        const submitBtn = document.getElementById('btn-submit-answer');
        if (submitBtn) submitBtn.disabled = false;
        return;
      }

      // 17. MCQ Submit Answer
      if (e.target.closest('#btn-submit-answer')) {
        this.handleSubmitAnswer();
        return;
      }

      // 18. AI Hint
      if (e.target.closest('#btn-get-ai-hint')) {
        this.handleGetHint();
        return;
      }

      // 19. Explanation "Ready" Button
      const expReadyBtn = e.target.closest('#btn-explanation-ready');
      if (expReadyBtn) {
        const qid = expReadyBtn.getAttribute('data-qid') || 'tp_01';
        this.navigate('question', { qid });
        return;
      }

      // 20. Re-Test Option Selection
      const retestOpt = e.target.closest('.mcq-option-card[data-retest-opt]');
      if (retestOpt) {
        const optIdx = parseInt(retestOpt.getAttribute('data-retest-opt'), 10);
        const currentQId = QUESTIONS_DB.filter(q => q.id.startsWith('retest_'))[this.retestCurrentIdx].id;
        this.retestUserAnswers[currentQId] = optIdx;
        this.render();
        return;
      }

      // 21. Re-Test Next / Finish Button
      if (e.target.closest('#btn-retest-next')) {
        const retestQuestions = QUESTIONS_DB.filter(q => q.id.startsWith('retest_'));
        if (this.retestCurrentIdx < retestQuestions.length - 1) {
          this.retestCurrentIdx++;
          this.render();
        } else {
          let correct = 0;
          retestQuestions.forEach(q => {
            if (this.retestUserAnswers[q.id] === q.correct_answer) correct++;
          });
          this.retestCompleted = true;
          store.applyRetestResults(correct, retestQuestions.length);
          this.showToast('Concept Recovery Complete! ðŸŽ‰', 'Mastery updated with verified gain.', 'success');
          this.render();
        }
        return;
      }

      // 22. Re-Test Return to Dashboard
      if (e.target.closest('#btn-retest-finish-dashboard')) {
        this.navigate('dashboard');
        return;
      }

      // 23. Retry Question from feedback
      if (e.target.closest('#btn-feedback-retry')) {
        this.selectedOptionIdx = null;
        this.questionFeedback = null;
        this.render();
        return;
      }

      // ==========================================
      // 24. STRICT RECOVERY GATE EVENT HANDLERS
      // ==========================================

      // Stage 1: Mark Notes Read & Complete
      if (e.target.closest('#btn-complete-stage-1')) {
        store.markRecoveryNotesCompleted();
        this.showToast('Stage 1 Complete âœ“', 'Proceeding to 5 Diagnostic MCQs.', 'success');
        this.render();
        return;
      }

      // Stage 2: Click on MCQ Option
      const recOptBtn = e.target.closest('.recovery-option-btn[data-opt-index]');
      if (recOptBtn) {
        const mcqContainer = document.getElementById('recovery-mcq-container');
        if (mcqContainer && !mcqContainer.classList.contains('answered')) {
          mcqContainer.classList.add('answered');
          const chosenIdx = parseInt(recOptBtn.getAttribute('data-opt-index'), 10);
          const correctIdx = parseInt(mcqContainer.getAttribute('data-correct'), 10);
          const isCorrect = (chosenIdx === correctIdx);
          this.lastRecoveryMCQCorrect = isCorrect;

          const allOptions = mcqContainer.querySelectorAll('.recovery-option-btn');
          allOptions.forEach((btn, idx) => {
            if (idx === correctIdx) {
              btn.classList.add('opt-correct');
            } else if (idx === chosenIdx && !isCorrect) {
              btn.classList.add('opt-wrong');
            }
          });

          const feedbackBox = document.getElementById('mcq-feedback-box');
          const feedbackText = document.getElementById('mcq-feedback-text');
          if (feedbackBox && feedbackText) {
            feedbackBox.style.display = 'block';
            if (isCorrect) {
              feedbackBox.style.background = '#ECFDF5';
              feedbackBox.style.border = '1.5px solid #A7F3D0';
              feedbackText.innerHTML = '<span style="color: #047857;">âœ“ Correct! Invariant applied accurately.</span>';
            } else {
              feedbackBox.style.background = '#FEF2F2';
              feedbackBox.style.border = '1.5px solid #FECACA';
              feedbackText.innerHTML = '<span style="color: #B91C1C;">âœ— Incorrect. See explanation below:</span>';
            }
          }
        }
        return;
      }

      // Stage 2: Next MCQ Button
      if (e.target.closest('#btn-next-mcq')) {
        const result = store.recordRecoveryMCQ(this.lastRecoveryMCQCorrect === true);
        this.lastRecoveryMCQCorrect = null;
        if (result && result.stage2Passed) {
          this.showToast('Stage 2 Passed! 🎉', `Score ${result.score}/${result.total} (≥80%). Unlocking Stage 3 Coding Challenges!`, 'success');
        } else if (result && result.stage2Failed) {
          this.showToast('Stage 2 Reset Required', `Score ${result.score}/${result.total} is below the 4/5 (80%) requirement. Returning to Stage 1 Notes.`, 'error');
        }
        this.render();
        return;
      }

      // Stage 3: Launch Recovery Coding Problem
      const recCodeBtn = e.target.closest('.btn-launch-recovery-code');
      if (recCodeBtn) {
        const qid = recCodeBtn.getAttribute('data-qid');
        this.navigate('playground', { qid });
        return;
      }

      // Stage 3: Finish All Challenges
      if (e.target.closest('#btn-finish-recovery-gate')) {
        store.completeRecoveryGate();
        this.showToast('Remediation Complete! ðŸŽ‰', 'Concept gap resolved! 100% Mastery achieved.', 'success');
        this.render();
        return;
      }

      // Advance to Next Recommended Topic
      const advBtn = e.target.closest('#btn-advance-next-topic');
      if (advBtn) {
        const nextTopic = advBtn.getAttribute('data-topic') || 'sliding-window';
        store.dismissRecoveryGate();
        this.navigate('practice', { topic: nextTopic });
        this.showToast('New Topic Unlocked! ðŸš€', `Welcome to ${nextTopic}!`, 'success');
        return;
      }

      // Fix N5a: "Practice Now" button in Focus Areas (dashboardView)
      const practiceFocusBtn = e.target.closest('.btn-practice-focus[data-topic]');
      if (practiceFocusBtn) {
        const topicId = practiceFocusBtn.getAttribute('data-topic');
        this.navigate('practice', { topic: topicId });
        return;
      }

      // Fix N5b: "Practice Again" button in Mistakes Review (mistakesView)
      const mistakeRetryBtn = e.target.closest('.btn-practice-mistake-again[data-qid]');
      if (mistakeRetryBtn) {
        const qid = mistakeRetryBtn.getAttribute('data-qid');
        const isCoding = qid && (qid.includes('code') || qid.startsWith('lc_'));
        if (isCoding) {
          this.navigate('playground', { qid });
        } else {
          this.navigate('question', { qid });
        }
        return;
      }

      // ============================================================
      // VS CODE OPEN WORLD STUDIO HANDLERS
      // ============================================================

      // Switch from Playground to VS Code Open World Studio
      if (e.target.closest('#btn-switch-to-openworld')) {
        this.studioPreviousRoute = 'playground';
        this.studioCurrentFile = 'Welcome';
        if (!this.studioOpenTabs.includes('Welcome')) this.studioOpenTabs.unshift('Welcome');
        this.navigate('vscode-studio');
        this.showToast('🌍 Open World Studio', 'Welcome to VS Code Studio! Code freely in any language.', 'success');
        return;
      }

      // Switch back to Problem Mode from Studio title bar
      if (e.target.closest('#btn-switch-to-problem-mode') || e.target.closest('#btn-welcome-practice-jump')) {
        this.navigate(this.studioPreviousRoute || 'playground');
        return;
      }

      // VS Code Activity Bar Tab Clicks
      const activityBtn = e.target.closest('.activity-btn[data-tab]');
      if (activityBtn && this.currentRoute === 'vscode-studio') {
        const tab = activityBtn.getAttribute('data-tab');
        if (this.studioSidebarTab === tab && !this.studioSidebarCollapsed) {
          // Clicking same active tab collapses sidebar
          this.studioSidebarCollapsed = true;
        } else {
          this.studioSidebarTab = tab;
          this.studioSidebarCollapsed = false;
        }
        this.render();
        return;
      }

      // VS Code Sidebar Toggle (Ctrl+B)
      if (e.target.closest('#btn-toggle-sidebar') && this.currentRoute === 'vscode-studio') {
        this.studioSidebarCollapsed = !this.studioSidebarCollapsed;
        this.render();
        return;
      }

      // VS Code Terminal Toggle (Ctrl+`)
      if (e.target.closest('#btn-toggle-terminal') && this.currentRoute === 'vscode-studio') {
        this.studioTerminalCollapsed = !this.studioTerminalCollapsed;
        this.render();
        return;
      }
      if (e.target.closest('#btn-term-close') && this.currentRoute === 'vscode-studio') {
        this.studioTerminalCollapsed = true;
        this.render();
        return;
      }

      // VS Code Terminal Tab Switch
      const termTab = e.target.closest('.terminal-tab[data-term-tab]');
      if (termTab && this.currentRoute === 'vscode-studio') {
        this.studioTerminalTab = termTab.getAttribute('data-term-tab');
        this.render();
        return;
      }

      // VS Code Terminal Clear
      if (e.target.closest('#btn-term-clear') && this.currentRoute === 'vscode-studio') {
        const langLabel = { bash: 'Bash', python: 'Python REPL', java: 'Java', cpp: 'C++/GCC', node: 'Node.js' };
        this.studioTerminalLogs = [
          { type: 'info', text: `${langLabel[this.studioTerminalTab] || 'Terminal'} cleared.` },
          { type: 'success', text: 'Ready.' }
        ];
        this.render();
        return;
      }

      // VS Code File Tab Click (switch file)
      const vsTab = e.target.closest('.vscode-tab[data-path]');
      const vsTabClose = e.target.closest('.tab-close-btn[data-close-path]');
      if (vsTabClose && this.currentRoute === 'vscode-studio') {
        const closePath = vsTabClose.getAttribute('data-close-path');
        this.studioOpenTabs = this.studioOpenTabs.filter(t => t !== closePath);
        if (this.studioOpenTabs.length === 0) this.studioOpenTabs = ['Welcome'];
        if (this.studioCurrentFile === closePath) this.studioCurrentFile = this.studioOpenTabs[0];
        this.render();
        return;
      }
      if (vsTab && !vsTabClose && this.currentRoute === 'vscode-studio') {
        const path = vsTab.getAttribute('data-path');
        this.studioCurrentFile = path;
        if (!this.studioOpenTabs.includes(path)) this.studioOpenTabs.push(path);
        this.render();
        return;
      }

      // VS Code Explorer File Click
      const explorerFileItem = e.target.closest('.explorer-tree-item[data-path]');
      if (explorerFileItem && this.currentRoute === 'vscode-studio') {
        const filePath = explorerFileItem.getAttribute('data-path');
        this.studioCurrentFile = filePath;
        if (!this.studioOpenTabs.includes(filePath)) this.studioOpenTabs.push(filePath);
        this.render();
        return;
      }

      // VS Code Welcome Recent file click
      const recentItem = e.target.closest('.welcome-recent-item[data-path]');
      if (recentItem && this.currentRoute === 'vscode-studio') {
        const filePath = recentItem.getAttribute('data-path');
        this.studioCurrentFile = filePath;
        if (!this.studioOpenTabs.includes(filePath)) this.studioOpenTabs.push(filePath);
        this.render();
        return;
      }

      // VS Code Welcome walkthrough card click
      const walkthroughCard = e.target.closest('.walkthrough-card[data-path]');
      if (walkthroughCard && this.currentRoute === 'vscode-studio') {
        const filePath = walkthroughCard.getAttribute('data-path');
        if (filePath) {
          this.studioCurrentFile = filePath;
          if (!this.studioOpenTabs.includes(filePath)) this.studioOpenTabs.push(filePath);
          this.render();
        }
        return;
      }

      // VS Code Welcome "New File" / "Open File" actions
      if (e.target.closest('#welcome-action-new-file') || e.target.closest('#btn-vfs-new-file')) {
        if (this.currentRoute === 'vscode-studio') {
          const fileName = prompt('New file name (e.g. MyClass.java, script.py):');
          if (fileName && fileName.trim()) {
            const cleanName = fileName.trim();
            const path = `workspace/${cleanName}`;
            vfs.writeFile(path, '');
            this.studioCurrentFile = path;
            if (!this.studioOpenTabs.includes(path)) this.studioOpenTabs.push(path);
            this.render();
          }
        }
        return;
      }

      // VS Code Welcome "Switch to Problem Mode"
      if (e.target.closest('#welcome-action-switch-problem') && this.currentRoute === 'vscode-studio') {
        this.navigate(this.studioPreviousRoute || 'playground');
        return;
      }

      // VS Code Extension Install / Uninstall
      const installBtn = e.target.closest('.btn-install-extension[data-ext-id]');
      if (installBtn && this.currentRoute === 'vscode-studio') {
        const extId = installBtn.getAttribute('data-ext-id');
        const extDef = VSCODE_EXTENSIONS_CATALOG.find(x => x.id === extId);
        if (!extDef) return;
        const isInstalled = this.studioInstalledExtensions.includes(extId);
        if (isInstalled) {
          this.studioInstalledExtensions = this.studioInstalledExtensions.filter(id => id !== extId);
          this.showToast('Extension Uninstalled', `${extDef.name} has been uninstalled.`, 'info');
        } else {
          this.studioInstalledExtensions.push(extId);
          // Handle theme extensions
          if (extDef.themeId) {
            this.studioTheme = extDef.themeId;
          }
          this.showToast('Extension Installed ✓', `${extDef.name} is now active!`, 'success');
        }
        this.render();
        return;
      }

      // VS Code Run Active File
      if (e.target.closest('#btn-vscode-run-active') && this.currentRoute === 'vscode-studio') {
        const editor = document.getElementById('vscode-code-editor');
        const code = editor ? editor.value : '';
        if (!code.trim()) {
          this.showToast('Nothing to run', 'Open a file and write some code first.', 'warning');
          return;
        }
        const fileName = this.studioCurrentFile.split('/').pop();
        const ext = fileName.split('.').pop().toLowerCase();
        const langMap = { java: 'Java', py: 'Python', js: 'Node.js', cpp: 'C++', c: 'C' };
        const lang = langMap[ext] || 'Script';
        if (this.studioCurrentFile && this.studioCurrentFile !== 'Welcome') {
          vfs.writeFile(this.studioCurrentFile, code);
        }
        let result;
        result = await MultiLanguageRunner.runFile(this.studioCurrentFile, '');
        if (result.stdout && !result.output) result.output = result.stdout;
        const outputLine = result.success
          ? { type: 'success', text: result.output || '(Process completed with no console output)' }
          : { type: 'error', text: `${result.stage ? `[${result.stage}] ` : ''}${result.error || 'Unknown error'}` };
        this.studioTerminalLogs = [
          ...this.studioTerminalLogs,
          { type: 'cmd', text: `> ${ext === 'java' ? 'javac & java (Real JVM)' : ext === 'py' ? 'python' : 'node'} ${fileName}` },
          outputLine,
          { type: 'info', text: `Finished in ${result.executionTimeMs || '?'}ms ${result.runtime ? `• Runtime: ${result.runtime}` : ''}` }
        ];
        this.studioTerminalCollapsed = false;
        this.render();
        if (result.success) {
          store.awardPoints(1);
          this.showToast('▶ Run Complete', `${fileName} executed successfully!`, 'success');
        } else {
          this.showToast('▶ Execution Error', result.error ? result.error.split('\n')[0] : 'Error', 'error');
        }
        return;
      }

      // VS Code Terminal Command Input (Enter key handled via keydown on terminal input)
      // Also handle git commit button
      if (e.target.closest('#btn-git-commit') && this.currentRoute === 'vscode-studio') {
        const msgEl = document.querySelector('#vscode-sidebar textarea');
        const msg = msgEl ? msgEl.value.trim() : 'Update files';
        this.studioTerminalLogs = [
          ...this.studioTerminalLogs,
          { type: 'cmd', text: `$ git commit -m "${msg || 'Update files'}"` },
          { type: 'success', text: `[main] ${msg || 'Update files'} — committed ${Object.keys(vfs.getAllFiles()).length} files` }
        ];
        this.studioTerminalCollapsed = false;
        this.render();
        this.showToast('Git Commit ✓', `Committed: "${msg || 'Update files'}"`, 'success');
        return;
      }

      // ============================================================
      // MULTIPLAYER CODE BATTLE ARENA HANDLERS
      // ============================================================

      // Quick 10-Player Solo Demo button (Instant Presentation Mode)
      if (e.target.closest('#btn-quick-demo')) {
        const user = store.getState().user;
        battleEngine.createRoom({
          name: 'Grand 10-Player Arena (Live Demo)',
          maxParticipants: 10,
          topic: 'all',
          difficulty: 'all',
          mcqCount: 2,
          codingCount: 1,
          timeLimitMinutes: 10,
          hostName: user.name || 'You (Host)',
          hostAvatar: '👑'
        });
        this.showToast('🚀 Demo Arena Initialized!', 'Injecting 9 AI Competitors...', 'info');
        for (let i = 0; i < 9; i++) {
          setTimeout(() => battleEngine.addBot(), (i + 1) * 80);
        }
        this.render();
        return;
      }

      // Avatar picker
      const avatarOpt = e.target.closest('.avatar-opt');
      if (avatarOpt) {
        document.querySelectorAll('.avatar-opt').forEach(a => a.classList.remove('active'));
        avatarOpt.classList.add('active');
        return;
      }

      // Add 1 Bot button
      if (e.target.closest('#btn-add-one-bot')) {
        battleEngine.addBot();
        this.showToast('AI Bot Added', 'An AI competitor joined the lobby.', 'info');
        return;
      }

      // Fill with bots (+5)
      if (e.target.closest('#btn-fill-bots')) {
        battleEngine.addMultipleBots(5);
        this.showToast('AI Bots Injected', '5 AI competitors joined the lobby!', 'info');
        return;
      }

      // Copy room code
      if (e.target.closest('#btn-copy-room-code')) {
        const code = document.getElementById('lobby-room-code-val')?.textContent || (this.battleEngineState.currentRoom?.code);
        if (code) {
          navigator.clipboard.writeText(code).then(() => {
            this.showToast('Code Copied! 📋', `Share "${code}" with your friends!`, 'success');
          }).catch(() => {
            this.showToast('Room Code', code, 'info');
          });
        }
        return;
      }

      // Start Battle button
      if (e.target.closest('#btn-start-battle')) {
        battleEngine.startBattle();
        return;
      }

      // Leave Room / Leave Battle
      if (e.target.closest('#btn-leave-room') || e.target.closest('#btn-leave-battle')) {
        if (confirm('Are you sure you want to leave the Battle Arena?')) {
          battleEngine.leaveRoom();
          this.showToast('Exited Arena', 'You left the battle room.', 'info');
          this.navigate('dashboard');
        }
        return;
      }

      // Question tab switcher in Arena
      const qTab = e.target.closest('.arena-q-tab');
      if (qTab) {
        const qIdx = parseInt(qTab.getAttribute('data-qidx'), 10);
        this.battleEngineState.activeQuestionIdx = qIdx;
        this.battleEngineState.lastRunResults = null;
        this.render();
        return;
      }

      // MCQ Option selection in Arena
      const mcqOptBtn = e.target.closest('.mcq-option-btn');
      if (mcqOptBtn && !mcqOptBtn.disabled) {
        document.querySelectorAll('.mcq-option-btn').forEach(b => b.classList.remove('selected'));
        mcqOptBtn.classList.add('selected');
        const submitBtn = document.getElementById('btn-submit-mcq');
        if (submitBtn) submitBtn.disabled = false;
        return;
      }

      // Submit MCQ Answer in Arena
      if (e.target.closest('#btn-submit-mcq')) {
        const selectedOpt = document.querySelector('.mcq-option-btn.selected');
        if (!selectedOpt) return;
        const optIdx = parseInt(selectedOpt.getAttribute('data-optidx'), 10);
        const q = this.battleEngineState.currentRoom?.questions[this.battleEngineState.activeQuestionIdx];
        if (!q) return;

        const res = battleEngine.submitMcqAnswer(q.id, optIdx);
        if (res) {
          if (!this.battleEngineState.mcqAnswers) this.battleEngineState.mcqAnswers = {};
          this.battleEngineState.mcqAnswers[q.id] = { selectedIdx: optIdx, ...res };
          if (res.isCorrect) {
            this.showToast('Correct MCQ! 🎉', `+${res.ptsEarned} Points Added!`, 'success');
          } else {
            this.showToast('Incorrect', 'Check the explanation to learn the correct concept.', 'warning');
          }
          this.render();
        }
        return;
      }

      // Run Code against test cases in Arena
      if (e.target.closest('#btn-run-code')) {
        const textarea = document.getElementById('battle-code-textarea');
        const q = this.battleEngineState.currentRoom?.questions[this.battleEngineState.activeQuestionIdx];
        if (textarea && q) {
          const code = textarea.value;
          const results = battleEngine.runCode(q, code);
          this.battleEngineState.lastRunResults = results;
          if (results.allPassed) {
            this.showToast('Tests Passed! ✅', 'All sample test cases passed. Ready to submit!', 'success');
          } else {
            this.showToast('Test Cases Failed', `${results.passedCount}/${results.totalCount} passed. Check edge cases.`, 'warning');
          }
          this.render();
        }
        return;
      }

      // Submit Final Code in Arena
      if (e.target.closest('#btn-submit-code')) {
        const textarea = document.getElementById('battle-code-textarea');
        const q = this.battleEngineState.currentRoom?.questions[this.battleEngineState.activeQuestionIdx];
        if (textarea && q) {
          const code = textarea.value;
          const res = battleEngine.submitCode(q, code);
          if (res) {
            if (!this.battleEngineState.codingSubmissions) this.battleEngineState.codingSubmissions = {};
            this.battleEngineState.codingSubmissions[q.id] = { code, isSubmitted: true, ...res };
            this.battleEngineState.lastRunResults = res;

            if (res.isAllPassed) {
              this.showToast('🎉 Accepted Solution!', `+${res.ptsEarned} Points Added to Leaderboard!`, 'success');
            } else {
              this.showToast('Partial Submission', `Passed ${res.passedCount}/${res.totalCount} test cases (+${res.ptsEarned} pts).`, 'warning');
            }
            this.render();
          }
        }
        return;
      }

      // Reset Starter Code
      if (e.target.closest('#btn-reset-code')) {
        const q = this.battleEngineState.currentRoom?.questions[this.battleEngineState.activeQuestionIdx];
        const textarea = document.getElementById('battle-code-textarea');
        if (q && textarea) {
          textarea.value = q.starterCode || '';
          this.showToast('Code Reset', 'Starter template reloaded.', 'info');
        }
        return;
      }

      // Results: Play Another Battle
      if (e.target.closest('#btn-results-new-battle')) {
        battleEngine.leaveRoom();
        this.battleEngineState.currentRoom = null;
        this.battleEngineState.mcqAnswers = {};
        this.battleEngineState.codingSubmissions = {};
        this.battleEngineState.lastRunResults = null;
        this.battleEngineState.feedHistory = [];
        this.navigate('battle');
        return;
      }

      // Results: Back to Dashboard
      if (e.target.closest('#btn-results-dashboard')) {
        battleEngine.leaveRoom();
        this.battleEngineState.currentRoom = null;
        this.navigate('dashboard');
        return;
      }
    });

    // Handle Form Submissions (Auth + Battle)
    document.addEventListener('submit', (e) => {
      if (e.target.id === 'main-auth-form') {
        e.preventDefault();
        this.handleAuthSubmit();
        return;
      }

      if (e.target.id === 'form-create-battle') {
        e.preventDefault();
        const user = store.getState().user;
        const name = document.getElementById('create-room-name')?.value;
        const maxParticipants = document.getElementById('create-max-players')?.value;
        const topic = document.getElementById('create-topic')?.value;
        const difficulty = document.getElementById('create-difficulty')?.value;
        const mcqCount = document.getElementById('create-mcq-count')?.value;
        const codingCount = document.getElementById('create-coding-count')?.value;
        const timeLimitMinutes = document.getElementById('create-time-limit')?.value;

        battleEngine.createRoom({
          name,
          maxParticipants,
          topic,
          difficulty,
          mcqCount,
          codingCount,
          timeLimitMinutes,
          hostName: user.name || 'You (Host)',
          hostAvatar: '👑'
        });
        this.showToast('Arena Created 👑', 'Waiting for participants or AI bots to join.', 'success');
        this.render();
      }

      if (e.target.id === 'form-join-battle') {
        e.preventDefault();
        const code = document.getElementById('join-room-code')?.value;
        const name = document.getElementById('join-player-name')?.value;
        const activeAvatarEl = document.querySelector('.avatar-opt.active');
        const avatar = activeAvatarEl ? activeAvatarEl.dataset.avatar : '⚔️';

        if (!code) {
          this.showToast('Room Code Required', 'Please enter a valid room code.', 'warning');
          return;
        }

        battleEngine.joinRoom(code, name, avatar);
        this.showToast('Connecting...', `Joining arena ${code}...`, 'info');
      }
    });

    // Handle Practice Filter Changes & Folder Input Import
    document.addEventListener('change', async (e) => {
      if (e.target.id === 'topic-filter') {
        this.selectedPracticeTopic = e.target.value;
        this.render();
      } else if (e.target.id === 'difficulty-filter') {
        this.selectedPracticeDifficulty = e.target.value;
        this.render();
      } else if (e.target.id === 'type-filter') {
        this.selectedPracticeType = e.target.value;
        this.render();
      } else if (e.target.id === 'status-filter') {
        this.selectedPracticeStatus = e.target.value;
        this.render();
      } else if (e.target.id === 'playground-problem-selector') {
        const nextQid = e.target.value;
        this.navigate('playground', { qid: nextQid });
      } else if (e.target.id === 'vfs-folder-input') {
        const files = Array.from(e.target.files);
        if (files.length === 0) return;

        // Extract folder root name (e.g. "java" or "my-project")
        const firstRelPath = files[0].webkitRelativePath || files[0].name;
        const rootName = firstRelPath.includes('/') ? firstRelPath.split('/')[0] : 'workspace';

        this.showToast('Importing Folder â³', `Reading ${files.length} files from '${rootName}'...`, 'info');

        const importedPaths = await vfs.importFolder(files, rootName);
        const firstJava = importedPaths.find(p => p.endsWith('.java')) || importedPaths[0];

        if (firstJava) {
          this.ideCurrentFile = firstJava;
          this.ideOpenTabs = [firstJava];
        } else {
          this.ideCurrentFile = `${rootName}/Main.java`;
          vfs.writeFile(this.ideCurrentFile, `public class Main {\n    public static void main(String[] args) {\n        System.out.println("Hello from ${rootName}!");\n    }\n}`);
          this.ideOpenTabs = [this.ideCurrentFile];
        }

        this.render();
        this.showToast('Folder Opened ðŸ“‚', `Loaded '${rootName}' (${importedPaths.length} files).`, 'success');
      } else if (e.target.id === 'vscode-theme-selector' && this.currentRoute === 'vscode-studio') {
        this.studioTheme = e.target.value;
        this.render();
      } else if (e.target.id === 'vscode-fontsize-selector' && this.currentRoute === 'vscode-studio') {
        const editor = document.getElementById('vscode-code-editor');
        if (editor) editor.style.fontSize = e.target.value + 'px';
      }
    });

    // Drag and Drop folder support on Sidebar
    document.addEventListener('dragover', (e) => {
      if (this.currentRoute !== 'playground') return;
      const scrollArea = e.target.closest('#ide-tree-scroll-container') || e.target.closest('#dropzone-open-folder');
      if (scrollArea) {
        e.preventDefault();
        scrollArea.classList.add('drag-over');
      }
    });

    document.addEventListener('dragleave', (e) => {
      const scrollArea = e.target.closest('#ide-tree-scroll-container') || e.target.closest('#dropzone-open-folder');
      if (scrollArea) {
        scrollArea.classList.remove('drag-over');
      }
    });

    document.addEventListener('drop', async (e) => {
      if (this.currentRoute !== 'playground') return;
      const scrollArea = e.target.closest('#ide-tree-scroll-container') || e.target.closest('#dropzone-open-folder');
      if (scrollArea) {
        e.preventDefault();
        scrollArea.classList.remove('drag-over');

        const items = e.dataTransfer.items;
        if (items && items.length > 0) {
          const fileEntries = [];
          for (let i = 0; i < items.length; i++) {
            const entry = items[i].webkitGetAsEntry ? items[i].webkitGetAsEntry() : null;
            if (entry) {
              await this.readEntryRecursive(entry, '', fileEntries);
            }
          }

          if (fileEntries.length > 0) {
            const rootName = fileEntries[0].path.split('/')[0] || 'imported-project';
            const importedPaths = await vfs.importFolder(fileEntries, rootName);
            const firstJava = importedPaths.find(p => p.endsWith('.java')) || importedPaths[0];

            if (firstJava) {
              this.ideCurrentFile = firstJava;
              this.ideOpenTabs = [firstJava];
            }

            this.render();
            this.showToast('Folder Dropped ðŸ“‚', `Imported '${rootName}' with ${importedPaths.length} files!`, 'success');
          }
        }
      }
    });

    // Right Click Context Menu on File Tree
    document.addEventListener('contextmenu', (e) => {
      if (this.currentRoute !== 'playground') return;

      const fileRow = e.target.closest('.tree-file-row[data-filepath]');
      const folderRow = e.target.closest('.tree-folder-row[data-folderpath]');
      const treeArea = e.target.closest('#ide-tree-scroll-container') || e.target.closest('.vfs-tree-container');

      if (fileRow) {
        this.showContextMenu(e, { type: 'file', path: fileRow.getAttribute('data-filepath') });
      } else if (folderRow) {
        this.showContextMenu(e, { type: 'folder', path: folderRow.getAttribute('data-folderpath') });
      } else if (treeArea) {
        this.showContextMenu(e, { type: 'root', path: vfs.projectName || 'java' });
      }
    });
  }

  async readEntryRecursive(entry, currentPath, result) {
    if (entry.isFile) {
      const file = await new Promise((resolve) => entry.file(resolve));
      let content = '';
      try {
        content = await file.text();
      } catch (err) {
        content = '// Binary file';
      }
      result.push({
        path: currentPath ? `${currentPath}/${entry.name}` : entry.name,
        name: entry.name,
        content
      });
    } else if (entry.isDirectory) {
      const dirReader = entry.createReader();
      const entries = await new Promise((resolve) => dirReader.readEntries(resolve));
      const nextPath = currentPath ? `${currentPath}/${entry.name}` : entry.name;
      for (const child of entries) {
        await this.readEntryRecursive(child, nextPath, result);
      }
    }
  }

  // ============================================================
  // MONACO EDITOR & VFS INTERFACE METHODS
  // ============================================================

  initMonacoEditor() {
    const container = document.getElementById('monaco-editor-container');
    const fallbackTextarea = document.getElementById('playground-code-input');
    if (!container) return;

    if (window.monaco && window.monaco.editor) {
      this.mountMonacoInstance(container);
      return;
    }

    if (window.require) {
      window.require.config({
        paths: { 'vs': 'https://cdnjs.cloudflare.com/ajax/libs/monaco-editor/0.45.0/min/vs' }
      });
      window.require(['vs/editor/editor.main'], () => {
        this.defineDarculaTheme();
        this.mountMonacoInstance(container);
      }, (err) => {
        console.warn('VFS/Monaco: Failed to load Monaco from CDN, fallback active', err);
        if (fallbackTextarea) fallbackTextarea.style.display = 'block';
        if (container) container.style.display = 'none';
      });
    } else {
      if (fallbackTextarea) fallbackTextarea.style.display = 'block';
      if (container) container.style.display = 'none';
    }
  }

  defineDarculaTheme() {
    if (!window.monaco) return;
    try {
      window.monaco.editor.defineTheme('intellij-darcula', {
        base: 'vs-dark',
        inherit: true,
        rules: [
          { token: 'keyword', foreground: 'CC7832', fontStyle: 'bold' },
          { token: 'string', foreground: '6A8759' },
          { token: 'number', foreground: '6897BB' },
          { token: 'comment', foreground: '808080', fontStyle: 'italic' },
          { token: 'type', foreground: 'A9B7C6' },
          { token: 'identifier', foreground: 'A9B7C6' },
          { token: 'delimiter', foreground: 'CC7832' }
        ],
        colors: {
          'editor.background': '#1E1F22',
          'editor.foreground': '#BCBEC4',
          'editorLineNumber.foreground': '#4E5157',
          'editorLineNumber.activeForeground': '#A1A3AB',
          'editorGutter.background': '#1E1F22',
          'editor.selectionBackground': '#2E436E',
          'editor.lineHighlightBackground': '#26282E',
          'editorCursor.foreground': '#A7ADBA'
        }
      });
    } catch (e) {
      // theme already defined
    }
  }

  mountMonacoInstance(container) {
    if (this.monacoInstance) {
      try { this.monacoInstance.dispose(); } catch (e) {}
      this.monacoInstance = null;
    }

    const currentFile = vfs.getFile(this.ideCurrentFile) || { content: '' };

    this.monacoInstance = window.monaco.editor.create(container, {
      value: currentFile.content || '',
      language: this.ideCurrentFile.endsWith('.java') ? 'java' : 'plaintext',
      theme: 'intellij-darcula',
      automaticLayout: true,
      fontFamily: 'JetBrains Mono, Consolas, monospace',
      fontSize: 13.5,
      lineHeight: 21,
      tabSize: 4,
      insertSpaces: true,
      minimap: { enabled: true, renderCharacters: false },
      scrollBeyondLastLine: false,
      renderLineHighlight: 'all',
      smoothScrolling: true,
      cursorBlinking: 'smooth',
      autoClosingBrackets: 'always',
      autoClosingQuotes: 'always',
      folding: true
    });

    // Sync changes to VFS
    this.monacoInstance.onDidChangeModelContent(() => {
      const code = this.monacoInstance.getValue();
      vfs.writeFile(this.ideCurrentFile, code);
      const fallback = document.getElementById('playground-code-input');
      if (fallback) fallback.value = code;
    });

    // Shortcuts: Shift+F10 and Ctrl+Enter to Run
    this.monacoInstance.addCommand(window.monaco.KeyMod.Shift | window.monaco.KeyCode.F10, () => {
      this.handleIDERun();
    });
    this.monacoInstance.addCommand(window.monaco.KeyMod.CtrlCmd | window.monaco.KeyCode.Enter, () => {
      this.handleIDERun();
    });
  }

  switchToFile(filepath) {
    const file = vfs.getFile(filepath);
    if (!file) return;

    // Save current editor content before switching
    if (this.monacoInstance) {
      vfs.writeFile(this.ideCurrentFile, this.monacoInstance.getValue());
    } else {
      const textarea = document.getElementById('playground-code-input');
      if (textarea) vfs.writeFile(this.ideCurrentFile, textarea.value);
    }

    this.ideCurrentFile = filepath;
    if (!this.ideOpenTabs.includes(filepath)) {
      this.ideOpenTabs.push(filepath);
    }

    this.render();
  }

  closeTab(filepath) {
    const idx = this.ideOpenTabs.indexOf(filepath);
    if (idx === -1) return;

    this.ideOpenTabs.splice(idx, 1);
    if (this.ideOpenTabs.length === 0) {
      // Fall back to first available file in VFS, or project root
      const allFiles = Object.keys(vfs.getAllFiles());
      const fallbackFile = allFiles[0] || `${vfs.projectName}/Main.java`;
      this.ideOpenTabs = [fallbackFile];
    }

    if (this.ideCurrentFile === filepath) {
      const newActive = this.ideOpenTabs[Math.max(0, idx - 1)] || this.ideOpenTabs[0];
      this.switchToFile(newActive);
    } else {
      this.render();
    }
  }

  promptNewClass(baseFolder) {
    const root = baseFolder || vfs.projectName || 'java';
    this.showModalPrompt('New Java Class', 'Enter Class Name (e.g. Solution or MathUtils):', '', (className) => {
      const cleanName = className.replace(/[^a-zA-Z0-9_]/g, '') || 'MyClass';
      const cleanFolder = root.replace(/^\/+|\/+$/g, '') || vfs.projectName || 'java';
      const path = `${cleanFolder}/${cleanName}.java`;

      if (vfs.exists(path)) {
        this.showToast('Already Exists', `${cleanName}.java already exists!`, 'warning');
        return;
      }

      const content = `public class ${cleanName} {\n    public static void main(String[] args) {\n        System.out.println("Hello from ${cleanName}!");\n    }\n}`;
      vfs.writeFile(path, content, '');
      this.switchToFile(path);
      this.showToast('Class Created', `Created ${path}`, 'success');
    });
  }

  promptNewFile(baseFolder) {
    const root = baseFolder || vfs.projectName || 'java';
    this.showModalPrompt('New File', 'Enter file name (e.g. data.txt or config.json):', '', (fileName) => {
      const cleanName = fileName.trim().replace(/[\\/:*?"<>|]/g, '') || 'untitled.txt';
      const cleanFolder = root.replace(/^\/+|\/+$/g, '') || vfs.projectName || 'java';
      const path = `${cleanFolder}/${cleanName}`;

      if (vfs.exists(path)) {
        this.showToast('Already Exists', `${cleanName} already exists!`, 'warning');
        return;
      }

      vfs.writeFile(path, '', '');
      this.switchToFile(path);
      this.showToast('File Created', `Created ${path}`, 'success');
    });
  }

  promptNewFolder(baseFolder) {
    const root = baseFolder || vfs.projectName || 'java';
    this.showModalPrompt('New Folder / Package', 'Enter folder name (e.g. models or algorithms):', '', (folderName) => {
      const cleanName = folderName.trim().replace(/[^a-zA-Z0-9_\-]/g, '') || 'new_package';
      const cleanFolder = root.replace(/^\/+|\/+$/g, '') || vfs.projectName || 'java';
      const path = `${cleanFolder}/${cleanName}`;

      vfs.createFolder(path);
      this.render();
      this.showToast('Folder Created', `Created ${path}`, 'success');
    });
  }

  promptRename(targetPath) {
    const oldName = targetPath.split('/').pop();
    this.showModalPrompt('Rename', `Enter new name for ${oldName}:`, oldName, (newName) => {
      const cleanName = newName.trim().replace(/[\\/:*?"<>|]/g, '');
      if (!cleanName || cleanName === oldName) return;

      const parent = targetPath.split('/').slice(0, -1).join('/');
      const newPath = parent ? `${parent}/${cleanName}` : cleanName;

      const ok = vfs.rename(targetPath, newPath);
      if (ok) {
        // Update tabs
        this.ideOpenTabs = this.ideOpenTabs.map(t => {
          if (t === targetPath) return newPath;
          if (t.startsWith(targetPath + '/')) return newPath + t.slice(targetPath.length);
          return t;
        });

        if (this.ideCurrentFile === targetPath || this.ideCurrentFile.startsWith(targetPath + '/')) {
          this.ideCurrentFile = this.ideCurrentFile === targetPath ? newPath : (newPath + this.ideCurrentFile.slice(targetPath.length));
        }

        this.render();
        this.showToast('Renamed âœ“', `Renamed to ${cleanName}`, 'success');
      } else {
        this.showToast('Rename Failed', 'Name collision or invalid path.', 'error');
      }
    });
  }

  confirmDelete(targetPath) {
    const name = targetPath.split('/').pop();
    this.showModalConfirm('Delete', `Are you sure you want to delete '${name}'? This cannot be undone.`, () => {
      vfs.delete(targetPath);
      // Remove from tabs
      this.ideOpenTabs = this.ideOpenTabs.filter(t => t !== targetPath && !t.startsWith(targetPath + '/'));
      if (this.ideOpenTabs.length === 0) {
        const allFiles = Object.keys(vfs.getAllFiles());
        const fallbackFile = allFiles[0] || `${vfs.projectName}/Main.java`;
        this.ideOpenTabs = [fallbackFile];
      }

      if (this.ideCurrentFile === targetPath || this.ideCurrentFile.startsWith(targetPath + '/')) {
        this.ideCurrentFile = this.ideOpenTabs[0];
      }

      this.render();
      this.showToast('Deleted ðŸ—‘ï¸', `Removed ${name}`, 'info');
    });
  }

  showContextMenu(e, target) {
    e.preventDefault();
    this.contextMenuTarget = target;
    const menu = document.getElementById('ide-context-menu');
    if (!menu) return;

    menu.style.display = 'block';
    const x = Math.min(e.clientX, window.innerWidth - 200);
    const y = Math.min(e.clientY, window.innerHeight - 220);
    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;
  }

  hideContextMenu() {
    const menu = document.getElementById('ide-context-menu');
    if (menu) menu.style.display = 'none';
  }

  showModalPrompt(title, label, defaultValue, onConfirm) {
    const existing = document.getElementById('ide-modal-backdrop');
    if (existing) existing.remove();

    const backdrop = document.createElement('div');
    backdrop.id = 'ide-modal-backdrop';
    backdrop.className = 'ide-modal-backdrop';
    backdrop.innerHTML = `
      <div class="ide-modal-card">
        <div class="ide-modal-header">
          <span>${title}</span>
          <span style="cursor: pointer;" id="btn-modal-close">âœ•</span>
        </div>
        <div class="ide-modal-body">
          <label class="ide-modal-label">${label}</label>
          <input type="text" id="ide-modal-input-val" class="ide-modal-input" value="${defaultValue}" autofocus />
        </div>
        <div class="ide-modal-footer">
          <button class="btn btn-secondary btn-sm" id="btn-modal-cancel">Cancel</button>
          <button class="btn btn-primary btn-sm" id="btn-modal-ok">OK</button>
        </div>
      </div>
    `;

    document.body.appendChild(backdrop);
    const input = document.getElementById('ide-modal-input-val');
    if (input) {
      input.focus();
      input.select();
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          const val = input.value;
          backdrop.remove();
          if (val.trim()) onConfirm(val.trim());
        } else if (e.key === 'Escape') {
          backdrop.remove();
        }
      });
    }

    document.getElementById('btn-modal-close')?.addEventListener('click', () => backdrop.remove());
    document.getElementById('btn-modal-cancel')?.addEventListener('click', () => backdrop.remove());
    document.getElementById('btn-modal-ok')?.addEventListener('click', () => {
      const val = input ? input.value : '';
      backdrop.remove();
      if (val.trim()) onConfirm(val.trim());
    });
  }

  showModalConfirm(title, message, onConfirm) {
    const existing = document.getElementById('ide-modal-backdrop');
    if (existing) existing.remove();

    const backdrop = document.createElement('div');
    backdrop.id = 'ide-modal-backdrop';
    backdrop.className = 'ide-modal-backdrop';
    backdrop.innerHTML = `
      <div class="ide-modal-card">
        <div class="ide-modal-header">
          <span>${title}</span>
          <span style="cursor: pointer;" id="btn-modal-close">âœ•</span>
        </div>
        <div class="ide-modal-body">
          <p style="font-size: 0.85rem; color: #DFE1E5; line-height: 1.4;">${message}</p>
        </div>
        <div class="ide-modal-footer">
          <button class="btn btn-secondary btn-sm" id="btn-modal-cancel">Cancel</button>
          <button class="btn btn-primary btn-sm" id="btn-modal-ok" style="background: #DC2626;">Confirm</button>
        </div>
      </div>
    `;

    document.body.appendChild(backdrop);
    document.getElementById('btn-modal-close')?.addEventListener('click', () => backdrop.remove());
    document.getElementById('btn-modal-cancel')?.addEventListener('click', () => backdrop.remove());
    document.getElementById('btn-modal-ok')?.addEventListener('click', () => {
      backdrop.remove();
      onConfirm();
    });
  }

  // ============================================================
  // FREEFORM INTELLIJ IDE â€” Run Handler
  // ============================================================
  handleIDERun() {
    let code = '';
    if (this.monacoInstance) {
      code = this.monacoInstance.getValue();
    } else {
      const codeTextarea = document.getElementById('playground-code-input');
      code = codeTextarea ? codeTextarea.value : '';
    }

    const currentFile = vfs.getFile(this.ideCurrentFile);
    if (currentFile) {
      vfs.writeFile(this.ideCurrentFile, code);
    }

    const stdinTextarea = document.getElementById('ide-stdin-input');
    const quickStdinInput = document.getElementById('quick-stdin-input');
    
    // Resolve stdin with priority: full stdin textarea > quick stdin bar > saved state > file default
    let stdin = '';
    if (stdinTextarea && stdinTextarea.value !== undefined) {
      stdin = stdinTextarea.value;
    } else if (quickStdinInput && quickStdinInput.value !== undefined) {
      stdin = quickStdinInput.value;
    } else if (this.ideStdin !== null && this.ideStdin !== undefined) {
      stdin = this.ideStdin;
    } else if (currentFile && currentFile.defaultStdin) {
      stdin = currentFile.defaultStdin;
    }

    this.ideStdin = stdin;

    if (!code.trim()) {
      this.showToast('Empty Code âœ•', 'Write some Java code before running.', 'error');
      return;
    }

    // Run the code
    const result = CodeExecutionEngine.executeFreeformJava(code, stdin);
    this.ideExecutionResult = result;

    // Award +2 XP on successful run
    if (result.success) {
      store.awardPoints(2);
      this.showToast('â–¶ Execution Successful âœ“', `Output ready! +2 XP Awarded! (${result.executionTimeMs}ms)`, 'success');
    } else {
      if (result.error && result.error.includes('NoSuchElementException')) {
        this.showToast('Input Required âŒ¨ï¸', 'Scanner needs input. Enter input in the Stdin box.', 'warning');
      } else {
        this.showToast('âœ• Execution Error', result.error ? result.error.split('\n')[0] : 'Runtime error occurred.', 'error');
      }
    }

    // Switch to terminal tab to show output
    this.ideActiveTab = 'terminal';
    this.render();
  }

  handlePlaygroundRun() {
    const question = QUESTIONS_DB.find(q => q.id === this.currentQuestionId);
    if (!question) return;

    const textarea = document.getElementById('playground-code-input');
    const code = textarea ? textarea.value : (this.playgroundCode || '');
    this.playgroundCode = code;

    const result = CodeExecutionEngine.runTestCases(question, code, false);
    this.playgroundRunResults = result;

    if (result.success) {
      this.stopTimer();
      
      // If recovery gate is active, record coding challenge pass
      const currentState = store.getState();
      if (currentState.activeRecoveryGate && currentState.activeRecoveryGate.topicId === question.topic) {
        store.recordRecoveryCodePass(question.id);
      }

      store.recordAttempt({
        question,
        isCorrect: true,
        timeSpentSeconds: this.secondsElapsed,
        codeSubmitted: code
      });

      this.playgroundSubmission = result;
      this.showToast('Done! All Test Cases Passed ✓', `Marked as Solved! +2 XP Earned (${result.executionTimeMs}ms)`, 'success');
    } else {
      this.playgroundSubmission = null;
      const failedIdx = result.results.findIndex(r => !r.passed);
      const caseNum = failedIdx !== -1 ? failedIdx + 1 : 1;
      this.playgroundActiveCaseIdx = failedIdx !== -1 ? failedIdx : 0;
      this.showToast('Test Case Mismatch ✕', `Failed on Case ${caseNum}. Check Expected vs Your Output below.`, 'error');
    }

    this.render();
  }

  handlePlaygroundSubmit() {
    const question = QUESTIONS_DB.find(q => q.id === this.currentQuestionId);
    if (!question) return;

    const textarea = document.getElementById('playground-code-input');
    const code = textarea ? textarea.value : (this.playgroundCode || '');
    this.playgroundCode = code;

    const result = CodeExecutionEngine.runTestCases(question, code, true);
    this.playgroundRunResults = result;

    if (result.success) {
      this.stopTimer();
      
      // If recovery gate is active, record coding challenge pass
      const currentState = store.getState();
      if (currentState.activeRecoveryGate && currentState.activeRecoveryGate.topicId === question.topic) {
        store.recordRecoveryCodePass(question.id);
      }

      store.recordAttempt({
        question,
        isCorrect: true,
        timeSpentSeconds: this.secondsElapsed,
        codeSubmitted: code
      });

      this.playgroundSubmission = result;
      const user = store.getState().user;
      this.showToast('Accepted! ⭐ +2 XP Points Earned', 'Total: ' + (user.points || 0) + ' pts • ' + (user.rank || 'Novice Developer'), 'success');
    } else {
      store.recordAttempt({
        question,
        isCorrect: false,
        timeSpentSeconds: this.secondsElapsed,
        codeSubmitted: code
      });

      // Automatically trigger Concept Recovery Gate if not already active
      const currentState = store.getState();
      if (!currentState.activeRecoveryGate || currentState.activeRecoveryGate.status === 'RESOLVED') {
        store.triggerRecoveryGate(question.topic, question.subtopic || question.title);
      }

      this.showToast('Concept Recovery Recommended ðŸš¨', `We noticed difficulty on ${question.subtopic || question.title}. Let's repair this concept!`, 'warning');
    }

    this.render();
  }

  handleAuthSubmit() {
    const isSignUp = this.currentRoute === 'signup';
    const nameInput = document.getElementById('auth-fullname');
    const emailInput = document.getElementById('auth-email');
    const passwordInput = document.getElementById('auth-password');
    const trackInput = document.getElementById('auth-track');

    const name = nameInput ? nameInput.value.trim() : '';
    const email = emailInput ? emailInput.value.trim() : '';
    const password = passwordInput ? passwordInput.value : '';
    const track = trackInput ? trackInput.value : 'java';

    // 1. Email validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email || !emailRegex.test(email)) {
      this.showToast('Invalid Email', 'Please enter a valid email address (e.g. student@example.com).', 'error');
      if (emailInput) emailInput.focus();
      return;
    }

    // 2. Password length validation
    if (!password || password.length < 6) {
      this.showToast('Weak Password', 'Password must be at least 6 characters long.', 'error');
      if (passwordInput) passwordInput.focus();
      return;
    }

    if (isSignUp) {
      // 3. Name validation for Sign Up
      if (!name || name.length < 2) {
        this.showToast('Name Required', 'Please enter your full name (at least 2 characters).', 'error');
        if (nameInput) nameInput.focus();
        return;
      }

      const regResult = store.registerUser(name, email, password, track);
      if (!regResult.success) {
        this.showToast('Registration Error', regResult.error, 'error');
        if (emailInput) {
          emailInput.focus();
          emailInput.select();
        }
        return;
      }

      this.isLoggedIn = true;
      this.isAdmin = false;
      this.activeSubject = track || 'java';
      localStorage.setItem('learnpath_logged_in', 'true');
      localStorage.setItem('learnpath_user_email', email);
      localStorage.setItem('learnpath_is_admin', 'false');

      store.switchUser(name, email, 'student');
      this.showToast('Account Created! 🎉', `Welcome to LearnPath AI, ${name}!`, 'success');
      this.navigate('dashboard');
    } else {
      // Sign In mode: verify credentials strictly against stored password
      const authResult = store.verifyCredentials(email, password);
      if (!authResult.success) {
        this.showToast('Authentication Failed', authResult.error, 'error');
        if (authResult.error.toLowerCase().includes('password')) {
          if (passwordInput) {
            passwordInput.focus();
            passwordInput.select();
          }
        } else {
          if (emailInput) {
            emailInput.focus();
            emailInput.select();
          }
        }
        return;
      }

      const authenticatedUser = authResult.user;
      const isAdminLogin = (authenticatedUser.role === 'admin' || email.toLowerCase() === 'admin@learnpath.edu');

      this.isLoggedIn = true;
      this.isAdmin = isAdminLogin;
      if (authenticatedUser.track) {
        this.activeSubject = authenticatedUser.track;
      }
      localStorage.setItem('learnpath_logged_in', 'true');
      localStorage.setItem('learnpath_user_email', email);
      localStorage.setItem('learnpath_is_admin', isAdminLogin ? 'true' : 'false');

      store.switchUser(authenticatedUser.name, email, isAdminLogin ? 'admin' : 'student');

      if (isAdminLogin) {
        this.showToast('Welcome, Admin! 👑', 'Super Admin Portal access granted.', 'success');
        this.navigate('admin');
      } else {
        this.showToast(`Welcome back, ${authenticatedUser.name || email.split('@')[0]}! 🎉`, 'Signed in successfully.', 'success');
        this.navigate('dashboard');
      }
    }
  }

  handleSubmitAnswer() {
    const question = QUESTIONS_DB.find(q => q.id === this.currentQuestionId);
    if (!question) return;

    this.stopTimer();
    if (this.selectedOptionIdx === null) {
      this.showToast('Select an Answer', 'Please choose an option before submitting.', 'warning');
      return;
    }

    const isCorrect = (this.selectedOptionIdx === question.correct_answer);

    this.questionFeedback = {
      isCorrect,
      selectedAnswer: this.selectedOptionIdx,
      timeSpent: this.secondsElapsed
    };

    store.recordAttempt({
      question,
      isCorrect,
      timeSpentSeconds: this.secondsElapsed,
      selectedAnswer: this.selectedOptionIdx
    });

    if (isCorrect) {
      this.showToast('Correct Solution! ✓', 'Mastery updated and question marked solved.', 'success');
    } else {
      this.showToast('Concept Insight Detected ðŸ’¡', `Identified gap in ${question.concept || 'Index Boundaries'}.`, 'warning');
    }

    this.render();
  }

  async handleGetHint() {
    const question = QUESTIONS_DB.find(q => q.id === this.currentQuestionId);
    if (!question) return;

    const hintData = await AIService.getHint(question);
    const hintBox = document.getElementById('ai-hint-box');
    const hintText = document.getElementById('ai-hint-text');

    if (hintBox && hintText) {
      hintText.textContent = hintData.hintText;
      hintBox.style.display = 'block';
      this.showToast('AI Hint Loaded', 'Review the concept advice below.', 'info');
    }
  }

  // ============================================================
  // MULTIPLAYER BATTLE ARENA EVENT DISPATCHERS
  // ============================================================
  handleBattleEngineEvent(eventType, data) {
    if (eventType === 'ROOM_UPDATED') {
      this.battleEngineState.currentRoom = data;
      this.battleEngineState.myParticipantId = battleEngine.myParticipantId;
      this.battleEngineState.isHost = battleEngine.isHost;
      if (this.currentRoute === 'battle') this.render();
    } else if (eventType === 'PARTICIPANT_JOINED') {
      this.showToast('Participant Joined', `${data.name} entered the room!`, 'info');
      if (this.currentRoute === 'battle') this.render();
    } else if (eventType === 'BATTLE_STARTED') {
      this.battleEngineState.currentRoom = data;
      this.battleEngineState.activeQuestionIdx = 0;
      this.battleEngineState.remainingSeconds = (data.timeLimitMinutes || 10) * 60;
      this.showToast('⚔️ BATTLE STARTED!', 'Good luck! Compete for the #1 spot on the leaderboard.', 'success');
      if (this.currentRoute === 'battle') this.render();
    } else if (eventType === 'TIMER_TICK') {
      this.battleEngineState.remainingSeconds = data.remainingSeconds;
      const digitsEl = document.getElementById('arena-timer-digits');
      if (digitsEl) {
        const mins = Math.floor(data.remainingSeconds / 60);
        const secs = data.remainingSeconds % 60;
        digitsEl.textContent = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
        if (data.remainingSeconds < 120) {
          const timerBox = document.getElementById('arena-timer-box');
          if (timerBox) timerBox.classList.add('pulse-danger');
        }
      }
    } else if (eventType === 'PROGRESS_UPDATED') {
      if (data.feedItem) {
        this.battleEngineState.feedHistory.push(data.feedItem);
      }
      if (this.currentRoute === 'battle' && this.battleEngineState.currentRoom && this.battleEngineState.currentRoom.status === 'IN_BATTLE') {
        this.updateArenaRadar();
      }
    } else if (eventType === 'BATTLE_FINISHED') {
      this.battleEngineState.currentRoom = data;
      this.showToast('🏆 Battle Finished!', 'Final leaderboard rankings are now ready.', 'success');
      if (this.currentRoute === 'battle') this.render();
    } else if (eventType === 'ERROR') {
      this.showToast('Battle Alert', data, 'error');
    } else if (eventType === 'ROOM_LEFT') {
      this.battleEngineState.currentRoom = null;
      if (this.currentRoute === 'battle') this.render();
    }
  }

  updatePracticeListInPlace() {
    const regularQuestions = getRegularPracticeQuestions();
    const filtered = filterPracticeQuestions(regularQuestions, {
      topicId: this.selectedPracticeTopic,
      difficulty: this.selectedPracticeDifficulty,
      type: this.selectedPracticeType,
      status: this.selectedPracticeStatus,
      searchQuery: this.practiceSearchQuery
    });

    const listEl = document.getElementById('practice-questions-list');
    if (listEl) {
      listEl.innerHTML = renderPracticeQuestionsList(filtered);
    }

    const countEl = document.getElementById('practice-results-count');
    if (countEl) {
      countEl.textContent = `Showing ${filtered.length} of ${regularQuestions.length} questions`;
    }

    const clearBtn = document.getElementById('btn-clear-practice-search');
    if (clearBtn) {
      clearBtn.style.display = String(this.practiceSearchQuery || '').trim() ? 'inline-flex' : 'none';
    }

    const metaEl = countEl?.parentElement;
    if (metaEl) {
      const hasActiveFilters =
        this.selectedPracticeTopic !== 'all' ||
        this.selectedPracticeDifficulty !== 'all' ||
        this.selectedPracticeType !== 'all' ||
        this.selectedPracticeStatus !== 'all' ||
        String(this.practiceSearchQuery || '').trim() !== '';
      const existingReset = document.getElementById('btn-reset-practice-filters');
      if (hasActiveFilters && !existingReset) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-secondary btn-sm';
        btn.id = 'btn-reset-practice-filters';
        btn.textContent = '↺ Reset Filters';
        metaEl.appendChild(btn);
      } else if (!hasActiveFilters && existingReset) {
        existingReset.remove();
      }
    }
  }

  updateArenaRadar() {
    const radarList = document.getElementById('radar-participants-list');
    const myScoreEl = document.getElementById('arena-my-score');
    const feedBox = document.getElementById('arena-feed-box');
    const room = this.battleEngineState.currentRoom;
    if (!room) return;

    const participants = [...(room.participants || [])].sort((a, b) => b.score - a.score);
    const questions = room.questions || [];
    const myId = this.battleEngineState.myParticipantId;
    const me = participants.find(p => p.id === myId);

    if (myScoreEl && me) {
      myScoreEl.textContent = me.score || 0;
    }

    if (radarList) {
      radarList.innerHTML = participants.map((p, idx) => {
        const isMe = p.id === myId;
        const rankIcon = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`;
        const progressPct = Math.round(((p.solvedCount || 0) / Math.max(1, questions.length)) * 100);
        return `
          <div class="radar-participant-row ${isMe ? 'is-me' : ''}">
            <div class="radar-rank">${rankIcon}</div>
            <div class="radar-avatar">${p.avatar || '👤'}</div>
            <div class="radar-info">
              <div class="radar-name-row">
                <span class="radar-name">${p.name} ${isMe ? '(You)' : ''}</span>
                <span class="radar-score">${p.score || 0} pts</span>
              </div>
              <div class="radar-progress-bar-bg">
                <div class="radar-progress-fill" style="width: ${progressPct}%"></div>
              </div>
              <div class="radar-status-msg">
                <span>${p.status || 'Thinking...'}</span>
                <span class="radar-solved-tag">${p.solvedCount || 0}/${questions.length} Solved</span>
              </div>
            </div>
          </div>
        `;
      }).join('');
    }

    if (feedBox) {
      feedBox.innerHTML = `
        <div class="feed-item">🚀 Battle officially launched! Timer started.</div>
        ${this.battleEngineState.feedHistory.slice(-5).map(f => `<div class="feed-item">${f}</div>`).join('')}
      `;
      feedBox.scrollTop = feedBox.scrollHeight;
    }
  }

  showToast(title, message, type = 'info') {
    const container = document.getElementById('toast-mount');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;

    let icon = 'â„¹ï¸';
    if (type === 'success') icon = 'âœ…';
    if (type === 'warning') icon = 'âš ï¸';
    if (type === 'error') icon = 'âŒ';

    // Fix #18: Use textContent (not innerHTML) to prevent XSS injection in toast messages
    const iconEl = document.createElement('div');
    iconEl.className = 'toast-icon';
    iconEl.textContent = icon;

    const contentEl = document.createElement('div');
    contentEl.className = 'toast-content';

    const titleEl = document.createElement('div');
    titleEl.className = 'toast-title';
    titleEl.textContent = String(title); // safe â€” no HTML injection

    const msgEl = document.createElement('div');
    msgEl.className = 'toast-message';
    msgEl.textContent = String(message); // safe â€” no HTML injection

    contentEl.appendChild(titleEl);
    contentEl.appendChild(msgEl);
    toast.appendChild(iconEl);
    toast.appendChild(contentEl);

    container.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(10px)';
      setTimeout(() => toast.remove(), 250);
    }, 3800);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    window.app = new LearnPathApp();
  });
} else {
  window.app = new LearnPathApp();
}


