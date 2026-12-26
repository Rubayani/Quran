// Main SPA Entry & Shell Controller for Mihrab (مِحراب)

import { api, setUnauthorizedHandler } from './api.js';
import { esc, formatHijriDate, ICONS, toast, todayLocalStr } from './utils.js';
import { renderAuthScreen, renderPublicParentCard } from './views/auth.js';
import { renderDashboardView } from './views/dashboard.js';
import { renderExamsView } from './views/exams.js';
import { renderPlansView } from './views/plans.js';
import { renderReportsView } from './views/reports.js';
import { renderSessionView } from './views/session.js';
import { renderStarsView } from './views/stars.js';
import { openStudentFormModal, openStudentProfileDrawer, renderStudentsView } from './views/students.js';

const NAV_ITEMS = [
  { id: 'session', label: 'جلسة اليوم', icon: ICONS.session, mobile: true },
  { id: 'dashboard', label: 'لوحة المتابعة', icon: ICONS.dashboard, mobile: true },
  { id: 'students', label: 'الطلاب', icon: ICONS.students, mobile: true },
  { id: 'plans', label: 'الخطط والأجزاء', icon: ICONS.plans, mobile: true },
  { id: 'exams', label: 'الاختبارات', icon: ICONS.exams, mobile: true },
  { id: 'stars', label: 'لوحة الشرف', icon: ICONS.stars, mobile: false },
  { id: 'reports', label: 'التقارير والإعدادات', icon: ICONS.reports, mobile: true }
];

const VIEW_RENDERERS = {
  session: renderSessionView,
  dashboard: renderDashboardView,
  students: renderStudentsView,
  plans: renderPlansView,
  exams: renderExamsView,
  stars: renderStarsView,
  reports: renderReportsView
};

const state = {
  teacher: null,
  today: todayLocalStr(),
  sessionDate: null,
  route: 'session',
  renderSeq: 0
};

const root = document.getElementById('app');

function getPublicTokenFromUrl() {
  const url = new URL(window.location.href);
  const queryToken = url.searchParams.get('p');
  if (queryToken) return queryToken;
  const match = url.pathname.match(/^\/p\/([a-z0-9_-]+)$/i);
  return match ? match[1] : null;
}

function getRouteFromHash() {
  const raw = window.location.hash.replace(/^#\/?/, '').trim();
  return raw && VIEW_RENDERERS[raw] ? raw : 'session';
}

function toggleTheme() {
  const html = document.documentElement;
  const isDark = html.getAttribute('data-theme') === 'dark';
  if (isDark) {
    html.removeAttribute('data-theme');
    localStorage.setItem('qh_theme', 'light');
  } else {
    html.setAttribute('data-theme', 'dark');
    localStorage.setItem('qh_theme', 'dark');
  }
  updateThemeButtonIcon();
}

function updateThemeButtonIcon() {
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
    btn.innerHTML = isDark ? ICONS.sun : ICONS.moon;
    btn.title = isDark ? 'التبديل للوضع النهاري' : 'التبديل للوضع الليلي';
  });
}

const ctx = {
  state,
  navigate(route) {
    if (!VIEW_RENDERERS[route]) route = 'session';
    state.route = route;
    if (window.location.hash !== `#${route}`) {
      history.pushState(null, '', `#${route}`);
    }
    window.scrollTo(0, 0);
    renderCurrentRoute();
  },
  openStudentModal(student, onSaved) {
    openStudentFormModal(student, onSaved);
  },
  openStudentProfile(studentId, onMutated) {
    openStudentProfileDrawer(studentId, ctx, onMutated);
  },
  refreshShell() {
    renderShell();
    renderCurrentRoute();
  }
};

function renderShell() {
  const t = state.teacher;
  const activeMeta = NAV_ITEMS.find((n) => n.id === state.route) || NAV_ITEMS[0];

  root.innerHTML = `
    <div class="shell">
      <aside class="sidebar">
        <div class="brand">
          <img src="/favicon.svg" alt="" class="brand-icon" />
          <div style="min-width:0;">
            <div class="brand-name">مِحراب</div>
            <div class="brand-sub" title="${esc(t.halaqah_name)}">${esc(t.halaqah_name)}</div>
          </div>
        </div>

        <nav class="nav-list" aria-label="التنقل الرئيسي">
          ${NAV_ITEMS.map(
            (item) => `
              <button type="button" class="nav-item ${state.route === item.id ? 'active' : ''}" data-nav="${item.id}">
                ${item.icon}
                <span>${item.label}</span>
              </button>
            `
          ).join('')}
        </nav>

        <div class="sidebar-footer">
          <div class="teacher-chip">
            <div style="min-width:0;">
              <div class="teacher-chip-name">${esc(t.display_name)}</div>
              <div class="teacher-chip-role">${esc(t.mosque_name || 'معلم الحلقة')}</div>
            </div>
            <div class="sidebar-actions">
              <button type="button" class="btn btn-ghost btn-icon" data-theme-toggle title="تبديل المظهر"></button>
              <button type="button" class="btn btn-ghost btn-icon" id="btn-logout" title="تسجيل الخروج">${ICONS.logout}</button>
            </div>
          </div>
        </div>
      </aside>

      <div class="main-area">
        <header class="topbar">
          <div class="topbar-title-wrap">
            <h1 class="topbar-title" id="topbar-title">${activeMeta.label}</h1>
            <span class="topbar-date">${esc(formatHijriDate(state.today))}</span>
          </div>
          <div class="topbar-actions">
            <button type="button" class="btn btn-ghost btn-icon" data-theme-toggle title="تبديل المظهر"></button>
            <button type="button" class="btn btn-secondary btn-sm" id="topbar-stars-btn" title="لوحة الشرف">
              ${ICONS.stars}
              <span>الشرف</span>
            </button>
            <button type="button" class="btn btn-ghost btn-icon" id="topbar-logout-mobile" title="تسجيل الخروج">${ICONS.logout}</button>
          </div>
        </header>

        <main id="view-container" class="page-content"></main>
      </div>

      <nav class="mobile-nav" aria-label="التنقل السريع">
        ${NAV_ITEMS.filter((i) => i.mobile)
          .map(
            (item) => `
              <button type="button" class="${state.route === item.id ? 'active' : ''}" data-nav="${item.id}">
                ${item.icon}
                <span>${item.label.split(' ')[0]}</span>
              </button>
            `
          )
          .join('')}
      </nav>
    </div>
  `;

  updateThemeButtonIcon();

  root.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => ctx.navigate(btn.dataset.nav));
  });

  root.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
    btn.addEventListener('click', toggleTheme);
  });

  root.querySelector('#topbar-stars-btn')?.addEventListener('click', () => ctx.navigate('stars'));

  const doLogout = async () => {
    try {
      await api.logout();
    } catch {}
    state.teacher = null;
    toast('تم تسجيل الخروج', 'info');
    renderAuthScreen(root, {
      needsSetup: false,
      onAuthenticated: handleAuthenticated
    });
  };

  root.querySelector('#btn-logout')?.addEventListener('click', doLogout);
  root.querySelector('#topbar-logout-mobile')?.addEventListener('click', doLogout);
}

async function renderCurrentRoute() {
  const container = document.getElementById('view-container');
  if (!container) return;

  const seq = ++state.renderSeq;
  const activeMeta = NAV_ITEMS.find((n) => n.id === state.route) || NAV_ITEMS[0];
  const titleEl = document.getElementById('topbar-title');
  if (titleEl) titleEl.textContent = activeMeta.label;

  document.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.nav === state.route);
  });

  const renderer = VIEW_RENDERERS[state.route] || renderSessionView;
  // Mount into an isolated host and only attach if this navigation is still latest
  const host = document.createElement('div');
  host.style.display = 'contents';
  container.replaceChildren(host);
  await renderer(host, ctx);
  if (seq !== state.renderSeq && host.isConnected) {
    host.remove();
  }
}

function handleAuthenticated(teacher, serverToday) {
  state.teacher = teacher;
  if (serverToday) state.today = serverToday;
  state.route = getRouteFromHash();
  if (window.location.hash !== `#${state.route}`) {
    history.replaceState(null, '', `#${state.route}`);
  }
  renderShell();
  renderCurrentRoute();
}

function syncRouteFromHistory() {
  if (!state.teacher) return;
  const next = getRouteFromHash();
  if (next !== state.route) {
    state.route = next;
    renderCurrentRoute();
  }
}

window.addEventListener('hashchange', syncRouteFromHistory);
window.addEventListener('popstate', syncRouteFromHistory);

setUnauthorizedHandler(() => {
  state.teacher = null;
  renderAuthScreen(root, {
    needsSetup: false,
    onAuthenticated: handleAuthenticated
  });
});

async function boot() {
  // Check if this is a public read-only parent card link (/p/<token> or /?p=<token>)
  const publicToken = getPublicTokenFromUrl();
  if (publicToken) {
    await renderPublicParentCard(root, publicToken);
    return;
  }

  try {
    const status = await api.authStatus();
    if (status.today) state.today = status.today;

    if (status.needsSetup) {
      renderAuthScreen(root, {
        needsSetup: true,
        onAuthenticated: handleAuthenticated
      });
      return;
    }

    if (status.authenticated && status.teacher) {
      handleAuthenticated(status.teacher, status.today);
      return;
    }

    renderAuthScreen(root, {
      needsSetup: false,
      onAuthenticated: handleAuthenticated
    });
  } catch (err) {
    root.innerHTML = `
      <div class="boot-screen">
        <p class="boot-title">تعذّر الاتصال بالخادم</p>
        <p class="boot-sub">${esc(err.message || 'تأكد من ربط قاعدة بيانات Cloudflare D1')}</p>
        <button type="button" class="btn btn-primary" onclick="location.reload()">إعادة المحاولة</button>
      </div>
    `;
  }
}

boot();
