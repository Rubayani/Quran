// Today's Live Circle Desk (جلسة اليوم) — The signature teacher workflow

import { api } from '../api.js';
import { getSurah, renderSurahOptions } from '../surahs.js';
import {
  closeDrawer,
  esc,
  formatHijriDate,
  GRADE_META,
  ICONS,
  openDrawer,
  RECITATION_TYPE_META,
  shiftDate,
  toast,
  todayLocalStr
} from '../utils.js';

export async function renderSessionView(container, ctx) {
  let currentDate = ctx.state.sessionDate || ctx.state.today || todayLocalStr();
  let filterMode = 'all';
  let searchQuery = '';
  let sessionData = null;

  async function loadAndRender() {
    ctx.state.sessionDate = currentDate;
    container.innerHTML = `<div class="panel" style="padding:36px;text-align:center;color:var(--ink-secondary);">جاري تحميل جلسة ${esc(currentDate)}...</div>`;
    try {
      sessionData = await api.getSession(currentDate);
      paint();
    } catch (err) {
      container.innerHTML = `<div class="panel empty-state"><h3>تعذّر تحميل الجلسة</h3><p>${esc(err.message)}</p></div>`;
    }
  }

  function paint() {
    const students = sessionData?.students || [];
    const presentCount = students.filter((s) => s.attendance_status === 'present' || s.attendance_status === 'late').length;
    const absentCount = students.filter((s) => s.attendance_status === 'absent').length;
    const recitedCount = students.filter((s) => (s.recitations || []).length > 0).length;
    const totalAyahsToday = students.reduce(
      (sum, s) => sum + (s.recitations || []).reduce((acc, r) => acc + Number(r.ayah_count || 0), 0),
      0
    );

    const filtered = students.filter((s) => {
      if (searchQuery) {
        const q = searchQuery.trim().toLowerCase();
        if (!s.full_name.toLowerCase().includes(q) && !(s.current_surah_name || '').includes(q)) return false;
      }
      if (filterMode === 'pending') return (s.recitations || []).length === 0 && s.attendance_status !== 'absent';
      if (filterMode === 'present') return s.attendance_status === 'present' || s.attendance_status === 'late';
      if (filterMode === 'absent') return s.attendance_status === 'absent' || s.attendance_status === 'excused';
      return true;
    });

    container.innerHTML = `
      <div class="session-toolbar">
        <div>
          <div class="date-switcher">
            <button type="button" class="btn btn-ghost btn-sm" id="btn-prev-day" title="اليوم السابق">السابق</button>
            <input type="date" id="session-date-input" value="${esc(currentDate)}" />
            <button type="button" class="btn btn-ghost btn-sm" id="btn-next-day" title="اليوم التالي">التالي</button>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-today">اليوم</button>
          </div>
          <div style="font-size:12.5px;color:var(--ink-secondary);margin-top:6px;">
            ${esc(formatHijriDate(currentDate))}
          </div>
        </div>

        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-secondary" id="btn-bulk-present">
            تحضير الكل حاضر
          </button>
          <button type="button" class="btn btn-primary" id="btn-quick-add-student">
            ${ICONS.plus}
            إضافة طالب
          </button>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card">
          <span class="kpi-label">الحضور اليوم</span>
          <span class="kpi-value num">${presentCount} <span style="font-size:14px;font-weight:500;color:var(--ink-muted);">/ ${students.length}</span></span>
          <span class="kpi-foot">${absentCount} غائب بدون عذر</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">أتمّوا التسميع</span>
          <span class="kpi-value num">${recitedCount}</span>
          <span class="kpi-foot">متبقي ${Math.max(0, presentCount - recitedCount)} من الحاضرين</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">آيات اليوم</span>
          <span class="kpi-value num">${totalAyahsToday}</span>
          <span class="kpi-foot">حفظ ومراجعة مسمّعة</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">نسبة الإنجاز</span>
          <span class="kpi-value num">${students.length ? Math.round((recitedCount / students.length) * 100) : 0}%</span>
          <span class="kpi-foot">من طلاب الحلقة النشطين</span>
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <div class="segmented" role="tablist">
            <button type="button" data-filter="all" class="${filterMode === 'all' ? 'active' : ''}">الكل (${students.length})</button>
            <button type="button" data-filter="pending" class="${filterMode === 'pending' ? 'active' : ''}">لم يسمّع بعد</button>
            <button type="button" data-filter="present" class="${filterMode === 'present' ? 'active' : ''}">الحاضرون</button>
            <button type="button" data-filter="absent" class="${filterMode === 'absent' ? 'active' : ''}">الغياب</button>
          </div>
          <input type="search" id="desk-search" class="input search-input" placeholder="ابحث باسم الطالب أو السورة..." value="${esc(searchQuery)}" />
        </div>

        <div class="desk-list">
          ${
            students.length === 0
              ? `
                <div class="empty-state">
                  <h3>لا يوجد طلاب مسجّلون في الحلقة بعد</h3>
                  <p>أضف أول طالب الآن لتبدأ التحضير ورصد التسميع اليومي مباشرة.</p>
                  <button type="button" class="btn btn-primary" id="btn-empty-add">${ICONS.plus} إضافة أول طالب</button>
                </div>
              `
              : filtered.length === 0
                ? `<div class="empty-state"><p>لا توجد نتائج مطابقة للفلتر أو البحث الحالي.</p></div>`
                : filtered.map((s) => renderDeskRow(s)).join('')
          }
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <div>
            <h2 class="panel-title">ملاحظات جلسة اليوم</h2>
            <p class="panel-sub">ملاحظات عامة حول سير الحلقة أو التنبيهات للجلسة القادمة</p>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-save-notes">حفظ الملاحظات</button>
        </div>
        <div class="panel-body">
          <textarea id="session-notes-input" class="textarea" placeholder="مثال: مراجعة جماعية لأحكام المدود، تكريم المتفوقين الأسبوع القادم...">${esc(sessionData?.session?.notes || '')}</textarea>
        </div>
      </div>
    `;

    bindEvents();
  }

  function renderDeskRow(s) {
    const att = s.attendance_status;
    const recs = s.recitations || [];
    return `
      <div class="desk-row" data-student-id="${s.id}">
        <div class="student-main">
          <button type="button" class="student-name-btn" data-open-profile="${s.id}">${esc(s.full_name)}</button>
          <div class="student-pos">
            <span>سورة ${esc(s.current_surah_name)} · آية <span class="num">${s.current_ayah}</span></span>
            <span class="badge badge-neutral">${esc(s.daily_target || s.track)}</span>
          </div>
          ${
            recs.length
              ? `
                <div class="rec-chips">
                  ${recs
                    .map((r) => {
                      const tm = RECITATION_TYPE_META[r.type] || { short: r.type, badge: 'badge-neutral' };
                      const gm = GRADE_META[r.grade] || { label: r.grade };
                      return `
                        <span class="rec-chip">
                          <span class="badge ${tm.badge}" style="padding:1px 6px;font-size:11px;">${tm.short}</span>
                          <span>${esc(r.surah_name)} (${r.from_ayah}-${r.to_ayah}) · ${gm.label}</span>
                          <button type="button" class="rec-del" data-del-rec="${r.id}" title="حذف هذا التسميع">&times;</button>
                        </span>
                      `;
                    })
                    .join('')}
                </div>
              `
              : ''
          }
        </div>

        <div class="att-pills" role="group" aria-label="حالة حضور ${esc(s.full_name)}">
          ${[
            ['present', 'حاضر'],
            ['late', 'متأخر'],
            ['excused', 'بعذر'],
            ['absent', 'غائب']
          ]
            .map(
              ([code, label]) =>
                `<button type="button" class="att-pill ${att === code ? `active-${code}` : ''}" data-att="${code}" data-sid="${s.id}">${label}</button>`
            )
            .join('')}
        </div>

        <div style="display:flex;gap:6px;justify-content:flex-end;">
          <button type="button" class="btn ${recs.length ? 'btn-secondary' : 'btn-primary'} btn-sm" data-recite="${s.id}">
            ${ICONS.book}
            ${recs.length ? 'تسميع إضافي' : 'رصد تسميع'}
          </button>
        </div>
      </div>
    `;
  }

  function bindEvents() {
    container.querySelector('#btn-prev-day')?.addEventListener('click', () => {
      currentDate = shiftDate(currentDate, -1);
      loadAndRender();
    });
    container.querySelector('#btn-next-day')?.addEventListener('click', () => {
      currentDate = shiftDate(currentDate, 1);
      loadAndRender();
    });
    container.querySelector('#btn-today')?.addEventListener('click', () => {
      currentDate = ctx.state.today || todayLocalStr();
      loadAndRender();
    });
    container.querySelector('#session-date-input')?.addEventListener('change', (e) => {
      if (e.target.value) {
        currentDate = e.target.value;
        loadAndRender();
      }
    });

    container.querySelectorAll('[data-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        filterMode = btn.dataset.filter;
        paint();
      });
    });

    const searchInput = container.querySelector('#desk-search');
    searchInput?.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      const pos = e.target.selectionStart;
      paint();
      const restored = container.querySelector('#desk-search');
      if (restored) {
        restored.focus();
        restored.setSelectionRange(pos, pos);
      }
    });

    container.querySelector('#btn-bulk-present')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      try {
        await api.bulkAttendance({ session_date: currentDate, status: 'present', only_unmarked: true });
        toast('تم تحضير جميع الطلاب غير المحضّرين كـ (حاضر)', 'ok');
        await loadAndRender();
      } catch (err) {
        toast(err.message, 'error');
        btn.disabled = false;
      }
    });

    const openAdd = () => ctx.openStudentModal(null, () => loadAndRender());
    container.querySelector('#btn-quick-add-student')?.addEventListener('click', openAdd);
    container.querySelector('#btn-empty-add')?.addEventListener('click', openAdd);

    container.querySelectorAll('[data-att]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const studentId = Number(btn.dataset.sid);
        const status = btn.dataset.att;
        const student = sessionData.students.find((x) => x.id === studentId);
        if (!student) return;
        const prev = student.attendance_status;
        student.attendance_status = status;
        paint();
        try {
          await api.markAttendance({ session_date: currentDate, student_id: studentId, status });
        } catch (err) {
          student.attendance_status = prev;
          paint();
          toast(err.message, 'error');
        }
      });
    });

    container.querySelectorAll('[data-recite]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const student = sessionData.students.find((x) => x.id === Number(btn.dataset.recite));
        if (student) openRecitationDrawer(student);
      });
    });

    container.querySelectorAll('[data-del-rec]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const recId = Number(btn.dataset.delRec);
        if (!confirm('هل تريد حذف هذا التسميع؟')) return;
        try {
          await api.deleteRecitation(recId);
          toast('تم حذف التسميع', 'ok');
          await loadAndRender();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    });

    container.querySelectorAll('[data-open-profile]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ctx.openStudentProfile(Number(btn.dataset.openProfile), () => loadAndRender());
      });
    });

    container.querySelector('#btn-save-notes')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      const notes = container.querySelector('#session-notes-input')?.value || '';
      btn.disabled = true;
      try {
        await api.saveSessionNotes(currentDate, notes);
        sessionData.session.notes = notes;
        toast('تم حفظ ملاحظات الجلسة', 'ok');
      } catch (err) {
        toast(err.message, 'error');
      } finally {
        btn.disabled = false;
      }
    });
  }

  function openRecitationDrawer(student) {
    const surahObj = getSurah(student.current_surah || 78);
    const suggestedFrom = Math.min((student.current_ayah || 0) + 1, surahObj.ayahs);
    const suggestedTo = Math.min(suggestedFrom + 6, surahObj.ayahs);

    let selectedType = 'new_hifz';
    let selectedGrade = 'excellent';

    const calcDefaultPoints = () => {
      const base = selectedType === 'new_hifz' ? 10 : selectedType === 'near_review' ? 6 : 8;
      if (selectedGrade === 'excellent') return base;
      if (selectedGrade === 'very_good') return Math.max(2, base - 2);
      if (selectedGrade === 'good') return Math.max(1, Math.round(base * 0.6));
      return 1;
    };

    openDrawer(
      `
        <div class="sheet-header">
          <div>
            <h2 class="sheet-title">رصد تسميع: ${esc(student.full_name)}</h2>
            <div style="font-size:12.5px;color:var(--ink-secondary);">
              الموضع الحالي: سورة ${esc(student.current_surah_name)} · آية ${student.current_ayah}
            </div>
          </div>
          <button type="button" class="btn btn-ghost btn-icon" id="rec-close">${ICONS.close}</button>
        </div>

        <form id="rec-form" class="sheet-body">
          <div class="field">
            <label>نوع التسميع</label>
            <div class="choice-grid" id="rec-type-grid">
              <button type="button" class="choice-btn selected" data-type="new_hifz">حفظ جديد</button>
              <button type="button" class="choice-btn" data-type="near_review">مراجعة قريبة</button>
              <button type="button" class="choice-btn" data-type="far_review">مراجعة بعيدة</button>
            </div>
          </div>

          <div class="field">
            <label for="rec-surah">السورة</label>
            <select id="rec-surah" name="surah_number" class="select">
              ${renderSurahOptions(surahObj.number)}
            </select>
          </div>

          <div class="form-grid-2">
            <div class="field">
              <label for="rec-from">من آية</label>
              <input id="rec-from" name="from_ayah" type="number" class="input num" min="1" max="${surahObj.ayahs}" value="${suggestedFrom}" required />
            </div>
            <div class="field">
              <label for="rec-to">إلى آية <span id="rec-max-hint" class="field-hint">(الحد: ${surahObj.ayahs})</span></label>
              <input id="rec-to" name="to_ayah" type="number" class="input num" min="1" max="${surahObj.ayahs}" value="${suggestedTo}" required />
            </div>
          </div>

          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
            <span id="rec-ayah-count" class="badge badge-gold"></span>
            <div style="display:flex;gap:6px;">
              <button type="button" class="btn btn-secondary btn-sm" data-preset="5">+5 آيات</button>
              <button type="button" class="btn btn-secondary btn-sm" data-preset="10">+10 آيات</button>
              <button type="button" class="btn btn-secondary btn-sm" data-preset="end">نهاية السورة</button>
            </div>
          </div>

          <div class="field">
            <label>التقدير</label>
            <div class="choice-grid" id="rec-grade-grid">
              <button type="button" class="choice-btn selected" data-grade="excellent">ممتاز</button>
              <button type="button" class="choice-btn" data-grade="very_good">جيد جداً</button>
              <button type="button" class="choice-btn" data-grade="good">جيد</button>
              <button type="button" class="choice-btn" data-grade="needs_repeat">يحتاج إعادة</button>
            </div>
          </div>

          <div class="form-grid-2">
            <div class="field">
              <label>عدد الأخطاء والتنبيهات</label>
              <div class="stepper">
                <button type="button" id="err-minus">−</button>
                <input id="rec-mistakes" name="mistakes_count" type="number" min="0" max="100" value="0" />
                <button type="button" id="err-plus">+</button>
              </div>
            </div>
            <div class="field">
              <label for="rec-points">النقاط المكتسبة</label>
              <input id="rec-points" name="points" type="number" class="input num" min="0" max="100" value="${calcDefaultPoints()}" />
            </div>
          </div>

          <div class="field">
            <label for="rec-note">ملاحظة المعلم (اختياري)</label>
            <textarea id="rec-note" name="note" class="textarea" placeholder="مثال: أحسن في تطبيق الإدغام، يحتاج تثبيت الآية الأخيرة..."></textarea>
          </div>
        </form>

        <div class="sheet-footer">
          <button type="button" class="btn btn-secondary" id="rec-cancel">إلغاء</button>
          <button type="submit" form="rec-form" class="btn btn-primary" id="rec-submit">حفظ التسميع</button>
        </div>
      `,
      (panel) => {
        const surahSelect = panel.querySelector('#rec-surah');
        const fromInput = panel.querySelector('#rec-from');
        const toInput = panel.querySelector('#rec-to');
        const maxHint = panel.querySelector('#rec-max-hint');
        const countBadge = panel.querySelector('#rec-ayah-count');
        const mistakesInput = panel.querySelector('#rec-mistakes');
        const pointsInput = panel.querySelector('#rec-points');

        const refreshAyahBadge = () => {
          const s = getSurah(surahSelect.value);
          fromInput.max = s.ayahs;
          toInput.max = s.ayahs;
          maxHint.textContent = `(الحد: ${s.ayahs})`;
          const f = Number(fromInput.value) || 1;
          const t = Number(toInput.value) || 1;
          const diff = t >= f ? t - f + 1 : 0;
          countBadge.textContent = diff > 0 ? `عدد الآيات: ${diff} آية` : 'تحقق من نطاق الآيات';
        };
        refreshAyahBadge();

        surahSelect.addEventListener('change', () => {
          const s = getSurah(surahSelect.value);
          fromInput.value = 1;
          toInput.value = Math.min(10, s.ayahs);
          refreshAyahBadge();
        });
        fromInput.addEventListener('input', refreshAyahBadge);
        toInput.addEventListener('input', refreshAyahBadge);

        panel.querySelectorAll('[data-preset]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const s = getSurah(surahSelect.value);
            const f = Math.max(1, Math.min(Number(fromInput.value) || 1, s.ayahs));
            fromInput.value = f;
            if (btn.dataset.preset === 'end') {
              toInput.value = s.ayahs;
            } else {
              toInput.value = Math.min(s.ayahs, f + Number(btn.dataset.preset) - 1);
            }
            refreshAyahBadge();
          });
        });

        panel.querySelectorAll('#rec-type-grid [data-type]').forEach((btn) => {
          btn.addEventListener('click', () => {
            selectedType = btn.dataset.type;
            panel.querySelectorAll('#rec-type-grid [data-type]').forEach((b) => b.classList.remove('selected'));
            btn.classList.add('selected');
            pointsInput.value = calcDefaultPoints();
          });
        });

        panel.querySelectorAll('#rec-grade-grid [data-grade]').forEach((btn) => {
          btn.addEventListener('click', () => {
            selectedGrade = btn.dataset.grade;
            panel.querySelectorAll('#rec-grade-grid [data-grade]').forEach((b) => b.classList.remove('selected'));
            btn.classList.add('selected');
            pointsInput.value = calcDefaultPoints();
          });
        });

        panel.querySelector('#err-minus').addEventListener('click', () => {
          mistakesInput.value = Math.max(0, (Number(mistakesInput.value) || 0) - 1);
        });
        panel.querySelector('#err-plus').addEventListener('click', () => {
          mistakesInput.value = Math.min(100, (Number(mistakesInput.value) || 0) + 1);
        });

        panel.querySelector('#rec-close').addEventListener('click', closeDrawer);
        panel.querySelector('#rec-cancel').addEventListener('click', closeDrawer);

        panel.querySelector('#rec-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const submitBtn = panel.querySelector('#rec-submit');
          submitBtn.disabled = true;
          try {
            await api.addRecitation({
              session_date: currentDate,
              student_id: student.id,
              type: selectedType,
              surah_number: Number(surahSelect.value),
              from_ayah: Number(fromInput.value),
              to_ayah: Number(toInput.value),
              grade: selectedGrade,
              mistakes_count: Number(mistakesInput.value) || 0,
              points: Number(pointsInput.value) || 0,
              note: panel.querySelector('#rec-note').value
            });
            toast(`تم حفظ تسميع ${student.full_name}`, 'ok');
            closeDrawer();
            await loadAndRender();
          } catch (err) {
            toast(err.message, 'error');
            submitBtn.disabled = false;
          }
        });
      }
    );
  }

  await loadAndRender();
}
