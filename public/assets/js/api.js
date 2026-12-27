// Step 1 API Client (Auth + Platform Admin + Supervisor + Teacher)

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
    throw err;
  }
  return data;
}

export const api = {
  authStatus: () => request('GET', '/auth/status'),
  setup: (payload) => request('POST', '/auth/setup', payload),
  login: (payload) => request('POST', '/auth/login', payload),
  logout: () => request('POST', '/auth/logout'),
  changePassword: (payload) => request('PUT', '/account/password', payload),

  // Platform Admin
  adminOverview: () => request('GET', '/admin/overview'),
  adminCreateOrg: (payload) => request('POST', '/admin/organizations', payload),
  adminUpdateOrg: (id, payload) => request('PUT', `/admin/organizations/${id}`, payload),
  adminResetSupervisorPassword: (id, new_password) =>
    request('POST', `/admin/organizations/${id}/reset-supervisor-password`, { new_password }),
  adminDeleteOrg: (id) => request('DELETE', `/admin/organizations/${id}`),

  // Supervisor
  supervisorOverview: () => request('GET', '/supervisor/overview'),
  supervisorCreateTeacher: (payload) => request('POST', '/supervisor/teachers', payload),
  supervisorUpdateTeacher: (id, payload) => request('PUT', `/supervisor/teachers/${id}`, payload),
  supervisorDeleteTeacher: (id) => request('DELETE', `/supervisor/teachers/${id}`),
  supervisorCreateHalaqah: (payload) => request('POST', '/supervisor/halaqahs', payload),
  supervisorUpdateHalaqah: (id, payload) => request('PUT', `/supervisor/halaqahs/${id}`, payload),
  supervisorDeleteHalaqah: (id) => request('DELETE', `/supervisor/halaqahs/${id}`),

  // Teacher
  teacherHalaqahs: () => request('GET', '/teacher/halaqahs')
};
