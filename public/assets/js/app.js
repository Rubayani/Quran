// Step 1 SPA Controller: Platform Admin Dashboard, Supervisor Dashboard, and Teacher Workspace

import { api, setUnauthorizedHandler } from './api.js';
import { closeModal, esc, ICONS, openModal, toast } from './ui.js';

const root = document.getElementById('app');
const state = {
  user: null,
  supervisorTab: 'halaqahs' // 'halaqahs' | 'teachers'
};

const ROLE_LABELS = {
  platform_admin: 'مدير المنصة',
  supervisor: 'مشرف الحلقات',
  teacher: 'معلم الحلقة'
};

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
  syncThemeIcons();
}

function syncThemeIcons() {
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
    btn.innerHTML = isDark ? ICONS.sun : ICONS.moon;
    btn.title = isDark ? 'الوضع النهاري' : 'الوضع الليلي';
  });
}

// ── Auth Screen (Setup Platform Admin / Unified Login) ──────────────────────
function renderAuth(needsSetup) {
  root.innerHTML = `
    <div class="auth-page">
      <section class="auth-hero">
        <div style="display:flex;align-items:center;gap:12px;">
          <img src="/favicon.svg" alt="" width="44" height="44" />
          <div>
            <div class="font-quran" style="font-size:24px;font-weight:700;line-height:1.1;">مِحراب التحفيظ</div>
            <div style="font-size:12.5px;opacity:.82;">منصة إدارة حلقات تحفيظ القرآن الكريم</div>
          </div>
        </div>

        <div style="margin:32px 0;">
          <p class="auth-hadith">« خَيْرُكُمْ مَنْ تَعَلَّمَ الْقُرْآنَ وَعَلَّمَهُ »</p>
          <p style="margin:0 0 18px;font-size:12.5px;color:#ebd09d;opacity:.85;">حديث شريف — رواه البخاري</p>
          <p style="margin:0;font-size:14.5px;line-height:1.8;opacity:.88;max-width:430px;">
            نظام متعدد الحلقات: مدير المنصة ينشئ الجهات وحسابات المشرفين، والمشرف يدير حلقاته ومعلميه، وكل معلم يتابع طلابه ونقاطهم.
          </p>
        </div>

        <div style="font-size:12.5px;opacity:.75;">الخطوة 1 — الإدارة والمشرفون والمعلمون (Cloudflare D1)</div>
      </section>

      <section class="auth-card-wrap">
        <form id="auth-form" class="auth-card">
          ${
            needsSetup
              ? `
                <div>
                  <span class="badge badge-gold">إعداد المنصة لأول مرة</span>
                  <h1 style="margin:8px 0 4px;font-size:21px;">إنشاء حساب مدير المنصة</h1>
                  <p style="margin:0;font-size:13.5px;color:var(--ink-secondary);">
                    هذا الحساب يمنحك لوحة التحكم لإنشاء حلقات تحفيظ جديدة وحسابات مشرفيها.
                  </p>
                </div>
                <div class="field">
                  <label for="f-name">الاسم</label>
                  <input id="f-name" name="display_name" class="input" required placeholder="مثال: أ. عبدالرحمن" />
                </div>
                <div class="field">
                  <label for="f-user">اسم المستخدم</label>
                  <input id="f-user" name="username" class="input" required dir="ltr" autocomplete="username" placeholder="admin" />
                </div>
                <div class="field">
                  <label for="f-pass">كلمة المرور</label>
                  <input id="f-pass" name="password" type="password" class="input" required minlength="6" dir="ltr" autocomplete="new-password" placeholder="6 أحرف فأكثر" />
                </div>
                <button type="submit" class="btn btn-primary" style="width:100%;padding:11px;">
                  إنشاء حساب مدير المنصة
                </button>
              `
              : `
                <div>
                  <h1 style="margin:0 0 4px;font-size:21px;">تسجيل الدخول</h1>
                  <p style="margin:0;font-size:13.5px;color:var(--ink-secondary);">
                    يدخل من هنا مدير المنصة أو مشرف الحلقة أو المعلم.
                  </p>
                </div>
                <div class="field">
                  <label for="f-user">اسم المستخدم</label>
                  <input id="f-user" name="username" class="input" required dir="ltr" autocomplete="username" />
                </div>
                <div class="field">
                  <label for="f-pass">كلمة المرور</label>
                  <input id="f-pass" name="password" type="password" class="input" required dir="ltr" autocomplete="current-password" />
                </div>
                <button type="submit" class="btn btn-primary" style="width:100%;padding:11px;">
                  دخول
                </button>
              `
          }
          <div id="auth-err" style="color:var(--danger);font-size:13px;font-weight:600;" hidden></div>
        </form>
      </section>
    </div>
  `;

  const form = root.querySelector('#auth-form');
  const errEl = root.querySelector('#auth-err');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errEl.hidden = true;
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    const fd = new FormData(form);
    try {
      const res = needsSetup
        ? await api.setup({
            display_name: fd.get('display_name'),
            username: fd.get('username'),
            password: fd.get('password')
          })
        : await api.login({
            username: fd.get('username'),
            password: fd.get('password')
          });
      state.user = res.user;
      toast(needsSetup ? 'تم إنشاء حساب مدير المنصة بنجاح' : 'مرحباً بك', 'ok');
      renderApp();
    } catch (err) {
      errEl.textContent = err.message;
      errEl.hidden = false;
      btn.disabled = false;
    }
  });
}

// ── Shared Topbar Shell ─────────────────────────────────────────────────────
function renderShell(subtitle, contentHtml, onMount) {
  const u = state.user;
  root.innerHTML = `
    <header class="topbar">
      <div class="topbar-brand">
        <img src="/favicon.svg" alt="" width="34" height="34" />
        <div style="min-width:0;">
          <h1 class="topbar-title">${esc(subtitle)}</h1>
          <div class="topbar-sub">${esc(u.display_name)} · ${ROLE_LABELS[u.role] || u.role}</div>
        </div>
      </div>
      <div class="topbar-actions">
        <span class="badge badge-gold">${ROLE_LABELS[u.role] || u.role}</span>
        <button type="button" class="btn btn-ghost btn-icon" id="btn-change-pw" title="تغيير كلمة المرور">${ICONS.key}</button>
        <button type="button" class="btn btn-ghost btn-icon" data-theme-toggle></button>
        <button type="button" class="btn btn-ghost btn-icon" id="btn-logout" title="تسجيل الخروج">${ICONS.logout}</button>
      </div>
    </header>
    <main class="container" id="main-content">${contentHtml}</main>
  `;

  syncThemeIcons();
  root.querySelectorAll('[data-theme-toggle]').forEach((b) => b.addEventListener('click', toggleTheme));
  root.querySelector('#btn-change-pw').addEventListener('click', openChangePasswordModal);
  root.querySelector('#btn-logout').addEventListener('click', async () => {
    try { await api.logout(); } catch {}
    state.user = null;
    toast('تم تسجيل الخروج');
    renderAuth(false);
  });

  if (onMount) onMount(root.querySelector('#main-content'));
}

function openChangePasswordModal() {
  openModal(
    `
      <div class="sheet-header">
        <h2 class="sheet-title">تغيير كلمة المرور</h2>
        <button type="button" class="btn btn-ghost btn-icon" id="m-close">${ICONS.close}</button>
      </div>
      <form id="pw-form" class="sheet-body">
        <div class="field">
          <label for="pw-cur">كلمة المرور الحالية</label>
          <input id="pw-cur" name="current_password" type="password" class="input" required dir="ltr" />
        </div>
        <div class="field">
          <label for="pw-new">كلمة المرور الجديدة</label>
          <input id="pw-new" name="new_password" type="password" class="input" required minlength="6" dir="ltr" />
        </div>
      </form>
      <div class="sheet-footer">
        <button type="button" class="btn btn-secondary" id="m-cancel">إلغاء</button>
        <button type="submit" form="pw-form" class="btn btn-primary" id="m-save">تحديث</button>
      </div>
    `,
    (dialog) => {
      dialog.querySelector('#m-close').onclick = closeModal;
      dialog.querySelector('#m-cancel').onclick = closeModal;
      dialog.querySelector('#pw-form').onsubmit = async (e) => {
        e.preventDefault();
        const btn = dialog.querySelector('#m-save');
        btn.disabled = true;
        const fd = new FormData(e.currentTarget);
        try {
          await api.changePassword({
            current_password: fd.get('current_password'),
            new_password: fd.get('new_password')
          });
          toast('تم تحديث كلمة المرور بنجاح', 'ok');
          closeModal();
        } catch (err) {
          toast(err.message, 'error');
          btn.disabled = false;
        }
      };
    }
  );
}

// ============================================================================
// 1. PLATFORM ADMIN DASHBOARD (لوحة مدير المنصة)
// ============================================================================
async function renderAdminDashboard() {
  renderShell('لوحة مدير المنصة', `<div class="panel" style="padding:32px;text-align:center;color:var(--ink-secondary);">جاري التحميل...</div>`);
  try {
    const data = await api.adminOverview();
    const { stats, organizations } = data;

    renderShell(
      'لوحة مدير المنصة',
      `
        <div class="kpi-grid">
          <div class="kpi-card">
            <span class="kpi-label">إجمالي الجهات / الحلقات الرئيسية</span>
            <span class="kpi-value num">${stats.total_orgs}</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-label">الجهات النشطة</span>
            <span class="kpi-value num">${stats.active_orgs}</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-label">الحلقات الفرعية</span>
            <span class="kpi-value num">${stats.total_halaqahs}</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-label">إجمالي المعلمين</span>
            <span class="kpi-value num">${stats.total_teachers}</span>
          </div>
        </div>

        <div class="panel">
          <div class="panel-header">
            <div>
              <h2 class="panel-title">الجهات وحلقات التحفيظ المسجلة</h2>
              <p class="panel-sub">أنشئ جهة جديدة مع حساب مشرفها ليقوم المشرف بدوره بإضافة معلميه وحلقاته</p>
            </div>
            <button type="button" class="btn btn-primary" id="btn-new-org">
              ${ICONS.plus}
              إنشاء حلقة / جهة جديدة
            </button>
          </div>

          <div class="table-wrap">
            ${
              organizations.length
                ? `
                  <table class="data-table">
                    <thead>
                      <tr>
                        <th>الجهة / المجمع</th>
                        <th>المشرف (اسم المستخدم)</th>
                        <th>الحلقات</th>
                        <th>المعلمون</th>
                        <th>الحالة</th>
                        <th>إجراءات</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${organizations
                        .map(
                          (o) => `
                          <tr>
                            <td>
                              <strong>${esc(o.name)}</strong>
                              <div style="font-size:12px;color:var(--ink-muted);">${esc(o.city || '—')}${o.phone ? ` · ${esc(o.phone)}` : ''}</div>
                            </td>
                            <td>
                              <div>${esc(o.supervisor_name || '—')}</div>
                              <div class="num" style="font-size:12px;color:var(--ink-secondary);">${esc(o.supervisor_username || '')}</div>
                            </td>
                            <td class="num">${o.halaqahs_count}</td>
                            <td class="num">${o.teachers_count}</td>
                            <td>
                              <span class="badge ${o.is_active ? 'badge-ok' : 'badge-danger'}">
                                ${o.is_active ? 'نشط' : 'موقوف'}
                              </span>
                            </td>
                            <td>
                              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                                <button type="button" class="btn btn-secondary btn-sm" data-edit-org="${o.id}">تعديل</button>
                                <button type="button" class="btn btn-secondary btn-sm" data-reset-pw="${o.id}">كلمة مرور المشرف</button>
                                <button type="button" class="btn btn-ghost btn-sm" data-toggle-org="${o.id}">${o.is_active ? 'إيقاف' : 'تفعيل'}</button>
                                <button type="button" class="btn btn-danger btn-sm" data-del-org="${o.id}">حذف</button>
                              </div>
                            </td>
                          </tr>
                        `
                        )
                        .join('')}
                    </tbody>
                  </table>
                `
                : `
                  <div class="empty-state">
                    <h3>لا توجد جهات أو حلقات مسجلة بعد</h3>
                    <p>اضغط «إنشاء حلقة / جهة جديدة» لإضافة أول مجمع تحفيظ مع حساب المشرف الخاص به.</p>
                  </div>
                `
            }
          </div>
        </div>
      `,
      (main) => {
        main.querySelector('#btn-new-org').onclick = () => openCreateOrgModal(renderAdminDashboard);

        main.querySelectorAll('[data-edit-org]').forEach((btn) => {
          btn.onclick = () => {
            const org = organizations.find((x) => x.id === Number(btn.dataset.editOrg));
            if (org) openEditOrgModal(org, renderAdminDashboard);
          };
        });

        main.querySelectorAll('[data-reset-pw]').forEach((btn) => {
          btn.onclick = () => {
            const org = organizations.find((x) => x.id === Number(btn.dataset.resetPw));
            if (org) openResetSupPasswordModal(org);
          };
        });

        main.querySelectorAll('[data-toggle-org]').forEach((btn) => {
          btn.onclick = async () => {
            const org = organizations.find((x) => x.id === Number(btn.dataset.toggleOrg));
            if (!org) return;
            try {
              await api.adminUpdateOrg(org.id, { is_active: org.is_active ? 0 : 1 });
              toast(org.is_active ? 'تم إيقاف الجهة' : 'تم تفعيل الجهة', 'ok');
              renderAdminDashboard();
            } catch (err) {
              toast(err.message, 'error');
            }
          };
        });

        main.querySelectorAll('[data-del-org]').forEach((btn) => {
          btn.onclick = async () => {
            const org = organizations.find((x) => x.id === Number(btn.dataset.delOrg));
            if (!org) return;
            if (!confirm(`حذف "${org.name}" مع مشرفها وجميع حلقاتها ومعلميها نهائياً؟`)) return;
            try {
              await api.adminDeleteOrg(org.id);
              toast('تم حذف الجهة', 'ok');
              renderAdminDashboard();
            } catch (err) {
              toast(err.message, 'error');
            }
          };
        });
      }
    );
  } catch (err) {
    toast(err.message, 'error');
  }
}

function openCreateOrgModal(onDone) {
  openModal(
    `
      <div class="sheet-header">
        <h2 class="sheet-title">إنشاء حلقة / جهة جديدة وحساب المشرف</h2>
        <button type="button" class="btn btn-ghost btn-icon" id="m-close">${ICONS.close}</button>
      </div>
      <form id="org-form" class="sheet-body">
        <div class="field">
          <label for="o-name">اسم الجهة / المسجد / مجمع الحلقات</label>
          <input id="o-name" name="name" class="input" required placeholder="مثال: حلقات جامع الراجحي" />
        </div>
        <div class="form-grid-2">
          <div class="field">
            <label for="o-city">المدينة (اختياري)</label>
            <input id="o-city" name="city" class="input" placeholder="مثال: الرياض" />
          </div>
          <div class="field">
            <label for="o-phone">رقم التواصل (اختياري)</label>
            <input id="o-phone" name="phone" class="input num" dir="ltr" placeholder="05xxxxxxxx" />
          </div>
        </div>
        <div class="field">
          <label for="o-first-h">إنشاء حلقة أولى تلقائياً (اختياري)</label>
          <input id="o-first-h" name="initial_halaqah_name" class="input" placeholder="مثال: حلقة أبي بكر الصديق" />
        </div>

        <hr style="border:none;border-top:1px solid var(--border);margin:4px 0;" />
        <strong style="font-size:14px;">بيانات حساب مشرف الجهة</strong>

        <div class="form-grid-2">
          <div class="field">
            <label for="s-name">اسم المشرف</label>
            <input id="s-name" name="supervisor_name" class="input" required placeholder="مثال: أ. خالد العتيبي" />
          </div>
          <div class="field">
            <label for="s-phone">جوال المشرف (اختياري)</label>
            <input id="s-phone" name="supervisor_phone" class="input num" dir="ltr" placeholder="05xxxxxxxx" />
          </div>
        </div>
        <div class="form-grid-2">
          <div class="field">
            <label for="s-user">اسم مستخدم المشرف</label>
            <input id="s-user" name="supervisor_username" class="input" required dir="ltr" placeholder="rajhi_sup" />
          </div>
          <div class="field">
            <label for="s-pass">كلمة مرور المشرف</label>
            <input id="s-pass" name="supervisor_password" type="password" class="input" required minlength="6" dir="ltr" placeholder="6 أحرف فأكثر" />
          </div>
        </div>
      </form>
      <div class="sheet-footer">
        <button type="button" class="btn btn-secondary" id="m-cancel">إلغاء</button>
        <button type="submit" form="org-form" class="btn btn-primary" id="m-save">إنشاء الجهة والمشرف</button>
      </div>
    `,
    (dialog) => {
      dialog.querySelector('#m-close').onclick = closeModal;
      dialog.querySelector('#m-cancel').onclick = closeModal;
      dialog.querySelector('#org-form').onsubmit = async (e) => {
        e.preventDefault();
        const btn = dialog.querySelector('#m-save');
        btn.disabled = true;
        const fd = new FormData(e.currentTarget);
        try {
          await api.adminCreateOrg({
            name: fd.get('name'),
            city: fd.get('city'),
            phone: fd.get('phone'),
            initial_halaqah_name: fd.get('initial_halaqah_name'),
            supervisor_name: fd.get('supervisor_name'),
            supervisor_phone: fd.get('supervisor_phone'),
            supervisor_username: fd.get('supervisor_username'),
            supervisor_password: fd.get('supervisor_password')
          });
          toast('تم إنشاء الجهة وحساب المشرف بنجاح', 'ok');
          closeModal();
          onDone();
        } catch (err) {
          toast(err.message, 'error');
          btn.disabled = false;
        }
      };
    }
  );
}

function openEditOrgModal(org, onDone) {
  openModal(
    `
      <div class="sheet-header">
        <h2 class="sheet-title">تعديل بيانات الجهة</h2>
        <button type="button" class="btn btn-ghost btn-icon" id="m-close">${ICONS.close}</button>
      </div>
      <form id="org-edit-form" class="sheet-body">
        <div class="field">
          <label for="oe-name">اسم الجهة</label>
          <input id="oe-name" name="name" class="input" required value="${esc(org.name)}" />
        </div>
        <div class="form-grid-2">
          <div class="field">
            <label for="oe-city">المدينة</label>
            <input id="oe-city" name="city" class="input" value="${esc(org.city)}" />
          </div>
          <div class="field">
            <label for="oe-phone">التواصل</label>
            <input id="oe-phone" name="phone" class="input num" dir="ltr" value="${esc(org.phone)}" />
          </div>
        </div>
        <div class="field">
          <label for="oe-notes">ملاحظات</label>
          <textarea id="oe-notes" name="notes" class="textarea">${esc(org.notes)}</textarea>
        </div>
      </form>
      <div class="sheet-footer">
        <button type="button" class="btn btn-secondary" id="m-cancel">إلغاء</button>
        <button type="submit" form="org-edit-form" class="btn btn-primary" id="m-save">حفظ</button>
      </div>
    `,
    (dialog) => {
      dialog.querySelector('#m-close').onclick = closeModal;
      dialog.querySelector('#m-cancel').onclick = closeModal;
      dialog.querySelector('#org-edit-form').onsubmit = async (e) => {
        e.preventDefault();
        const btn = dialog.querySelector('#m-save');
        btn.disabled = true;
        const fd = new FormData(e.currentTarget);
        try {
          await api.adminUpdateOrg(org.id, {
            name: fd.get('name'),
            city: fd.get('city'),
            phone: fd.get('phone'),
            notes: fd.get('notes')
          });
          toast('تم تحديث بيانات الجهة', 'ok');
          closeModal();
          onDone();
        } catch (err) {
          toast(err.message, 'error');
          btn.disabled = false;
        }
      };
    }
  );
}

function openResetSupPasswordModal(org) {
  openModal(
    `
      <div class="sheet-header">
        <h2 class="sheet-title">إعادة تعيين كلمة مرور مشرف: ${esc(org.name)}</h2>
        <button type="button" class="btn btn-ghost btn-icon" id="m-close">${ICONS.close}</button>
      </div>
      <form id="rs-form" class="sheet-body">
        <p style="margin:0;font-size:13.5px;color:var(--ink-secondary);">
          المشرف: <strong>${esc(org.supervisor_name || '')}</strong> (<span class="num">${esc(org.supervisor_username || '')}</span>)
        </p>
        <div class="field">
          <label for="rs-pw">كلمة المرور الجديدة</label>
          <input id="rs-pw" name="new_password" type="password" class="input" required minlength="6" dir="ltr" />
        </div>
      </form>
      <div class="sheet-footer">
        <button type="button" class="btn btn-secondary" id="m-cancel">إلغاء</button>
        <button type="submit" form="rs-form" class="btn btn-primary" id="m-save">حفظ كلمة المرور</button>
      </div>
    `,
    (dialog) => {
      dialog.querySelector('#m-close').onclick = closeModal;
      dialog.querySelector('#m-cancel').onclick = closeModal;
      dialog.querySelector('#rs-form').onsubmit = async (e) => {
        e.preventDefault();
        const btn = dialog.querySelector('#m-save');
        btn.disabled = true;
        const fd = new FormData(e.currentTarget);
        try {
          await api.adminResetSupervisorPassword(org.id, fd.get('new_password'));
          toast('تم تحديث كلمة مرور المشرف', 'ok');
          closeModal();
        } catch (err) {
          toast(err.message, 'error');
          btn.disabled = false;
        }
      };
    }
  );
}

// ============================================================================
// 2. SUPERVISOR DASHBOARD (لوحة مشرف الحلقات)
// ============================================================================
async function renderSupervisorDashboard() {
  renderShell(state.user.organization_name || 'لوحة المشرف', `<div class="panel" style="padding:32px;text-align:center;color:var(--ink-secondary);">جاري التحميل...</div>`);
  try {
    const data = await api.supervisorOverview();
    const { organization, teachers, halaqahs } = data;
    const tab = state.supervisorTab;

    renderShell(
      organization?.name || 'لوحة المشرف',
      `
        <div class="kpi-grid" style="grid-template-columns:repeat(3,minmax(0,1fr));">
          <div class="kpi-card">
            <span class="kpi-label">عدد الحلقات</span>
            <span class="kpi-value num">${halaqahs.length}</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-label">عدد المعلمين</span>
            <span class="kpi-value num">${teachers.length}</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-label">حلقات بدون معلم</span>
            <span class="kpi-value num">${halaqahs.filter((h) => !h.teacher_id).length}</span>
          </div>
        </div>

        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
          <div class="segmented">
            <button type="button" data-stab="halaqahs" class="${tab === 'halaqahs' ? 'active' : ''}">الحلقات (${halaqahs.length})</button>
            <button type="button" data-stab="teachers" class="${tab === 'teachers' ? 'active' : ''}">المعلمون (${teachers.length})</button>
          </div>
          <div style="display:flex;gap:8px;">
            <button type="button" class="btn btn-secondary" id="btn-add-teacher">${ICONS.plus} إضافة معلم</button>
            <button type="button" class="btn btn-primary" id="btn-add-halaqah">${ICONS.plus} إنشاء حلقة</button>
          </div>
        </div>

        ${
          tab === 'halaqahs'
            ? `
              <div class="panel">
                <div class="panel-header">
                  <div>
                    <h2 class="panel-title">حلقات ${esc(organization?.name || '')}</h2>
                    <p class="panel-sub">أنشئ الحلقات واربط كل حلقة بالمعلم المسؤول عنها</p>
                  </div>
                </div>
                <div class="table-wrap">
                  ${
                    halaqahs.length
                      ? `
                        <table class="data-table">
                          <thead>
                            <tr>
                              <th>اسم الحلقة</th>
                              <th>المعلم المسؤول</th>
                              <th>المواعيد</th>
                              <th>الحالة</th>
                              <th>إجراءات</th>
                            </tr>
                          </thead>
                          <tbody>
                            ${halaqahs
                              .map(
                                (h) => `
                                <tr>
                                  <td><strong>${esc(h.name)}</strong></td>
                                  <td>
                                    ${
                                      h.teacher_name
                                        ? `${esc(h.teacher_name)} <span class="num" style="font-size:12px;color:var(--ink-muted);">(${esc(h.teacher_username)})</span>`
                                        : `<span class="badge badge-neutral">غير معيّن</span>`
                                    }
                                  </td>
                                  <td style="font-size:13px;color:var(--ink-secondary);">${esc(h.schedule_days)} · ${esc(h.schedule_time)}</td>
                                  <td><span class="badge ${h.is_active ? 'badge-ok' : 'badge-danger'}">${h.is_active ? 'نشطة' : 'موقوفة'}</span></td>
                                  <td>
                                    <div style="display:flex;gap:6px;">
                                      <button type="button" class="btn btn-secondary btn-sm" data-edit-h="${h.id}">تعديل</button>
                                      <button type="button" class="btn btn-danger btn-sm" data-del-h="${h.id}">حذف</button>
                                    </div>
                                  </td>
                                </tr>
                              `
                              )
                              .join('')}
                          </tbody>
                        </table>
                      `
                      : `<div class="empty-state"><h3>لا توجد حلقات بعد</h3><p>اضغط «إنشاء حلقة» لإضافة أول حلقة في جهتك.</p></div>`
                  }
                </div>
              </div>
            `
            : `
              <div class="panel">
                <div class="panel-header">
                  <div>
                    <h2 class="panel-title">معلمو ${esc(organization?.name || '')}</h2>
                    <p class="panel-sub">أنشئ حسابات المعلمين ثم اربط كل معلم بحلقته</p>
                  </div>
                </div>
                <div class="table-wrap">
                  ${
                    teachers.length
                      ? `
                        <table class="data-table">
                          <thead>
                            <tr>
                              <th>اسم المعلم</th>
                              <th>اسم المستخدم</th>
                              <th>الجوال</th>
                              <th>الحلقات المسندة</th>
                              <th>الحالة</th>
                              <th>إجراءات</th>
                            </tr>
                          </thead>
                          <tbody>
                            ${teachers
                              .map(
                                (t) => `
                                <tr>
                                  <td><strong>${esc(t.display_name)}</strong></td>
                                  <td class="num">${esc(t.username)}</td>
                                  <td class="num">${esc(t.phone || '—')}</td>
                                  <td class="num">${t.halaqahs_count}</td>
                                  <td><span class="badge ${t.is_active ? 'badge-ok' : 'badge-danger'}">${t.is_active ? 'نشط' : 'موقوف'}</span></td>
                                  <td>
                                    <div style="display:flex;gap:6px;">
                                      <button type="button" class="btn btn-secondary btn-sm" data-edit-t="${t.id}">تعديل</button>
                                      <button type="button" class="btn btn-danger btn-sm" data-del-t="${t.id}">حذف</button>
                                    </div>
                                  </td>
                                </tr>
                              `
                              )
                              .join('')}
                          </tbody>
                        </table>
                      `
                      : `<div class="empty-state"><h3>لا يوجد معلمون بعد</h3><p>اضغط «إضافة معلم» لإنشاء أول حساب معلم.</p></div>`
                  }
                </div>
              </div>
            `
        }
      `,
      (main) => {
        main.querySelectorAll('[data-stab]').forEach((btn) => {
          btn.onclick = () => {
            state.supervisorTab = btn.dataset.stab;
            renderSupervisorDashboard();
          };
        });

        main.querySelector('#btn-add-teacher').onclick = () => openTeacherModal(null, renderSupervisorDashboard);
        main.querySelector('#btn-add-halaqah').onclick = () => openHalaqahModal(null, teachers, renderSupervisorDashboard);

        main.querySelectorAll('[data-edit-t]').forEach((btn) => {
          btn.onclick = () => {
            const t = teachers.find((x) => x.id === Number(btn.dataset.editT));
            if (t) openTeacherModal(t, renderSupervisorDashboard);
          };
        });
        main.querySelectorAll('[data-del-t]').forEach((btn) => {
          btn.onclick = async () => {
            const t = teachers.find((x) => x.id === Number(btn.dataset.delT));
            if (!t || !confirm(`حذف حساب المعلم "${t.display_name}"؟`)) return;
            try {
              await api.supervisorDeleteTeacher(t.id);
              toast('تم حذف المعلم', 'ok');
              renderSupervisorDashboard();
            } catch (err) {
              toast(err.message, 'error');
            }
          };
        });

        main.querySelectorAll('[data-edit-h]').forEach((btn) => {
          btn.onclick = () => {
            const h = halaqahs.find((x) => x.id === Number(btn.dataset.editH));
            if (h) openHalaqahModal(h, teachers, renderSupervisorDashboard);
          };
        });
        main.querySelectorAll('[data-del-h]').forEach((btn) => {
          btn.onclick = async () => {
            const h = halaqahs.find((x) => x.id === Number(btn.dataset.delH));
            if (!h || !confirm(`حذف الحلقة "${h.name}"؟`)) return;
            try {
              await api.supervisorDeleteHalaqah(h.id);
              toast('تم حذف الحلقة', 'ok');
              renderSupervisorDashboard();
            } catch (err) {
              toast(err.message, 'error');
            }
          };
        });
      }
    );
  } catch (err) {
    toast(err.message, 'error');
  }
}

function openTeacherModal(existing, onDone) {
  const isEdit = Boolean(existing);
  openModal(
    `
      <div class="sheet-header">
        <h2 class="sheet-title">${isEdit ? 'تعديل بيانات المعلم' : 'إضافة معلم جديد'}</h2>
        <button type="button" class="btn btn-ghost btn-icon" id="m-close">${ICONS.close}</button>
      </div>
      <form id="t-form" class="sheet-body">
        <div class="field">
          <label for="t-name">اسم المعلم</label>
          <input id="t-name" name="display_name" class="input" required value="${esc(existing?.display_name || '')}" />
        </div>
        <div class="form-grid-2">
          <div class="field">
            <label for="t-user">اسم المستخدم</label>
            <input id="t-user" name="username" class="input" ${isEdit ? 'disabled' : 'required'} dir="ltr" value="${esc(existing?.username || '')}" placeholder="teacher1" />
          </div>
          <div class="field">
            <label for="t-phone">الجوال (اختياري)</label>
            <input id="t-phone" name="phone" class="input num" dir="ltr" value="${esc(existing?.phone || '')}" placeholder="05xxxxxxxx" />
          </div>
        </div>
        <div class="field">
          <label for="t-pass">${isEdit ? 'كلمة مرور جديدة (اتركها فارغة إن لم ترغب بتغييرها)' : 'كلمة المرور'}</label>
          <input id="t-pass" name="password" type="password" class="input" ${isEdit ? '' : 'required minlength="6"'} dir="ltr" />
        </div>
      </form>
      <div class="sheet-footer">
        <button type="button" class="btn btn-secondary" id="m-cancel">إلغاء</button>
        <button type="submit" form="t-form" class="btn btn-primary" id="m-save">${isEdit ? 'حفظ' : 'إضافة المعلم'}</button>
      </div>
    `,
    (dialog) => {
      dialog.querySelector('#m-close').onclick = closeModal;
      dialog.querySelector('#m-cancel').onclick = closeModal;
      dialog.querySelector('#t-form').onsubmit = async (e) => {
        e.preventDefault();
        const btn = dialog.querySelector('#m-save');
        btn.disabled = true;
        const fd = new FormData(e.currentTarget);
        try {
          if (isEdit) {
            const payload = {
              display_name: fd.get('display_name'),
              phone: fd.get('phone')
            };
            if (fd.get('password')) payload.new_password = fd.get('password');
            await api.supervisorUpdateTeacher(existing.id, payload);
            toast('تم تحديث بيانات المعلم', 'ok');
          } else {
            await api.supervisorCreateTeacher({
              display_name: fd.get('display_name'),
              username: fd.get('username'),
              phone: fd.get('phone'),
              password: fd.get('password')
            });
            toast('تم إنشاء حساب المعلم بنجاح', 'ok');
          }
          closeModal();
          onDone();
        } catch (err) {
          toast(err.message, 'error');
          btn.disabled = false;
        }
      };
    }
  );
}

function openHalaqahModal(existing, teachers, onDone) {
  const isEdit = Boolean(existing);
  openModal(
    `
      <div class="sheet-header">
        <h2 class="sheet-title">${isEdit ? 'تعديل الحلقة' : 'إنشاء حلقة جديدة'}</h2>
        <button type="button" class="btn btn-ghost btn-icon" id="m-close">${ICONS.close}</button>
      </div>
      <form id="h-form" class="sheet-body">
        <div class="field">
          <label for="h-name">اسم الحلقة</label>
          <input id="h-name" name="name" class="input" required placeholder="مثال: حلقة أبي بكر الصديق" value="${esc(existing?.name || '')}" />
        </div>
        <div class="field">
          <label for="h-teacher">المعلم المسؤول</label>
          <select id="h-teacher" name="teacher_id" class="select">
            <option value="">— بدون معلم حالياً —</option>
            ${teachers
              .map((t) => `<option value="${t.id}" ${Number(existing?.teacher_id) === t.id ? 'selected' : ''}>${esc(t.display_name)} (${esc(t.username)})</option>`)
              .join('')}
          </select>
        </div>
        <div class="form-grid-2">
          <div class="field">
            <label for="h-days">أيام الحلقة</label>
            <input id="h-days" name="schedule_days" class="input" value="${esc(existing?.schedule_days || 'الأحد - الخميس')}" />
          </div>
          <div class="field">
            <label for="h-time">وقت الحلقة</label>
            <input id="h-time" name="schedule_time" class="input" value="${esc(existing?.schedule_time || 'بعد صلاة العصر')}" />
          </div>
        </div>
      </form>
      <div class="sheet-footer">
        <button type="button" class="btn btn-secondary" id="m-cancel">إلغاء</button>
        <button type="submit" form="h-form" class="btn btn-primary" id="m-save">${isEdit ? 'حفظ' : 'إنشاء الحلقة'}</button>
      </div>
    `,
    (dialog) => {
      dialog.querySelector('#m-close').onclick = closeModal;
      dialog.querySelector('#m-cancel').onclick = closeModal;
      dialog.querySelector('#h-form').onsubmit = async (e) => {
        e.preventDefault();
        const btn = dialog.querySelector('#m-save');
        btn.disabled = true;
        const fd = new FormData(e.currentTarget);
        const payload = {
          name: fd.get('name'),
          teacher_id: fd.get('teacher_id') ? Number(fd.get('teacher_id')) : null,
          schedule_days: fd.get('schedule_days'),
          schedule_time: fd.get('schedule_time')
        };
        try {
          if (isEdit) {
            await api.supervisorUpdateHalaqah(existing.id, payload);
            toast('تم تحديث الحلقة', 'ok');
          } else {
            await api.supervisorCreateHalaqah(payload);
            toast('تم إنشاء الحلقة بنجاح', 'ok');
          }
          closeModal();
          onDone();
        } catch (err) {
          toast(err.message, 'error');
          btn.disabled = false;
        }
      };
    }
  );
}

// ============================================================================
// 3. TEACHER WORKSPACE (لوحة المعلم — الخطوة 1)
// ============================================================================
async function renderTeacherDashboard() {
  renderShell(state.user.organization_name || 'حلقاتي', `<div class="panel" style="padding:32px;text-align:center;color:var(--ink-secondary);">جاري التحميل...</div>`);
  try {
    const data = await api.teacherHalaqahs();
    const halaqahs = data.halaqahs || [];

    renderShell(
      state.user.organization_name || 'حلقاتي',
      `
        <div class="panel">
          <div class="panel-header">
            <div>
              <h2 class="panel-title">الحلقات المسندة لك (${halaqahs.length})</h2>
              <p class="panel-sub">تم التحقق من صلاحيات المعلم — في الخطوة 2 سنضيف إدارة الطلاب داخل كل حلقة</p>
            </div>
          </div>
          <div class="panel-body">
            ${
              halaqahs.length
                ? `
                  <div class="cards-grid">
                    ${halaqahs
                      .map(
                        (h) => `
                        <div class="halaqah-card">
                          <div style="display:flex;justify-content:space-between;align-items:center;">
                            <strong style="font-size:16px;">${esc(h.name)}</strong>
                            <span class="badge badge-ok">نشطة</span>
                          </div>
                          <div style="font-size:13px;color:var(--ink-secondary);">
                            ${esc(h.schedule_days)} · ${esc(h.schedule_time)}
                          </div>
                          <div style="font-size:12px;color:var(--ink-muted);padding-top:6px;border-top:1px solid var(--border);">
                            النقاط الافتراضية: حضور (+${h.present_pts ?? 5}) · غياب (${h.absent_pts ?? -5}) · حفظ ممتاز (+${h.hifz_excellent_pts ?? 10})
                          </div>
                        </div>
                      `
                      )
                      .join('')}
                  </div>
                `
                : `
                  <div class="empty-state">
                    <h3>لم تُسند لك أي حلقة بعد</h3>
                    <p>تواصل مع مشرف الجهة (${esc(state.user.organization_name)}) لربط حسابك بحلقة.</p>
                  </div>
                `
            }
          </div>
        </div>
      `
    );
  } catch (err) {
    toast(err.message, 'error');
  }
}

function renderApp() {
  if (!state.user) {
    renderAuth(false);
    return;
  }
  if (state.user.role === 'platform_admin') {
    renderAdminDashboard();
  } else if (state.user.role === 'supervisor') {
    renderSupervisorDashboard();
  } else {
    renderTeacherDashboard();
  }
}

setUnauthorizedHandler(() => {
  state.user = null;
  renderAuth(false);
});

async function boot() {
  try {
    const status = await api.authStatus();
    if (status.needsSetup) {
      renderAuth(true);
      return;
    }
    if (status.authenticated && status.user) {
      state.user = status.user;
      renderApp();
      return;
    }
    renderAuth(false);
  } catch (err) {
    root.innerHTML = `
      <div class="boot-screen">
        <p class="boot-title">تعذّر الاتصال بالخادم</p>
        <p class="boot-sub">${esc(err.message)}</p>
        <button type="button" class="btn btn-primary" onclick="location.reload()">إعادة المحاولة</button>
      </div>
    `;
  }
}

boot();
