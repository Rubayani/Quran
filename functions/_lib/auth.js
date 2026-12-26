// Authentication, session storage, and brute-force protection backed by Cloudflare D1

import { randomToken, sha256Hex } from './crypto.js';
import { parseCookies, SESSION_COOKIE_NAME } from './http.js';

const MAX_LOGIN_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes
const SESSION_TTL_DAYS = 30;

export async function getTeacherCount(db) {
  const row = await db.prepare('SELECT COUNT(*) AS cnt FROM teachers').first();
  return Number(row?.cnt || 0);
}

export async function checkBruteForce(db, ip, username) {
  const now = Date.now();
  const key = `${ip}::${String(username || '').trim().toLowerCase()}`;
  const row = await db
    .prepare('SELECT attempts, first_attempt_at, locked_until FROM login_attempts WHERE attempt_key = ?')
    .bind(key)
    .first();

  if (!row) return { blocked: false, key };
  if (row.locked_until && row.locked_until > now) {
    const minutesLeft = Math.max(1, Math.ceil((row.locked_until - now) / 60000));
    return {
      blocked: true,
      key,
      minutesLeft
    };
  }
  return { blocked: false, key };
}

export async function recordFailedLogin(db, key) {
  const now = Date.now();
  const row = await db
    .prepare('SELECT attempts, first_attempt_at FROM login_attempts WHERE attempt_key = ?')
    .bind(key)
    .first();

  let attempts = 1;
  let firstAttemptAt = now;
  if (row && now - Number(row.first_attempt_at) < WINDOW_MS) {
    attempts = Number(row.attempts) + 1;
    firstAttemptAt = Number(row.first_attempt_at);
  }
  const lockedUntil = attempts >= MAX_LOGIN_ATTEMPTS ? now + LOCKOUT_MS : 0;

  await db
    .prepare(
      `INSERT INTO login_attempts (attempt_key, attempts, first_attempt_at, locked_until)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(attempt_key) DO UPDATE SET
         attempts = excluded.attempts,
         first_attempt_at = excluded.first_attempt_at,
         locked_until = excluded.locked_until`
    )
    .bind(key, attempts, firstAttemptAt, lockedUntil)
    .run();
}

export async function clearFailedLogin(db, key) {
  await db.prepare('DELETE FROM login_attempts WHERE attempt_key = ?').bind(key).run();
}

export async function createSession(db, teacherId, userAgent = '') {
  const rawToken = randomToken(32);
  const tokenHash = await sha256Hex(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 86400 * 1000).toISOString();

  await db
    .prepare(
      `INSERT INTO auth_sessions (token_hash, teacher_id, expires_at, user_agent)
       VALUES (?, ?, ?, ?)`
    )
    .bind(tokenHash, teacherId, expiresAt, String(userAgent || '').slice(0, 200))
    .run();

  // Opportunistic cleanup of expired sessions
  await db.prepare(`DELETE FROM auth_sessions WHERE expires_at < ?`).bind(new Date().toISOString()).run();

  return rawToken;
}

export function extractSessionToken(request) {
  const auth = request.headers.get('authorization') || '';
  if (auth.toLowerCase().startsWith('bearer ')) {
    const token = auth.slice(7).trim();
    if (token) return token;
  }
  const cookies = parseCookies(request);
  return cookies[SESSION_COOKIE_NAME] || null;
}

export async function authenticateRequest(request, env) {
  const token = extractSessionToken(request);
  if (!token) return null;
  const tokenHash = await sha256Hex(token);
  const nowIso = new Date().toISOString();

  const row = await env.DB.prepare(
    `SELECT
       t.id, t.username, t.display_name, t.halaqah_name, t.mosque_name,
       t.schedule_days, t.schedule_time, t.whatsapp_template, t.role,
       s.token_hash, s.expires_at
     FROM auth_sessions s
     JOIN teachers t ON t.id = s.teacher_id
     WHERE s.token_hash = ? AND s.expires_at > ? AND t.is_active = 1`
  )
    .bind(tokenHash, nowIso)
    .first();

  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    display_name: row.display_name,
    halaqah_name: row.halaqah_name,
    mosque_name: row.mosque_name,
    schedule_days: row.schedule_days,
    schedule_time: row.schedule_time,
    whatsapp_template: row.whatsapp_template,
    role: row.role,
    token_hash: row.token_hash
  };
}

export async function destroySession(db, token) {
  if (!token) return;
  const tokenHash = await sha256Hex(token);
  await db.prepare('DELETE FROM auth_sessions WHERE token_hash = ?').bind(tokenHash).run();
}

export function sanitizeTeacher(teacher) {
  return {
    id: teacher.id,
    username: teacher.username,
    display_name: teacher.display_name,
    halaqah_name: teacher.halaqah_name,
    mosque_name: teacher.mosque_name,
    schedule_days: teacher.schedule_days,
    schedule_time: teacher.schedule_time,
    whatsapp_template: teacher.whatsapp_template,
    role: teacher.role
  };
}
