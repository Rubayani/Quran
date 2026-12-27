// Step 1 Authentication, 3-Role Session Storage, and Brute-Force Protection (Cloudflare D1)

import { randomToken, sha256Hex } from './crypto.js';
import { parseCookies, SESSION_COOKIE_NAME } from './http.js';

const MAX_LOGIN_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000;
const LOCKOUT_MS = 15 * 60 * 1000;
const SESSION_TTL_DAYS = 30;

export async function hasPlatformAdmin(db) {
  const row = await db
    .prepare(`SELECT COUNT(*) AS cnt FROM users WHERE role = 'platform_admin'`)
    .first();
  return Number(row?.cnt || 0) > 0;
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
    return { blocked: true, key, minutesLeft };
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

export async function createSession(db, userId, userAgent = '') {
  const rawToken = randomToken(32);
  const tokenHash = await sha256Hex(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 86400 * 1000).toISOString();

  await db
    .prepare(
      `INSERT INTO auth_sessions (token_hash, user_id, expires_at, user_agent)
       VALUES (?, ?, ?, ?)`
    )
    .bind(tokenHash, userId, expiresAt, String(userAgent || '').slice(0, 200))
    .run();

  await db.prepare('DELETE FROM auth_sessions WHERE expires_at < ?').bind(new Date().toISOString()).run();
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
       u.id, u.organization_id, u.role, u.username, u.display_name, u.phone, u.is_active,
       o.name AS organization_name, o.is_active AS org_is_active,
       s.token_hash
     FROM auth_sessions s
     JOIN users u ON u.id = s.user_id
     LEFT JOIN organizations o ON o.id = u.organization_id
     WHERE s.token_hash = ? AND s.expires_at > ? AND u.is_active = 1`
  )
    .bind(tokenHash, nowIso)
    .first();

  if (!row) return null;
  if (row.role !== 'platform_admin' && row.org_is_active === 0) return null;

  return {
    id: row.id,
    organization_id: row.organization_id,
    organization_name: row.organization_name || '',
    role: row.role,
    username: row.username,
    display_name: row.display_name,
    phone: row.phone,
    token_hash: row.token_hash
  };
}

export async function destroySession(db, token) {
  if (!token) return;
  const tokenHash = await sha256Hex(token);
  await db.prepare('DELETE FROM auth_sessions WHERE token_hash = ?').bind(tokenHash).run();
}

export function sanitizeUser(u) {
  return {
    id: u.id,
    organization_id: u.organization_id ?? null,
    organization_name: u.organization_name || '',
    role: u.role,
    username: u.username,
    display_name: u.display_name,
    phone: u.phone || ''
  };
}
