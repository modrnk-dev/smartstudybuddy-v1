const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const {
  calculateStreakDays,
  extractRecordSummary,
  buildTeacherOverview
} = require('../lib/teacherAnalytics');

test('extractRecordSummary captures prompts across all 5 features', () => {
  const assistant = extractRecordSummary({
    feature: 'assistant',
    title: 'Photosynthesis',
    payload: {
      messages: [
        { role: 'user', content: 'Explain photosynthesis' },
        { role: 'assistant', content: 'Plants convert light energy...' },
        { role: 'user', content: 'What role does chlorophyll play?' },
        { role: 'assistant', content: 'Chlorophyll absorbs light...' }
      ]
    }
  });
  assert.equal(assistant.primarySearch, 'Explain photosynthesis');
  assert.deepEqual(assistant.searchTerms, ['Explain photosynthesis', 'What role does chlorophyll play?']);
  assert.equal(assistant.queryCount, 2);

  const math = extractRecordSummary({
    feature: 'math',
    title: '2x + 5 = 15',
    payload: { problem: '2x + 5 = 15', solution: 'x = 5' }
  });
  assert.equal(math.primarySearch, '2x + 5 = 15');

  const language = extractRecordSummary({
    feature: 'language',
    title: 'علم',
    payload: { text: 'علم', mode: 'vocabulary', sourceLang: 'Urdu', targetLang: 'Sindhi' }
  });
  assert.equal(language.primarySearch, 'علم');
  assert.match(language.preview, /Urdu → Sindhi/);

  const quiz = extractRecordSummary({
    feature: 'quiz',
    title: 'Physics · 3/5',
    payload: { subject: 'Physics', difficulty: 'Hard', completed: true, score: 3, total: 5 }
  });
  assert.equal(quiz.subject, 'Physics');
  assert.equal(quiz.score, 3);
  assert.equal(quiz.total, 5);

  const evaluator = extractRecordSummary({
    feature: 'evaluator',
    title: 'Define osmosis',
    payload: { question: 'Define osmosis', answer: 'Movement of water...', feedback: 'Score: 8/10' }
  });
  assert.equal(evaluator.primarySearch, 'Define osmosis');
});

test('buildTeacherOverview aggregates student searches, analytics, and excludes teacher records', () => {
  const now = Date.UTC(2026, 11, 2, 12, 0, 0);
  const database = {
    users: [
      { id: 's1', name: 'Ayesha', email: 'ayesha@example.com', role: 'student', createdAt: now - 86400000 },
      { id: 's2', name: 'Bilal', email: 'bilal@example.com', role: 'student', createdAt: now - 86400000 },
      { id: 't1', name: 'Prof. Khan', email: 'khan@example.com', role: 'teacher', createdAt: now - 86400000 }
    ],
    records: [
      {
        id: 'r1', userId: 's1', feature: 'math', title: 'Quadratic equation',
        payload: { problem: 'Solve x^2 - 5x + 6 = 0', solution: 'x = 2, 3' },
        createdAt: now - 3600000, updatedAt: now - 3600000
      },
      {
        id: 'r2', userId: 's1', feature: 'quiz', title: 'Physics · 2/5',
        payload: { subject: 'Physics', difficulty: 'Medium', completed: true, score: 2, total: 5, questions: [] },
        createdAt: now - 1800000, updatedAt: now - 1800000
      },
      {
        id: 'r3', userId: 's2', feature: 'assistant', title: 'Quadratic equation',
        payload: {
          messages: [
            { role: 'user', content: 'Solve x^2 - 5x + 6 = 0' },
            { role: 'assistant', content: 'Factor into (x-2)(x-3)=0.' }
          ]
        },
        createdAt: now - 900000, updatedAt: now - 900000
      },
      {
        id: 'r-teacher', userId: 't1', feature: 'math', title: 'Teacher test',
        payload: { problem: '1+1', solution: '2' },
        createdAt: now - 500000, updatedAt: now - 500000
      }
    ]
  };

  const overview = buildTeacherOverview(database, now);
  assert.equal(overview.summary.totalStudents, 2);
  assert.equal(overview.summary.activeStudents7d, 2);
  assert.equal(overview.summary.totalRecords, 3);
  assert.equal(overview.summary.totalSearches, 3);
  assert.equal(overview.summary.totalQuizzesCompleted, 1);
  assert.equal(overview.summary.overallQuizAccuracy, 40);
  assert.equal(overview.summary.strugglingSubjectCount, 1);
  assert.equal(overview.strugglingSubjects[0].subject, 'Physics');
  assert.equal(overview.topTopics[0].query, 'Solve x^2 - 5x + 6 = 0');
  assert.equal(overview.topTopics[0].count, 2);
  assert.equal(overview.topTopics[0].studentCount, 2);
  assert.equal(calculateStreakDays([now, now - 86400000], now), 2);
});

test('Teacher Portal API enforces access control and exposes student searches', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ssb-teacher-test-'));
  const tmpDataFile = path.join(tmpDir, 'studybuddy.json');

  const prevDataFile = process.env.DATA_FILE;
  const prevTeacherCode = process.env.TEACHER_ACCESS_CODE;
  const prevDbHost = process.env.DB_HOST;
  delete process.env.DB_HOST;
  process.env.DATA_FILE = tmpDataFile;
  process.env.TEACHER_ACCESS_CODE = 'TEST-STAFF-CODE';

  delete require.cache[require.resolve('../server')];
  const { app } = require('../server');
  const server = app.listen(0);
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. /teacher page renders HTML
    const pageRes = await fetch(`${baseUrl}/teacher`);
    assert.equal(pageRes.status, 200);
    const pageHtml = await pageRes.text();
    assert.match(pageHtml, /id="view-teacher"/);

    // 2. Teacher registration fails with wrong access code
    const badTeacherRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Bad Teacher',
        email: 'bad@example.com',
        password: 'password123',
        role: 'teacher',
        teacherCode: 'WRONG-CODE'
      })
    });
    assert.equal(badTeacherRes.status, 403);

    // 3. Register a student and create a search record
    const studentReg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Sara Student',
        email: 'sara@example.com',
        password: 'password123',
        role: 'student'
      })
    });
    assert.equal(studentReg.status, 201);
    const studentCookie = studentReg.headers.get('set-cookie').split(';')[0];

    const saveRes = await fetch(`${baseUrl}/api/portal/records`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
      body: JSON.stringify({
        feature: 'assistant',
        title: "Newton's second law",
        payload: {
          messages: [
            { role: 'user', content: "Explain Newton's second law" },
            { role: 'assistant', content: 'F = ma relates force, mass, and acceleration.' }
          ]
        }
      })
    });
    assert.equal(saveRes.status, 200);
    const savedData = await saveRes.json();
    const savedRecordId = savedData.record.id;

    // 4. Student is blocked from Teacher Portal endpoints
    const forbiddenOverview = await fetch(`${baseUrl}/api/teacher/overview`, {
      headers: { Cookie: studentCookie }
    });
    assert.equal(forbiddenOverview.status, 403);

    const forbiddenDetail = await fetch(`${baseUrl}/api/teacher/records/${savedRecordId}`, {
      headers: { Cookie: studentCookie }
    });
    assert.equal(forbiddenDetail.status, 403);

    // 5. Register a teacher with the valid access code
    const teacherReg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Mr. Tariq',
        email: 'tariq@example.com',
        password: 'password123',
        role: 'teacher',
        teacherCode: 'TEST-STAFF-CODE'
      })
    });
    assert.equal(teacherReg.status, 201);
    const teacherBody = await teacherReg.json();
    assert.equal(teacherBody.user.role, 'teacher');
    const teacherCookie = teacherReg.headers.get('set-cookie').split(';')[0];

    // 6. Teacher fetches overview and sees student's search
    const overviewRes = await fetch(`${baseUrl}/api/teacher/overview`, {
      headers: { Cookie: teacherCookie }
    });
    assert.equal(overviewRes.status, 200);
    const overview = await overviewRes.json();
    assert.equal(overview.summary.totalStudents, 1);
    assert.equal(overview.summary.totalSearches, 1);
    assert.equal(overview.activities[0].studentName, 'Sara Student');
    assert.equal(overview.activities[0].primarySearch, "Explain Newton's second law");

    // 7. Teacher inspects full session record
    const detailRes = await fetch(`${baseUrl}/api/teacher/records/${savedRecordId}`, {
      headers: { Cookie: teacherCookie }
    });
    assert.equal(detailRes.status, 200);
    const detail = await detailRes.json();
    assert.equal(detail.student.email, 'sara@example.com');
    assert.equal(detail.record.payload.messages.length, 2);

    // 8. Teacher issues a password reset code for student and student resets password
    const studentId = overview.students[0].id;
    const codeRes = await fetch(`${baseUrl}/api/teacher/students/${studentId}/reset-code`, {
      method: 'POST',
      headers: { Cookie: teacherCookie }
    });
    assert.equal(codeRes.status, 200);
    const codeData = await codeRes.json();
    assert.match(codeData.code, /^[A-F0-9]{4}-[A-F0-9]{4}$/);

    const resetStudentRes = await fetch(`${baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'sara@example.com',
        code: codeData.code,
        newPassword: 'newpassword123'
      })
    });
    assert.equal(resetStudentRes.status, 200);

    const loginNewStudent = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'sara@example.com', password: 'newpassword123' })
    });
    assert.equal(loginNewStudent.status, 200);

    // 9. Teacher resets password using TEACHER_ACCESS_CODE
    const resetTeacherRes = await fetch(`${baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'tariq@example.com',
        code: 'TEST-STAFF-CODE',
        newPassword: 'teachernewpass123'
      })
    });
    assert.equal(resetTeacherRes.status, 200);
  } finally {
    server.close();
    if (prevDataFile === undefined) delete process.env.DATA_FILE;
    else process.env.DATA_FILE = prevDataFile;
    if (prevTeacherCode === undefined) delete process.env.TEACHER_ACCESS_CODE;
    else process.env.TEACHER_ACCESS_CODE = prevTeacherCode;
    if (prevDbHost !== undefined) process.env.DB_HOST = prevDbHost;
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
