// Auth views: First-run Halaqah Setup, Teacher Login, and Public Read-Only Parent Card

import { api } from '../api.js';
import { ATTENDANCE_META, esc, formatArabicShortDate, GRADE_META, RECITATION_TYPE_META, toast } from '../utils.js';

export function renderAuthScreen(root, { needsSetup, onAuthenticated }) {
  root.innerHTML = `
    <div class="auth-page">
      <section class="auth-hero">
        <div style="display:flex;align-items:center;gap:12px;">
          <img src="/favicon.svg" alt="" width="44" height="44" />
          <div>
            <div class="font-quran" style="font-size:24px;font-weight:700;line-height:1.1;">مِحراب التحفيظ</div>
            <div style="font-size:12.5px;opacity:.8;">منصة إدارة حلقات تحفيظ القرآن الكريم</div>
          </div>
        </div>

        <div style="margin:36px 0;">
          <p class="auth-verse-big">« خَيْرُكُمْ مَنْ تَعَلَّمَ الْقُرْآنَ وَعَلَّمَهُ »</p>
          <p style="margin:-10px 0 18px;font-size:12.5px;color:#ebd09d;opacity:.85;">حديث شريف — رواه البخاري</p>
          <p style="margin:0;font-size:15px;line-height:1.8;opacity:.88;max-width:440px;">
            دفتر متابعة متكامل لمعلم الحلقة؛ لتسجيل الطلاب، رصد الحضور والغياب، متابعة الحفظ والمراجعة اليومية عبر السور الـ 114، وإرسال تقارير فورية لأولياء الأمور.
          </p>
        </div>

        <div style="font-size:12.5px;opacity:.72;">
          محفوظ بأمان على سحابة Cloudflare D1
        </div>
      </section>

      <section class="auth-card-wrap">
        <form id="auth-form" class="auth-card">
          ${
            needsSetup
              ? `
                <div>
                  <span class="badge badge-gold">إعداد الحلقة لأول مرة</span>
                  <h1 style="margin:8px 0 4px;font-size:22px;">إنشاء حساب معلم الحلقة</h1>
                  <p style="margin:0;font-size:13.5px;color:var(--ink-secondary);">
                    أدخل بيانات حلقتك مرة واحدة لبدء العمل مباشرة.
                  </p>
                </div>

                <div class="field">
                  <label for="f-halaqah">اسم الحلقة</label>
                  <input id="f-halaqah" name="halaqah_name" class="input" required placeholder="مثال: حلقة أبي بكر الصديق" value="حلقة تحفيظ القرآن الكريم" />
                </div>

                <div class="form-grid-2">
                  <div class="field">
                    <label for="f-teacher">اسم المعلم</label>
                    <input id="f-teacher" name="display_name" class="input" required placeholder="مثال: أ. عبدالرحمن" />
                  </div>
                  <div class="field">
                    <label for="f-mosque">اسم المسجد / المركز (اختياري)</label>
                    <input id="f-mosque" name="mosque_name" class="input" placeholder="مثال: جامع الراجحي" />
                  </div>
                </div>

                <div class="form-grid-2">
                  <div class="field">
                    <label for="f-user">اسم المستخدم</label>
                    <input id="f-user" name="username" class="input" required autocomplete="username" dir="ltr" placeholder="teacher" />
                  </div>
                  <div class="field">
                    <label for="f-pass">كلمة المرور</label>
                    <input id="f-pass" name="password" type="password" class="input" required minlength="6" autocomplete="new-password" dir="ltr" placeholder="6 أحرف فأكثر" />
                  </div>
                </div>

                <label class="checkbox-row">
                  <input type="checkbox" name="seed_demo" checked />
                  <div>
                    <div style="font-weight:600;font-size:13.5px;">إضافة 4 طلاب تجريبيين للتجربة السريعة</div>
                    <div style="font-size:12px;color:var(--ink-secondary);">يمكنك تعديلهم أو حذفهم في أي وقت من قائمة الطلاب.</div>
                  </div>
                </label>

                <button type="submit" class="btn btn-primary" style="width:100%;padding:11px;">
                  بدء استخدام المنصة
                </button>
              `
              : `
                <div>
                  <h1 style="margin:0 0 4px;font-size:22px;">تسجيل دخول المعلم</h1>
                  <p style="margin:0;font-size:13.5px;color:var(--ink-secondary);">
                    أدخل بيانات الدخول للوصول إلى لوحة إدارة الحلقة.
                  </p>
                </div>

                <div class="field">
                  <label for="f-user">اسم المستخدم</label>
                  <input id="f-user" name="username" class="input" required autocomplete="username" dir="ltr" />
                </div>

                <div class="field">
                  <label for="f-pass">كلمة المرور</label>
                  <input id="f-pass" name="password" type="password" class="input" required autocomplete="current-password" dir="ltr" />
                </div>

                <button type="submit" class="btn btn-primary" style="width:100%;padding:11px;">
                  تسجيل الدخول
                </button>
              `
          }
          <div id="auth-error" style="color:var(--danger);font-size:13px;font-weight:600;display:none;"></div>
        </form>
      </section>
    </div>
  `;

  const form = root.querySelector('#auth-form');
  const errBox = root.querySelector('#auth-error');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errBox.style.display = 'none';
    const submitBtn = form.querySelector('button[type="submit"]');
    submitBtn.disabled = true;

    const fd = new FormData(form);
    try {
      let res;
      if (needsSetup) {
        res = await api.setup({
          halaqah_name: fd.get('halaqah_name'),
          display_name: fd.get('display_name'),
          mosque_name: fd.get('mosque_name'),
          username: fd.get('username'),
          password: fd.get('password'),
          seed_demo: fd.get('seed_demo') === 'on'
        });
        toast('تم إعداد الحلقة بنجاح — أهلاً بك', 'ok');
      } else {
        res = await api.login({
          username: fd.get('username'),
          password: fd.get('password')
        });
        toast('تم تسجيل الدخول بنجاح', 'ok');
      }
      onAuthenticated(res.teacher, res.today);
    } catch (err) {
      errBox.textContent = err.message || 'تعذّر إتمام الطلب';
      errBox.style.display = 'block';
    } finally {
      submitBtn.disabled = false;
    }
  });
}

export async function renderPublicParentCard(root, token) {
  root.innerHTML = `
    <div class="public-wrap">
      <div class="panel" style="padding:36px;text-align:center;">
        <p style="margin:0;color:var(--ink-secondary);">جاري تحميل بطاقة متابعة الطالب...</p>
      </div>
    </div>
  `;

  try {
    const data = await api.publicStudent(token);
    const { student, stats, recitations, attendance, exams } = data;
    const completedSet = new Set(student.completed_juz || []);

    root.innerHTML = `
      <div class="public-wrap">
        <div class="hero-sanctuary">
          <div>
            <p class="hero-verse">${esc(student.halaqah_name)}${student.mosque_name ? ` — ${esc(student.mosque_name)}` : ''}</p>
            <h1 class="hero-heading">${esc(student.full_name)}</h1>
            <p class="hero-meta">
              المسار: ${esc(student.track)} &nbsp;|&nbsp;
              الموضع الحالي: سورة ${esc(student.current_surah_name)} (آية ${student.current_ayah}) &nbsp;|&nbsp;
              المعلم: ${esc(student.teacher_name)}
            </p>
          </div>
          <div style="text-align:center;background:rgba(255,255,255,.12);padding:12px 18px;border-radius:14px;">
            <div style="font-size:12px;opacity:.85;">الأجزاء المنجزة</div>
            <div class="num" style="font-size:28px;font-weight:700;">${completedSet.size} / 30</div>
          </div>
        </div>

        <div class="kpi-grid">
          <div class="kpi-card">
            <span class="kpi-label">نسبة الحضور</span>
            <span class="kpi-value num">${stats.attendance_rate}%</span>
            <span class="kpi-foot">آخر ${stats.sessions_logged} جلسات</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-label">إجمالي النقاط</span>
            <span class="kpi-value num">${stats.total_points}</span>
            <span class="kpi-foot">تسميع وتميّز</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-label">آيات الحفظ الجديد</span>
            <span class="kpi-value num">${stats.hifz_ayahs}</span>
            <span class="kpi-foot">آية مسمّعة</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-label">آيات المراجعة</span>
            <span class="kpi-value num">${stats.review_ayahs}</span>
            <span class="kpi-foot">آية مراجعة</span>
          </div>
        </div>

        <div class="panel">
          <div class="panel-header">
            <div>
              <h2 class="panel-title">آخر التسميعات</h2>
              <p class="panel-sub">سجل الحفظ الجديد والمراجعة القريبة والبعيدة</p>
            </div>
          </div>
          <div class="table-wrap">
            ${
              recitations.length
                ? `
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>التاريخ</th>
                      <th>النوع</th>
                      <th>السورة والآيات</th>
                      <th>التقدير</th>
                      <th>النقاط</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${recitations
                      .map((r) => {
                        const tm = RECITATION_TYPE_META[r.type] || { label: r.type, badge: 'badge-neutral' };
                        const gm = GRADE_META[r.grade] || { label: r.grade, badge: 'badge-neutral' };
                        return `
                          <tr>
                            <td>${esc(formatArabicShortDate(r.session_date))}</td>
                            <td><span class="badge ${tm.badge}">${tm.label}</span></td>
                            <td>
                              <strong>سورة ${esc(r.surah_name)}</strong>
                              <span style="color:var(--ink-secondary);font-size:12.5px;">(${r.from_ayah} - ${r.to_ayah})</span>
                              ${r.note ? `<div style="font-size:12px;color:var(--ink-muted);">${esc(r.note)}</div>` : ''}
                            </td>
                            <td><span class="badge ${gm.badge}">${gm.label}</span></td>
                            <td class="num">+${r.points}</td>
                          </tr>
                        `;
                      })
                      .join('')}
                  </tbody>
                </table>
              `
                : `<div class="empty-state"><p>لا توجد تسميعات مسجلة بعد.</p></div>`
            }
          </div>
        </div>

        <div class="split-2">
          <div class="panel">
            <div class="panel-header"><h2 class="panel-title">سجل الحضور الأخير</h2></div>
            <div class="panel-body" style="display:flex;flex-wrap:wrap;gap:8px;">
              ${
                attendance.length
                  ? attendance
                      .slice(0, 18)
                      .map((a) => {
                        const am = ATTENDANCE_META[a.status] || { label: a.status, badge: 'badge-neutral' };
                        return `<span class="badge ${am.badge}">${esc(formatArabicShortDate(a.session_date))} · ${am.label}</span>`;
                      })
                      .join('')
                  : `<p style="color:var(--ink-muted);margin:0;">لا يوجد سجل حضور بعد.</p>`
              }
            </div>
          </div>

          <div class="panel">
            <div class="panel-header"><h2 class="panel-title">الاختبارات</h2></div>
            <div class="panel-body" style="display:flex;flex-direction:column;gap:8px;">
              ${
                exams.length
                  ? exams
                      .map(
                        (e) => `
                        <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 10px;border-radius:10px;background:var(--bg);">
                          <div>
                            <div style="font-weight:700;font-size:13.5px;">${esc(e.title)}</div>
                            <div style="font-size:12px;color:var(--ink-muted);">${esc(formatArabicShortDate(e.exam_date))}</div>
                          </div>
                          <span class="badge badge-gold num">${e.score}% · ${esc(e.grade)}</span>
                        </div>
                      `
                      )
                      .join('')
                  : `<p style="color:var(--ink-muted);margin:0;">لا توجد اختبارات مسجلة بعد.</p>`
              }
            </div>
          </div>
        </div>

        <div style="text-align:center;font-size:12.5px;color:var(--ink-muted);">
          بطاقة متابعة إلكترونية لولي الأمر — ${esc(student.schedule_days)} (${esc(student.schedule_time)})
        </div>
      </div>
    `;
  } catch (err) {
    root.innerHTML = `
      <div class="public-wrap">
        <div class="panel empty-state">
          <h3>تعذّر فتح بطاقة الطالب</h3>
          <p>${esc(err.message || 'تأكد من صحة الرابط أو اطلب رابطاً محدثاً من معلم الحلقة.')}</p>
          <a href="/" class="btn btn-primary">العودة إلى الرئيسية</a>
        </div>
      </div>
    `;
  }
}
