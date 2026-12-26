// Honor Board & Bonus Points View (لوحة الشرف والنجوم)

import { api } from '../api.js';
import { closeModal, esc, formatArabicShortDate, ICONS, openModal, toast, todayLocalStr } from '../utils.js';

export async function renderStarsView(container, ctx) {
  let period = 'month';
  let data = null;
  let students = [];

  async function load() {
    container.innerHTML = `<div class="panel" style="padding:36px;text-align:center;color:var(--ink-secondary);">جاري تحميل لوحة الشرف...</div>`;
    try {
      const [lb, st] = await Promise.all([api.leaderboard(period), api.listStudents(false)]);
      data = lb;
      students = st.students || [];
      paint();
    } catch (err) {
      container.innerHTML = `<div class="panel empty-state"><h3>تعذّر تحميل لوحة الشرف</h3><p>${esc(err.message)}</p></div>`;
    }
  }

  function paint() {
    const rankings = data?.rankings || [];
    const recentBonus = data?.recentBonus || [];
    const top3 = rankings.slice(0, 3);

    container.innerHTML = `
      <div class="session-toolbar">
        <div class="segmented">
          <button type="button" data-period="week" class="${period === 'week' ? 'active' : ''}">هذا الأسبوع</button>
          <button type="button" data-period="month" class="${period === 'month' ? 'active' : ''}">هذا الشهر</button>
          <button type="button" data-period="all" class="${period === 'all' ? 'active' : ''}">منذ البداية</button>
        </div>
        <button type="button" class="btn btn-gold" id="btn-award-bonus">
          ${ICONS.stars}
          منح نقاط تميز
        </button>
      </div>

      ${
        top3.length
          ? `
            <div class="podium-grid">
              ${top3
                .map(
                  (r, idx) => `
                  <div class="podium-card ${idx === 0 ? 'rank-1' : ''}">
                    <div style="display:flex;align-items:center;justify-content:space-between;">
                      <span class="rank-medal">${idx + 1}</span>
                      <span class="badge ${idx === 0 ? 'badge-gold' : 'badge-neutral'} num">${r.total_points} نقطة</span>
                    </div>
                    <h3 style="margin:6px 0 0;font-size:17px;">${esc(r.full_name)}</h3>
                    <div style="font-size:12.5px;color:var(--ink-secondary);">
                      ${esc(r.track)} · <span class="num">${r.hifz_ayahs}</span> آية حفظ جديد
                    </div>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px;font-size:12px;color:var(--ink-muted);">
                      <span>تسميع: ${r.recitation_points}</span>
                      <span>· مواظبة: ${r.attendance_points}</span>
                      <span>· تميز: ${r.bonus_points}</span>
                    </div>
                  </div>
                `
                )
                .join('')}
            </div>
          `
          : ''
      }

      <div class="split-2">
        <div class="panel">
          <div class="panel-header">
            <div>
              <h2 class="panel-title">الترتيب العام للطلاب</h2>
              <p class="panel-sub">مجموع نقاط التسميع + المواظبة (نقطتان لكل حضور) + التميز</p>
            </div>
          </div>
          <div class="table-wrap">
            ${
              rankings.length
                ? `
                  <table class="data-table">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>الطالب</th>
                        <th>التسميع</th>
                        <th>المواظبة</th>
                        <th>التميز</th>
                        <th>الإجمالي</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${rankings
                        .map(
                          (r, i) => `
                          <tr>
                            <td class="num" style="font-weight:700;">${i + 1}</td>
                            <td>
                              <button type="button" class="student-name-btn" data-open-student="${r.id}" style="font-size:14px;">${esc(r.full_name)}</button>
                            </td>
                            <td class="num">${r.recitation_points}</td>
                            <td class="num">${r.attendance_points}</td>
                            <td class="num">${r.bonus_points}</td>
                            <td><span class="badge badge-gold num">${r.total_points}</span></td>
                          </tr>
                        `
                        )
                        .join('')}
                    </tbody>
                  </table>
                `
                : `<div class="empty-state"><p>لا يوجد طلاب في لوحة الشرف بعد.</p></div>`
            }
          </div>
        </div>

        <div class="panel">
          <div class="panel-header">
            <div>
              <h2 class="panel-title">سجل نقاط التميز الأخيرة</h2>
              <p class="panel-sub">الأدب، التبكير، إتقان التجويد والمشاركات</p>
            </div>
          </div>
          <div class="panel-body" style="display:flex;flex-direction:column;gap:8px;">
            ${
              recentBonus.length
                ? recentBonus
                    .map(
                      (b) => `
                      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;border:1px solid var(--border);border-radius:10px;">
                        <div>
                          <div style="font-weight:700;font-size:13.5px;">${esc(b.student_name)}</div>
                          <div style="font-size:12.5px;color:var(--ink-secondary);">${esc(b.category)}${b.reason ? ` — ${esc(b.reason)}` : ''}</div>
                          <div style="font-size:11.5px;color:var(--ink-muted);">${esc(formatArabicShortDate(b.awarded_date))}</div>
                        </div>
                        <div style="display:flex;align-items:center;gap:6px;">
                          <span class="badge ${b.points > 0 ? 'badge-ok' : 'badge-danger'} num">${b.points > 0 ? '+' : ''}${b.points}</span>
                          <button type="button" class="btn btn-ghost btn-sm" data-del-bonus="${b.id}" title="حذف">&times;</button>
                        </div>
                      </div>
                    `
                    )
                    .join('')
                : `<div class="empty-state" style="padding:20px;"><p>لم تُمنح نقاط تميز إضافية بعد.</p></div>`
            }
          </div>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-period]').forEach((btn) => {
      btn.addEventListener('click', () => {
        period = btn.dataset.period;
        load();
      });
    });

    container.querySelector('#btn-award-bonus')?.addEventListener('click', openBonusModal);

    container.querySelectorAll('[data-open-student]').forEach((btn) => {
      btn.addEventListener('click', () => ctx.openStudentProfile(Number(btn.dataset.openStudent), load));
    });

    container.querySelectorAll('[data-del-bonus]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('حذف نقاط التميز هذه؟')) return;
        try {
          await api.deleteBonus(Number(btn.dataset.delBonus));
          toast('تم حذف السجل', 'ok');
          load();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    });
  }

  function openBonusModal() {
    if (!students.length) {
      toast('أضف طلاباً أولاً', 'error');
      return;
    }

    openModal(
      `
        <div class="sheet-header">
          <h2 class="sheet-title">منح نقاط تميز للطالب</h2>
          <button type="button" class="btn btn-ghost btn-icon" id="bn-close">${ICONS.close}</button>
        </div>
        <form id="bonus-form" class="sheet-body">
          <div class="field">
            <label for="bn-student">الطالب</label>
            <select id="bn-student" name="student_id" class="select" required>
              ${students.map((s) => `<option value="${s.id}">${esc(s.full_name)}</option>`).join('')}
            </select>
          </div>

          <div class="field">
            <label>اختصارات سريعة</label>
            <div style="display:flex;flex-wrap:wrap;gap:6px;">
              <button type="button" class="btn btn-secondary btn-sm" data-preset="التبكير والمواظبة|5">التبكير (+5)</button>
              <button type="button" class="btn btn-secondary btn-sm" data-preset="إتقان التجويد|10">إتقان التجويد (+10)</button>
              <button type="button" class="btn btn-secondary btn-sm" data-preset="الأدب والانضباط|5">حسن الأدب (+5)</button>
              <button type="button" class="btn btn-secondary btn-sm" data-preset="إتمام سورة|15">إتمام سورة (+15)</button>
            </div>
          </div>

          <div class="form-grid-2">
            <div class="field">
              <label for="bn-cat">الفئة</label>
              <input id="bn-cat" name="category" class="input" required value="التبكير والمواظبة" />
            </div>
            <div class="field">
              <label for="bn-pts">النقاط</label>
              <input id="bn-pts" name="points" type="number" class="input num" min="-50" max="100" required value="5" />
            </div>
          </div>

          <div class="field">
            <label for="bn-reason">السبب / التفاصيل (اختياري)</label>
            <input id="bn-reason" name="reason" class="input" placeholder="مثال: أول الحاضرين للحلقة طوال الأسبوع" />
          </div>

          <div class="field">
            <label for="bn-date">التاريخ</label>
            <input id="bn-date" name="awarded_date" type="date" class="input" value="${esc(ctx.state.today || todayLocalStr())}" />
          </div>
        </form>
        <div class="sheet-footer">
          <button type="button" class="btn btn-secondary" id="bn-cancel">إلغاء</button>
          <button type="submit" form="bonus-form" class="btn btn-gold" id="bn-save">حفظ النقاط</button>
        </div>
      `,
      (dialog) => {
        dialog.querySelector('#bn-close').addEventListener('click', closeModal);
        dialog.querySelector('#bn-cancel').addEventListener('click', closeModal);
        dialog.querySelectorAll('[data-preset]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const [cat, pts] = btn.dataset.preset.split('|');
            dialog.querySelector('#bn-cat').value = cat;
            dialog.querySelector('#bn-pts').value = pts;
          });
        });
        dialog.querySelector('#bonus-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const btn = dialog.querySelector('#bn-save');
          btn.disabled = true;
          const fd = new FormData(e.currentTarget);
          try {
            await api.addBonus({
              student_id: Number(fd.get('student_id')),
              category: fd.get('category'),
              points: Number(fd.get('points')),
              reason: fd.get('reason'),
              awarded_date: fd.get('awarded_date')
            });
            toast('تمت إضافة نقاط التميز', 'ok');
            closeModal();
            load();
          } catch (err) {
            toast(err.message, 'error');
            btn.disabled = false;
          }
        });
      }
    );
  }

  await load();
}
