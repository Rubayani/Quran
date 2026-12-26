// Executive Dashboard View (لوحة المتابعة)

import { api } from '../api.js';
import {
  esc,
  formatArabicShortDate,
  formatHijriDate,
  GRADE_META,
  ICONS,
  RECITATION_TYPE_META,
  todayLocalStr
} from '../utils.js';

export async function renderDashboardView(container, ctx) {
  container.innerHTML = `<div class="panel" style="padding:36px;text-align:center;color:var(--ink-secondary);">جاري تحميل لوحة المتابعة...</div>`;
  try {
    const today = ctx.state.today || todayLocalStr();
    const data = await api.dashboard(today);
    const { todayStats, trend, recentRecitations, alerts } = data;
    const teacher = ctx.state.teacher;

    const maxAyahs = Math.max(10, ...trend.map((t) => Number(t.total_ayahs || 0)));

    container.innerHTML = `
      <div class="hero-sanctuary">
        <div>
          <p class="hero-verse">${esc(teacher.halaqah_name)}${teacher.mosque_name ? ` — ${esc(teacher.mosque_name)}` : ''}</p>
          <h2 class="hero-heading">أهلاً بك، ${esc(teacher.display_name)}</h2>
          <p class="hero-meta">${esc(formatHijriDate(today))} · ${esc(teacher.schedule_time || '')}</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-gold" id="dash-go-session">
            ${ICONS.session}
            بدء جلسة اليوم
          </button>
          <button type="button" class="btn btn-secondary" id="dash-add-student" style="background:rgba(255,255,255,.14);color:#fff;border-color:rgba(255,255,255,.28);">
            ${ICONS.plus}
            تسجيل طالب
          </button>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card">
          <span class="kpi-label">إجمالي الطلاب النشطين</span>
          <span class="kpi-value num">${todayStats.total_students}</span>
          <span class="kpi-foot">مسجلون في الحلقة</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">الحضور اليوم</span>
          <span class="kpi-value num">${todayStats.present + todayStats.late}</span>
          <span class="kpi-foot">${todayStats.absent} غائب · ${todayStats.excused} بعذر</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">طلاب سمّعوا اليوم</span>
          <span class="kpi-value num">${todayStats.recited_students}</span>
          <span class="kpi-foot">من أصل ${todayStats.total_students} طالب</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">إجمالي آيات اليوم</span>
          <span class="kpi-value num">${todayStats.new_hifz_ayahs + todayStats.review_ayahs}</span>
          <span class="kpi-foot">${todayStats.new_hifz_ayahs} حفظ · ${todayStats.review_ayahs} مراجعة</span>
        </div>
      </div>

      <div class="split-2">
        <div class="panel">
          <div class="panel-header">
            <div>
              <h3 class="panel-title">نشاط التسميع (آخر 7 أيام)</h3>
              <p class="panel-sub">مجموع الآيات المسمّعة في كل جلسة</p>
            </div>
          </div>
          <div class="panel-body">
            ${
              trend.length
                ? `
                  <div class="trend-bars">
                    ${trend
                      .map((t) => {
                        const pct = Math.max(6, Math.round((Number(t.total_ayahs || 0) / maxAyahs) * 100));
                        return `
                          <div class="trend-col" title="${esc(t.session_date)}: ${t.total_ayahs} آية، ${t.present_count} حاضر">
                            <span class="trend-val num">${t.total_ayahs}</span>
                            <div class="trend-bar-wrap">
                              <div class="trend-bar-fill" style="height:${pct}%;"></div>
                            </div>
                            <span class="trend-day">${esc(formatArabicShortDate(t.session_date))}</span>
                          </div>
                        `;
                      })
                      .join('')}
                  </div>
                `
                : `<div class="empty-state" style="padding:24px;"><p>ابدأ بتسجيل التسميع اليومي ليظهر هنا مؤشر التقدم الأسبوعي.</p></div>`
            }
          </div>
        </div>

        <div class="panel">
          <div class="panel-header">
            <div>
              <h3 class="panel-title">تنبيهات المتابعة</h3>
              <p class="panel-sub">الطلاب الأكثر غياباً خلال آخر 14 يوماً</p>
            </div>
          </div>
          <div class="panel-body" style="display:flex;flex-direction:column;gap:10px;">
            ${
              alerts.length
                ? alerts
                    .map(
                      (a) => `
                      <div style="display:flex;align-items:center;justify-content:space-between;padding:10px 12px;border-radius:10px;background:var(--danger-bg);border:1px solid var(--danger-border);">
                        <div>
                          <button type="button" class="student-name-btn" data-open-student="${a.id}" style="font-size:14px;">${esc(a.full_name)}</button>
                          <div style="font-size:12px;color:var(--danger);">تغيّب ${a.recent_absences} مرات مؤخراً</div>
                        </div>
                        <button type="button" class="btn btn-secondary btn-sm" data-open-student="${a.id}">متابعة</button>
                      </div>
                    `
                    )
                    .join('')
                : `<div style="padding:22px 10px;text-align:center;color:var(--ok);font-weight:600;">ممتاز — لا توجد حالات غياب متكرر تحتاج متابعة حالياً.</div>`
            }
          </div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <div>
            <h3 class="panel-title">أحدث التسميعات المسجلة</h3>
            <p class="panel-sub">آخر 8 عمليات حفظ ومراجعة في الحلقة</p>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="dash-go-reports">عرض التقارير الكاملة</button>
        </div>
        <div class="table-wrap">
          ${
            recentRecitations.length
              ? `
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>الطالب</th>
                      <th>النوع</th>
                      <th>السورة والآيات</th>
                      <th>التقدير</th>
                      <th>التاريخ</th>
                      <th>النقاط</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${recentRecitations
                      .map((r) => {
                        const tm = RECITATION_TYPE_META[r.type] || { label: r.type, badge: 'badge-neutral' };
                        const gm = GRADE_META[r.grade] || { label: r.grade, badge: 'badge-neutral' };
                        return `
                          <tr>
                            <td><button type="button" class="student-name-btn" data-open-student="${r.student_id}" style="font-size:14px;">${esc(r.student_name)}</button></td>
                            <td><span class="badge ${tm.badge}">${tm.label}</span></td>
                            <td>سورة ${esc(r.surah_name)} <span style="color:var(--ink-secondary);">(${r.from_ayah} - ${r.to_ayah})</span></td>
                            <td><span class="badge ${gm.badge}">${gm.label}</span></td>
                            <td>${esc(formatArabicShortDate(r.session_date))}</td>
                            <td class="num">+${r.points}</td>
                          </tr>
                        `;
                      })
                      .join('')}
                  </tbody>
                </table>
              `
              : `<div class="empty-state"><p>لم يُسجّل أي تسميع بعد. ابدأ من "جلسة اليوم".</p></div>`
          }
        </div>
      </div>
    `;

    container.querySelector('#dash-go-session')?.addEventListener('click', () => ctx.navigate('session'));
    container.querySelector('#dash-go-reports')?.addEventListener('click', () => ctx.navigate('reports'));
    container.querySelector('#dash-add-student')?.addEventListener('click', () => {
      ctx.openStudentModal(null, () => renderDashboardView(container, ctx));
    });
    container.querySelectorAll('[data-open-student]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ctx.openStudentProfile(Number(btn.dataset.openStudent), () => renderDashboardView(container, ctx));
      });
    });
  } catch (err) {
    container.innerHTML = `<div class="panel empty-state"><h3>تعذّر تحميل اللوحة</h3><p>${esc(err.message)}</p></div>`;
  }
}
