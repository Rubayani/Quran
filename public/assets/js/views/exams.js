// Exams & Evaluations View (الاختبارات)

import { api } from '../api.js';
import { renderSurahOptions } from '../surahs.js';
import {
  closeModal,
  esc,
  EXAM_TYPE_META,
  formatArabicShortDate,
  ICONS,
  openModal,
  toast,
  todayLocalStr
} from '../utils.js';

export async function renderExamsView(container, ctx) {
  let exams = [];
  let students = [];
  let typeFilter = '';
  let studentFilter = '';

  async function load() {
    container.innerHTML = `<div class="panel" style="padding:36px;text-align:center;color:var(--ink-secondary);">جاري تحميل سجل الاختبارات...</div>`;
    try {
      const [exRes, stRes] = await Promise.all([
        api.listExams({ exam_type: typeFilter, student_id: studentFilter }),
        api.listStudents(false)
      ]);
      exams = exRes.exams || [];
      students = stRes.students || [];
      paint();
    } catch (err) {
      container.innerHTML = `<div class="panel empty-state"><h3>تعذّر تحميل الاختبارات</h3><p>${esc(err.message)}</p></div>`;
    }
  }

  function paint() {
    const avgScore = exams.length
      ? Math.round((exams.reduce((s, e) => s + Number(e.score || 0), 0) / exams.length) * 10) / 10
      : 0;
    const excellentCount = exams.filter((e) => Number(e.score) >= 90).length;

    container.innerHTML = `
      <div class="kpi-grid" style="grid-template-columns:repeat(3,minmax(0,1fr));">
        <div class="kpi-card">
          <span class="kpi-label">إجمالي الاختبارات</span>
          <span class="kpi-value num">${exams.length}</span>
          <span class="kpi-foot">اختبار مسجّل</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">متوسط الدرجات</span>
          <span class="kpi-value num">${avgScore}%</span>
          <span class="kpi-foot">عبر جميع الاختبارات</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">حصلوا على امتياز (90%+)</span>
          <span class="kpi-value num">${excellentCount}</span>
          <span class="kpi-foot">نسبة التميز ${exams.length ? Math.round((excellentCount / exams.length) * 100) : 0}%</span>
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <select id="ex-filter-student" class="select" style="width:auto;">
              <option value="">جميع الطلاب</option>
              ${students.map((s) => `<option value="${s.id}" ${String(studentFilter) === String(s.id) ? 'selected' : ''}>${esc(s.full_name)}</option>`).join('')}
            </select>
            <select id="ex-filter-type" class="select" style="width:auto;">
              <option value="">جميع الأنواع</option>
              <option value="surah" ${typeFilter === 'surah' ? 'selected' : ''}>اختبار سورة</option>
              <option value="juz" ${typeFilter === 'juz' ? 'selected' : ''}>اختبار جزء</option>
              <option value="periodic" ${typeFilter === 'periodic' ? 'selected' : ''}>اختبار دوري</option>
              <option value="final" ${typeFilter === 'final' ? 'selected' : ''}>اختبار ختمة</option>
            </select>
          </div>
          <button type="button" class="btn btn-primary" id="ex-add-btn">
            ${ICONS.plus}
            تسجيل اختبار جديد
          </button>
        </div>

        <div class="table-wrap">
          ${
            exams.length
              ? `
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>الطالب</th>
                      <th>النوع</th>
                      <th>عنوان الاختبار والنطاق</th>
                      <th>الدرجة</th>
                      <th>التاريخ</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    ${exams
                      .map((e) => {
                        const meta = EXAM_TYPE_META[e.exam_type] || { label: e.exam_type, badge: 'badge-neutral' };
                        return `
                          <tr>
                            <td><strong>${esc(e.student_name)}</strong></td>
                            <td><span class="badge ${meta.badge}">${meta.label}</span></td>
                            <td>
                              <div>${esc(e.title)}</div>
                              ${
                                e.from_surah_name
                                  ? `<div style="font-size:12px;color:var(--ink-muted);">من سورة ${esc(e.from_surah_name)}${e.to_surah_name ? ` إلى ${esc(e.to_surah_name)}` : ''}</div>`
                                  : ''
                              }
                              ${e.notes ? `<div style="font-size:12px;color:var(--ink-secondary);">${esc(e.notes)}</div>` : ''}
                            </td>
                            <td>
                              <span class="badge ${Number(e.score) >= 90 ? 'badge-ok' : Number(e.score) >= 70 ? 'badge-gold' : 'badge-danger'} num">
                                ${e.score}% · ${esc(e.grade)}
                              </span>
                            </td>
                            <td>${esc(formatArabicShortDate(e.exam_date))}</td>
                            <td>
                              <button type="button" class="btn btn-ghost btn-sm" data-del-exam="${e.id}">حذف</button>
                            </td>
                          </tr>
                        `;
                      })
                      .join('')}
                  </tbody>
                </table>
              `
              : `
                <div class="empty-state">
                  <h3>لا توجد اختبارات مسجلة بعد</h3>
                  <p>سجّل اختبارات السور والأجزاء لمتابعة مستوى التثبيت لدى كل طالب.</p>
                </div>
              `
          }
        </div>
      </div>
    `;

    container.querySelector('#ex-filter-student')?.addEventListener('change', (e) => {
      studentFilter = e.target.value;
      load();
    });
    container.querySelector('#ex-filter-type')?.addEventListener('change', (e) => {
      typeFilter = e.target.value;
      load();
    });
    container.querySelector('#ex-add-btn')?.addEventListener('click', openAddExamModal);
    container.querySelectorAll('[data-del-exam]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('هل تريد حذف هذا الاختبار؟')) return;
        try {
          await api.deleteExam(Number(btn.dataset.delExam));
          toast('تم حذف الاختبار', 'ok');
          load();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    });
  }

  function openAddExamModal() {
    if (!students.length) {
      toast('أضف طلاباً أولاً قبل تسجيل اختبار', 'error');
      return;
    }

    openModal(
      `
        <div class="sheet-header">
          <h2 class="sheet-title">تسجيل اختبار جديد</h2>
          <button type="button" class="btn btn-ghost btn-icon" id="ex-m-close">${ICONS.close}</button>
        </div>
        <form id="exam-form" class="sheet-body">
          <div class="form-grid-2">
            <div class="field">
              <label for="ex-student">الطالب</label>
              <select id="ex-student" name="student_id" class="select" required>
                ${students.map((s) => `<option value="${s.id}">${esc(s.full_name)}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label for="ex-type">نوع الاختبار</label>
              <select id="ex-type" name="exam_type" class="select">
                <option value="juz">اختبار جزء</option>
                <option value="surah">اختبار سورة</option>
                <option value="periodic">اختبار دوري</option>
                <option value="final">اختبار ختمة</option>
              </select>
            </div>
          </div>

          <div class="field">
            <label for="ex-title">عنوان الاختبار</label>
            <input id="ex-title" name="title" class="input" required placeholder="مثال: اختبار جزء عمّ كاملاً" />
          </div>

          <div class="form-grid-2">
            <div class="field">
              <label for="ex-from-s">من سورة (اختياري)</label>
              <select id="ex-from-s" name="from_surah" class="select">
                <option value="">— اختياري —</option>
                ${renderSurahOptions(-1)}
              </select>
            </div>
            <div class="field">
              <label for="ex-to-s">إلى سورة (اختياري)</label>
              <select id="ex-to-s" name="to_surah" class="select">
                <option value="">— اختياري —</option>
                ${renderSurahOptions(-1)}
              </select>
            </div>
          </div>

          <div class="form-grid-2">
            <div class="field">
              <label for="ex-score">الدرجة (من 100)</label>
              <input id="ex-score" name="score" type="number" step="0.5" min="0" max="100" class="input num" required value="95" />
            </div>
            <div class="field">
              <label for="ex-date">تاريخ الاختبار</label>
              <input id="ex-date" name="exam_date" type="date" class="input" value="${esc(ctx.state.today || todayLocalStr())}" />
            </div>
          </div>

          <div class="field">
            <label for="ex-notes">ملاحظات لجنة/معلم الاختبار</label>
            <textarea id="ex-notes" name="notes" class="textarea" placeholder="مثال: إتقان في الغنن والمدود..."></textarea>
          </div>
        </form>
        <div class="sheet-footer">
          <button type="button" class="btn btn-secondary" id="ex-m-cancel">إلغاء</button>
          <button type="submit" form="exam-form" class="btn btn-primary" id="ex-m-save">حفظ الاختبار</button>
        </div>
      `,
      (dialog) => {
        dialog.querySelector('#ex-m-close').addEventListener('click', closeModal);
        dialog.querySelector('#ex-m-cancel').addEventListener('click', closeModal);
        dialog.querySelector('#exam-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const btn = dialog.querySelector('#ex-m-save');
          btn.disabled = true;
          const fd = new FormData(e.currentTarget);
          try {
            await api.createExam({
              student_id: Number(fd.get('student_id')),
              exam_type: fd.get('exam_type'),
              title: fd.get('title'),
              from_surah: fd.get('from_surah') ? Number(fd.get('from_surah')) : null,
              to_surah: fd.get('to_surah') ? Number(fd.get('to_surah')) : null,
              score: Number(fd.get('score')),
              exam_date: fd.get('exam_date'),
              notes: fd.get('notes')
            });
            toast('تم تسجيل نتيجة الاختبار', 'ok');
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
