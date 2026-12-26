// Reports, CSV/Print Export, and Halaqah Settings View (التقارير والإعدادات)

import { api } from '../api.js';
import {
  buildWhatsappReport,
  downloadCsv,
  esc,
  ICONS,
  openWhatsapp,
  shiftDate,
  toast,
  todayLocalStr
} from '../utils.js';

export async function renderReportsView(container, ctx) {
  const today = ctx.state.today || todayLocalStr();
  let fromDate = shiftDate(today, -29);
  let toDate = today;
  let reportData = null;

  async function loadReport() {
    container.innerHTML = `<div class="panel" style="padding:36px;text-align:center;color:var(--ink-secondary);">جاري تجهيز التقرير...</div>`;
    try {
      reportData = await api.reports(fromDate, toDate);
      paint();
    } catch (err) {
      container.innerHTML = `<div class="panel empty-state"><h3>تعذّر تحميل التقرير</h3><p>${esc(err.message)}</p></div>`;
    }
  }

  function paint() {
    const teacher = ctx.state.teacher;
    const summary = reportData?.summary || {};
    const items = reportData?.items || [];

    container.innerHTML = `
      <div class="panel">
        <div class="panel-header">
          <div>
            <h2 class="panel-title">التقرير الشامل للحلقة</h2>
            <p class="panel-sub">${esc(teacher.halaqah_name)} — الفترة من ${esc(fromDate)} إلى ${esc(toDate)}</p>
          </div>
          <div class="no-print" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <input type="date" id="rep-from" class="input" style="width:auto;" value="${esc(fromDate)}" />
            <span style="color:var(--ink-muted);">إلى</span>
            <input type="date" id="rep-to" class="input" style="width:auto;" value="${esc(toDate)}" />
            <button type="button" class="btn btn-primary btn-sm" id="rep-apply">تحديث</button>
            <button type="button" class="btn btn-secondary btn-sm" id="rep-week">آخر 7 أيام</button>
            <button type="button" class="btn btn-secondary btn-sm" id="rep-month">آخر 30 يوماً</button>
            <button type="button" class="btn btn-secondary btn-sm" id="rep-csv">${ICONS.download} تصدير CSV</button>
            <button type="button" class="btn btn-secondary btn-sm" id="rep-print">${ICONS.print} طباعة / PDF</button>
          </div>
        </div>

        <div class="panel-body">
          <div class="kpi-grid">
            <div class="kpi-card">
              <span class="kpi-label">آيات الحفظ الجديد</span>
              <span class="kpi-value num">${summary.total_hifz_ayahs || 0}</span>
            </div>
            <div class="kpi-card">
              <span class="kpi-label">آيات المراجعة</span>
              <span class="kpi-value num">${summary.total_review_ayahs || 0}</span>
            </div>
            <div class="kpi-card">
              <span class="kpi-label">إجمالي التسميعات</span>
              <span class="kpi-value num">${summary.total_recitations || 0}</span>
            </div>
            <div class="kpi-card">
              <span class="kpi-label">مجموع النقاط</span>
              <span class="kpi-value num">${summary.total_points || 0}</span>
            </div>
          </div>
        </div>

        <div class="table-wrap">
          ${
            items.length
              ? `
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>الطالب</th>
                      <th>الموضع الحالي</th>
                      <th>الحضور</th>
                      <th>الغياب</th>
                      <th>نسبة الحضور</th>
                      <th>حفظ جديد (آية)</th>
                      <th>مراجعة (آية)</th>
                      <th>النقاط</th>
                      <th class="no-print">ولي الأمر</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${items
                      .map(
                        (it) => `
                        <tr>
                          <td><strong>${esc(it.full_name)}</strong></td>
                          <td>سورة ${esc(it.current_surah_name)} (${it.current_ayah})</td>
                          <td class="num">${Number(it.present_count) + Number(it.late_count)}</td>
                          <td class="num">${it.absent_count}</td>
                          <td><span class="badge ${it.attendance_rate >= 80 ? 'badge-ok' : it.attendance_rate >= 60 ? 'badge-warn' : 'badge-danger'} num">${it.attendance_rate}%</span></td>
                          <td class="num">${it.new_hifz_ayahs}</td>
                          <td class="num">${it.review_ayahs}</td>
                          <td><span class="badge badge-gold num">${it.total_points}</span></td>
                          <td class="no-print">
                            <button type="button" class="btn btn-whatsapp btn-sm" data-wa-id="${it.id}">
                              ${ICONS.whatsapp}
                              واتساب
                            </button>
                          </td>
                        </tr>
                      `
                      )
                      .join('')}
                  </tbody>
                </table>
              `
              : `<div class="empty-state"><p>لا توجد بيانات طلاب للفترة المحددة.</p></div>`
          }
        </div>
      </div>

      <div class="split-2 no-print">
        <div class="panel">
          <div class="panel-header">
            <div>
              <h2 class="panel-title">إعدادات الحلقة والمعلم</h2>
              <p class="panel-sub">تظهر هذه البيانات في الترويسة وتقارير أولياء الأمور</p>
            </div>
          </div>
          <form id="settings-form" class="panel-body" style="display:flex;flex-direction:column;gap:12px;">
            <div class="field">
              <label for="set-halaqah">اسم الحلقة</label>
              <input id="set-halaqah" name="halaqah_name" class="input" required value="${esc(teacher.halaqah_name)}" />
            </div>
            <div class="form-grid-2">
              <div class="field">
                <label for="set-teacher">اسم المعلم</label>
                <input id="set-teacher" name="display_name" class="input" required value="${esc(teacher.display_name)}" />
              </div>
              <div class="field">
                <label for="set-mosque">اسم المسجد / المركز</label>
                <input id="set-mosque" name="mosque_name" class="input" value="${esc(teacher.mosque_name)}" />
              </div>
            </div>
            <div class="form-grid-2">
              <div class="field">
                <label for="set-days">أيام الحلقة</label>
                <input id="set-days" name="schedule_days" class="input" value="${esc(teacher.schedule_days)}" />
              </div>
              <div class="field">
                <label for="set-time">وقت الحلقة</label>
                <input id="set-time" name="schedule_time" class="input" value="${esc(teacher.schedule_time)}" />
              </div>
            </div>
            <div class="field">
              <label for="set-wa">مقدمة رسالة واتساب (اختياري)</label>
              <textarea id="set-wa" name="whatsapp_template" class="textarea" placeholder="تُترك فارغة لاستخدام المقدمة الافتراضية...">${esc(teacher.whatsapp_template || '')}</textarea>
            </div>
            <button type="submit" class="btn btn-primary" id="set-save">حفظ الإعدادات</button>
          </form>
        </div>

        <div style="display:flex;flex-direction:column;gap:16px;">
          <div class="panel">
            <div class="panel-header">
              <div>
                <h2 class="panel-title">تغيير كلمة المرور</h2>
                <p class="panel-sub">تحديث كلمة مرور حساب المعلم (${esc(teacher.username)})</p>
              </div>
            </div>
            <form id="pass-form" class="panel-body" style="display:flex;flex-direction:column;gap:12px;">
              <div class="field">
                <label for="pw-curr">كلمة المرور الحالية</label>
                <input id="pw-curr" name="current_password" type="password" class="input" required dir="ltr" />
              </div>
              <div class="field">
                <label for="pw-new">كلمة المرور الجديدة</label>
                <input id="pw-new" name="new_password" type="password" class="input" required minlength="6" dir="ltr" />
              </div>
              <button type="submit" class="btn btn-secondary" id="pw-save">تحديث كلمة المرور</button>
            </form>
          </div>

          <div class="panel">
            <div class="panel-header">
              <div>
                <h2 class="panel-title">النسخ الاحتياطي للبيانات</h2>
                <p class="panel-sub">تنزيل نسخة كاملة من قاعدة بيانات الحلقة بصيغة JSON</p>
              </div>
            </div>
            <div class="panel-body">
              <button type="button" class="btn btn-secondary" id="btn-backup-json">
                ${ICONS.download}
                تنزيل نسخة احتياطية كاملة (JSON)
              </button>
            </div>
          </div>
        </div>
      </div>
    `;

    container.querySelector('#rep-apply')?.addEventListener('click', () => {
      fromDate = container.querySelector('#rep-from').value || fromDate;
      toDate = container.querySelector('#rep-to').value || toDate;
      loadReport();
    });
    container.querySelector('#rep-week')?.addEventListener('click', () => {
      fromDate = shiftDate(today, -6);
      toDate = today;
      loadReport();
    });
    container.querySelector('#rep-month')?.addEventListener('click', () => {
      fromDate = shiftDate(today, -29);
      toDate = today;
      loadReport();
    });
    container.querySelector('#rep-print')?.addEventListener('click', () => window.print());
    container.querySelector('#rep-csv')?.addEventListener('click', () => {
      downloadCsv(
        `halaqah-report-${fromDate}-to-${toDate}.csv`,
        ['الطالب', 'المسار', 'السورة الحالية', 'الآية', 'أيام الحضور', 'أيام الغياب', 'نسبة الحضور %', 'آيات الحفظ الجديد', 'آيات المراجعة', 'النقاط'],
        items.map((it) => [
          it.full_name,
          it.track,
          it.current_surah_name,
          it.current_ayah,
          Number(it.present_count) + Number(it.late_count),
          it.absent_count,
          it.attendance_rate,
          it.new_hifz_ayahs,
          it.review_ayahs,
          it.total_points
        ])
      );
      toast('تم تصدير ملف CSV', 'ok');
    });

    container.querySelectorAll('[data-wa-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const it = items.find((x) => x.id === Number(btn.dataset.waId));
        if (!it) return;
        const shareUrl = `${window.location.origin}/?p=${encodeURIComponent(it.share_token)}`;
        const msg = buildWhatsappReport({
          teacher,
          student: it,
          stats: { attendance_rate: it.attendance_rate, total_points: it.total_points },
          recitations: [],
          shareUrl
        });
        openWhatsapp(it.parent_phone, msg);
      });
    });

    container.querySelector('#settings-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = container.querySelector('#set-save');
      btn.disabled = true;
      const fd = new FormData(e.currentTarget);
      try {
        const res = await api.updateSettings({
          halaqah_name: fd.get('halaqah_name'),
          display_name: fd.get('display_name'),
          mosque_name: fd.get('mosque_name'),
          schedule_days: fd.get('schedule_days'),
          schedule_time: fd.get('schedule_time'),
          whatsapp_template: fd.get('whatsapp_template')
        });
        ctx.state.teacher = res.teacher;
        ctx.refreshShell();
        toast('تم حفظ إعدادات الحلقة', 'ok');
      } catch (err) {
        toast(err.message, 'error');
      } finally {
        btn.disabled = false;
      }
    });

    container.querySelector('#pass-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = container.querySelector('#pw-save');
      btn.disabled = true;
      const fd = new FormData(e.currentTarget);
      try {
        await api.changePassword({
          current_password: fd.get('current_password'),
          new_password: fd.get('new_password')
        });
        e.currentTarget.reset();
        toast('تم تحديث كلمة المرور بنجاح', 'ok');
      } catch (err) {
        toast(err.message, 'error');
      } finally {
        btn.disabled = false;
      }
    });

    container.querySelector('#btn-backup-json')?.addEventListener('click', async () => {
      try {
        const backup = await api.exportJson();
        const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `halaqah-backup-${today}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        toast('تم تنزيل النسخة الاحتياطية', 'ok');
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  }

  await loadReport();
}
