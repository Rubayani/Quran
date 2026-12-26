// Cloudflare Pages Functions API Router: /api/*
// Bound to Cloudflare D1 via env.DB

import {
  authenticateRequest,
  checkBruteForce,
  clearFailedLogin,
  createSession,
  destroySession,
  extractSessionToken,
  getTeacherCount,
  recordFailedLogin,
  sanitizeTeacher
} from '../_lib/auth.js';
import { generateShareToken, hashPassword, verifyPassword } from '../_lib/crypto.js';
import {
  buildClearSessionCookie,
  buildSessionCookie,
  checkSameOrigin,
  cleanText,
  computeExamGrade,
  defaultPointsForRecitation,
  errorResponse,
  getClientIp,
  getLocalDateStr,
  isValidDateStr,
  jsonResponse,
  parseIntOrNull,
  readJsonBody,
  shiftDateStr
} from '../_lib/http.js';
import { seedSampleData } from '../_lib/seed.js';
import { getSurah, SURAHS } from '../_lib/surahs.js';

function parseCompletedJuz(raw) {
  try {
    const arr = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!Array.isArray(arr)) return [];
    return [...new Set(arr.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 30))].sort((a, b) => a - b);
  } catch {
    return [];
  }
}

async function getOrCreateSession(db, teacherId, sessionDate) {
  let row = await db
    .prepare('SELECT id, session_date, notes FROM circle_sessions WHERE teacher_id = ? AND session_date = ?')
    .bind(teacherId, sessionDate)
    .first();

  if (!row) {
    await db
      .prepare('INSERT OR IGNORE INTO circle_sessions (teacher_id, session_date, notes) VALUES (?, ?, ?)')
      .bind(teacherId, sessionDate, '')
      .run();
    row = await db
      .prepare('SELECT id, session_date, notes FROM circle_sessions WHERE teacher_id = ? AND session_date = ?')
      .bind(teacherId, sessionDate)
      .first();
  }
  return row;
}

async function handlePublicStudent(env, token) {
  const cleanTok = cleanText(token, 40);
  if (!cleanTok) return errorResponse('الرابط غير صالح', 404, 'NOT_FOUND');

  const student = await env.DB.prepare(
    `SELECT
       s.id, s.full_name, s.age, s.grade_level, s.track, s.current_juz, s.current_surah,
       s.current_ayah, s.completed_juz, s.daily_target,
       t.halaqah_name, t.mosque_name, t.display_name AS teacher_name, t.schedule_days, t.schedule_time
     FROM students s
     JOIN teachers t ON t.id = s.teacher_id
     WHERE s.share_token = ? AND s.is_active = 1`
  )
    .bind(cleanTok)
    .first();

  if (!student) return errorResponse('لم يتم العثور على بطاقة الطالب أو تم تغيير الرابط', 404, 'NOT_FOUND');

  const [recitationsRes, attendanceRes, examsRes, recPointsRow, bonusPointsRow] = await Promise.all([
    env.DB.prepare(
      `SELECT r.type, r.surah_number, r.from_ayah, r.to_ayah, r.ayah_count, r.grade, r.mistakes_count, r.points, r.note,
              cs.session_date
       FROM recitations r
       JOIN circle_sessions cs ON cs.id = r.session_id
       WHERE r.student_id = ?
       ORDER BY cs.session_date DESC, r.id DESC
       LIMIT 20`
    )
      .bind(student.id)
      .all(),
    env.DB.prepare(
      `SELECT a.status, cs.session_date
       FROM attendance a
       JOIN circle_sessions cs ON cs.id = a.session_id
       WHERE a.student_id = ?
       ORDER BY cs.session_date DESC
       LIMIT 30`
    )
      .bind(student.id)
      .all(),
    env.DB.prepare(
      `SELECT exam_type, title, from_surah, to_surah, score, grade, exam_date
       FROM exams
       WHERE student_id = ?
       ORDER BY exam_date DESC, id DESC
       LIMIT 10`
    )
      .bind(student.id)
      .all(),
    env.DB.prepare(
      `SELECT COALESCE(SUM(points), 0) AS pts,
              COALESCE(SUM(CASE WHEN type = 'new_hifz' THEN ayah_count ELSE 0 END), 0) AS hifz_ayahs,
              COALESCE(SUM(CASE WHEN type != 'new_hifz' THEN ayah_count ELSE 0 END), 0) AS review_ayahs
       FROM recitations WHERE student_id = ?`
    )
      .bind(student.id)
      .first(),
    env.DB.prepare(`SELECT COALESCE(SUM(points), 0) AS pts FROM bonus_points WHERE student_id = ?`)
      .bind(student.id)
      .first()
  ]);

  const attList = attendanceRes.results || [];
  const presentCount = attList.filter((a) => a.status === 'present' || a.status === 'late').length;
  const attendanceRate = attList.length ? Math.round((presentCount / attList.length) * 100) : 0;

  return jsonResponse({
    ok: true,
    student: {
      full_name: student.full_name,
      age: student.age,
      grade_level: student.grade_level,
      track: student.track,
      current_juz: student.current_juz,
      current_surah: student.current_surah,
      current_surah_name: getSurah(student.current_surah)?.name || '',
      current_ayah: student.current_ayah,
      completed_juz: parseCompletedJuz(student.completed_juz),
      daily_target: student.daily_target,
      halaqah_name: student.halaqah_name,
      mosque_name: student.mosque_name,
      teacher_name: student.teacher_name,
      schedule_days: student.schedule_days,
      schedule_time: student.schedule_time
    },
    stats: {
      total_points: Number(recPointsRow?.pts || 0) + Number(bonusPointsRow?.pts || 0),
      hifz_ayahs: Number(recPointsRow?.hifz_ayahs || 0),
      review_ayahs: Number(recPointsRow?.review_ayahs || 0),
      attendance_rate: attendanceRate,
      sessions_logged: attList.length
    },
    recitations: (recitationsRes.results || []).map((r) => ({
      ...r,
      surah_name: getSurah(r.surah_number)?.name || ''
    })),
    attendance: attList,
    exams: examsRes.results || []
  });
}

export async function onRequest(context) {
  const { request, env, params } = context;

  if (!env.DB) {
    return errorResponse('قاعدة بيانات Cloudflare D1 غير مربوطة (DB binding missing)', 500, 'DB_NOT_BOUND');
  }

  if (!checkSameOrigin(request)) {
    return errorResponse('طلب غير مصرح به من مصدر خارجي', 403, 'FORBIDDEN_ORIGIN');
  }

  const url = new URL(request.url);
  const method = request.method.toUpperCase();
  const segments = Array.isArray(params.route)
    ? params.route.filter(Boolean)
    : params.route
      ? String(params.route).split('/').filter(Boolean)
      : [];
  const path = '/' + segments.join('/');

  try {
    // ── Public / Health Endpoints ──────────────────────────────────────────
    if (method === 'GET' && path === '/health') {
      const check = await env.DB.prepare('SELECT 1 AS alive').first();
      return jsonResponse({
        ok: true,
        db: check?.alive === 1 ? 'connected' : 'error',
        today: getLocalDateStr(),
        surahs: SURAHS.length
      });
    }

    if (method === 'GET' && segments[0] === 'public' && segments[1] === 'student' && segments[2]) {
      return await handlePublicStudent(env, segments[2]);
    }

    // ── Auth Status / Setup / Login / Logout ───────────────────────────────
    if (method === 'GET' && path === '/auth/status') {
      const teacherCount = await getTeacherCount(env.DB);
      if (teacherCount === 0) {
        return jsonResponse({ ok: true, needsSetup: true, authenticated: false, teacher: null, today: getLocalDateStr() });
      }
      const teacher = await authenticateRequest(request, env);
      return jsonResponse({
        ok: true,
        needsSetup: false,
        authenticated: Boolean(teacher),
        teacher: teacher ? sanitizeTeacher(teacher) : null,
        today: getLocalDateStr()
      });
    }

    if (method === 'POST' && path === '/auth/setup') {
      const teacherCount = await getTeacherCount(env.DB);
      if (teacherCount > 0) {
        return errorResponse('تم إعداد الحلقة مسبقاً، يرجى تسجيل الدخول', 409, 'ALREADY_SETUP');
      }
      const body = await readJsonBody(request);
      const displayName = cleanText(body.display_name, 80);
      const halaqahName = cleanText(body.halaqah_name, 100) || 'حلقة تحفيظ القرآن الكريم';
      const mosqueName = cleanText(body.mosque_name, 100);
      const username = cleanText(body.username, 40).toLowerCase();
      const password = String(body.password || '');
      const seedDemo = Boolean(body.seed_demo);

      if (!displayName || displayName.length < 2) {
        return errorResponse('يرجى إدخال اسم المعلم');
      }
      if (!/^[a-z0-9._-]{3,32}$/i.test(username)) {
        return errorResponse('اسم المستخدم يجب أن يكون من 3 إلى 32 حرفاً إنجليزياً أو أرقاماً');
      }
      if (password.length < 6 || password.length > 100) {
        return errorResponse('كلمة المرور يجب أن تكون 6 أحرف على الأقل');
      }

      const passwordHash = await hashPassword(password);
      const res = await env.DB.prepare(
        `INSERT INTO teachers (username, password_hash, display_name, halaqah_name, mosque_name, role)
         VALUES (?, ?, ?, ?, ?, 'admin')`
      )
        .bind(username, passwordHash, displayName, halaqahName, mosqueName)
        .run();

      const teacherId = res.meta.last_row_id;
      if (seedDemo) {
        await seedSampleData(env.DB, teacherId);
      }

      const token = await createSession(env.DB, teacherId, request.headers.get('user-agent'));
      const teacher = await env.DB.prepare('SELECT * FROM teachers WHERE id = ?').bind(teacherId).first();

      return jsonResponse(
        { ok: true, teacher: sanitizeTeacher(teacher), today: getLocalDateStr() },
        201,
        { 'Set-Cookie': buildSessionCookie(token, request.url) }
      );
    }

    if (method === 'POST' && path === '/auth/login') {
      const body = await readJsonBody(request);
      const username = cleanText(body.username, 50).toLowerCase();
      const password = String(body.password || '');
      if (!username || !password) {
        return errorResponse('يرجى إدخال اسم المستخدم وكلمة المرور');
      }

      const ip = getClientIp(request);
      const bf = await checkBruteForce(env.DB, ip, username);
      if (bf.blocked) {
        return errorResponse(
          `تم إيقاف المحاولات مؤقتاً بسبب كثرة المحاولات الخاطئة. حاول بعد ${bf.minutesLeft} دقيقة`,
          429,
          'RATE_LIMITED'
        );
      }

      const teacher = await env.DB.prepare('SELECT * FROM teachers WHERE username = ? AND is_active = 1')
        .bind(username)
        .first();

      if (!teacher || !(await verifyPassword(password, teacher.password_hash))) {
        await recordFailedLogin(env.DB, bf.key);
        return errorResponse('اسم المستخدم أو كلمة المرور غير صحيحة', 401, 'INVALID_CREDENTIALS');
      }

      await clearFailedLogin(env.DB, bf.key);
      const token = await createSession(env.DB, teacher.id, request.headers.get('user-agent'));

      return jsonResponse(
        { ok: true, teacher: sanitizeTeacher(teacher), today: getLocalDateStr() },
        200,
        { 'Set-Cookie': buildSessionCookie(token, request.url) }
      );
    }

    if (method === 'POST' && path === '/auth/logout') {
      const token = extractSessionToken(request);
      if (token) await destroySession(env.DB, token);
      return jsonResponse({ ok: true }, 200, { 'Set-Cookie': buildClearSessionCookie(request.url) });
    }

    // ── Protected Teacher Endpoints ────────────────────────────────────────
    const teacher = await authenticateRequest(request, env);
    if (!teacher) {
      return errorResponse('انتهت الجلسة أو يرجى تسجيل الدخول أولاً', 401, 'UNAUTHORIZED');
    }

    // ── Settings & Profile ─────────────────────────────────────────────────
    if (method === 'PUT' && path === '/settings') {
      const body = await readJsonBody(request);
      const displayName = cleanText(body.display_name, 80) || teacher.display_name;
      const halaqahName = cleanText(body.halaqah_name, 100) || teacher.halaqah_name;
      const mosqueName = cleanText(body.mosque_name, 100);
      const scheduleDays = cleanText(body.schedule_days, 120) || teacher.schedule_days;
      const scheduleTime = cleanText(body.schedule_time, 80) || teacher.schedule_time;
      const whatsappTemplate = cleanText(body.whatsapp_template, 1200);

      await env.DB.prepare(
        `UPDATE teachers
         SET display_name = ?, halaqah_name = ?, mosque_name = ?,
             schedule_days = ?, schedule_time = ?, whatsapp_template = ?,
             updated_at = datetime('now')
         WHERE id = ?`
      )
        .bind(displayName, halaqahName, mosqueName, scheduleDays, scheduleTime, whatsappTemplate, teacher.id)
        .run();

      const updated = await env.DB.prepare('SELECT * FROM teachers WHERE id = ?').bind(teacher.id).first();
      return jsonResponse({ ok: true, teacher: sanitizeTeacher(updated) });
    }

    if (method === 'PUT' && path === '/settings/password') {
      const body = await readJsonBody(request);
      const currentPassword = String(body.current_password || '');
      const newPassword = String(body.new_password || '');

      if (newPassword.length < 6 || newPassword.length > 100) {
        return errorResponse('كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل');
      }

      const fullTeacher = await env.DB.prepare('SELECT password_hash FROM teachers WHERE id = ?')
        .bind(teacher.id)
        .first();

      if (!fullTeacher || !(await verifyPassword(currentPassword, fullTeacher.password_hash))) {
        return errorResponse('كلمة المرور الحالية غير صحيحة', 400, 'WRONG_PASSWORD');
      }

      const newHash = await hashPassword(newPassword);
      await env.DB.prepare(`UPDATE teachers SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`)
        .bind(newHash, teacher.id)
        .run();

      // Revoke other sessions except current
      await env.DB.prepare('DELETE FROM auth_sessions WHERE teacher_id = ? AND token_hash != ?')
        .bind(teacher.id, teacher.token_hash)
        .run();

      return jsonResponse({ ok: true });
    }

    // ── Dashboard Overview ─────────────────────────────────────────────────
    if (method === 'GET' && path === '/dashboard') {
      const dateParam = url.searchParams.get('date');
      const today = dateParam && isValidDateStr(dateParam) ? dateParam : getLocalDateStr();
      const sevenDaysAgo = shiftDateStr(today, -6);

      const [studentsCountRow, todaySession, recentTrendRes, recentRecsRes, absentAlertRes] = await Promise.all([
        env.DB.prepare('SELECT COUNT(*) AS cnt FROM students WHERE teacher_id = ? AND is_active = 1')
          .bind(teacher.id)
          .first(),
        env.DB.prepare('SELECT id FROM circle_sessions WHERE teacher_id = ? AND session_date = ?')
          .bind(teacher.id, today)
          .first(),
        env.DB.prepare(
          `SELECT cs.session_date,
                  SUM(CASE WHEN a.status IN ('present','late') THEN 1 ELSE 0 END) AS present_count,
                  SUM(CASE WHEN a.status = 'absent' THEN 1 ELSE 0 END) AS absent_count,
                  (SELECT COALESCE(SUM(r.ayah_count), 0) FROM recitations r WHERE r.session_id = cs.id) AS total_ayahs,
                  (SELECT COUNT(*) FROM recitations r WHERE r.session_id = cs.id) AS recitations_count
           FROM circle_sessions cs
           LEFT JOIN attendance a ON a.session_id = cs.id
           WHERE cs.teacher_id = ? AND cs.session_date >= ? AND cs.session_date <= ?
           GROUP BY cs.id
           ORDER BY cs.session_date ASC`
        )
          .bind(teacher.id, sevenDaysAgo, today)
          .all(),
        env.DB.prepare(
          `SELECT r.id, r.type, r.surah_number, r.from_ayah, r.to_ayah, r.ayah_count, r.grade, r.points, r.created_at,
                  s.id AS student_id, s.full_name AS student_name, cs.session_date
           FROM recitations r
           JOIN students s ON s.id = r.student_id
           JOIN circle_sessions cs ON cs.id = r.session_id
           WHERE r.teacher_id = ?
           ORDER BY cs.session_date DESC, r.id DESC
           LIMIT 8`
        )
          .bind(teacher.id)
          .all(),
        env.DB.prepare(
          `SELECT s.id, s.full_name,
                  SUM(CASE WHEN a.status = 'absent' THEN 1 ELSE 0 END) AS recent_absences
           FROM students s
           JOIN attendance a ON a.student_id = s.id
           JOIN circle_sessions cs ON cs.id = a.session_id
           WHERE s.teacher_id = ? AND s.is_active = 1 AND cs.session_date >= ?
           GROUP BY s.id
           HAVING recent_absences >= 2
           ORDER BY recent_absences DESC
           LIMIT 5`
        )
          .bind(teacher.id, shiftDateStr(today, -14))
          .all()
      ]);

      let todayStats = {
        total_students: Number(studentsCountRow?.cnt || 0),
        present: 0,
        late: 0,
        excused: 0,
        absent: 0,
        recited_students: 0,
        new_hifz_ayahs: 0,
        review_ayahs: 0
      };

      if (todaySession) {
        const [attRows, recStats] = await Promise.all([
          env.DB.prepare('SELECT status, COUNT(*) AS cnt FROM attendance WHERE session_id = ? GROUP BY status')
            .bind(todaySession.id)
            .all(),
          env.DB.prepare(
            `SELECT COUNT(DISTINCT student_id) AS recited_students,
                    COALESCE(SUM(CASE WHEN type = 'new_hifz' THEN ayah_count ELSE 0 END), 0) AS new_hifz_ayahs,
                    COALESCE(SUM(CASE WHEN type != 'new_hifz' THEN ayah_count ELSE 0 END), 0) AS review_ayahs
             FROM recitations WHERE session_id = ?`
          )
            .bind(todaySession.id)
            .first()
        ]);
        for (const r of attRows.results || []) {
          if (r.status in todayStats) todayStats[r.status] = Number(r.cnt);
        }
        todayStats.recited_students = Number(recStats?.recited_students || 0);
        todayStats.new_hifz_ayahs = Number(recStats?.new_hifz_ayahs || 0);
        todayStats.review_ayahs = Number(recStats?.review_ayahs || 0);
      }

      return jsonResponse({
        ok: true,
        today,
        todayStats,
        trend: recentTrendRes.results || [],
        recentRecitations: (recentRecsRes.results || []).map((r) => ({
          ...r,
          surah_name: getSurah(r.surah_number)?.name || ''
        })),
        alerts: absentAlertRes.results || []
      });
    }

    // ── Daily Circle Session Desk ──────────────────────────────────────────
    if (method === 'GET' && path === '/session') {
      const dateParam = url.searchParams.get('date');
      const sessionDate = dateParam && isValidDateStr(dateParam) ? dateParam : getLocalDateStr();
      const session = await getOrCreateSession(env.DB, teacher.id, sessionDate);

      const [studentsRes, attendanceRes, recitationsRes] = await Promise.all([
        env.DB.prepare(
          `SELECT id, full_name, age, grade_level, parent_name, parent_phone, track,
                  current_juz, current_surah, current_ayah, completed_juz, daily_target, share_token
           FROM students
           WHERE teacher_id = ? AND is_active = 1
           ORDER BY full_name ASC`
        )
          .bind(teacher.id)
          .all(),
        env.DB.prepare('SELECT student_id, status, note FROM attendance WHERE session_id = ?')
          .bind(session.id)
          .all(),
        env.DB.prepare(
          `SELECT id, student_id, type, surah_number, from_ayah, to_ayah, ayah_count, grade, mistakes_count, points, note, created_at
           FROM recitations
           WHERE session_id = ?
           ORDER BY id DESC`
        )
          .bind(session.id)
          .all()
      ]);

      const attMap = new Map();
      for (const a of attendanceRes.results || []) attMap.set(a.student_id, a);

      const recMap = new Map();
      for (const r of recitationsRes.results || []) {
        const list = recMap.get(r.student_id) || [];
        list.push({ ...r, surah_name: getSurah(r.surah_number)?.name || '' });
        recMap.set(r.student_id, list);
      }

      const students = (studentsRes.results || []).map((s) => {
        const att = attMap.get(s.id);
        const recs = recMap.get(s.id) || [];
        return {
          ...s,
          completed_juz: parseCompletedJuz(s.completed_juz),
          current_surah_name: getSurah(s.current_surah)?.name || '',
          attendance_status: att?.status || null,
          attendance_note: att?.note || '',
          recitations: recs
        };
      });

      return jsonResponse({
        ok: true,
        session,
        students
      });
    }

    if (method === 'PUT' && path === '/session/notes') {
      const body = await readJsonBody(request);
      const sessionDate = isValidDateStr(body.session_date) ? body.session_date : getLocalDateStr();
      const notes = cleanText(body.notes, 1000);
      const session = await getOrCreateSession(env.DB, teacher.id, sessionDate);
      await env.DB.prepare('UPDATE circle_sessions SET notes = ? WHERE id = ?').bind(notes, session.id).run();
      return jsonResponse({ ok: true, session: { ...session, notes } });
    }

    // ── Attendance ─────────────────────────────────────────────────────────
    if (method === 'POST' && path === '/attendance') {
      const body = await readJsonBody(request);
      const sessionDate = isValidDateStr(body.session_date) ? body.session_date : getLocalDateStr();
      const studentId = parseIntOrNull(body.student_id, 1);
      const status = String(body.status || '');
      const note = cleanText(body.note, 300);

      if (!studentId || !['present', 'late', 'excused', 'absent'].includes(status)) {
        return errorResponse('بيانات الحضور غير صالحة');
      }

      const student = await env.DB.prepare('SELECT id FROM students WHERE id = ? AND teacher_id = ?')
        .bind(studentId, teacher.id)
        .first();
      if (!student) return errorResponse('الطالب غير موجود', 404, 'NOT_FOUND');

      const session = await getOrCreateSession(env.DB, teacher.id, sessionDate);
      await env.DB.prepare(
        `INSERT INTO attendance (session_id, student_id, status, note, updated_at)
         VALUES (?, ?, ?, ?, datetime('now'))
         ON CONFLICT(session_id, student_id) DO UPDATE SET
           status = excluded.status,
           note = excluded.note,
           updated_at = datetime('now')`
      )
        .bind(session.id, studentId, status, note)
        .run();

      return jsonResponse({ ok: true, session_id: session.id, student_id: studentId, status, note });
    }

    if (method === 'POST' && path === '/attendance/bulk') {
      const body = await readJsonBody(request);
      const sessionDate = isValidDateStr(body.session_date) ? body.session_date : getLocalDateStr();
      const status = ['present', 'late', 'excused', 'absent'].includes(body.status) ? body.status : 'present';
      const onlyUnmarked = body.only_unmarked !== false;

      const session = await getOrCreateSession(env.DB, teacher.id, sessionDate);
      const activeStudents = await env.DB.prepare('SELECT id FROM students WHERE teacher_id = ? AND is_active = 1')
        .bind(teacher.id)
        .all();

      const stmts = [];
      for (const s of activeStudents.results || []) {
        if (onlyUnmarked) {
          stmts.push(
            env.DB.prepare(
              `INSERT OR IGNORE INTO attendance (session_id, student_id, status, note, updated_at)
               VALUES (?, ?, ?, '', datetime('now'))`
            ).bind(session.id, s.id, status)
          );
        } else {
          stmts.push(
            env.DB.prepare(
              `INSERT INTO attendance (session_id, student_id, status, note, updated_at)
               VALUES (?, ?, ?, '', datetime('now'))
               ON CONFLICT(session_id, student_id) DO UPDATE SET status = excluded.status, updated_at = datetime('now')`
            ).bind(session.id, s.id, status)
          );
        }
      }
      if (stmts.length) await env.DB.batch(stmts);

      return jsonResponse({ ok: true, count: stmts.length });
    }

    // ── Recitations ────────────────────────────────────────────────────────
    if (method === 'POST' && path === '/recitations') {
      const body = await readJsonBody(request);
      const sessionDate = isValidDateStr(body.session_date) ? body.session_date : getLocalDateStr();
      const studentId = parseIntOrNull(body.student_id, 1);
      const type = String(body.type || 'new_hifz');
      const surahNumber = parseIntOrNull(body.surah_number, 1, 114);
      const fromAyah = parseIntOrNull(body.from_ayah, 1);
      const toAyah = parseIntOrNull(body.to_ayah, 1);
      const grade = String(body.grade || 'excellent');
      const mistakesCount = parseIntOrNull(body.mistakes_count, 0, 100) ?? 0;
      const note = cleanText(body.note, 500);

      if (!studentId) return errorResponse('يرجى اختيار الطالب');
      if (!['new_hifz', 'near_review', 'far_review'].includes(type)) return errorResponse('نوع التسميع غير صالح');
      if (!['excellent', 'very_good', 'good', 'needs_repeat'].includes(grade)) return errorResponse('التقييم غير صالح');

      const surah = getSurah(surahNumber);
      if (!surah) return errorResponse('السورة المختارة غير صالحة');
      if (!fromAyah || !toAyah || fromAyah > toAyah || toAyah > surah.ayahs) {
        return errorResponse(`نطاق الآيات غير صالح لسورة ${surah.name} (من 1 إلى ${surah.ayahs})`);
      }

      const student = await env.DB.prepare('SELECT id FROM students WHERE id = ? AND teacher_id = ?')
        .bind(studentId, teacher.id)
        .first();
      if (!student) return errorResponse('الطالب غير موجود', 404, 'NOT_FOUND');

      const ayahCount = toAyah - fromAyah + 1;
      const points =
        body.points !== undefined && body.points !== '' && body.points !== null
          ? parseIntOrNull(body.points, 0, 100) ?? defaultPointsForRecitation(type, grade)
          : defaultPointsForRecitation(type, grade);

      const session = await getOrCreateSession(env.DB, teacher.id, sessionDate);

      const insertRes = await env.DB.prepare(
        `INSERT INTO recitations
          (session_id, student_id, teacher_id, type, surah_number, from_ayah, to_ayah, ayah_count, grade, mistakes_count, points, note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(session.id, studentId, teacher.id, type, surahNumber, fromAyah, toAyah, ayahCount, grade, mistakesCount, points, note)
        .run();

      // Auto-mark present if not yet marked today
      await env.DB.prepare(
        `INSERT OR IGNORE INTO attendance (session_id, student_id, status, note, updated_at)
         VALUES (?, ?, 'present', '', datetime('now'))`
      )
        .bind(session.id, studentId)
        .run();

      // Auto-advance student's current position on successful new memorization
      if (type === 'new_hifz' && grade !== 'needs_repeat') {
        let nextSurah = surahNumber;
        let nextAyah = toAyah;
        let nextJuz = surah.juz;
        if (toAyah >= surah.ayahs && surahNumber > 1) {
          // Keep current surah at end or advance cleanly; teachers using juz-amma order often go backwards (114->78) or forwards
          nextAyah = surah.ayahs;
        }
        await env.DB.prepare(
          `UPDATE students
           SET current_surah = ?, current_ayah = ?, current_juz = ?, updated_at = datetime('now')
           WHERE id = ? AND teacher_id = ?`
        )
          .bind(nextSurah, nextAyah, nextJuz, studentId, teacher.id)
          .run();
      }

      const created = await env.DB.prepare('SELECT * FROM recitations WHERE id = ?')
        .bind(insertRes.meta.last_row_id)
        .first();

      return jsonResponse(
        {
          ok: true,
          recitation: { ...created, surah_name: surah.name }
        },
        201
      );
    }

    if (method === 'DELETE' && segments[0] === 'recitations' && segments[1]) {
      const recId = parseIntOrNull(segments[1], 1);
      if (!recId) return errorResponse('معرف التسميع غير صالح');
      const res = await env.DB.prepare('DELETE FROM recitations WHERE id = ? AND teacher_id = ?')
        .bind(recId, teacher.id)
        .run();
      if (!res.meta.changes) return errorResponse('السجل غير موجود', 404, 'NOT_FOUND');
      return jsonResponse({ ok: true });
    }

    // ── Students CRUD & Profile ────────────────────────────────────────────
    if (method === 'GET' && path === '/students') {
      const includeArchived = url.searchParams.get('includeArchived') === '1';
      const thirtyDaysAgo = shiftDateStr(getLocalDateStr(), -30);

      const whereActive = includeArchived ? '' : 'AND s.is_active = 1';
      const rows = await env.DB.prepare(
        `SELECT s.*,
                COALESCE((SELECT SUM(r.points) FROM recitations r WHERE r.student_id = s.id), 0) +
                COALESCE((SELECT SUM(b.points) FROM bonus_points b WHERE b.student_id = s.id), 0) AS total_points,
                COALESCE((SELECT SUM(r.ayah_count) FROM recitations r WHERE r.student_id = s.id AND r.type = 'new_hifz'), 0) AS total_hifz_ayahs,
                COALESCE((SELECT COUNT(*) FROM recitations r WHERE r.student_id = s.id), 0) AS total_recitations,
                COALESCE((
                  SELECT COUNT(*) FROM attendance a
                  JOIN circle_sessions cs ON cs.id = a.session_id
                  WHERE a.student_id = s.id AND cs.session_date >= ? AND a.status IN ('present','late')
                ), 0) AS present_30d,
                COALESCE((
                  SELECT COUNT(*) FROM attendance a
                  JOIN circle_sessions cs ON cs.id = a.session_id
                  WHERE a.student_id = s.id AND cs.session_date >= ?
                ), 0) AS total_30d
         FROM students s
         WHERE s.teacher_id = ? ${whereActive}
         ORDER BY s.is_active DESC, s.full_name ASC`
      )
        .bind(thirtyDaysAgo, thirtyDaysAgo, teacher.id)
        .all();

      const students = (rows.results || []).map((s) => ({
        ...s,
        completed_juz: parseCompletedJuz(s.completed_juz),
        current_surah_name: getSurah(s.current_surah)?.name || '',
        attendance_rate_30d: s.total_30d > 0 ? Math.round((s.present_30d / s.total_30d) * 100) : null
      }));

      return jsonResponse({ ok: true, students });
    }

    if (method === 'POST' && path === '/students') {
      const body = await readJsonBody(request);
      const fullName = cleanText(body.full_name, 100);
      if (!fullName || fullName.length < 2) {
        return errorResponse('يرجى إدخال اسم الطالب');
      }

      const age = parseIntOrNull(body.age, 4, 80);
      const gradeLevel = cleanText(body.grade_level, 60);
      const parentName = cleanText(body.parent_name, 80);
      const parentPhone = cleanText(body.parent_phone, 30);
      const track = cleanText(body.track, 60) || 'جزء عمّ';
      const currentSurah = parseIntOrNull(body.current_surah, 1, 114) || 78;
      const surahObj = getSurah(currentSurah);
      const currentAyah = Math.min(parseIntOrNull(body.current_ayah, 1) || 1, surahObj.ayahs);
      const currentJuz = parseIntOrNull(body.current_juz, 1, 30) || surahObj.juz;
      const completedJuz = parseCompletedJuz(body.completed_juz);
      const dailyTarget = cleanText(body.daily_target, 60) || '5 أسطر يومياً';
      const notes = cleanText(body.notes, 600);
      const shareToken = generateShareToken();

      const res = await env.DB.prepare(
        `INSERT INTO students
          (teacher_id, full_name, age, grade_level, parent_name, parent_phone, track,
           current_juz, current_surah, current_ayah, completed_juz, daily_target, notes, share_token)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(
          teacher.id,
          fullName,
          age,
          gradeLevel,
          parentName,
          parentPhone,
          track,
          currentJuz,
          currentSurah,
          currentAyah,
          JSON.stringify(completedJuz),
          dailyTarget,
          notes,
          shareToken
        )
        .run();

      const created = await env.DB.prepare('SELECT * FROM students WHERE id = ?').bind(res.meta.last_row_id).first();
      return jsonResponse(
        {
          ok: true,
          student: {
            ...created,
            completed_juz: parseCompletedJuz(created.completed_juz),
            current_surah_name: surahObj.name
          }
        },
        201
      );
    }

    if (segments[0] === 'students' && segments[1]) {
      const studentId = parseIntOrNull(segments[1], 1);
      if (!studentId) return errorResponse('معرف الطالب غير صالح');

      const student = await env.DB.prepare('SELECT * FROM students WHERE id = ? AND teacher_id = ?')
        .bind(studentId, teacher.id)
        .first();
      if (!student) return errorResponse('الطالب غير موجود', 404, 'NOT_FOUND');

      if (method === 'POST' && segments[2] === 'regenerate-token') {
        const newToken = generateShareToken();
        await env.DB.prepare(`UPDATE students SET share_token = ?, updated_at = datetime('now') WHERE id = ?`)
          .bind(newToken, studentId)
          .run();
        return jsonResponse({ ok: true, share_token: newToken });
      }

      if (method === 'GET' && !segments[2]) {
        const [recRes, attRes, examsRes, bonusRes] = await Promise.all([
          env.DB.prepare(
            `SELECT r.*, cs.session_date
             FROM recitations r
             JOIN circle_sessions cs ON cs.id = r.session_id
             WHERE r.student_id = ?
             ORDER BY cs.session_date DESC, r.id DESC
             LIMIT 60`
          )
            .bind(studentId)
            .all(),
          env.DB.prepare(
            `SELECT a.status, a.note, cs.session_date
             FROM attendance a
             JOIN circle_sessions cs ON cs.id = a.session_id
             WHERE a.student_id = ?
             ORDER BY cs.session_date DESC
             LIMIT 45`
          )
            .bind(studentId)
            .all(),
          env.DB.prepare(
            `SELECT * FROM exams WHERE student_id = ? ORDER BY exam_date DESC, id DESC LIMIT 30`
          )
            .bind(studentId)
            .all(),
          env.DB.prepare(
            `SELECT * FROM bonus_points WHERE student_id = ? ORDER BY awarded_date DESC, id DESC LIMIT 30`
          )
            .bind(studentId)
            .all()
        ]);

        const recitations = (recRes.results || []).map((r) => ({
          ...r,
          surah_name: getSurah(r.surah_number)?.name || ''
        }));
        const attendance = attRes.results || [];
        const exams = examsRes.results || [];
        const bonus = bonusRes.results || [];

        const presentCount = attendance.filter((a) => a.status === 'present' || a.status === 'late').length;
        const recPoints = recitations.reduce((sum, r) => sum + Number(r.points || 0), 0);
        const bonusPoints = bonus.reduce((sum, b) => sum + Number(b.points || 0), 0);
        const hifzAyahs = recitations
          .filter((r) => r.type === 'new_hifz')
          .reduce((sum, r) => sum + Number(r.ayah_count || 0), 0);

        return jsonResponse({
          ok: true,
          student: {
            ...student,
            completed_juz: parseCompletedJuz(student.completed_juz),
            current_surah_name: getSurah(student.current_surah)?.name || ''
          },
          stats: {
            total_points: recPoints + bonusPoints,
            hifz_ayahs: hifzAyahs,
            attendance_rate: attendance.length ? Math.round((presentCount / attendance.length) * 100) : 0,
            present_count: presentCount,
            total_sessions: attendance.length,
            exams_count: exams.length
          },
          recitations,
          attendance,
          exams,
          bonus
        });
      }

      if (method === 'PUT' && !segments[2]) {
        const body = await readJsonBody(request);
        const fullName = body.full_name !== undefined ? cleanText(body.full_name, 100) : student.full_name;
        if (!fullName || fullName.length < 2) return errorResponse('اسم الطالب غير صالح');

        const age = body.age !== undefined ? parseIntOrNull(body.age, 4, 80) : student.age;
        const gradeLevel = body.grade_level !== undefined ? cleanText(body.grade_level, 60) : student.grade_level;
        const parentName = body.parent_name !== undefined ? cleanText(body.parent_name, 80) : student.parent_name;
        const parentPhone = body.parent_phone !== undefined ? cleanText(body.parent_phone, 30) : student.parent_phone;
        const track = body.track !== undefined ? cleanText(body.track, 60) || student.track : student.track;
        const currentSurah =
          body.current_surah !== undefined
            ? parseIntOrNull(body.current_surah, 1, 114) || student.current_surah
            : student.current_surah;
        const surahObj = getSurah(currentSurah);
        const currentAyah =
          body.current_ayah !== undefined
            ? Math.min(parseIntOrNull(body.current_ayah, 1) || 1, surahObj.ayahs)
            : Math.min(student.current_ayah, surahObj.ayahs);
        const currentJuz =
          body.current_juz !== undefined
            ? parseIntOrNull(body.current_juz, 1, 30) || surahObj.juz
            : student.current_juz;
        const completedJuz =
          body.completed_juz !== undefined
            ? parseCompletedJuz(body.completed_juz)
            : parseCompletedJuz(student.completed_juz);
        const dailyTarget = body.daily_target !== undefined ? cleanText(body.daily_target, 60) : student.daily_target;
        const notes = body.notes !== undefined ? cleanText(body.notes, 600) : student.notes;
        const isActive = body.is_active !== undefined ? (body.is_active ? 1 : 0) : student.is_active;

        await env.DB.prepare(
          `UPDATE students
           SET full_name = ?, age = ?, grade_level = ?, parent_name = ?, parent_phone = ?,
               track = ?, current_juz = ?, current_surah = ?, current_ayah = ?,
               completed_juz = ?, daily_target = ?, notes = ?, is_active = ?,
               updated_at = datetime('now')
           WHERE id = ? AND teacher_id = ?`
        )
          .bind(
            fullName,
            age,
            gradeLevel,
            parentName,
            parentPhone,
            track,
            currentJuz,
            currentSurah,
            currentAyah,
            JSON.stringify(completedJuz),
            dailyTarget,
            notes,
            isActive,
            studentId,
            teacher.id
          )
          .run();

        const updated = await env.DB.prepare('SELECT * FROM students WHERE id = ?').bind(studentId).first();
        return jsonResponse({
          ok: true,
          student: {
            ...updated,
            completed_juz: parseCompletedJuz(updated.completed_juz),
            current_surah_name: getSurah(updated.current_surah)?.name || ''
          }
        });
      }

      if (method === 'DELETE' && !segments[2]) {
        await env.DB.prepare('DELETE FROM students WHERE id = ? AND teacher_id = ?')
          .bind(studentId, teacher.id)
          .run();
        return jsonResponse({ ok: true });
      }
    }

    // ── Exams ──────────────────────────────────────────────────────────────
    if (method === 'GET' && path === '/exams') {
      const studentFilter = parseIntOrNull(url.searchParams.get('student_id'), 1);
      const typeFilter = url.searchParams.get('exam_type');
      let sql = `SELECT e.*, s.full_name AS student_name
                 FROM exams e
                 JOIN students s ON s.id = e.student_id
                 WHERE e.teacher_id = ?`;
      const binds = [teacher.id];
      if (studentFilter) {
        sql += ' AND e.student_id = ?';
        binds.push(studentFilter);
      }
      if (typeFilter && ['surah', 'juz', 'periodic', 'final'].includes(typeFilter)) {
        sql += ' AND e.exam_type = ?';
        binds.push(typeFilter);
      }
      sql += ' ORDER BY e.exam_date DESC, e.id DESC LIMIT 100';

      const res = await env.DB.prepare(sql).bind(...binds).all();
      const exams = (res.results || []).map((e) => ({
        ...e,
        from_surah_name: e.from_surah ? getSurah(e.from_surah)?.name || '' : '',
        to_surah_name: e.to_surah ? getSurah(e.to_surah)?.name || '' : ''
      }));
      return jsonResponse({ ok: true, exams });
    }

    if (method === 'POST' && path === '/exams') {
      const body = await readJsonBody(request);
      const studentId = parseIntOrNull(body.student_id, 1);
      const examType = ['surah', 'juz', 'periodic', 'final'].includes(body.exam_type) ? body.exam_type : 'juz';
      const title = cleanText(body.title, 120);
      const fromSurah = parseIntOrNull(body.from_surah, 1, 114);
      const toSurah = parseIntOrNull(body.to_surah, 1, 114);
      const score = Number(body.score);
      const examDate = isValidDateStr(body.exam_date) ? body.exam_date : getLocalDateStr();
      const notes = cleanText(body.notes, 500);

      if (!studentId || !title) return errorResponse('يرجى تحديد الطالب وعنوان الاختبار');
      if (!Number.isFinite(score) || score < 0 || score > 100) {
        return errorResponse('الدرجة يجب أن تكون بين 0 و 100');
      }

      const student = await env.DB.prepare('SELECT id FROM students WHERE id = ? AND teacher_id = ?')
        .bind(studentId, teacher.id)
        .first();
      if (!student) return errorResponse('الطالب غير موجود', 404, 'NOT_FOUND');

      const grade = cleanText(body.grade, 40) || computeExamGrade(score);
      const res = await env.DB.prepare(
        `INSERT INTO exams (student_id, teacher_id, exam_type, title, from_surah, to_surah, score, grade, notes, exam_date)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(studentId, teacher.id, examType, title, fromSurah, toSurah, Math.round(score * 10) / 10, grade, notes, examDate)
        .run();

      const created = await env.DB.prepare(
        `SELECT e.*, s.full_name AS student_name
         FROM exams e JOIN students s ON s.id = e.student_id
         WHERE e.id = ?`
      )
        .bind(res.meta.last_row_id)
        .first();

      return jsonResponse({ ok: true, exam: created }, 201);
    }

    if (method === 'DELETE' && segments[0] === 'exams' && segments[1]) {
      const examId = parseIntOrNull(segments[1], 1);
      if (!examId) return errorResponse('معرف الاختبار غير صالح');
      const res = await env.DB.prepare('DELETE FROM exams WHERE id = ? AND teacher_id = ?')
        .bind(examId, teacher.id)
        .run();
      if (!res.meta.changes) return errorResponse('الاختبار غير موجود', 404, 'NOT_FOUND');
      return jsonResponse({ ok: true });
    }

    // ── Honor Board / Leaderboard & Bonus Points ───────────────────────────
    if (method === 'GET' && path === '/leaderboard') {
      const period = url.searchParams.get('period') || 'month';
      const today = getLocalDateStr();
      const fromDate =
        period === 'week'
          ? shiftDateStr(today, -6)
          : period === 'month'
            ? shiftDateStr(today, -29)
            : '2000-01-01';

      const [rankRes, bonusRes] = await Promise.all([
        env.DB.prepare(
          `SELECT s.id, s.full_name, s.track, s.current_juz,
                  COALESCE((
                    SELECT SUM(r.points) FROM recitations r
                    JOIN circle_sessions cs ON cs.id = r.session_id
                    WHERE r.student_id = s.id AND cs.session_date >= ?
                  ), 0) AS recitation_points,
                  COALESCE((
                    SELECT SUM(b.points) FROM bonus_points b
                    WHERE b.student_id = s.id AND b.awarded_date >= ?
                  ), 0) AS bonus_points,
                  COALESCE((
                    SELECT COUNT(*) FROM attendance a
                    JOIN circle_sessions cs ON cs.id = a.session_id
                    WHERE a.student_id = s.id AND cs.session_date >= ? AND a.status = 'present'
                  ), 0) AS present_days,
                  COALESCE((
                    SELECT SUM(r.ayah_count) FROM recitations r
                    JOIN circle_sessions cs ON cs.id = r.session_id
                    WHERE r.student_id = s.id AND cs.session_date >= ? AND r.type = 'new_hifz'
                  ), 0) AS hifz_ayahs
           FROM students s
           WHERE s.teacher_id = ? AND s.is_active = 1`
        )
          .bind(fromDate, fromDate, fromDate, fromDate, teacher.id)
          .all(),
        env.DB.prepare(
          `SELECT b.*, s.full_name AS student_name
           FROM bonus_points b
           JOIN students s ON s.id = b.student_id
           WHERE b.teacher_id = ?
           ORDER BY b.awarded_date DESC, b.id DESC
           LIMIT 30`
        )
          .bind(teacher.id)
          .all()
      ]);

      const rankings = (rankRes.results || [])
        .map((r) => {
          const attendancePoints = Number(r.present_days || 0) * 2;
          const totalPoints = Number(r.recitation_points || 0) + Number(r.bonus_points || 0) + attendancePoints;
          return {
            ...r,
            attendance_points: attendancePoints,
            total_points: totalPoints
          };
        })
        .sort((a, b) => b.total_points - a.total_points || b.hifz_ayahs - a.hifz_ayahs);

      return jsonResponse({
        ok: true,
        period,
        fromDate,
        rankings,
        recentBonus: bonusRes.results || []
      });
    }

    if (method === 'POST' && path === '/bonus') {
      const body = await readJsonBody(request);
      const studentId = parseIntOrNull(body.student_id, 1);
      const points = parseIntOrNull(body.points, -50, 100);
      const category = cleanText(body.category, 60) || 'تميز وسلوك';
      const reason = cleanText(body.reason, 300);
      const awardedDate = isValidDateStr(body.awarded_date) ? body.awarded_date : getLocalDateStr();

      if (!studentId || !points) return errorResponse('يرجى اختيار الطالب وتحديد عدد النقاط');

      const student = await env.DB.prepare('SELECT id FROM students WHERE id = ? AND teacher_id = ?')
        .bind(studentId, teacher.id)
        .first();
      if (!student) return errorResponse('الطالب غير موجود', 404, 'NOT_FOUND');

      const res = await env.DB.prepare(
        `INSERT INTO bonus_points (student_id, teacher_id, points, category, reason, awarded_date)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
        .bind(studentId, teacher.id, points, category, reason, awardedDate)
        .run();

      const created = await env.DB.prepare(
        `SELECT b.*, s.full_name AS student_name
         FROM bonus_points b JOIN students s ON s.id = b.student_id
         WHERE b.id = ?`
      )
        .bind(res.meta.last_row_id)
        .first();

      return jsonResponse({ ok: true, bonus: created }, 201);
    }

    if (method === 'DELETE' && segments[0] === 'bonus' && segments[1]) {
      const bonusId = parseIntOrNull(segments[1], 1);
      if (!bonusId) return errorResponse('المعرف غير صالح');
      const res = await env.DB.prepare('DELETE FROM bonus_points WHERE id = ? AND teacher_id = ?')
        .bind(bonusId, teacher.id)
        .run();
      if (!res.meta.changes) return errorResponse('السجل غير موجود', 404, 'NOT_FOUND');
      return jsonResponse({ ok: true });
    }

    // ── Reports & Export ───────────────────────────────────────────────────
    if (method === 'GET' && path === '/reports') {
      const today = getLocalDateStr();
      const fromParam = url.searchParams.get('from');
      const toParam = url.searchParams.get('to');
      const fromDate = fromParam && isValidDateStr(fromParam) ? fromParam : shiftDateStr(today, -29);
      const toDate = toParam && isValidDateStr(toParam) ? toParam : today;

      const rows = await env.DB.prepare(
        `SELECT s.id, s.full_name, s.track, s.current_surah, s.current_ayah, s.parent_phone, s.share_token,
                COALESCE((
                  SELECT COUNT(*) FROM attendance a
                  JOIN circle_sessions cs ON cs.id = a.session_id
                  WHERE a.student_id = s.id AND cs.session_date BETWEEN ? AND ? AND a.status = 'present'
                ), 0) AS present_count,
                COALESCE((
                  SELECT COUNT(*) FROM attendance a
                  JOIN circle_sessions cs ON cs.id = a.session_id
                  WHERE a.student_id = s.id AND cs.session_date BETWEEN ? AND ? AND a.status = 'late'
                ), 0) AS late_count,
                COALESCE((
                  SELECT COUNT(*) FROM attendance a
                  JOIN circle_sessions cs ON cs.id = a.session_id
                  WHERE a.student_id = s.id AND cs.session_date BETWEEN ? AND ? AND a.status = 'excused'
                ), 0) AS excused_count,
                COALESCE((
                  SELECT COUNT(*) FROM attendance a
                  JOIN circle_sessions cs ON cs.id = a.session_id
                  WHERE a.student_id = s.id AND cs.session_date BETWEEN ? AND ? AND a.status = 'absent'
                ), 0) AS absent_count,
                COALESCE((
                  SELECT SUM(r.ayah_count) FROM recitations r
                  JOIN circle_sessions cs ON cs.id = r.session_id
                  WHERE r.student_id = s.id AND cs.session_date BETWEEN ? AND ? AND r.type = 'new_hifz'
                ), 0) AS new_hifz_ayahs,
                COALESCE((
                  SELECT SUM(r.ayah_count) FROM recitations r
                  JOIN circle_sessions cs ON cs.id = r.session_id
                  WHERE r.student_id = s.id AND cs.session_date BETWEEN ? AND ? AND r.type != 'new_hifz'
                ), 0) AS review_ayahs,
                COALESCE((
                  SELECT COUNT(*) FROM recitations r
                  JOIN circle_sessions cs ON cs.id = r.session_id
                  WHERE r.student_id = s.id AND cs.session_date BETWEEN ? AND ?
                ), 0) AS recitations_count,
                COALESCE((
                  SELECT SUM(r.points) FROM recitations r
                  JOIN circle_sessions cs ON cs.id = r.session_id
                  WHERE r.student_id = s.id AND cs.session_date BETWEEN ? AND ?
                ), 0) +
                COALESCE((
                  SELECT SUM(b.points) FROM bonus_points b
                  WHERE b.student_id = s.id AND b.awarded_date BETWEEN ? AND ?
                ), 0) AS total_points,
                COALESCE((
                  SELECT COUNT(*) FROM exams e
                  WHERE e.student_id = s.id AND e.exam_date BETWEEN ? AND ?
                ), 0) AS exams_count
         FROM students s
         WHERE s.teacher_id = ? AND s.is_active = 1
         ORDER BY total_points DESC, s.full_name ASC`
      )
        .bind(
          fromDate, toDate,
          fromDate, toDate,
          fromDate, toDate,
          fromDate, toDate,
          fromDate, toDate,
          fromDate, toDate,
          fromDate, toDate,
          fromDate, toDate,
          fromDate, toDate,
          fromDate, toDate,
          teacher.id
        )
        .all();

      const items = (rows.results || []).map((r) => {
        const totalAtt = Number(r.present_count) + Number(r.late_count) + Number(r.excused_count) + Number(r.absent_count);
        const attendanceRate = totalAtt > 0 ? Math.round(((Number(r.present_count) + Number(r.late_count)) / totalAtt) * 100) : 0;
        return {
          ...r,
          current_surah_name: getSurah(r.current_surah)?.name || '',
          total_attendance_days: totalAtt,
          attendance_rate: attendanceRate
        };
      });

      const summary = items.reduce(
        (acc, it) => {
          acc.total_hifz_ayahs += Number(it.new_hifz_ayahs || 0);
          acc.total_review_ayahs += Number(it.review_ayahs || 0);
          acc.total_recitations += Number(it.recitations_count || 0);
          acc.total_points += Number(it.total_points || 0);
          acc.total_exams += Number(it.exams_count || 0);
          return acc;
        },
        {
          students_count: items.length,
          total_hifz_ayahs: 0,
          total_review_ayahs: 0,
          total_recitations: 0,
          total_points: 0,
          total_exams: 0
        }
      );

      return jsonResponse({ ok: true, fromDate, toDate, summary, items });
    }

    if (method === 'GET' && path === '/export/json') {
      const [students, sessions, attendance, recitations, exams, bonus] = await Promise.all([
        env.DB.prepare('SELECT * FROM students WHERE teacher_id = ?').bind(teacher.id).all(),
        env.DB.prepare('SELECT * FROM circle_sessions WHERE teacher_id = ?').bind(teacher.id).all(),
        env.DB.prepare(
          `SELECT a.* FROM attendance a JOIN circle_sessions cs ON cs.id = a.session_id WHERE cs.teacher_id = ?`
        ).bind(teacher.id).all(),
        env.DB.prepare('SELECT * FROM recitations WHERE teacher_id = ?').bind(teacher.id).all(),
        env.DB.prepare('SELECT * FROM exams WHERE teacher_id = ?').bind(teacher.id).all(),
        env.DB.prepare('SELECT * FROM bonus_points WHERE teacher_id = ?').bind(teacher.id).all()
      ]);

      return jsonResponse({
        ok: true,
        exported_at: new Date().toISOString(),
        halaqah: sanitizeTeacher(teacher),
        data: {
          students: students.results || [],
          sessions: sessions.results || [],
          attendance: attendance.results || [],
          recitations: recitations.results || [],
          exams: exams.results || [],
          bonus_points: bonus.results || []
        }
      });
    }

    return errorResponse('المسار غير موجود', 404, 'NOT_FOUND');
  } catch (err) {
    const status = err?.status && Number.isInteger(err.status) ? err.status : 500;
    const message = status >= 500 ? 'حدث خطأ غير متوقع في الخادم' : err.message;
    console.error('[API ERROR]', path, err);
    return errorResponse(message, status, status >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR');
  }
}
