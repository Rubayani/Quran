-- Cloudflare D1 Schema for Quran Memorization Circle (Halaqah) Management System
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS teachers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  halaqah_name TEXT NOT NULL DEFAULT 'حلقة تحفيظ القرآن الكريم',
  mosque_name TEXT NOT NULL DEFAULT '',
  schedule_days TEXT NOT NULL DEFAULT 'الأحد - الاثنين - الثلاثاء - الأربعاء - الخميس',
  schedule_time TEXT NOT NULL DEFAULT 'بعد صلاة العصر',
  whatsapp_template TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('admin', 'teacher')),
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS auth_sessions (
  token_hash TEXT PRIMARY KEY,
  teacher_id INTEGER NOT NULL,
  expires_at TEXT NOT NULL,
  user_agent TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (teacher_id) REFERENCES teachers(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_auth_sessions_teacher ON auth_sessions(teacher_id);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_expires ON auth_sessions(expires_at);

CREATE TABLE IF NOT EXISTS login_attempts (
  attempt_key TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL DEFAULT 0,
  first_attempt_at INTEGER NOT NULL,
  locked_until INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS students (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  teacher_id INTEGER NOT NULL,
  full_name TEXT NOT NULL,
  age INTEGER,
  grade_level TEXT NOT NULL DEFAULT '',
  parent_name TEXT NOT NULL DEFAULT '',
  parent_phone TEXT NOT NULL DEFAULT '',
  track TEXT NOT NULL DEFAULT 'جزء عمّ',
  current_juz INTEGER NOT NULL DEFAULT 30 CHECK (current_juz >= 1 AND current_juz <= 30),
  current_surah INTEGER NOT NULL DEFAULT 78 CHECK (current_surah >= 1 AND current_surah <= 114),
  current_ayah INTEGER NOT NULL DEFAULT 1 CHECK (current_ayah >= 1),
  completed_juz TEXT NOT NULL DEFAULT '[]',
  daily_target TEXT NOT NULL DEFAULT '5 أسطر',
  notes TEXT NOT NULL DEFAULT '',
  share_token TEXT NOT NULL UNIQUE,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (teacher_id) REFERENCES teachers(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_students_teacher_active ON students(teacher_id, is_active);
CREATE INDEX IF NOT EXISTS idx_students_share_token ON students(share_token);

CREATE TABLE IF NOT EXISTS circle_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  teacher_id INTEGER NOT NULL,
  session_date TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (teacher_id, session_date),
  FOREIGN KEY (teacher_id) REFERENCES teachers(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_circle_sessions_teacher_date ON circle_sessions(teacher_id, session_date DESC);

CREATE TABLE IF NOT EXISTS attendance (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL,
  student_id INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('present', 'late', 'excused', 'absent')),
  note TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (session_id, student_id),
  FOREIGN KEY (session_id) REFERENCES circle_sessions(id) ON DELETE CASCADE,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_attendance_session ON attendance(session_id);
CREATE INDEX IF NOT EXISTS idx_attendance_student ON attendance(student_id);

CREATE TABLE IF NOT EXISTS recitations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL,
  student_id INTEGER NOT NULL,
  teacher_id INTEGER NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('new_hifz', 'near_review', 'far_review')),
  surah_number INTEGER NOT NULL CHECK (surah_number >= 1 AND surah_number <= 114),
  from_ayah INTEGER NOT NULL CHECK (from_ayah >= 1),
  to_ayah INTEGER NOT NULL CHECK (to_ayah >= from_ayah),
  ayah_count INTEGER NOT NULL CHECK (ayah_count >= 1),
  grade TEXT NOT NULL CHECK (grade IN ('excellent', 'very_good', 'good', 'needs_repeat')),
  mistakes_count INTEGER NOT NULL DEFAULT 0 CHECK (mistakes_count >= 0),
  points INTEGER NOT NULL DEFAULT 0 CHECK (points >= 0),
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (session_id) REFERENCES circle_sessions(id) ON DELETE CASCADE,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
  FOREIGN KEY (teacher_id) REFERENCES teachers(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_recitations_session ON recitations(session_id);
CREATE INDEX IF NOT EXISTS idx_recitations_student_date ON recitations(student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_recitations_teacher ON recitations(teacher_id, created_at DESC);

CREATE TABLE IF NOT EXISTS exams (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL,
  teacher_id INTEGER NOT NULL,
  exam_type TEXT NOT NULL CHECK (exam_type IN ('surah', 'juz', 'periodic', 'final')),
  title TEXT NOT NULL,
  from_surah INTEGER CHECK (from_surah IS NULL OR (from_surah >= 1 AND from_surah <= 114)),
  to_surah INTEGER CHECK (to_surah IS NULL OR (to_surah >= 1 AND to_surah <= 114)),
  score REAL NOT NULL CHECK (score >= 0 AND score <= 100),
  grade TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  exam_date TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
  FOREIGN KEY (teacher_id) REFERENCES teachers(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_exams_teacher_date ON exams(teacher_id, exam_date DESC);
CREATE INDEX IF NOT EXISTS idx_exams_student ON exams(student_id, exam_date DESC);

CREATE TABLE IF NOT EXISTS bonus_points (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL,
  teacher_id INTEGER NOT NULL,
  points INTEGER NOT NULL CHECK (points >= -50 AND points <= 100 AND points != 0),
  category TEXT NOT NULL DEFAULT 'تميز',
  reason TEXT NOT NULL DEFAULT '',
  awarded_date TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
  FOREIGN KEY (teacher_id) REFERENCES teachers(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_bonus_points_teacher_date ON bonus_points(teacher_id, awarded_date DESC);
CREATE INDEX IF NOT EXISTS idx_bonus_points_student ON bonus_points(student_id, awarded_date DESC);
