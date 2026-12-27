// Step 1 API Router: Platform Admin -> Organizations & Supervisors -> Halaqahs & Teachers
// Bound to Cloudflare D1 via env.DB

import {
  authenticateRequest,
  checkBruteForce,
  clearFailedLogin,
  createSession,
  destroySession,
  extractSessionToken,
  hasPlatformAdmin,
  recordFailedLogin,
  sanitizeUser
} from '../_lib/auth.js';
import { hashPassword, verifyPassword } from '../_lib/crypto.js';
import {
  buildClearSessionCookie,
  buildSessionCookie,
  checkSameOrigin,
  cleanText,
  errorResponse,
  getClientIp,
  getLocalDateStr,
  jsonResponse,
  parseIntOrNull,
  readJsonBody
} from '../_lib/http.js';

function validateUsername(raw) {
  const u = cleanText(raw, 40).toLowerCase();
  if (!/^[a-z0-9._-]{3,32}$/.test(u)) return null;
  return u;
}

function validatePassword(raw) {
  const p = String(raw || '');
  if (p.length < 6 || p.length > 100) return null;
  return p;
}

export async function onRequest(context) {
  const { request, env, params } = context;

  if (!env.DB) {
    return errorResponse('قاعدة بيانات Cloudflare D1 غير مربوطة (DB binding missing)', 500, 'DB_NOT_BOUND');
  }

  if (!checkSameOrigin(request)) {
    return errorResponse('طلب غير مصرح به من مصدر خارجي', 403, 'FORBIDDEN_ORIGIN');
  }

  const method = request.method.toUpperCase();
  const segments = Array.isArray(params.route)
    ? params.route.filter(Boolean)
    : params.route
      ? String(params.route).split('/').filter(Boolean)
      : [];
  const path = '/' + segments.join('/');

  try {
    // ── Health ─────────────────────────────────────────────────────────────
    if (method === 'GET' && path === '/health') {
      const check = await env.DB.prepare('SELECT 1 AS alive').first();
      return jsonResponse({
        ok: true,
        step: 1,
        db: check?.alive === 1 ? 'connected' : 'error',
        today: getLocalDateStr()
      });
    }

    // ── Auth Status / First-Run Platform Admin Setup / Login / Logout ──────
    if (method === 'GET' && path === '/auth/status') {
      const adminExists = await hasPlatformAdmin(env.DB);
      if (!adminExists) {
        return jsonResponse({
          ok: true,
          needsSetup: true,
          authenticated: false,
          user: null,
          today: getLocalDateStr()
        });
      }
      const user = await authenticateRequest(request, env);
      return jsonResponse({
        ok: true,
        needsSetup: false,
        authenticated: Boolean(user),
        user: user ? sanitizeUser(user) : null,
        today: getLocalDateStr()
      });
    }

    if (method === 'POST' && path === '/auth/setup') {
      if (await hasPlatformAdmin(env.DB)) {
        return errorResponse('تم إعداد حساب مدير المنصة مسبقاً، يرجى تسجيل الدخول', 409, 'ALREADY_SETUP');
      }
      const body = await readJsonBody(request);
      const displayName = cleanText(body.display_name, 80);
      const username = validateUsername(body.username);
      const password = validatePassword(body.password);

      if (!displayName || displayName.length < 2) return errorResponse('يرجى إدخال اسم مدير المنصة');
      if (!username) return errorResponse('اسم المستخدم يجب أن يكون من 3 إلى 32 حرفاً إنجليزياً أو أرقاماً');
      if (!password) return errorResponse('كلمة المرور يجب أن تكون 6 أحرف على الأقل');

      const passwordHash = await hashPassword(password);
      const res = await env.DB.prepare(
        `INSERT INTO users (organization_id, role, username, password_hash, display_name)
         VALUES (NULL, 'platform_admin', ?, ?, ?)`
      )
        .bind(username, passwordHash, displayName)
        .run();

      const userId = res.meta.last_row_id;
      const token = await createSession(env.DB, userId, request.headers.get('user-agent'));
      const user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first();

      return jsonResponse(
        { ok: true, user: sanitizeUser(user), today: getLocalDateStr() },
        201,
        { 'Set-Cookie': buildSessionCookie(token, request.url) }
      );
    }

    if (method === 'POST' && path === '/auth/login') {
      const body = await readJsonBody(request);
      const username = cleanText(body.username, 50).toLowerCase();
      const password = String(body.password || '');
      if (!username || !password) return errorResponse('يرجى إدخال اسم المستخدم وكلمة المرور');

      const ip = getClientIp(request);
      const bf = await checkBruteForce(env.DB, ip, username);
      if (bf.blocked) {
        return errorResponse(
          `تم إيقاف المحاولات مؤقتاً. حاول مرة أخرى بعد ${bf.minutesLeft} دقيقة`,
          429,
          'RATE_LIMITED'
        );
      }

      const user = await env.DB.prepare(
        `SELECT u.*, o.name AS organization_name, o.is_active AS org_is_active
         FROM users u
         LEFT JOIN organizations o ON o.id = u.organization_id
         WHERE u.username = ?`
      )
        .bind(username)
        .first();

      if (!user || !(await verifyPassword(password, user.password_hash))) {
        await recordFailedLogin(env.DB, bf.key);
        return errorResponse('اسم المستخدم أو كلمة المرور غير صحيحة', 401, 'INVALID_CREDENTIALS');
      }

      if (!user.is_active) {
        return errorResponse('هذا الحساب معطّل حالياً، يرجى التواصل مع الإدارة', 403, 'ACCOUNT_DISABLED');
      }
      if (user.role !== 'platform_admin' && user.org_is_active === 0) {
        return errorResponse('هذه الجهة/الحلقة معطّلة حالياً من مدير المنصة', 403, 'ORG_DISABLED');
      }

      await clearFailedLogin(env.DB, bf.key);
      const token = await createSession(env.DB, user.id, request.headers.get('user-agent'));

      return jsonResponse(
        { ok: true, user: sanitizeUser(user), today: getLocalDateStr() },
        200,
        { 'Set-Cookie': buildSessionCookie(token, request.url) }
      );
    }

    if (method === 'POST' && path === '/auth/logout') {
      const token = extractSessionToken(request);
      if (token) await destroySession(env.DB, token);
      return jsonResponse({ ok: true }, 200, { 'Set-Cookie': buildClearSessionCookie(request.url) });
    }

    // ── Authenticated Routes ───────────────────────────────────────────────
    const user = await authenticateRequest(request, env);
    if (!user) {
      return errorResponse('انتهت الجلسة أو يرجى تسجيل الدخول أولاً', 401, 'UNAUTHORIZED');
    }

    // Change own password (any authenticated role)
    if (method === 'PUT' && path === '/account/password') {
      const body = await readJsonBody(request);
      const currentPassword = String(body.current_password || '');
      const newPassword = validatePassword(body.new_password);
      if (!newPassword) return errorResponse('كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل');

      const row = await env.DB.prepare('SELECT password_hash FROM users WHERE id = ?').bind(user.id).first();
      if (!row || !(await verifyPassword(currentPassword, row.password_hash))) {
        return errorResponse('كلمة المرور الحالية غير صحيحة', 400, 'WRONG_PASSWORD');
      }

      const newHash = await hashPassword(newPassword);
      await env.DB.prepare(`UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`)
        .bind(newHash, user.id)
        .run();
      await env.DB.prepare('DELETE FROM auth_sessions WHERE user_id = ? AND token_hash != ?')
        .bind(user.id, user.token_hash)
        .run();

      return jsonResponse({ ok: true });
    }

    // =========================================================================
    // 1. PLATFORM ADMIN ROUTES (/api/admin/*)
    // =========================================================================
    if (segments[0] === 'admin') {
      if (user.role !== 'platform_admin') {
        return errorResponse('صلاحية مدير المنصة مطلوبة', 403, 'FORBIDDEN');
      }

      if (method === 'GET' && path === '/admin/overview') {
        const [orgsRes, countsRow] = await Promise.all([
          env.DB.prepare(
            `SELECT o.*,
                    sup.id AS supervisor_id,
                    sup.username AS supervisor_username,
                    sup.display_name AS supervisor_name,
                    sup.phone AS supervisor_phone,
                    sup.is_active AS supervisor_active,
                    (SELECT COUNT(*) FROM users t WHERE t.organization_id = o.id AND t.role = 'teacher') AS teachers_count,
                    (SELECT COUNT(*) FROM halaqahs h WHERE h.organization_id = o.id) AS halaqahs_count
             FROM organizations o
             LEFT JOIN users sup ON sup.organization_id = o.id AND sup.role = 'supervisor'
             ORDER BY o.id DESC`
          ).all(),
          env.DB.prepare(
            `SELECT
               (SELECT COUNT(*) FROM organizations) AS total_orgs,
               (SELECT COUNT(*) FROM organizations WHERE is_active = 1) AS active_orgs,
               (SELECT COUNT(*) FROM users WHERE role = 'supervisor') AS total_supervisors,
               (SELECT COUNT(*) FROM users WHERE role = 'teacher') AS total_teachers,
               (SELECT COUNT(*) FROM halaqahs) AS total_halaqahs`
          ).first()
        ]);

        return jsonResponse({
          ok: true,
          stats: {
            total_orgs: Number(countsRow?.total_orgs || 0),
            active_orgs: Number(countsRow?.active_orgs || 0),
            total_supervisors: Number(countsRow?.total_supervisors || 0),
            total_teachers: Number(countsRow?.total_teachers || 0),
            total_halaqahs: Number(countsRow?.total_halaqahs || 0)
          },
          organizations: orgsRes.results || []
        });
      }

      if (method === 'POST' && path === '/admin/organizations') {
        const body = await readJsonBody(request);
        const orgName = cleanText(body.name, 100);
        const city = cleanText(body.city, 60);
        const phone = cleanText(body.phone, 30);
        const notes = cleanText(body.notes, 500);

        const supName = cleanText(body.supervisor_name, 80);
        const supUsername = validateUsername(body.supervisor_username);
        const supPassword = validatePassword(body.supervisor_password);
        const supPhone = cleanText(body.supervisor_phone, 30);
        const firstHalaqahName = cleanText(body.initial_halaqah_name, 100);

        if (!orgName || orgName.length < 2) return errorResponse('يرجى إدخال اسم الجهة / حلقة التحفيظ');
        if (!supName || supName.length < 2) return errorResponse('يرجى إدخال اسم المشرف');
        if (!supUsername) return errorResponse('اسم مستخدم المشرف يجب أن يكون 3–32 حرفاً إنجليزياً أو أرقاماً');
        if (!supPassword) return errorResponse('كلمة مرور المشرف يجب أن تكون 6 أحرف على الأقل');

        const existingUser = await env.DB.prepare('SELECT id FROM users WHERE username = ?')
          .bind(supUsername)
          .first();
        if (existingUser) {
          return errorResponse('اسم المستخدم محجوز مسبقاً، اختر اسماً آخر', 409, 'USERNAME_TAKEN');
        }

        const orgRes = await env.DB.prepare(
          `INSERT INTO organizations (name, city, phone, notes) VALUES (?, ?, ?, ?)`
        )
          .bind(orgName, city, phone, notes)
          .run();
        const orgId = orgRes.meta.last_row_id;

        const supHash = await hashPassword(supPassword);
        await env.DB.prepare(
          `INSERT INTO users (organization_id, role, username, password_hash, display_name, phone)
           VALUES (?, 'supervisor', ?, ?, ?, ?)`
        )
          .bind(orgId, supUsername, supHash, supName, supPhone)
          .run();

        // Optional initial halaqah with default point rules
        if (firstHalaqahName) {
          const hRes = await env.DB.prepare(
            `INSERT INTO halaqahs (organization_id, name) VALUES (?, ?)`
          )
            .bind(orgId, firstHalaqahName)
            .run();
          await env.DB.prepare(`INSERT INTO halaqah_point_rules (halaqah_id) VALUES (?)`)
            .bind(hRes.meta.last_row_id)
            .run();
        }

        return jsonResponse({ ok: true, organization_id: orgId }, 201);
      }

      if (segments[1] === 'organizations' && segments[2]) {
        const orgId = parseIntOrNull(segments[2], 1);
        if (!orgId) return errorResponse('معرف الجهة غير صالح');

        const org = await env.DB.prepare('SELECT * FROM organizations WHERE id = ?').bind(orgId).first();
        if (!org) return errorResponse('الجهة غير موجودة', 404, 'NOT_FOUND');

        if (method === 'PUT' && !segments[3]) {
          const body = await readJsonBody(request);
          const name = body.name !== undefined ? cleanText(body.name, 100) : org.name;
          if (!name || name.length < 2) return errorResponse('اسم الجهة غير صالح');
          const city = body.city !== undefined ? cleanText(body.city, 60) : org.city;
          const phone = body.phone !== undefined ? cleanText(body.phone, 30) : org.phone;
          const notes = body.notes !== undefined ? cleanText(body.notes, 500) : org.notes;
          const isActive = body.is_active !== undefined ? (body.is_active ? 1 : 0) : org.is_active;

          await env.DB.prepare(
            `UPDATE organizations
             SET name = ?, city = ?, phone = ?, notes = ?, is_active = ?, updated_at = datetime('now')
             WHERE id = ?`
          )
            .bind(name, city, phone, notes, isActive, orgId)
            .run();

          return jsonResponse({ ok: true });
        }

        if (method === 'POST' && segments[3] === 'reset-supervisor-password') {
          const body = await readJsonBody(request);
          const newPassword = validatePassword(body.new_password);
          if (!newPassword) return errorResponse('كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل');

          const sup = await env.DB.prepare(
            `SELECT id FROM users WHERE organization_id = ? AND role = 'supervisor' LIMIT 1`
          )
            .bind(orgId)
            .first();
          if (!sup) return errorResponse('لم يتم العثور على مشرف لهذه الجهة', 404, 'NOT_FOUND');

          const hash = await hashPassword(newPassword);
          await env.DB.prepare(`UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`)
            .bind(hash, sup.id)
            .run();
          await env.DB.prepare('DELETE FROM auth_sessions WHERE user_id = ?').bind(sup.id).run();

          return jsonResponse({ ok: true });
        }

        if (method === 'DELETE' && !segments[3]) {
          await env.DB.prepare('DELETE FROM organizations WHERE id = ?').bind(orgId).run();
          return jsonResponse({ ok: true });
        }
      }

      return errorResponse('المسار غير موجود', 404, 'NOT_FOUND');
    }

    // =========================================================================
    // 2. SUPERVISOR ROUTES (/api/supervisor/*)
    // =========================================================================
    if (segments[0] === 'supervisor') {
      if (user.role !== 'supervisor' || !user.organization_id) {
        return errorResponse('صلاحية مشرف الحلقة مطلوبة', 403, 'FORBIDDEN');
      }
      const orgId = user.organization_id;

      if (method === 'GET' && path === '/supervisor/overview') {
        const [org, teachersRes, halaqahsRes] = await Promise.all([
          env.DB.prepare('SELECT id, name, city, phone, notes FROM organizations WHERE id = ?').bind(orgId).first(),
          env.DB.prepare(
            `SELECT u.id, u.username, u.display_name, u.phone, u.is_active, u.created_at,
                    (SELECT COUNT(*) FROM halaqahs h WHERE h.teacher_id = u.id) AS halaqahs_count
             FROM users u
             WHERE u.organization_id = ? AND u.role = 'teacher'
             ORDER BY u.id DESC`
          )
            .bind(orgId)
            .all(),
          env.DB.prepare(
            `SELECT h.*, u.display_name AS teacher_name, u.username AS teacher_username
             FROM halaqahs h
             LEFT JOIN users u ON u.id = h.teacher_id
             WHERE h.organization_id = ?
             ORDER BY h.id DESC`
          )
            .bind(orgId)
            .all()
        ]);

        return jsonResponse({
          ok: true,
          organization: org,
          teachers: teachersRes.results || [],
          halaqahs: halaqahsRes.results || []
        });
      }

      // Teachers CRUD under supervisor's organization
      if (method === 'POST' && path === '/supervisor/teachers') {
        const body = await readJsonBody(request);
        const displayName = cleanText(body.display_name, 80);
        const username = validateUsername(body.username);
        const password = validatePassword(body.password);
        const phone = cleanText(body.phone, 30);

        if (!displayName || displayName.length < 2) return errorResponse('يرجى إدخال اسم المعلم');
        if (!username) return errorResponse('اسم المستخدم يجب أن يكون 3–32 حرفاً إنجليزياً أو أرقاماً');
        if (!password) return errorResponse('كلمة المرور يجب أن تكون 6 أحرف على الأقل');

        const exists = await env.DB.prepare('SELECT id FROM users WHERE username = ?').bind(username).first();
        if (exists) return errorResponse('اسم المستخدم مستخدم مسبقاً', 409, 'USERNAME_TAKEN');

        const hash = await hashPassword(password);
        const res = await env.DB.prepare(
          `INSERT INTO users (organization_id, role, username, password_hash, display_name, phone)
           VALUES (?, 'teacher', ?, ?, ?, ?)`
        )
          .bind(orgId, username, hash, displayName, phone)
          .run();

        return jsonResponse({ ok: true, teacher_id: res.meta.last_row_id }, 201);
      }

      if (segments[1] === 'teachers' && segments[2]) {
        const teacherId = parseIntOrNull(segments[2], 1);
        if (!teacherId) return errorResponse('معرف المعلم غير صالح');

        const existing = await env.DB.prepare(
          `SELECT * FROM users WHERE id = ? AND organization_id = ? AND role = 'teacher'`
        )
          .bind(teacherId, orgId)
          .first();
        if (!existing) return errorResponse('المعلم غير موجود ضمن جهتك', 404, 'NOT_FOUND');

        if (method === 'PUT') {
          const body = await readJsonBody(request);
          const displayName = body.display_name !== undefined ? cleanText(body.display_name, 80) : existing.display_name;
          if (!displayName || displayName.length < 2) return errorResponse('اسم المعلم غير صالح');
          const phone = body.phone !== undefined ? cleanText(body.phone, 30) : existing.phone;
          const isActive = body.is_active !== undefined ? (body.is_active ? 1 : 0) : existing.is_active;

          if (body.new_password) {
            const newPw = validatePassword(body.new_password);
            if (!newPw) return errorResponse('كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل');
            const newHash = await hashPassword(newPw);
            await env.DB.prepare(
              `UPDATE users SET display_name = ?, phone = ?, is_active = ?, password_hash = ?, updated_at = datetime('now')
               WHERE id = ? AND organization_id = ?`
            )
              .bind(displayName, phone, isActive, newHash, teacherId, orgId)
              .run();
            await env.DB.prepare('DELETE FROM auth_sessions WHERE user_id = ?').bind(teacherId).run();
          } else {
            await env.DB.prepare(
              `UPDATE users SET display_name = ?, phone = ?, is_active = ?, updated_at = datetime('now')
               WHERE id = ? AND organization_id = ?`
            )
              .bind(displayName, phone, isActive, teacherId, orgId)
              .run();
          }

          return jsonResponse({ ok: true });
        }

        if (method === 'DELETE') {
          await env.DB.prepare(`DELETE FROM users WHERE id = ? AND organization_id = ? AND role = 'teacher'`)
            .bind(teacherId, orgId)
            .run();
          return jsonResponse({ ok: true });
        }
      }

      // Halaqahs CRUD under supervisor's organization
      if (method === 'POST' && path === '/supervisor/halaqahs') {
        const body = await readJsonBody(request);
        const name = cleanText(body.name, 100);
        const scheduleDays = cleanText(body.schedule_days, 120) || 'الأحد - الخميس';
        const scheduleTime = cleanText(body.schedule_time, 80) || 'بعد صلاة العصر';
        const notes = cleanText(body.notes, 400);
        const teacherId = parseIntOrNull(body.teacher_id, 1);

        if (!name || name.length < 2) return errorResponse('يرجى إدخال اسم الحلقة');

        if (teacherId) {
          const validTeacher = await env.DB.prepare(
            `SELECT id FROM users WHERE id = ? AND organization_id = ? AND role = 'teacher'`
          )
            .bind(teacherId, orgId)
            .first();
          if (!validTeacher) return errorResponse('المعلم المختار لا يتبع لهذه الجهة', 400, 'INVALID_TEACHER');
        }

        const res = await env.DB.prepare(
          `INSERT INTO halaqahs (organization_id, teacher_id, name, schedule_days, schedule_time, notes)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
          .bind(orgId, teacherId, name, scheduleDays, scheduleTime, notes)
          .run();

        const halaqahId = res.meta.last_row_id;
        await env.DB.prepare('INSERT INTO halaqah_point_rules (halaqah_id) VALUES (?)').bind(halaqahId).run();

        return jsonResponse({ ok: true, halaqah_id: halaqahId }, 201);
      }

      if (segments[1] === 'halaqahs' && segments[2]) {
        const halaqahId = parseIntOrNull(segments[2], 1);
        if (!halaqahId) return errorResponse('معرف الحلقة غير صالح');

        const existing = await env.DB.prepare('SELECT * FROM halaqahs WHERE id = ? AND organization_id = ?')
          .bind(halaqahId, orgId)
          .first();
        if (!existing) return errorResponse('الحلقة غير موجودة', 404, 'NOT_FOUND');

        if (method === 'PUT') {
          const body = await readJsonBody(request);
          const name = body.name !== undefined ? cleanText(body.name, 100) : existing.name;
          if (!name || name.length < 2) return errorResponse('اسم الحلقة غير صالح');
          const scheduleDays = body.schedule_days !== undefined ? cleanText(body.schedule_days, 120) : existing.schedule_days;
          const scheduleTime = body.schedule_time !== undefined ? cleanText(body.schedule_time, 80) : existing.schedule_time;
          const notes = body.notes !== undefined ? cleanText(body.notes, 400) : existing.notes;
          const isActive = body.is_active !== undefined ? (body.is_active ? 1 : 0) : existing.is_active;

          let teacherId = existing.teacher_id;
          if (body.teacher_id !== undefined) {
            if (body.teacher_id === null || body.teacher_id === '') {
              teacherId = null;
            } else {
              const parsed = parseIntOrNull(body.teacher_id, 1);
              const validTeacher = parsed
                ? await env.DB.prepare(`SELECT id FROM users WHERE id = ? AND organization_id = ? AND role = 'teacher'`)
                    .bind(parsed, orgId)
                    .first()
                : null;
              if (!validTeacher) return errorResponse('المعلم المختار لا يتبع لهذه الجهة', 400, 'INVALID_TEACHER');
              teacherId = parsed;
            }
          }

          await env.DB.prepare(
            `UPDATE halaqahs
             SET name = ?, teacher_id = ?, schedule_days = ?, schedule_time = ?, notes = ?, is_active = ?, updated_at = datetime('now')
             WHERE id = ? AND organization_id = ?`
          )
            .bind(name, teacherId, scheduleDays, scheduleTime, notes, isActive, halaqahId, orgId)
            .run();

          return jsonResponse({ ok: true });
        }

        if (method === 'DELETE') {
          await env.DB.prepare('DELETE FROM halaqahs WHERE id = ? AND organization_id = ?')
            .bind(halaqahId, orgId)
            .run();
          return jsonResponse({ ok: true });
        }
      }

      return errorResponse('المسار غير موجود', 404, 'NOT_FOUND');
    }

    // =========================================================================
    // 3. TEACHER ROUTES (/api/teacher/*)
    // =========================================================================
    if (segments[0] === 'teacher') {
      if (user.role !== 'teacher' || !user.organization_id) {
        return errorResponse('صلاحية المعلم مطلوبة', 403, 'FORBIDDEN');
      }

      if (method === 'GET' && path === '/teacher/halaqahs') {
        const res = await env.DB.prepare(
          `SELECT h.*, o.name AS organization_name,
                  r.present_pts, r.late_pts, r.excused_pts, r.absent_pts,
                  r.hifz_excellent_pts, r.review_excellent_pts
           FROM halaqahs h
           JOIN organizations o ON o.id = h.organization_id
           LEFT JOIN halaqah_point_rules r ON r.halaqah_id = h.id
           WHERE h.teacher_id = ? AND h.organization_id = ? AND h.is_active = 1
           ORDER BY h.id ASC`
        )
          .bind(user.id, user.organization_id)
          .all();

        return jsonResponse({
          ok: true,
          halaqahs: res.results || []
        });
      }

      return errorResponse('المسار غير موجود', 404, 'NOT_FOUND');
    }

    return errorResponse('المسار غير موجود', 404, 'NOT_FOUND');
  } catch (err) {
    const status = err?.status && Number.isInteger(err.status) ? err.status : 500;
    const message = status >= 500 ? 'حدث خطأ غير متوقع في الخادم' : err.message;
    console.error('[API ERROR]', path, err);
    return errorResponse(message, status, status >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR');
  }
}
