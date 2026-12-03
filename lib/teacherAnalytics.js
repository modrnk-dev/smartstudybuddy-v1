/**
 * Teacher analytics and student search/activity aggregation helpers.
 */

const DEFAULT_SUBJECTS = [
  'Mathematics',
  'Science',
  'Computer Science',
  'Physics',
  'Chemistry',
  'Biology',
  'General Knowledge'
];

const FEATURE_LABELS = {
  assistant: 'AI Study Assistant',
  math: 'Math Solver',
  language: 'Urdu & Sindhi',
  quiz: 'MCQs & Quizzes',
  evaluator: 'Answer Evaluator'
};

/**
 * Compute consecutive daily study streak (UTC dates) from activity timestamps.
 */
function calculateStreakDays(timestamps, nowMs = Date.now()) {
  if (!Array.isArray(timestamps) || !timestamps.length) return 0;
  const days = [...new Set(
    timestamps
      .filter(ts => Number.isFinite(ts))
      .map(ts => new Date(ts).toISOString().slice(0, 10))
  )].sort().reverse();

  if (!days.length) return 0;

  const today = new Date(nowMs).toISOString().slice(0, 10);
  const yesterday = new Date(nowMs - 86400000).toISOString().slice(0, 10);
  if (days[0] !== today && days[0] !== yesterday) return 0;

  let streak = 1;
  const cursor = new Date(`${days[0]}T00:00:00Z`);
  for (let i = 1; i < days.length; i++) {
    cursor.setUTCDate(cursor.getUTCDate() - 1);
    if (days[i] !== cursor.toISOString().slice(0, 10)) break;
    streak++;
  }
  return streak;
}

/**
 * Determine if a saved record represents completed/meaningful learning activity.
 */
function isMeaningfulActivity(record) {
  if (!record || !record.payload) return false;
  if (record.feature !== 'assistant') return true;
  const messages = Array.isArray(record.payload.messages) ? record.payload.messages : [];
  return messages.some(msg => msg && msg.role === 'assistant');
}

/**
 * Extract searchable prompts, primary query, and metadata from any feature record.
 */
function extractRecordSummary(record) {
  const payload = (record && typeof record.payload === 'object' && record.payload) || {};
  const feature = record?.feature || 'assistant';

  if (feature === 'assistant') {
    const messages = Array.isArray(payload.messages) ? payload.messages : [];
    const userPrompts = messages
      .filter(msg => msg && msg.role === 'user' && typeof msg.content === 'string' && msg.content.trim())
      .map(msg => msg.content.trim());
    const primarySearch = userPrompts[0] || record.title || 'Study chat';
    const lastPrompt = userPrompts[userPrompts.length - 1] || primarySearch;
    const preview = userPrompts.length > 1
      ? `${userPrompts.length} questions asked (latest: ${lastPrompt})`
      : primarySearch;
    return {
      searchTerms: userPrompts.length ? userPrompts : [primarySearch],
      primarySearch,
      preview,
      queryCount: userPrompts.length || 1
    };
  }

  if (feature === 'math') {
    const problem = typeof payload.problem === 'string' && payload.problem.trim()
      ? payload.problem.trim()
      : (record.title || 'Math problem');
    return {
      searchTerms: [problem],
      primarySearch: problem,
      preview: problem,
      queryCount: 1
    };
  }

  if (feature === 'language') {
    const text = typeof payload.text === 'string' && payload.text.trim()
      ? payload.text.trim()
      : (record.title || 'Language practice');
    const mode = payload.mode || 'translate';
    const directionLabel = payload.sourceLang && payload.targetLang
      ? `${payload.sourceLang} → ${payload.targetLang}`
      : '';
    return {
      searchTerms: [text],
      primarySearch: text,
      preview: [mode, directionLabel].filter(Boolean).join(' · ') || text,
      mode,
      directionLabel,
      queryCount: 1
    };
  }

  if (feature === 'quiz') {
    const subject = typeof payload.subject === 'string' && payload.subject.trim()
      ? payload.subject.trim()
      : 'Quiz';
    const difficulty = payload.difficulty || 'Medium';
    const completed = Boolean(payload.completed);
    const total = Number(payload.total) || (Array.isArray(payload.questions) ? payload.questions.length : 0);
    const score = Number(payload.score) || 0;
    const preview = completed
      ? `${difficulty} · Scored ${score}/${total}`
      : `${difficulty} · In progress (${total} questions)`;
    return {
      searchTerms: [subject],
      primarySearch: subject,
      preview,
      subject,
      difficulty,
      completed,
      score,
      total,
      queryCount: 1
    };
  }

  if (feature === 'evaluator') {
    const question = typeof payload.question === 'string' && payload.question.trim()
      ? payload.question.trim()
      : (record.title || 'Answer evaluation');
    const answer = typeof payload.answer === 'string' ? payload.answer.trim() : '';
    return {
      searchTerms: [question],
      primarySearch: question,
      preview: answer ? `Answer: ${answer}` : question,
      queryCount: 1
    };
  }

  const fallback = record?.title || 'Study activity';
  return {
    searchTerms: [fallback],
    primarySearch: fallback,
    preview: fallback,
    queryCount: 1
  };
}

/**
 * Normalize a search term for frequency grouping without losing readability.
 */
function normalizeTopicKey(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .slice(0, 90);
}

/**
 * Build class analytics, student roster summaries, top searched topics, and activity feed.
 */
function buildTeacherOverview(database, nowMs = Date.now()) {
  const users = Array.isArray(database?.users) ? database.users : [];
  const allRecords = Array.isArray(database?.records) ? database.records : [];

  const students = users.filter(user => (user.role || 'student') === 'student');
  const studentById = new Map(students.map(student => [student.id, student]));

  const featureCounts = { assistant: 0, math: 0, language: 0, quiz: 0, evaluator: 0 };
  const subjectTotals = Object.fromEntries(
    DEFAULT_SUBJECTS.map(name => [name, { quizzesCompleted: 0, attempted: 0, correct: 0 }])
  );
  const topicBuckets = new Map();
  const perStudentData = new Map(
    students.map(student => [student.id, {
      id: student.id,
      name: student.name,
      email: student.email,
      createdAt: student.createdAt,
      timestamps: [],
      lastActiveAt: null,
      totalRecords: 0,
      totalSearches: 0,
      featureCounts: { assistant: 0, math: 0, language: 0, quiz: 0, evaluator: 0 },
      quizzesCompleted: 0,
      quizAttempted: 0,
      quizCorrect: 0,
      subjects: {}
    }])
  );

  const activities = [];
  let totalSearches = 0;
  let totalQuizzesCompleted = 0;
  let totalQuizAttempted = 0;
  let totalQuizCorrect = 0;

  const sortedRecords = allRecords
    .filter(record => studentById.has(record.userId) && isMeaningfulActivity(record))
    .slice()
    .sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));

  for (const record of sortedRecords) {
    const student = studentById.get(record.userId);
    const stats = perStudentData.get(record.userId);
    const summary = extractRecordSummary(record);
    const updatedAt = record.updatedAt || record.createdAt || 0;
    const createdAt = record.createdAt || updatedAt;

    stats.totalRecords += 1;
    stats.totalSearches += summary.queryCount;
    totalSearches += summary.queryCount;

    if (Object.hasOwn(featureCounts, record.feature)) {
      featureCounts[record.feature] += 1;
      stats.featureCounts[record.feature] += 1;
    }

    stats.timestamps.push(createdAt);
    if (!stats.lastActiveAt || updatedAt > stats.lastActiveAt) {
      stats.lastActiveAt = updatedAt;
    }

    if (record.feature === 'quiz' && summary.completed) {
      totalQuizzesCompleted += 1;
      totalQuizAttempted += summary.total;
      totalQuizCorrect += summary.score;

      stats.quizzesCompleted += 1;
      stats.quizAttempted += summary.total;
      stats.quizCorrect += summary.score;

      const subjectKey = summary.subject || 'Other';
      subjectTotals[subjectKey] ||= { quizzesCompleted: 0, attempted: 0, correct: 0 };
      subjectTotals[subjectKey].quizzesCompleted += 1;
      subjectTotals[subjectKey].attempted += summary.total;
      subjectTotals[subjectKey].correct += summary.score;

      stats.subjects[subjectKey] ||= { attempted: 0, correct: 0 };
      stats.subjects[subjectKey].attempted += summary.total;
      stats.subjects[subjectKey].correct += summary.score;
    }

    for (const term of summary.searchTerms) {
      const key = normalizeTopicKey(term);
      if (!key) continue;
      let bucket = topicBuckets.get(key);
      if (!bucket) {
        bucket = {
          query: term.length > 90 ? `${term.slice(0, 87)}...` : term,
          count: 0,
          studentIds: new Set(),
          features: new Set(),
          lastSearchedAt: updatedAt
        };
        topicBuckets.set(key, bucket);
      }
      bucket.count += 1;
      bucket.studentIds.add(student.id);
      bucket.features.add(record.feature);
      if (updatedAt > bucket.lastSearchedAt) bucket.lastSearchedAt = updatedAt;
    }

    activities.push({
      recordId: record.id,
      studentId: student.id,
      studentName: student.name,
      studentEmail: student.email,
      feature: record.feature,
      featureLabel: FEATURE_LABELS[record.feature] || record.feature,
      title: record.title,
      primarySearch: summary.primarySearch,
      searchTerms: summary.searchTerms,
      queryCount: summary.queryCount,
      preview: summary.preview,
      subject: summary.subject || null,
      difficulty: summary.difficulty || null,
      completed: summary.completed ?? null,
      score: summary.score ?? null,
      total: summary.total ?? null,
      createdAt,
      updatedAt
    });
  }

  const subjectAnalytics = Object.entries(subjectTotals)
    .map(([subject, data]) => {
      const accuracy = data.attempted ? Math.round((data.correct / data.attempted) * 100) : null;
      return {
        subject,
        quizzesCompleted: data.quizzesCompleted,
        attempted: data.attempted,
        correct: data.correct,
        accuracy,
        needsAttention: accuracy !== null && accuracy < 70
      };
    })
    .sort((a, b) => {
      if (a.attempted > 0 && b.attempted === 0) return -1;
      if (a.attempted === 0 && b.attempted > 0) return 1;
      if (a.accuracy !== null && b.accuracy !== null && a.accuracy !== b.accuracy) {
        return a.accuracy - b.accuracy;
      }
      return b.attempted - a.attempted;
    });

  const strugglingSubjects = subjectAnalytics.filter(item => item.needsAttention);

  const topTopics = [...topicBuckets.values()]
    .map(bucket => ({
      query: bucket.query,
      count: bucket.count,
      studentCount: bucket.studentIds.size,
      features: [...bucket.features],
      lastSearchedAt: bucket.lastSearchedAt
    }))
    .sort((a, b) => b.count - a.count || b.studentCount - a.studentCount || b.lastSearchedAt - a.lastSearchedAt)
    .slice(0, 12);

  const sevenDaysAgo = nowMs - 7 * 24 * 60 * 60 * 1000;
  const studentRoster = [...perStudentData.values()]
    .map(student => {
      const quizAccuracy = student.quizAttempted
        ? Math.round((student.quizCorrect / student.quizAttempted) * 100)
        : null;
      const subjectEntries = Object.entries(student.subjects)
        .filter(([, s]) => s.attempted > 0)
        .map(([subject, s]) => ({ subject, accuracy: Math.round((s.correct / s.attempted) * 100) }))
        .sort((a, b) => a.accuracy - b.accuracy);
      const weakestSubject = subjectEntries.length ? subjectEntries[0] : null;

      return {
        id: student.id,
        name: student.name,
        email: student.email,
        createdAt: student.createdAt,
        lastActiveAt: student.lastActiveAt,
        streakDays: calculateStreakDays(student.timestamps, nowMs),
        totalRecords: student.totalRecords,
        totalSearches: student.totalSearches,
        featureCounts: student.featureCounts,
        quizzesCompleted: student.quizzesCompleted,
        quizAccuracy,
        weakestSubject
      };
    })
    .sort((a, b) => (b.lastActiveAt || 0) - (a.lastActiveAt || 0) || a.name.localeCompare(b.name));

  const activeStudents7d = studentRoster.filter(
    student => student.lastActiveAt && student.lastActiveAt >= sevenDaysAgo
  ).length;

  const overallQuizAccuracy = totalQuizAttempted
    ? Math.round((totalQuizCorrect / totalQuizAttempted) * 100)
    : 0;

  return {
    summary: {
      totalStudents: studentRoster.length,
      activeStudents7d,
      totalRecords: activities.length,
      totalSearches,
      totalQuizzesCompleted,
      overallQuizAccuracy,
      strugglingSubjectCount: strugglingSubjects.length,
      featureCounts
    },
    subjectAnalytics,
    strugglingSubjects,
    topTopics,
    students: studentRoster,
    activities: activities.slice(0, 250)
  };
}

module.exports = {
  FEATURE_LABELS,
  calculateStreakDays,
  isMeaningfulActivity,
  extractRecordSummary,
  buildTeacherOverview
};
