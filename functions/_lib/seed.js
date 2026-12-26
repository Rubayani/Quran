// Optional starter sample dataset for teachers who opt in during first-time setup

import { generateShareToken } from './crypto.js';
import { getLocalDateStr, shiftDateStr } from './http.js';

export async function seedSampleData(db, teacherId) {
  const today = getLocalDateStr();
  const yesterday = shiftDateStr(today, -1);
  const twoDaysAgo = shiftDateStr(today, -2);

  const sampleStudents = [
    {
      full_name: 'عبدالله بن فهد العتيبي',
      age: 11,
      grade_level: 'الخامس الابتدائي',
      parent_name: 'فهد العتيبي',
      parent_phone: '0500000001',
      track: 'جزء عمّ وتبارك',
      current_juz: 29,
      current_surah: 67,
      current_ayah: 18,
      completed_juz: JSON.stringify([30]),
      daily_target: 'نصف وجه يومياً',
      notes: 'متميز في أحكام التجويد ومواظب على التبكير'
    },
    {
      full_name: 'يوسف بن خالد الشمري',
      age: 13,
      grade_level: 'الأول المتوسط',
      parent_name: 'خالد الشمري',
      parent_phone: '0500000002',
      track: 'خمسة أجزاء',
      current_juz: 27,
      current_surah: 55,
      current_ayah: 35,
      completed_juz: JSON.stringify([28, 29, 30]),
      daily_target: 'وجه كامل يومياً',
      notes: 'حفظه متقن، يحتاج تثبيت المراجعة البعيدة'
    },
    {
      full_name: 'عمر بن سعد القحطاني',
      age: 9,
      grade_level: 'الرابع الابتدائي',
      parent_name: 'سعد القحطاني',
      parent_phone: '0500000003',
      track: 'جزء عمّ',
      current_juz: 30,
      current_surah: 78,
      current_ayah: 25,
      completed_juz: JSON.stringify([]),
      daily_target: '5 أسطر يومياً',
      notes: 'طالب مجتهد وهادئ في الحلقة'
    },
    {
      full_name: 'أنس بن محمد الحربي',
      age: 14,
      grade_level: 'الثاني المتوسط',
      parent_name: 'محمد الحربي',
      parent_phone: '0500000004',
      track: 'الختمة الكاملة',
      current_juz: 25,
      current_surah: 42,
      current_ayah: 20,
      completed_juz: JSON.stringify([26, 27, 28, 29, 30]),
      daily_target: 'وجهان يومياً',
      notes: 'مرشح لمسابقة الأمير سلمان للقرآن الكريم'
    }
  ];

  const studentIds = [];
  for (const s of sampleStudents) {
    const res = await db
      .prepare(
        `INSERT INTO students
          (teacher_id, full_name, age, grade_level, parent_name, parent_phone,
           track, current_juz, current_surah, current_ayah, completed_juz, daily_target, notes, share_token)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        teacherId,
        s.full_name,
        s.age,
        s.grade_level,
        s.parent_name,
        s.parent_phone,
        s.track,
        s.current_juz,
        s.current_surah,
        s.current_ayah,
        s.completed_juz,
        s.daily_target,
        s.notes,
        generateShareToken()
      )
      .run();
    studentIds.push(res.meta.last_row_id);
  }

  // Create 3 recent sessions
  const sessionDates = [twoDaysAgo, yesterday, today];
  const sessionIds = [];
  for (const dt of sessionDates) {
    const res = await db
      .prepare(`INSERT INTO circle_sessions (teacher_id, session_date, notes) VALUES (?, ?, ?)`)
      .bind(teacherId, dt, dt === today ? 'جلسة اليوم' : 'جلسة منتظمة')
      .run();
    sessionIds.push(res.meta.last_row_id);
  }

  // Attendance across sessions
  const attMatrix = [
    ['present', 'present', 'present', 'present'],
    ['present', 'late', 'excused', 'present'],
    ['present', 'present', 'present', 'absent']
  ];
  for (let si = 0; si < sessionIds.length; si++) {
    for (let st = 0; st < studentIds.length; st++) {
      await db
        .prepare(`INSERT INTO attendance (session_id, student_id, status) VALUES (?, ?, ?)`)
        .bind(sessionIds[si], studentIds[st], attMatrix[si][st])
        .run();
    }
  }

  // Sample recitations
  const recs = [
    [sessionIds[0], studentIds[0], 'new_hifz', 67, 1, 10, 'excellent', 0, 10, 'تلاوة متقنة'],
    [sessionIds[1], studentIds[0], 'new_hifz', 67, 11, 18, 'excellent', 1, 10, 'بارك الله فيه'],
    [sessionIds[2], studentIds[0], 'near_review', 67, 1, 18, 'very_good', 1, 6, 'ربط ممتاز'],
    [sessionIds[1], studentIds[1], 'new_hifz', 55, 1, 20, 'very_good', 2, 8, ''],
    [sessionIds[2], studentIds[1], 'new_hifz', 55, 21, 35, 'excellent', 0, 10, 'أداء رائع'],
    [sessionIds[0], studentIds[2], 'new_hifz', 78, 1, 15, 'good', 3, 6, 'يحتاج تكراراً أكثر'],
    [sessionIds[2], studentIds[2], 'new_hifz', 78, 16, 25, 'very_good', 1, 8, 'تحسن ملحوظ'],
    [sessionIds[1], studentIds[3], 'new_hifz', 42, 1, 20, 'excellent', 0, 10, 'متقن جداً'],
    [sessionIds[1], studentIds[3], 'far_review', 50, 1, 45, 'excellent', 0, 8, 'مراجعة سورة ق كاملة']
  ];

  for (const r of recs) {
    const ayahCount = r[5] - r[4] + 1;
    await db
      .prepare(
        `INSERT INTO recitations
          (session_id, student_id, teacher_id, type, surah_number, from_ayah, to_ayah, ayah_count, grade, mistakes_count, points, note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(r[0], r[1], teacherId, r[2], r[3], r[4], r[5], ayahCount, r[6], r[7], r[8], r[9])
      .run();
  }

  // Sample exams
  await db
    .prepare(
      `INSERT INTO exams (student_id, teacher_id, exam_type, title, from_surah, to_surah, score, grade, notes, exam_date)
       VALUES (?, ?, 'juz', 'اختبار جزء عمّ كاملاً', 78, 114, 96, 'ممتاز مرتفع', 'أداء متميز في التجويد والحفظ', ?)`
    )
    .bind(studentIds[0], teacherId, twoDaysAgo)
    .run();

  await db
    .prepare(
      `INSERT INTO exams (student_id, teacher_id, exam_type, title, from_surah, to_surah, score, grade, notes, exam_date)
       VALUES (?, ?, 'periodic', 'اختبار 5 أجزاء (الأحقاف - الناس)', 46, 114, 94, 'ممتاز', 'ثبات رائع في المراجعة', ?)`
    )
    .bind(studentIds[3], teacherId, yesterday)
    .run();

  // Sample bonus points
  await db
    .prepare(
      `INSERT INTO bonus_points (student_id, teacher_id, points, category, reason, awarded_date)
       VALUES (?, ?, 10, 'التبكير والمواظبة', 'أول الحاضرين للحلقة طوال الأسبوع', ?)`
    )
    .bind(studentIds[0], teacherId, today)
    .run();

  await db
    .prepare(
      `INSERT INTO bonus_points (student_id, teacher_id, points, category, reason, awarded_date)
       VALUES (?, ?, 15, 'إتقان التجويد', 'تلاوة مميزة بدون أخطاء في سورة الرحمن', ?)`
    )
    .bind(studentIds[1], teacherId, today)
    .run();
}
