// Frontend API client for Cloudflare Pages Functions (/api/*)

let onUnauthorized = null;

export function setUnauthorizedHandler(fn) {
  onUnauthorized = fn;
}

async function request(method, path, body = null) {
  const opts = {
    method,
    credentials: 'same-origin',
    headers: { Accept: 'application/json' }
  };
  if (body !== null) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }

  const res = await fetch(`/api${path}`, opts);
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = { ok: false, error: 'تعذّر قراءة استجابة الخادم' };
  }

  if (res.status === 401 && onUnauthorized && !path.startsWith('/auth/')) {
    onUnauthorized();
  }

  if (!res.ok || !data?.ok) {
    const err = new Error(data?.error || `خطأ في الطلب (${res.status})`);
    err.status = res.status;
    err.code = data?.code;
    throw err;
  }
  return data;
}

export const api = {
  health: () => request('GET', '/health'),
  authStatus: () => request('GET', '/auth/status'),
  setup: (payload) => request('POST', '/auth/setup', payload),
  login: (payload) => request('POST', '/auth/login', payload),
  logout: () => request('POST', '/auth/logout'),

  updateSettings: (payload) => request('PUT', '/settings', payload),
  changePassword: (payload) => request('PUT', '/settings/password', payload),

  dashboard: (date) => request('GET', `/dashboard${date ? `?date=${encodeURIComponent(date)}` : ''}`),
  getSession: (date) => request('GET', `/session${date ? `?date=${encodeURIComponent(date)}` : ''}`),
  saveSessionNotes: (session_date, notes) => request('PUT', '/session/notes', { session_date, notes }),

  markAttendance: (payload) => request('POST', '/attendance', payload),
  bulkAttendance: (payload) => request('POST', '/attendance/bulk', payload),

  addRecitation: (payload) => request('POST', '/recitations', payload),
  deleteRecitation: (id) => request('DELETE', `/recitations/${id}`),

  listStudents: (includeArchived = false) =>
    request('GET', `/students?includeArchived=${includeArchived ? '1' : '0'}`),
  getStudent: (id) => request('GET', `/students/${id}`),
  createStudent: (payload) => request('POST', '/students', payload),
  updateStudent: (id, payload) => request('PUT', `/students/${id}`, payload),
  deleteStudent: (id) => request('DELETE', `/students/${id}`),
  regenerateShareToken: (id) => request('POST', `/students/${id}/regenerate-token`),

  listExams: (params = {}) => {
    const q = new URLSearchParams();
    if (params.student_id) q.set('student_id', params.student_id);
    if (params.exam_type) q.set('exam_type', params.exam_type);
    const qs = q.toString();
    return request('GET', `/exams${qs ? `?${qs}` : ''}`);
  },
  createExam: (payload) => request('POST', '/exams', payload),
  deleteExam: (id) => request('DELETE', `/exams/${id}`),

  leaderboard: (period = 'month') => request('GET', `/leaderboard?period=${encodeURIComponent(period)}`),
  addBonus: (payload) => request('POST', '/bonus', payload),
  deleteBonus: (id) => request('DELETE', `/bonus/${id}`),

  reports: (from, to) =>
    request('GET', `/reports?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),
  exportJson: () => request('GET', '/export/json'),

  publicStudent: (token) => request('GET', `/public/student/${encodeURIComponent(token)}`)
};
