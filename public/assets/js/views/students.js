// Students Directory, Add/Edit Modal, and Rich Student Profile Drawer (with WhatsApp & Parent Link)

import { api } from '../api.js';
import { getSurah, renderSurahOptions, TRACK_OPTIONS } from '../surahs.js';
import {
  ATTENDANCE_META,
  buildWhatsappReport,
  closeDrawer,
  closeModal,
  copyToClipboard,
  esc,
  formatArabicShortDate,
  GRADE_META,
  ICONS,
  openDrawer,
  openModal,
  openWhatsapp,
  RECITATION_TYPE_META,
  toast
} from '../utils.js';

export function openStudentFormModal(existingStudent, onSaved) {
  const isEdit = Boolean(existingStudent);
  const s = existingStudent || {
    full_name: '',
    age: '',
    grade_level: '',
    parent_name: '',
    parent_phone: '',
    track: 'جزء عمّ',
    current_surah: 78,
    current_ayah: 1,
    daily_target: '5 أسطر يومياً',
    notes: ''
  };

  openModal(
    `
      <div class="sheet-header">
        <h2 class="sheet-title">${isEdit ? 'تعديل بيانات الطالب' : 'إضافة طالب جديد'}</h2>
        <button type="button" class="btn btn-ghost btn-icon" id="st-close">${ICONS.close}</button>
      </div>
      <form id="student-modal-form" class="sheet-body">
        <div class="field">
          <label for="st-name">اسم الطالب الكامل</label>
          <input id="st-name" name="full_name" class="input" required placeholder="مثال: عبدالله بن فهد العتيبي" value="${esc(s.full_name)}" />
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label for="st-age">العمر (اختياري)</label>
            <input id="st-age" name="age" type="number" class="input num" min="4" max="80" value="${esc(s.age ?? '')}" />
          </div>
          <div class="field">
            <label for="st-grade">الصف الدراسي</label>
            <input id="st-grade" name="grade_level" class="input" placeholder="مثال: الخامس الابتدائي" value="${esc(s.grade_level)}" />
          </div>
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label for="st-pname">اسم ولي الأمر</label>
            <input id="st-pname" name="parent_name" class="input" value="${esc(s.parent_name)}" />
          </div>
          <div class="field">
            <label for="st-pphone">جوال ولي الأمر (لواتساب)</label>
            <input id="st-pphone" name="parent_phone" class="input num" dir="ltr" placeholder="05xxxxxxxx" value="${esc(s.parent_phone)}" />
          </div>
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label for="st-track">المسار / الخطة</label>
            <select id="st-track" name="track" class="select">
              ${TRACK_OPTIONS.map((t) => `<option value="${esc(t)}" ${s.track === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="st-target">الورد اليومي المستهدف</label>
            <input id="st-target" name="daily_target" class="input" placeholder="مثال: نصف وجه يومياً" value="${esc(s.daily_target)}" />
          </div>
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label for="st-surah">السورة الحالية</label>
            <select id="st-surah" name="current_surah" class="select">
              ${renderSurahOptions(s.current_surah || 78)}
            </select>
          </div>
          <div class="field">
            <label for="st-ayah">الآية الحالية</label>
            <input id="st-ayah" name="current_ayah" type="number" class="input num" min="1" value="${esc(s.current_ayah || 1)}" />
          </div>
        </div>

        <div class="field">
          <label for="st-notes">ملاحظات المعلم</label>
          <textarea id="st-notes" name="notes" class="textarea" placeholder="أي ملاحظات تربوية أو تعليمية...">${esc(s.notes)}</textarea>
        </div>
      </form>
      <div class="sheet-footer">
        <button type="button" class="btn btn-secondary" id="st-cancel">إلغاء</button>
        <button type="submit" form="student-modal-form" class="btn btn-primary" id="st-save">
          ${isEdit ? 'حفظ التعديلات' : 'تسجيل الطالب'}
        </button>
      </div>
    `,
    (dialog) => {
      dialog.querySelector('#st-close').addEventListener('click', closeModal);
      dialog.querySelector('#st-cancel').addEventListener('click', closeModal);

      dialog.querySelector('#student-modal-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = dialog.querySelector('#st-save');
        btn.disabled = true;
        const fd = new FormData(e.currentTarget);
        const surahNum = Number(fd.get('current_surah')) || 78;
        const surahObj = getSurah(surahNum);
        const payload = {
          full_name: fd.get('full_name'),
          age: fd.get('age') ? Number(fd.get('age')) : null,
          grade_level: fd.get('grade_level'),
          parent_name: fd.get('parent_name'),
          parent_phone: fd.get('parent_phone'),
          track: fd.get('track'),
          daily_target: fd.get('daily_target'),
          current_surah: surahNum,
          current_ayah: Math.min(Math.max(1, Number(fd.get('current_ayah')) || 1), surahObj.ayahs),
          current_juz: surahObj.juz,
          notes: fd.get('notes')
        };

        try {
          if (isEdit) {
            await api.updateStudent(existingStudent.id, payload);
            toast('تم تحديث بيانات الطالب', 'ok');
          } else {
            await api.createStudent(payload);
            toast('تم تسجيل الطالب في الحلقة', 'ok');
          }
          closeModal();
          if (onSaved) onSaved();
        } catch (err) {
          toast(err.message, 'error');
          btn.disabled = false;
        }
      });
    }
  );
}

export async function openStudentProfileDrawer(studentId, ctx, onMutated) {
  openDrawer(
    `
      <div class="sheet-header">
        <h2 class="sheet-title">ملف الطالب</h2>
        <button type="button" class="btn btn-ghost btn-icon" id="prof-close">${ICONS.close}</button>
      </div>
      <div class="sheet-body" style="align-items:center;justify-content:center;color:var(--ink-secondary);">
        جاري تحميل ملف الطالب...
      </div>
    `,
    (panel) => panel.querySelector('#prof-close').addEventListener('click', closeDrawer)
  );

  let activeTab = 'recitations';

  async function loadProfile() {
    try {
      const data = await api.getStudent(studentId);
      renderProfile(data);
    } catch (err) {
      toast(err.message, 'error');
      closeDrawer();
    }
  }

  function renderProfile(data) {
    const { student, stats, recitations, attendance, exams, bonus } = data;
    const shareUrl = `${window.location.origin}/?p=${encodeURIComponent(student.share_token)}`;
    const waMessage = buildWhatsappReport({
      teacher: ctx.state.teacher,
      student,
      stats,
      recitations,
      shareUrl
    });

    openDrawer(
      `
        <div class="sheet-header">
          <div>
            <h2 class="sheet-title">${esc(student.full_name)}</h2>
            <div style="font-size:12.5px;color:var(--ink-secondary);">
              ${esc(student.track)} · سورة ${esc(student.current_surah_name)} (آية ${student.current_ayah})
              ${student.is_active ? '' : ' · <span class="badge badge-danger">مؤرشف</span>'}
            </div>
          </div>
          <button type="button" class="btn btn-ghost btn-icon" id="prof-close">${ICONS.close}</button>
        </div>

        <div class="sheet-body">
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;">
            <div class="kpi-card" style="padding:10px 12px;">
              <span class="kpi-label">الحضور</span>
              <span class="kpi-value num" style="font-size:20px;">${stats.attendance_rate}%</span>
            </div>
            <div class="kpi-card" style="padding:10px 12px;">
              <span class="kpi-label">النقاط</span>
              <span class="kpi-value num" style="font-size:20px;">${stats.total_points}</span>
            </div>
            <div class="kpi-card" style="padding:10px 12px;">
              <span class="kpi-label">الأجزاء المنجزة</span>
              <span class="kpi-value num" style="font-size:20px;">${(student.completed_juz || []).length}/30</span>
            </div>
          </div>

          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn btn-secondary btn-sm" id="prof-edit">تعديل البيانات</button>
            <button type="button" class="btn btn-whatsapp btn-sm" id="prof-wa-quick">${ICONS.whatsapp} إرسال تقرير واتساب</button>
            <button type="button" class="btn btn-secondary btn-sm" id="prof-archive">
              ${student.is_active ? 'أرشفة الطالب' : 'استعادة الطالب'}
            </button>
            <button type="button" class="btn btn-danger btn-sm" id="prof-delete">حذف</button>
          </div>

          <div class="segmented" style="width:100%;display:grid;grid-template-columns:repeat(4,1fr);">
            <button type="button" data-ptab="recitations" class="${activeTab === 'recitations' ? 'active' : ''}">التسميع</button>
            <button type="button" data-ptab="attendance" class="${activeTab === 'attendance' ? 'active' : ''}">الحضور</button>
            <button type="button" data-ptab="exams" class="${activeTab === 'exams' ? 'active' : ''}">الاختبارات</button>
            <button type="button" data-ptab="parent" class="${activeTab === 'parent' ? 'active' : ''}">ولي الأمر</button>
          </div>

          <div id="prof-tab-body" style="display:flex;flex-direction:column;gap:10px;">
            ${
              activeTab === 'recitations'
                ? recitations.length
                  ? recitations
                      .map((r) => {
                        const tm = RECITATION_TYPE_META[r.type] || { label: r.type, badge: 'badge-neutral' };
                        const gm = GRADE_META[r.grade] || { label: r.grade, badge: 'badge-neutral' };
                        return `
                          <div style="padding:10px 12px;border:1px solid var(--border);border-radius:10px;display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
                            <div>
                              <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
                                <span class="badge ${tm.badge}">${tm.label}</span>
                                <strong>سورة ${esc(r.surah_name)}</strong>
                                <span style="font-size:12.5px;color:var(--ink-secondary);">(${r.from_ayah} - ${r.to_ayah})</span>
                              </div>
                              <div style="font-size:12px;color:var(--ink-muted);margin-top:4px;">
                                ${esc(formatArabicShortDate(r.session_date))} · ${gm.label} · +${r.points} نقطة
                                ${r.mistakes_count ? `· ${r.mistakes_count} أخطاء` : ''}
                              </div>
                              ${r.note ? `<div style="font-size:12.5px;margin-top:4px;">${esc(r.note)}</div>` : ''}
                            </div>
                            <button type="button" class="btn btn-ghost btn-sm" data-del-rec="${r.id}" title="حذف">&times;</button>
                          </div>
                        `;
                      })
                      .join('')
                  : `<p style="color:var(--ink-muted);text-align:center;">لا توجد تسميعات مسجلة لهذا الطالب بعد.</p>`
                : activeTab === 'attendance'
                  ? attendance.length
                    ? `<div style="display:flex;flex-wrap:wrap;gap:6px;">
                        ${attendance
                          .map((a) => {
                            const am = ATTENDANCE_META[a.status] || { label: a.status, badge: 'badge-neutral' };
                            return `<span class="badge ${am.badge}">${esc(formatArabicShortDate(a.session_date))} · ${am.label}</span>`;
                          })
                          .join('')}
                      </div>`
                    : `<p style="color:var(--ink-muted);text-align:center;">لا يوجد سجل حضور بعد.</p>`
                  : activeTab === 'exams'
                    ? `
                      <div>
                        <strong style="font-size:13.5px;">الاختبارات (${exams.length})</strong>
                        <div style="display:flex;flex-direction:column;gap:8px;margin-top:8px;">
                          ${
                            exams.length
                              ? exams
                                  .map(
                                    (e) => `
                                    <div style="padding:10px 12px;border:1px solid var(--border);border-radius:10px;display:flex;justify-content:space-between;align-items:center;">
                                      <div>
                                        <div style="font-weight:700;">${esc(e.title)}</div>
                                        <div style="font-size:12px;color:var(--ink-muted);">${esc(formatArabicShortDate(e.exam_date))}</div>
                                      </div>
                                      <span class="badge badge-gold num">${e.score}% · ${esc(e.grade)}</span>
                                    </div>
                                  `
                                  )
                                  .join('')
                              : `<p style="color:var(--ink-muted);margin:0;">لا توجد اختبارات بعد.</p>`
                          }
                        </div>
                      </div>
                      <div style="margin-top:10px;">
                        <strong style="font-size:13.5px;">نقاط التميز (${bonus.length})</strong>
                        <div style="display:flex;flex-direction:column;gap:6px;margin-top:8px;">
                          ${
                            bonus.length
                              ? bonus
                                  .map(
                                    (b) => `
                                    <div style="padding:8px 10px;border:1px solid var(--border);border-radius:10px;display:flex;justify-content:space-between;align-items:center;">
                                      <div>
                                        <div style="font-size:13px;font-weight:600;">${esc(b.category)} ${b.reason ? `— ${esc(b.reason)}` : ''}</div>
                                        <div style="font-size:11.5px;color:var(--ink-muted);">${esc(formatArabicShortDate(b.awarded_date))}</div>
                                      </div>
                                      <span class="badge ${b.points > 0 ? 'badge-ok' : 'badge-danger'} num">${b.points > 0 ? '+' : ''}${b.points}</span>
                                    </div>
                                  `
                                  )
                                  .join('')
                              : `<p style="color:var(--ink-muted);margin:0;">لا توجد نقاط تميز إضافية بعد.</p>`
                          }
                        </div>
                      </div>
                    `
                    : `
                      <div class="field">
                        <label>رابط بطاقة ولي الأمر (عرض فقط بدون تسجيل دخول)</label>
                        <div style="display:flex;gap:6px;">
                          <input class="input num" readonly dir="ltr" value="${esc(shareUrl)}" id="prof-share-url" />
                          <button type="button" class="btn btn-secondary btn-sm" id="prof-copy-link">${ICONS.copy} نسخ</button>
                        </div>
                        <div style="display:flex;gap:8px;margin-top:4px;">
                          <a href="${esc(shareUrl)}" target="_blank" class="btn btn-ghost btn-sm">معاينة البطاقة</a>
                          <button type="button" class="btn btn-ghost btn-sm" id="prof-regen-link">تحديث الرابط (إلغاء القديم)</button>
                        </div>
                      </div>

                      <div class="field">
                        <label>نص تقرير واتساب الجاهز (${esc(student.parent_phone || 'لا يوجد رقم مسجّل')})</label>
                        <div class="whatsapp-preview">${esc(waMessage)}</div>
                        <div style="display:flex;gap:8px;margin-top:6px;">
                          <button type="button" class="btn btn-whatsapp btn-sm" id="prof-wa-send">${ICONS.whatsapp} فتح في واتساب</button>
                          <button type="button" class="btn btn-secondary btn-sm" id="prof-wa-copy">${ICONS.copy} نسخ الرسالة</button>
                        </div>
                      </div>
                    `
            }
          </div>
        </div>
      `,
      (panel) => {
        panel.querySelector('#prof-close').addEventListener('click', closeDrawer);
        panel.querySelectorAll('[data-ptab]').forEach((btn) => {
          btn.addEventListener('click', () => {
            activeTab = btn.dataset.ptab;
            renderProfile(data);
          });
        });

        panel.querySelector('#prof-edit').addEventListener('click', () => {
          openStudentFormModal(student, async () => {
            await loadProfile();
            if (onMutated) onMutated();
          });
        });

        const sendWa = () => openWhatsapp(student.parent_phone, waMessage);
        panel.querySelector('#prof-wa-quick')?.addEventListener('click', sendWa);
        panel.querySelector('#prof-wa-send')?.addEventListener('click', sendWa);
        panel.querySelector('#prof-wa-copy')?.addEventListener('click', () => copyToClipboard(waMessage, 'تم نسخ رسالة التقرير'));
        panel.querySelector('#prof-copy-link')?.addEventListener('click', () => copyToClipboard(shareUrl, 'تم نسخ رابط ولي الأمر'));

        panel.querySelector('#prof-regen-link')?.addEventListener('click', async () => {
          if (!confirm('سيتم إلغاء الرابط السابق وإنشاء رابط جديد لولي الأمر. متابعة؟')) return;
          try {
            await api.regenerateShareToken(student.id);
            toast('تم تحديث رابط ولي الأمر', 'ok');
            await loadProfile();
          } catch (err) {
            toast(err.message, 'error');
          }
        });

        panel.querySelector('#prof-archive').addEventListener('click', async () => {
          const nextState = student.is_active ? 0 : 1;
          try {
            await api.updateStudent(student.id, { is_active: nextState });
            toast(nextState ? 'تمت استعادة الطالب' : 'تمت أرشفة الطالب', 'ok');
            await loadProfile();
            if (onMutated) onMutated();
          } catch (err) {
            toast(err.message, 'error');
          }
        });

        panel.querySelector('#prof-delete').addEventListener('click', async () => {
          if (!confirm(`هل أنت متأكد من حذف الطالب "${student.full_name}" وكافة سجلاته نهائياً؟`)) return;
          try {
            await api.deleteStudent(student.id);
            toast('تم حذف الطالب نهائياً', 'ok');
            closeDrawer();
            if (onMutated) onMutated();
          } catch (err) {
            toast(err.message, 'error');
          }
        });

        panel.querySelectorAll('[data-del-rec]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            if (!confirm('حذف هذا التسميع؟')) return;
            try {
              await api.deleteRecitation(Number(btn.dataset.delRec));
              toast('تم حذف التسميع', 'ok');
              await loadProfile();
              if (onMutated) onMutated();
            } catch (err) {
              toast(err.message, 'error');
            }
          });
        });
      }
    );
  }

  await loadProfile();
}

export async function renderStudentsView(container, ctx) {
  let includeArchived = false;
  let search = '';
  let trackFilter = 'all';
  let studentsList = [];

  async function load() {
    container.innerHTML = `<div class="panel" style="padding:36px;text-align:center;color:var(--ink-secondary);">جاري تحميل قائمة الطلاب...</div>`;
    try {
      const res = await api.listStudents(includeArchived);
      studentsList = res.students || [];
      paint();
    } catch (err) {
      container.innerHTML = `<div class="panel empty-state"><h3>تعذّر تحميل الطلاب</h3><p>${esc(err.message)}</p></div>`;
    }
  }

  function paint() {
    const filtered = studentsList.filter((s) => {
      if (trackFilter !== 'all' && s.track !== trackFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        if (
          !s.full_name.toLowerCase().includes(q) &&
          !(s.parent_name || '').toLowerCase().includes(q) &&
          !(s.parent_phone || '').includes(q)
        ) {
          return false;
        }
      }
      return true;
    });

    container.innerHTML = `
      <div class="panel">
        <div class="panel-header">
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <input type="search" id="st-search" class="input search-input" placeholder="بحث بالاسم أو جوال ولي الأمر..." value="${esc(search)}" />
            <select id="st-track-filter" class="select" style="width:auto;">
              <option value="all">جميع المسارات</option>
              ${TRACK_OPTIONS.map((t) => `<option value="${esc(t)}" ${trackFilter === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}
            </select>
            <label style="display:inline-flex;align-items:center;gap:6px;font-size:13px;cursor:pointer;">
              <input type="checkbox" id="st-show-arch" ${includeArchived ? 'checked' : ''} />
              إظهار المؤرشفين
            </label>
          </div>
          <button type="button" class="btn btn-primary" id="st-add-btn">
            ${ICONS.plus}
            إضافة طالب
          </button>
        </div>

        <div class="table-wrap">
          ${
            filtered.length
              ? `
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>الطالب</th>
                      <th>المسار والورد</th>
                      <th>الموضع الحالي</th>
                      <th>الأجزاء المنجزة</th>
                      <th>حضور 30 يوماً</th>
                      <th>النقاط</th>
                      <th>إجراءات</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${filtered
                      .map((s) => {
                        const juzCount = (s.completed_juz || []).length;
                        const pct = Math.round((juzCount / 30) * 100);
                        return `
                          <tr style="${s.is_active ? '' : 'opacity:.6;'}">
                            <td>
                              <button type="button" class="student-name-btn" data-open="${s.id}" style="font-size:14.5px;">
                                ${esc(s.full_name)}
                              </button>
                              <div style="font-size:12px;color:var(--ink-muted);">
                                ${s.grade_level ? esc(s.grade_level) : ''}${s.parent_phone ? ` · ${esc(s.parent_phone)}` : ''}
                              </div>
                            </td>
                            <td>
                              <div>${esc(s.track)}</div>
                              <div style="font-size:12px;color:var(--ink-muted);">${esc(s.daily_target)}</div>
                            </td>
                            <td>
                              سورة ${esc(s.current_surah_name)}
                              <span style="color:var(--ink-muted);font-size:12.5px;">(آية ${s.current_ayah})</span>
                            </td>
                            <td style="min-width:130px;">
                              <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px;">
                                <span class="num">${juzCount} / 30</span>
                                <span class="num">${pct}%</span>
                              </div>
                              <div class="progress-bar"><div class="progress-fill" style="width:${pct}%;"></div></div>
                            </td>
                            <td>
                              ${
                                s.attendance_rate_30d === null
                                  ? `<span class="badge badge-neutral">جديد</span>`
                                  : `<span class="badge ${s.attendance_rate_30d >= 80 ? 'badge-ok' : s.attendance_rate_30d >= 60 ? 'badge-warn' : 'badge-danger'} num">${s.attendance_rate_30d}%</span>`
                              }
                            </td>
                            <td><span class="badge badge-gold num">${s.total_points}</span></td>
                            <td>
                              <div style="display:flex;gap:6px;">
                                <button type="button" class="btn btn-secondary btn-sm" data-open="${s.id}">الملف</button>
                                <button type="button" class="btn btn-ghost btn-sm" data-edit="${s.id}">تعديل</button>
                              </div>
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
                  <h3>لا يوجد طلاب مطابقون</h3>
                  <p>أضف طالباً جديداً للبدء في متابعة الحفظ والحضور.</p>
                  <button type="button" class="btn btn-primary" id="st-empty-add">${ICONS.plus} إضافة طالب</button>
                </div>
              `
          }
        </div>
      </div>
    `;

    const sInput = container.querySelector('#st-search');
    sInput?.addEventListener('input', (e) => {
      search = e.target.value;
      const pos = e.target.selectionStart;
      paint();
      const el = container.querySelector('#st-search');
      if (el) {
        el.focus();
        el.setSelectionRange(pos, pos);
      }
    });

    container.querySelector('#st-track-filter')?.addEventListener('change', (e) => {
      trackFilter = e.target.value;
      paint();
    });

    container.querySelector('#st-show-arch')?.addEventListener('change', (e) => {
      includeArchived = e.target.checked;
      load();
    });

    const addFn = () => openStudentFormModal(null, load);
    container.querySelector('#st-add-btn')?.addEventListener('click', addFn);
    container.querySelector('#st-empty-add')?.addEventListener('click', addFn);

    container.querySelectorAll('[data-open]').forEach((btn) => {
      btn.addEventListener('click', () => openStudentProfileDrawer(Number(btn.dataset.open), ctx, load));
    });
    container.querySelectorAll('[data-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const st = studentsList.find((x) => x.id === Number(btn.dataset.edit));
        if (st) openStudentFormModal(st, load);
      });
    });
  }

  await load();
}
