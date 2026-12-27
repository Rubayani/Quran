-- Step 1: Multi-Tenant Quran Halaqah Platform Schema (Cloudflare D1)
-- Hierarchy: Platform Admin -> Organizations (Supervisor) -> Halaqahs -> Teachers
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS organizations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  organization_id INTEGER,
  role TEXT NOT NULL CHECK (role IN ('platform_admin', 'supervisor', 'teacher')),
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_users_org_role ON users(organization_id, role);

CREATE TABLE IF NOT EXISTS auth_sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  expires_at TEXT NOT NULL,
  user_agent TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_auth_sessions_user ON auth_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_expires ON auth_sessions(expires_at);

CREATE TABLE IF NOT EXISTS login_attempts (
  attempt_key TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL DEFAULT 0,
  first_attempt_at INTEGER NOT NULL,
  locked_until INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS halaqahs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  organization_id INTEGER NOT NULL,
  teacher_id INTEGER,
  name TEXT NOT NULL,
  schedule_days TEXT NOT NULL DEFAULT 'الأحد - الخميس',
  schedule_time TEXT NOT NULL DEFAULT 'بعد صلاة العصر',
  notes TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (teacher_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_halaqahs_org ON halaqahs(organization_id, is_active);
CREATE INDEX IF NOT EXISTS idx_halaqahs_teacher ON halaqahs(teacher_id);

CREATE TABLE IF NOT EXISTS halaqah_point_rules (
  halaqah_id INTEGER PRIMARY KEY,
  present_pts INTEGER NOT NULL DEFAULT 5,
  late_pts INTEGER NOT NULL DEFAULT 2,
  excused_pts INTEGER NOT NULL DEFAULT 0,
  absent_pts INTEGER NOT NULL DEFAULT -5,
  hifz_excellent_pts INTEGER NOT NULL DEFAULT 10,
  hifz_very_good_pts INTEGER NOT NULL DEFAULT 8,
  hifz_good_pts INTEGER NOT NULL DEFAULT 5,
  hifz_repeat_pts INTEGER NOT NULL DEFAULT 1,
  review_excellent_pts INTEGER NOT NULL DEFAULT 8,
  review_very_good_pts INTEGER NOT NULL DEFAULT 6,
  review_good_pts INTEGER NOT NULL DEFAULT 4,
  review_repeat_pts INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (halaqah_id) REFERENCES halaqahs(id) ON DELETE CASCADE
);
