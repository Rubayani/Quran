// HTTP helpers, cookies, date utilities, and validation for Cloudflare Pages Functions

export const SESSION_COOKIE_NAME = 'qh_session';
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

export function jsonResponse(data, status = 200, extraHeaders = {}) {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders
  });
  return new Response(JSON.stringify(data), { status, headers });
}

export function errorResponse(message, status = 400, code = 'BAD_REQUEST') {
  return jsonResponse({ ok: false, error: message, code }, status);
}

export async function readJsonBody(request, maxBytes = 65536) {
  const contentLength = Number(request.headers.get('content-length') || 0);
  if (contentLength > maxBytes) {
    throw Object.assign(new Error('حجم البيانات المرسلة أكبر من المسموح'), { status: 413 });
  }
  const text = await request.text();
  if (text.length > maxBytes) {
    throw Object.assign(new Error('حجم البيانات المرسلة أكبر من المسموح'), { status: 413 });
  }
  if (!text.trim()) return {};
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Invalid JSON object');
    }
    return parsed;
  } catch {
    throw Object.assign(new Error('صيغة البيانات المرسلة غير صالحة'), { status: 400 });
  }
}

export function parseCookies(request) {
  const raw = request.headers.get('cookie') || '';
  const map = {};
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) map[key] = decodeURIComponent(val);
  }
  return map;
}

export function buildSessionCookie(token, requestUrl) {
  const isHttps = new URL(requestUrl).protocol === 'https:';
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${SESSION_MAX_AGE_SECONDS}`
  ];
  if (isHttps) attrs.push('Secure');
  return attrs.join('; ');
}

export function buildClearSessionCookie(requestUrl) {
  const isHttps = new URL(requestUrl).protocol === 'https:';
  const attrs = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0'
  ];
  if (isHttps) attrs.push('Secure');
  return attrs.join('; ');
}

export function getClientIp(request) {
  return (
    request.headers.get('cf-connecting-ip') ||
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'local'
  );
}

export function checkSameOrigin(request) {
  const method = request.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  const origin = request.headers.get('origin');
  if (!origin) return true;
  try {
    const reqUrl = new URL(request.url);
    const origUrl = new URL(origin);
    return reqUrl.origin === origUrl.origin;
  } catch {
    return false;
  }
}

// Default to Riyadh timezone (UTC+3) so late-night Arabic circle logging matches local calendar day
export function getLocalDateStr(date = new Date(), offsetMinutes = 180) {
  const shifted = new Date(date.getTime() + offsetMinutes * 60000);
  return shifted.toISOString().slice(0, 10);
}

export function isValidDateStr(str) {
  if (typeof str !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const [y, m, d] = str.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function shiftDateStr(dateStr, deltaDays) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function cleanText(value, maxLen = 200) {
  if (value === null || value === undefined) return '';
  return String(value).trim().slice(0, maxLen);
}

export function parseIntOrNull(value, min = null, max = null) {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  if (!Number.isInteger(num)) return null;
  if (min !== null && num < min) return null;
  if (max !== null && num > max) return null;
  return num;
}

export function computeExamGrade(score) {
  if (score >= 95) return 'ممتاز مرتفع';
  if (score >= 90) return 'ممتاز';
  if (score >= 80) return 'جيد جداً';
  if (score >= 70) return 'جيد';
  if (score >= 60) return 'مقبول';
  return 'يحتاج إعادة';
}

export function defaultPointsForRecitation(type, grade) {
  const base = type === 'new_hifz' ? 10 : type === 'near_review' ? 6 : 8;
  switch (grade) {
    case 'excellent': return base;
    case 'very_good': return Math.max(2, base - 2);
    case 'good': return Math.max(1, Math.round(base * 0.6));
    case 'needs_repeat': return 1;
    default: return 0;
  }
}
