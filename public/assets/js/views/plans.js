// Plans & Interactive 30-Juz Mushaf Progress Tracker (الخطط والحفظ)

import { api } from '../api.js';
import { getSurah, renderSurahOptions, TRACK_OPTIONS } from '../surahs.js';
import { esc, toast } from '../utils.js';

export async function renderPlansView(container) {
  let students = [];
  let selectedId = null;

  async function load() {
    container.innerHTML = `<div class="panel" style="padding:36px;text-align:center;color:var(--ink-secondary);">جاري تحميل خطط الحفظ...</div>`;
    try {
      const res = await api.listStudents(false);
      students = res.students || [];
      if (!selectedId && students.length) selectedId = students[0].id;
      if (selectedId && !students.some((s) => s.id === selectedId)) {
        selectedId = students[0]?.id || null;
      }
      paint();
    } catch (err) {
      container.innerHTML = `<div class="panel empty-state"><h3>تعذّر تحميل الخطط</h3><p>${esc(err.message)}</p></div>`;
    }
  }

  function paint() {
    if (!students.length) {
      container.innerHTML = `<div class="panel empty-state"><h3>لا يوجد طلاب بعد</h3><p>أضف طلاباً أولاً لمتابعة خطط حفظ الأجزاء الثلاثين.</p></div>`;
      return;
    }

    const current = students.find((s) => s.id === selectedId) || students[0];
    const doneSet = new Set(current.completed_juz || []);
    const pct = Math.round((doneSet.size / 30) * 100);

    container.innerHTML = `
      <div class="split-2">
        <div class="panel">
          <div class="panel-header">
            <div>
              <h2 class="panel-title">لوحة الأجزاء الثلاثين (المصحف الشريف)</h2>
              <p class="panel-sub">اضغط على أي جزء لتحديده كمنجز أو إلغاء إنجازه للطالب المختار</p>
            </div>
            <select id="plan-student-select" class="select" style="width:auto;min-width:210px;">
              ${students.map((s) => `<option value="${s.id}" ${s.id === current.id ? 'selected' : ''}>${esc(s.full_name)}</option>`).join('')}
            </select>
          </div>
          <div class="panel-body" style="display:flex;flex-direction:column;gap:16px;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
              <div>
                <strong>${esc(current.full_name)}</strong>
                <div style="font-size:12.5px;color:var(--ink-secondary);">
                  أتمّ <span class="num">${doneSet.size}</span> من أصل 30 جزءاً (<span class="num">${pct}%</span>)
                </div>
              </div>
              <span class="badge badge-gold">الجزء الحالي: ${current.current_juz}</span>
            </div>

            <div class="progress-bar" style="height:10px;">
              <div class="progress-fill" style="width:${pct}%;"></div>
            </div>

            <div class="juz-grid">
              ${Array.from({ length: 30 }, (_, idx) => {
                const j = idx + 1;
                const isDone = doneSet.has(j);
                const isCurr = Number(current.current_juz) === j && !isDone;
                return `
                  <button type="button" class="juz-cell ${isDone ? 'done' : isCurr ? 'current' : ''}" data-juz="${j}">
                    <span class="juz-num">${j}</span>
                    <span class="juz-label">${isDone ? 'منجز' : isCurr ? 'قيد الحفظ' : 'جزء'}</span>
                  </button>
                `;
              }).join('')}
            </div>
          </div>
        </div>

        <div class="panel">
          <div class="panel-header">
            <div>
              <h2 class="panel-title">تحديث خطة وموضع الطالب</h2>
              <p class="panel-sub">عدّل المسار، الورد اليومي، والموضع الحالي في المصحف</p>
            </div>
          </div>
          <form id="plan-update-form" class="panel-body" style="display:flex;flex-direction:column;gap:14px;">
            <div class="field">
              <label for="pl-track">المسار</label>
              <select id="pl-track" name="track" class="select">
                ${TRACK_OPTIONS.map((t) => `<option value="${esc(t)}" ${current.track === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}
              </select>
            </div>

            <div class="field">
              <label for="pl-target">الورد اليومي المستهدف</label>
              <input id="pl-target" name="daily_target" class="input" value="${esc(current.daily_target)}" />
            </div>

            <div class="field">
              <label for="pl-surah">السورة الحالية</label>
              <select id="pl-surah" name="current_surah" class="select">
                ${renderSurahOptions(current.current_surah)}
              </select>
            </div>

            <div class="form-grid-2">
              <div class="field">
                <label for="pl-ayah">الآية الحالية</label>
                <input id="pl-ayah" name="current_ayah" type="number" class="input num" min="1" value="${current.current_ayah}" />
              </div>
              <div class="field">
                <label for="pl-juz">الجزء الحالي</label>
                <input id="pl-juz" name="current_juz" type="number" class="input num" min="1" max="30" value="${current.current_juz}" />
              </div>
            </div>

            <button type="submit" class="btn btn-primary" id="pl-save">حفظ الخطة</button>
          </form>
        </div>
      </div>
    `;

    container.querySelector('#plan-student-select').addEventListener('change', (e) => {
      selectedId = Number(e.target.value);
      paint();
    });

    container.querySelectorAll('[data-juz]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const j = Number(btn.dataset.juz);
        const nextSet = new Set(current.completed_juz || []);
        if (nextSet.has(j)) nextSet.delete(j);
        else nextSet.add(j);
        const nextArr = [...nextSet].sort((a, b) => a - b);
        const prev = current.completed_juz;
        current.completed_juz = nextArr;
        paint();
        try {
          await api.updateStudent(current.id, { completed_juz: nextArr });
          toast(`تم تحديث الجزء ${j}`, 'ok');
        } catch (err) {
          current.completed_juz = prev;
          paint();
          toast(err.message, 'error');
        }
      });
    });

    const surahSel = container.querySelector('#pl-surah');
    const juzInput = container.querySelector('#pl-juz');
    surahSel.addEventListener('change', () => {
      const s = getSurah(surahSel.value);
      juzInput.value = s.juz;
    });

    container.querySelector('#plan-update-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = container.querySelector('#pl-save');
      btn.disabled = true;
      const fd = new FormData(e.currentTarget);
      const surahNum = Number(fd.get('current_surah'));
      const surahObj = getSurah(surahNum);
      try {
        const res = await api.updateStudent(current.id, {
          track: fd.get('track'),
          daily_target: fd.get('daily_target'),
          current_surah: surahNum,
          current_ayah: Math.min(Math.max(1, Number(fd.get('current_ayah')) || 1), surahObj.ayahs),
          current_juz: Number(fd.get('current_juz')) || surahObj.juz
        });
        Object.assign(current, res.student);
        toast('تم تحديث خطة الحفظ', 'ok');
        paint();
      } catch (err) {
        toast(err.message, 'error');
        btn.disabled = false;
      }
    });
  }

  await load();
}
