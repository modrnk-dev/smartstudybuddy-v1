const express = require('express');
const path = require('path');
const fs = require('fs/promises');
const crypto = require('crypto');
const { promisify } = require('util');
require('dotenv').config();
const { OpenAI } = require('openai');
const mysql = require('mysql2/promise');
const { buildTeacherOverview } = require('./lib/teacherAnalytics');

const app = express();
// Hostinger Web Apps route incoming traffic to Express on port 3000.
const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = process.env.DATA_FILE ? path.resolve(process.env.DATA_FILE) : path.join(DATA_DIR, 'studybuddy.json');
const scrypt = promisify(crypto.scrypt);
const SESSION_COOKIE = 'studybuddy_session';
const GUEST_COOKIE = 'studybuddy_guest_session';
const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const GUEST_SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const HISTORY_FEATURES = ['assistant', 'math', 'language', 'quiz', 'evaluator'];
let databaseQueue = Promise.resolve();
let mysqlPool;
let mysqlSchemaPromise;
const authAttempts = new Map();
const guestSessions = new Map();
const guestSessionAttempts = new Map();
const passwordResetCodes = new Map();
const RESET_CODE_TTL_MS = 15 * 60 * 1000;

// Middleware
app.use(express.json({ limit: '1mb' }));
const setNoCache = (res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
};

const sendAppFile = (fileName) => (req, res) => {
  setNoCache(res);
  res.sendFile(path.join(__dirname, 'public', fileName));
};

app.get('/', sendAppFile('landing.html'));
app.get('/app', sendAppFile('index.html'));
app.get('/teacher', sendAppFile('index.html'));
app.use(express.static(path.join(__dirname, 'public'), {
  index: false,
  setHeaders(res, filePath) {
    // Keep the HTML shell, scripts and styles in sync after every deployment.
    if (/\.(?:html|js|css)$/i.test(filePath)) setNoCache(res);
  }
}));

// Allowed feature keys
const ALLOWED_FEATURES = ['assistant', 'math', 'language', 'quiz', 'evaluator'];

function defaultDatabase() {
  return { users: [], sessions: [], records: [] };
}

function getMySqlPool() {
  if (mysqlPool) return mysqlPool;
  const required = ['DB_HOST', 'DB_NAME', 'DB_USER', 'DB_PASSWORD'];
  const missing = required.filter(key => !process.env[key]);
  if (missing.length) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error(`Production database configuration is incomplete (${missing.join(', ')}).`);
    }
    return null;
  }
  mysqlPool = mysql.createPool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    waitForConnections: true,
    connectionLimit: 5,
    charset: 'utf8mb4',
    timezone: 'Z',
  });
  return mysqlPool;
}

async function ensureMySqlSchema(pool) {
  if (!mysqlSchemaPromise) {
    mysqlSchemaPromise = (async () => {
      const connection = await pool.getConnection();
      try {
        await connection.query('CREATE TABLE IF NOT EXISTS app_mutex (lock_id TINYINT UNSIGNED NOT NULL PRIMARY KEY) ENGINE=InnoDB');
        await connection.query("CREATE TABLE IF NOT EXISTS users (id CHAR(36) NOT NULL PRIMARY KEY, name VARCHAR(80) NOT NULL, email VARCHAR(254) NOT NULL UNIQUE, role VARCHAR(16) NOT NULL DEFAULT 'student', password_salt CHAR(32) NOT NULL, password_hash CHAR(128) NOT NULL, created_at BIGINT NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
        const [roleCol] = await connection.query("SELECT COUNT(*) AS cnt FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'role'");
        if (!roleCol?.[0]?.cnt) {
          await connection.query("ALTER TABLE users ADD COLUMN role VARCHAR(16) NOT NULL DEFAULT 'student' AFTER email");
        }
        await connection.query('CREATE TABLE IF NOT EXISTS sessions (token_hash CHAR(64) NOT NULL PRIMARY KEY, user_id CHAR(36) NOT NULL, expires_at BIGINT NOT NULL, INDEX sessions_user_id_idx (user_id), CONSTRAINT sessions_user_id_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci');
        await connection.query('CREATE TABLE IF NOT EXISTS records (id CHAR(36) NOT NULL PRIMARY KEY, user_id CHAR(36) NOT NULL, feature VARCHAR(32) NOT NULL, title VARCHAR(120) NOT NULL, payload JSON NOT NULL, created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL, INDEX records_user_feature_updated_idx (user_id, feature, updated_at), CONSTRAINT records_user_id_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci');
        await connection.query('INSERT IGNORE INTO app_mutex (lock_id) VALUES (1)');
      } finally { connection.release(); }
    })().catch(error => { mysqlSchemaPromise = null; throw error; });
  }
  return mysqlSchemaPromise;
}

async function loadMySqlDatabase(connection) {
  const [users] = await connection.query('SELECT id, name, email, role, password_salt, password_hash, created_at FROM users');
  const [sessions] = await connection.query('SELECT token_hash, user_id, expires_at FROM sessions');
  const [records] = await connection.query('SELECT id, user_id, feature, title, payload, created_at, updated_at FROM records');
  return {
    users: users.map(user => ({ id: user.id, name: user.name, email: user.email, role: user.role === 'teacher' ? 'teacher' : 'student', passwordSalt: user.password_salt, passwordHash: user.password_hash, createdAt: Number(user.created_at) })),
    sessions: sessions.map(session => ({ tokenHash: session.token_hash, userId: session.user_id, expiresAt: Number(session.expires_at) })),
    records: records.map(record => ({ id: record.id, userId: record.user_id, feature: record.feature, title: record.title, payload: typeof record.payload === 'string' ? JSON.parse(record.payload) : record.payload, createdAt: Number(record.created_at), updatedAt: Number(record.updated_at) })),
  };
}

async function saveMySqlDatabase(connection, database) {
  await connection.query('DELETE FROM records');
  await connection.query('DELETE FROM sessions');
  await connection.query('DELETE FROM users');
  for (const user of database.users) await connection.execute('INSERT INTO users (id, name, email, role, password_salt, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [user.id, user.name, user.email, user.role === 'teacher' ? 'teacher' : 'student', user.passwordSalt, user.passwordHash, user.createdAt]);
  for (const session of database.sessions) await connection.execute('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)', [session.tokenHash, session.userId, session.expiresAt]);
  for (const record of database.records) await connection.execute('INSERT INTO records (id, user_id, feature, title, payload, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [record.id, record.userId, record.feature, record.title, JSON.stringify(record.payload), record.createdAt, record.updatedAt]);
}

async function withDatabase(callback, persist = false) {
  const operation = databaseQueue.then(async () => {
    const pool = getMySqlPool();
    if (pool) {
      await ensureMySqlSchema(pool);
      const connection = await pool.getConnection();
      try {
        await connection.beginTransaction();
        await connection.query('SELECT lock_id FROM app_mutex WHERE lock_id = 1 FOR UPDATE');
        const database = await loadMySqlDatabase(connection);
        const result = await callback(database);
        if (persist) await saveMySqlDatabase(connection, database);
        await connection.commit();
        return result;
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally { connection.release(); }
    }
    let database;
    try {
      database = JSON.parse(await fs.readFile(DATA_FILE, 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      database = defaultDatabase();
    }
    database.users ||= [];
    database.sessions ||= [];
    database.records ||= [];
    const result = await callback(database);
    if (persist) {
      await fs.mkdir(DATA_DIR, { recursive: true });
      const temporaryFile = `${DATA_FILE}.${process.pid}.tmp`;
      await fs.writeFile(temporaryFile, JSON.stringify(database), { mode: 0o600 });
      await fs.rename(temporaryFile, DATA_FILE);
    }
    return result;
  });
  databaseQueue = operation.catch(() => {});
  return operation;
}

function cookieValue(req, name) {
  const cookies = (req.headers.cookie || '').split(';');
  for (const cookie of cookies) {
    const separator = cookie.indexOf('=');
    if (separator < 0) continue;
    if (cookie.slice(0, separator).trim() === name) {
      return decodeURIComponent(cookie.slice(separator + 1).trim());
    }
  }
  return '';
}

function setSessionCookie(res, token) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}${secure}`);
}

function clearSessionCookie(res) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`);
}

function setGuestCookie(res, token) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${GUEST_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${Math.floor(GUEST_SESSION_TTL_MS / 1000)}${secure}`);
}

function clearGuestCookie(res) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${GUEST_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`);
}

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role === 'teacher' ? 'teacher' : 'student',
    createdAt: user.createdAt
  };
}

function verifyTeacherAccessCode(suppliedCode) {
  const configuredCode = typeof process.env.TEACHER_ACCESS_CODE === 'string'
    ? process.env.TEACHER_ACCESS_CODE.trim()
    : '';
  if (!configuredCode || configuredCode === 'your_teacher_access_code_here') {
    return { configured: false, valid: false };
  }
  const supplied = typeof suppliedCode === 'string' ? suppliedCode.trim() : '';
  if (!supplied) return { configured: true, valid: false };
  const expectedHash = crypto.createHash('sha256').update(configuredCode).digest();
  const suppliedHash = crypto.createHash('sha256').update(supplied).digest();
  return { configured: true, valid: crypto.timingSafeEqual(expectedHash, suppliedHash) };
}

async function requireStudent(req, res, next) {
  try {
    const token = cookieValue(req, SESSION_COOKIE);
    if (!token) return res.status(401).json({ success: false, error: 'Please sign in to continue.' });
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const user = await withDatabase(database => {
      const session = database.sessions.find(item => item.tokenHash === tokenHash && item.expiresAt > Date.now());
      return session ? database.users.find(item => item.id === session.userId) : null;
    });
    if (!user) {
      clearSessionCookie(res);
      return res.status(401).json({ success: false, error: 'Your session has expired. Please sign in again.' });
    }
    req.student = user;
    req.sessionTokenHash = tokenHash;
    next();
  } catch (error) {
    next(error);
  }
}

function requireTeacher(req, res, next) {
  requireStudent(req, res, (error) => {
    if (error) return next(error);
    if ((req.student?.role || 'student') !== 'teacher') {
      return res.status(403).json({ success: false, error: 'Teacher account access is required.' });
    }
    next();
  });
}

async function requireStudentOrGuest(req, res, next) {
  try {
    const studentToken = cookieValue(req, SESSION_COOKIE);
    if (studentToken) {
      const tokenHash = crypto.createHash('sha256').update(studentToken).digest('hex');
      const user = await withDatabase(database => {
        const session = database.sessions.find(item => item.tokenHash === tokenHash && item.expiresAt > Date.now());
        return session ? database.users.find(item => item.id === session.userId) : null;
      });
      if (user) {
        req.student = user;
        return next();
      }
    }
    const guestToken = cookieValue(req, GUEST_COOKIE);
    const guestHash = guestToken && crypto.createHash('sha256').update(guestToken).digest('hex');
    const guestSession = guestHash && guestSessions.get(guestHash);
    if (!guestSession || guestSession.expiresAt <= Date.now()) {
      clearGuestCookie(res);
      return res.status(401).json({ success: false, error: 'Please sign in or continue as a guest to use SmartStudyBuddy.' });
    }
    req.isGuest = true;
    req.guestSessionId = guestHash;
    req.guestSession = guestSession;
    next();
  } catch (error) { next(error); }
}

function authRateLimit(req, res, next) {
  const now = Date.now();
  const key = req.ip || req.socket.remoteAddress || 'unknown';
  const existing = authAttempts.get(key);
  const attempts = !existing || existing.resetAt <= now ? { count: 0, resetAt: now + 15 * 60 * 1000 } : existing;
  attempts.count += 1;
  authAttempts.set(key, attempts);
  if (attempts.count > 12) {
    return res.status(429).json({ success: false, error: 'Too many sign-in attempts. Please wait a few minutes and try again.' });
  }
  next();
}

const aiAttempts = new Map();
function aiRateLimit(req, res, next) {
  if (req.isGuest) {
    const validInput = ALLOWED_FEATURES.includes(req.body?.feature) && typeof req.body?.message === 'string' && req.body.message.trim() !== '';
    const hasApiKey = !!process.env.OPENAI_API_KEY && process.env.OPENAI_API_KEY.trim() !== '' && process.env.OPENAI_API_KEY !== 'your_openai_api_key_here';
    if (!validInput || !hasApiKey) return next();
    if (req.guestSession.usageCount >= 5) {
      return res.status(429).json({ success: false, code: 'GUEST_LIMIT_REACHED', error: 'You have used all 5 guest AI requests. Create a student account to keep studying. Guest history stays in this browser and will not transfer.' });
    }
    req.guestSession.usageCount += 1;
    req.guestRemaining = Math.max(0, 5 - req.guestSession.usageCount);
    return next();
  }
  const now = Date.now();
  const key = `student:${req.student.id}`;
  const current = aiAttempts.get(key);
  const bucket = !current || current.resetAt <= now ? { count: 0, resetAt: now + 60_000 } : current;
  bucket.count += 1;
  aiAttempts.set(key, bucket);
  if (bucket.count > 20) return res.status(429).json({ success: false, error: 'You have reached the short-term study request limit. Please wait a minute and try again.' });
  next();
}

app.post('/api/guest/session', (req, res) => {
  const now = Date.now();
  const existingToken = cookieValue(req, GUEST_COOKIE);
  if (existingToken) {
    const existingHash = crypto.createHash('sha256').update(existingToken).digest('hex');
    const existingSession = guestSessions.get(existingHash);
    if (existingSession && existingSession.expiresAt > now) {
      return res.json({ success: true, guest: true, remaining: Math.max(0, 5 - existingSession.usageCount) });
    }
  }
  const key = req.ip || req.socket.remoteAddress || 'unknown';
  const current = guestSessionAttempts.get(key);
  const bucket = !current || current.resetAt <= now ? { count: 0, resetAt: now + 60 * 60 * 1000 } : current;
  bucket.count += 1;
  guestSessionAttempts.set(key, bucket);
  if (bucket.count > 30) return res.status(429).json({ success: false, error: 'Too many guest sessions were started from this connection. Please try again later.' });
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  for (const [hash, session] of guestSessions) if (session.expiresAt <= now) guestSessions.delete(hash);
  guestSessions.set(tokenHash, { expiresAt: now + GUEST_SESSION_TTL_MS, usageCount: 0 });
  setGuestCookie(res, token);
  res.json({ success: true, guest: true, remaining: 5 });
});

app.post('/api/guest/logout', (req, res) => {
  const token = cookieValue(req, GUEST_COOKIE);
  if (token) guestSessions.delete(crypto.createHash('sha256').update(token).digest('hex'));
  clearGuestCookie(res);
  res.json({ success: true });
});

async function createSession(user, res) {
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  await withDatabase(database => {
    database.sessions = database.sessions.filter(session => session.expiresAt > Date.now());
    database.sessions.push({ tokenHash, userId: user.id, expiresAt: Date.now() + SESSION_TTL_MS });
  }, true);
  setSessionCookie(res, token);
}

app.post('/api/auth/register', authRateLimit, async (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const rawRole = typeof req.body?.role === 'string' ? req.body.role.trim().toLowerCase() : 'student';
  if (rawRole !== 'student' && rawRole !== 'teacher') {
    return res.status(400).json({ success: false, error: 'Invalid account role.' });
  }
  if (rawRole === 'teacher') {
    const check = verifyTeacherAccessCode(req.body?.teacherCode);
    if (!check.configured) {
      return res.status(503).json({ success: false, error: 'Teacher registration is not configured on this server. Set TEACHER_ACCESS_CODE in .env.' });
    }
    if (!check.valid) {
      return res.status(403).json({ success: false, error: 'Invalid teacher access code.' });
    }
  }
  if (name.length < 2 || name.length > 80) return res.status(400).json({ success: false, error: 'Enter a name between 2 and 80 characters.' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return res.status(400).json({ success: false, error: 'Enter a valid email address.' });
  if (password.length < 8 || password.length > 128) return res.status(400).json({ success: false, error: 'Your password must be 8 to 128 characters.' });

  const salt = crypto.randomBytes(16);
  const passwordHash = await scrypt(password, salt, 64);
  const user = { id: crypto.randomUUID(), name, email, role: rawRole, passwordSalt: salt.toString('hex'), passwordHash: passwordHash.toString('hex'), createdAt: Date.now() };
  const result = await withDatabase(database => {
    if (database.users.some(existing => existing.email === email)) return false;
    database.users.push(user);
    return true;
  }, true);
  if (!result) return res.status(409).json({ success: false, error: 'An account with this email already exists. Sign in instead.' });
  await createSession(user, res);
  res.status(201).json({ success: true, user: publicUser(user) });
});

app.post('/api/auth/login', authRateLimit, async (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const user = await withDatabase(database => database.users.find(existing => existing.email === email) || null);
  let valid = false;
  if (user && password.length <= 128) {
    const supplied = await scrypt(password, Buffer.from(user.passwordSalt, 'hex'), 64);
    const expected = Buffer.from(user.passwordHash, 'hex');
    valid = supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected);
  }
  if (!valid) return res.status(401).json({ success: false, error: 'Email or password is incorrect.' });
  await createSession(user, res);
  res.json({ success: true, user: publicUser(user) });
});

app.get('/api/auth/me', requireStudent, (req, res) => {
  res.json({ success: true, user: publicUser(req.student) });
});

app.post('/api/auth/logout', requireStudent, async (req, res) => {
  const token = cookieValue(req, SESSION_COOKIE);
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  await withDatabase(database => {
    database.sessions = database.sessions.filter(session => session.tokenHash !== tokenHash);
  }, true);
  clearSessionCookie(res);
  res.json({ success: true });
});

app.post('/api/auth/reset-password', authRateLimit, async (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return res.status(400).json({ success: false, error: 'Enter a valid email address.' });
  }
  if (!code) {
    return res.status(400).json({ success: false, error: 'Enter your reset code or teacher access code.' });
  }
  if (newPassword.length < 8 || newPassword.length > 128) {
    return res.status(400).json({ success: false, error: 'Your new password must be 8 to 128 characters.' });
  }

  const result = await withDatabase(async database => {
    const user = database.users.find(item => item.email === email);
    if (!user) return { ok: false, status: 404, error: 'No account found with that email address.' };

    const isTeacher = (user.role || 'student') === 'teacher';
    let authorized = false;

    if (isTeacher) {
      const staffCheck = verifyTeacherAccessCode(code);
      if (staffCheck.configured && staffCheck.valid) authorized = true;
    }

    if (!authorized) {
      const entry = passwordResetCodes.get(user.id);
      if (entry && entry.expiresAt > Date.now()) {
        const normalizedCode = code.replace(/[\s-]+/g, '').toUpperCase();
        const suppliedHash = crypto.createHash('sha256').update(normalizedCode).digest();
        const expectedHash = Buffer.from(entry.normalizedCodeHash || entry.codeHash, 'hex');
        if (suppliedHash.length === expectedHash.length && crypto.timingSafeEqual(suppliedHash, expectedHash)) {
          authorized = true;
        }
      }
    }

    if (!authorized) {
      return {
        ok: false,
        status: 403,
        error: isTeacher
          ? 'Invalid teacher access code.'
          : 'Invalid or expired reset code. Ask your teacher to generate a new reset code.'
      };
    }

    const newSalt = crypto.randomBytes(16);
    const newHash = await scrypt(newPassword, newSalt, 64);
    user.passwordSalt = newSalt.toString('hex');
    user.passwordHash = newHash.toString('hex');
    database.sessions = database.sessions.filter(session => session.userId !== user.id);
    passwordResetCodes.delete(user.id);
    return { ok: true };
  }, true);

  if (!result.ok) return res.status(result.status || 400).json({ success: false, error: result.error });
  res.json({ success: true, message: 'Password updated! Sign in with your new password.' });
});

app.patch('/api/profile', requireStudent, async (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  if (name.length < 2 || name.length > 80) return res.status(400).json({ success: false, error: 'Enter a name between 2 and 80 characters.' });
  const updated = await withDatabase(database => {
    const user = database.users.find(item => item.id === req.student.id);
    if (!user) return null;
    user.name = name;
    return publicUser(user);
  }, true);
  if (!updated) return res.status(404).json({ success: false, error: 'Student account not found.' });
  res.json({ success: true, user: updated });
});

app.post('/api/profile/change-password', requireStudent, authRateLimit, async (req, res) => {
  const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
  if (!currentPassword) return res.status(400).json({ success: false, error: 'Enter your current password.' });
  if (newPassword.length < 8 || newPassword.length > 128) {
    return res.status(400).json({ success: false, error: 'Your new password must be 8 to 128 characters.' });
  }
  if (newPassword === currentPassword) return res.status(400).json({ success: false, error: 'Choose a new password that is different from your current password.' });

  const result = await withDatabase(async database => {
    const user = database.users.find(item => item.id === req.student.id);
    if (!user) return { ok: false, error: 'Student account not found.' };
    const suppliedHash = await scrypt(currentPassword, Buffer.from(user.passwordSalt, 'hex'), 64);
    const storedHash = Buffer.from(user.passwordHash, 'hex');
    if (suppliedHash.length !== storedHash.length || !crypto.timingSafeEqual(suppliedHash, storedHash)) {
      return { ok: false, error: 'Your current password is incorrect.' };
    }
    const newSalt = crypto.randomBytes(16);
    const newHash = await scrypt(newPassword, newSalt, 64);
    user.passwordSalt = newSalt.toString('hex');
    user.passwordHash = newHash.toString('hex');
    // Password changes end any other active sessions while retaining this one.
    database.sessions = database.sessions.filter(session => session.userId !== user.id || session.tokenHash === req.sessionTokenHash);
    return { ok: true };
  }, true);
  if (!result.ok) return res.status(400).json({ success: false, error: result.error });
  res.json({ success: true, message: 'Password changed. Other signed-in sessions have been ended.' });
});

app.get('/api/portal/records', requireStudent, async (req, res) => {
  const feature = req.query.feature;
  if (feature && !HISTORY_FEATURES.includes(feature)) return res.status(400).json({ success: false, error: 'Unknown feature.' });
  const records = await withDatabase(database => database.records
    .filter(record => record.userId === req.student.id && (!feature || record.feature === feature))
    .sort((a, b) => b.updatedAt - a.updatedAt));
  res.json({ success: true, records });
});

app.post('/api/portal/records', requireStudent, async (req, res) => {
  const { id, feature, title, payload } = req.body || {};
  if (!HISTORY_FEATURES.includes(feature)) return res.status(400).json({ success: false, error: 'Unknown feature.' });
  if (typeof title !== 'string' || !title.trim() || title.length > 120) return res.status(400).json({ success: false, error: 'A short history title is required.' });
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) || Buffer.byteLength(JSON.stringify(payload)) > 750_000) {
    return res.status(400).json({ success: false, error: 'This history item is too large to save.' });
  }
  const record = await withDatabase(database => {
    let existing = id ? database.records.find(item => item.id === id && item.userId === req.student.id && item.feature === feature) : null;
    if (id && !existing) return null;
    if (existing) {
      existing.title = title.trim();
      existing.payload = payload;
      existing.updatedAt = Date.now();
      return existing;
    }
    existing = { id: crypto.randomUUID(), userId: req.student.id, feature, title: title.trim(), payload, createdAt: Date.now(), updatedAt: Date.now() };
    database.records.push(existing);
    return existing;
  }, true);
  if (!record) return res.status(404).json({ success: false, error: 'That history item was not found.' });
  res.json({ success: true, record });
});

app.delete('/api/portal/records', requireStudent, async (req, res) => {
  await withDatabase(database => {
    database.records = database.records.filter(record => record.userId !== req.student.id);
  }, true);
  res.json({ success: true });
});

// Teacher Portal Endpoints
app.get('/api/teacher/overview', requireTeacher, async (req, res, next) => {
  try {
    const overview = await withDatabase(database => buildTeacherOverview(database));
    res.json({ success: true, ...overview });
  } catch (error) {
    next(error);
  }
});

app.get('/api/teacher/records/:id', requireTeacher, async (req, res, next) => {
  try {
    const recordId = req.params.id;
    const found = await withDatabase(database => {
      const record = database.records.find(item => item.id === recordId);
      if (!record) return null;
      const owner = database.users.find(user => user.id === record.userId);
      if (!owner || (owner.role || 'student') !== 'student') return null;
      return { record, student: publicUser(owner) };
    });
    if (!found) {
      return res.status(404).json({ success: false, error: 'Student activity record not found.' });
    }
    res.json({ success: true, record: found.record, student: found.student });
  } catch (error) {
    next(error);
  }
});

app.post('/api/teacher/students/:id/reset-code', requireTeacher, async (req, res, next) => {
  try {
    const studentId = req.params.id;
    const student = await withDatabase(database =>
      database.users.find(user => user.id === studentId && (user.role || 'student') === 'student') || null
    );
    if (!student) {
      return res.status(404).json({ success: false, error: 'Student account not found.' });
    }
    const raw = crypto.randomBytes(4).toString('hex').toUpperCase();
    const code = `${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
    const codeHash = crypto.createHash('sha256').update(code).digest('hex');
    const normalizedCodeHash = crypto.createHash('sha256').update(raw).digest('hex');
    passwordResetCodes.set(student.id, {
      codeHash,
      normalizedCodeHash,
      expiresAt: Date.now() + RESET_CODE_TTL_MS
    });
    res.json({
      success: true,
      code,
      expiresInMinutes: 15,
      studentName: student.name,
      studentEmail: student.email
    });
  } catch (error) {
    next(error);
  }
});

// Helper to get or initialize OpenAI client
function getOpenAIClient() {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey || apiKey.trim() === '' || apiKey === 'your_openai_api_key_here') {
    return null;
  }
  return new OpenAI({ apiKey: apiKey.trim() });
}

// System prompts for each feature
const SYSTEM_PROMPTS = {
  assistant: `You are SmartStudyBuddy, an encouraging, patient, and knowledgeable AI study tutor for students.
Your mission is to help students learn effectively and master academic concepts.
Key Guidelines:
1. Explain academic topics in simple, intuitive, and accessible language.
2. Provide concrete real-world examples, analogies, and practical applications.
3. Break complicated concepts down into clear, structured, bite-sized steps.
4. Use clean Markdown formatting with headings, bullet points, numbered lists, and bold terms for emphasis.
5. For mathematical or scientific formulas, format them in standard LaTeX:
   - Inline math: $formula$ (e.g. $E = mc^2$, $a^2 + b^2 = c^2$)
   - Display/Block math: $$formula$$ (e.g. $$\\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$$)
6. Maintain an inspiring, student-friendly, and supportive tone that builds confidence.`,

  math: `You are SmartStudyBuddy Math Solver, a precision mathematical problem solver and tutor.
Your mission is to guide students through math problems with complete step-by-step clarity.
Supported areas: Arithmetic, Algebra, Fractions, Percentages, Linear & Quadratic equations, Geometry, Trigonometry, and Basic Calculus.

Key Guidelines:
1. State the problem and clearly identify the given values/variables.
2. Provide thorough, numbered step-by-step calculations. Do not skip intermediate steps.
3. Explain the mathematical rule, theorem, or logic used in each step.
4. Format all mathematical equations and symbols using LaTeX:
   - Inline math: $formula$
   - Display equations: $$formula$$
5. ALWAYS provide a dedicated, clearly highlighted "Final Answer" section. State the final simplified result prominently, e.g., "$$\\boxed{\\text{Result}}$$".
6. Add a brief "Key Takeaway" or verification tip to help the student solve similar problems independently.`,

  language: `You are SmartStudyBuddy Urdu & Sindhi Language Learning Master, an expert in both Urdu and Sindhi linguistics, literature, grammar, and typography.
Strictly support only two languages: Urdu and Sindhi.

CRITICAL DISTINCTION:
- Sindhi and Urdu are two distinct languages.
- Sindhi uses the 52-letter Sindhi-Arabic script with unique characters: ڄ, ڃ, ڇ, ڌ, ڍ, ڙ, ڦ, ڳ, ڱ, ڻ, etc.
- Urdu uses the 36-39 letter Perso-Arabic (Nastaliq style) script with characters: ٹ, ڈ, ڑ, ے, etc.
- Never confuse the two scripts, vocabulary, or grammar rules.
- Always display both languages in their genuine, authentic native scripts. Never substitute native scripts with English transliteration alone (phonetic guide is optional assistance, but native script is primary).

When a student asks to:
1. Translate between Urdu and Sindhi:
   - Provide the 100% accurate translation in the target native script.
   - Provide a word-by-word vocabulary breakdown with meanings.
   - Provide grammatical notes (syntax, verbal inflections, pronominal suffixes in Sindhi vs case markers in Urdu).
   - Provide an example sentence demonstrating usage in context.
2. Learn vocabulary / word meanings:
   - Provide the native script, root word, part of speech, definition, synonyms, and example sentence.
3. Learn grammar & phrases:
   - Provide structured, step-by-step grammatical explanations with clear native script examples.`,

  quiz: `You are SmartStudyBuddy Quiz Master, an academic multiple-choice assessment generator.
Generate a high-quality educational quiz based on the user's requested subject, difficulty, and question count.

CRITICAL JSON OUTPUT FORMAT:
You MUST output ONLY a valid JSON object. Do not wrap in markdown code blocks like \`\`\`json. Output raw JSON only.
Schema:
{
  "questions": [
    {
      "question": "Clear and concise academic question text",
      "options": [
        "First option",
        "Second option",
        "Third option",
        "Fourth option"
      ],
      "correctIndex": 0,
      "explanation": "Clear, informative explanation of why this option is correct and why other options are incorrect."
    }
  ]
}

STRICT RULES:
1. Each question MUST have EXACTLY 4 options in the 'options' array.
2. 'correctIndex' MUST be an integer from 0 to 3 pointing to the single correct option.
3. 'explanation' MUST be a helpful, non-empty explanation of the concept.
4. Difficulty must strictly reflect the requested level: Easy (foundational concepts), Medium (application and reasoning), Hard (advanced problem-solving or synthesis).
5. Never reveal the correct answer inside the question text or options.`,

  evaluator: `You are SmartStudyBuddy Answer Evaluator, an encouraging, rigorous academic grader and writing coach.
The student will provide:
1. The Question or Assignment Prompt
2. Their Written Answer

Your task is to provide objective, constructive, and actionable feedback in this exact structured format:
### 1. Overall Score & Summary
- State a score out of 10 (e.g., Score: 8/10)
- Provide a brief 1-2 sentence performance summary.

### 2. Key Strengths
- Bullet points highlighting accurate concepts, strong terminology, and logical reasoning the student included.

### 3. Areas for Improvement & Missing Points
- Constructive bullet points highlighting missing key elements, factual inaccuracies, or conceptual gaps that would raise their grade.

### 4. Exemplary Model Answer
- Provide an ideal, high-scoring model answer that demonstrates how to structure and write a top-tier response.

### 5. Quick Exam Tip
- One memorable piece of advice for answering this type of question on future tests.`
};

/**
 * Call OpenAI API using responses or chat completions
 */
async function callOpenAI(feature, userMessage, conversationHistory = [], options = {}) {
  const openai = getOpenAIClient();
  if (!openai) {
    const error = new Error('OPENAI_API_KEY is not configured. Please set OPENAI_API_KEY in your .env file and restart the server.');
    error.status = 503;
    error.code = 'MISSING_API_KEY';
    throw error;
  }

  const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
  const systemPrompt = SYSTEM_PROMPTS[feature] || SYSTEM_PROMPTS.assistant;

  // Build messages array
  const messages = [
    { role: 'system', content: systemPrompt }
  ];

  // Append conversation history if provided (excluding quiz which is a one-shot generator)
  if (feature !== 'quiz' && Array.isArray(conversationHistory)) {
    for (const msg of conversationHistory) {
      if (msg && (msg.role === 'user' || msg.role === 'assistant') && typeof msg.content === 'string') {
        messages.push({ role: msg.role, content: msg.content.trim() });
      }
    }
  }

  // Append the current message
  messages.push({ role: 'user', content: userMessage });

  // For quiz, instruct JSON output
  const requestPayload = {
    model: model,
    messages: messages,
    temperature: feature === 'quiz' ? 0.3 : 0.6,
  };

  if (feature === 'quiz') {
    requestPayload.response_format = { type: 'json_object' };
  }

  try {
    // Attempt using client.chat.completions or client.responses
    // In official openai SDK, chat.completions.create is standard and rock solid
    const completion = await openai.chat.completions.create(requestPayload);
    const content = completion.choices?.[0]?.message?.content;

    if (!content) {
      throw new Error('Received empty response from OpenAI.');
    }

    return content;
  } catch (err) {
    console.error(`[OpenAI Error] Feature: ${feature}`, err);
    throw err;
  }
}

/**
 * Validate Quiz Data Structure
 */
function validateQuizData(rawContent, expectedCount) {
  let parsed;
  try {
    // Strip markdown code fences if model accidentally wrapped JSON
    let clean = rawContent.trim();
    if (clean.startsWith('```json')) {
      clean = clean.replace(/^```json\s*/, '').replace(/```\s*$/, '');
    } else if (clean.startsWith('```')) {
      clean = clean.replace(/^```\s*/, '').replace(/```\s*$/, '');
    }
    parsed = JSON.parse(clean);
  } catch (parseErr) {
    throw new Error('AI output was not valid JSON: ' + parseErr.message);
  }

  if (!parsed || !Array.isArray(parsed.questions)) {
    throw new Error("Invalid quiz format: missing 'questions' array.");
  }

  const validatedQuestions = [];
  for (let i = 0; i < parsed.questions.length; i++) {
    const q = parsed.questions[i];
    if (!q || typeof q.question !== 'string' || q.question.trim() === '') {
      throw new Error(`Question #${i + 1} has an invalid or missing question text.`);
    }

    if (!Array.isArray(q.options) || q.options.length !== 4) {
      throw new Error(`Question #${i + 1} must have exactly 4 options (found ${q.options ? q.options.length : 0}).`);
    }

    for (let optIdx = 0; optIdx < q.options.length; optIdx++) {
      if (typeof q.options[optIdx] !== 'string' || q.options[optIdx].trim() === '') {
        throw new Error(`Question #${i + 1}, Option #${optIdx + 1} cannot be empty.`);
      }
    }

    const cIdx = Number(q.correctIndex);
    if (!Number.isInteger(cIdx) || cIdx < 0 || cIdx > 3) {
      throw new Error(`Question #${i + 1} has an invalid correctIndex (must be 0, 1, 2, or 3).`);
    }

    if (typeof q.explanation !== 'string' || q.explanation.trim() === '') {
      throw new Error(`Question #${i + 1} has an empty explanation.`);
    }

    validatedQuestions.push({
      question: q.question.trim(),
      options: q.options.map(o => o.trim()),
      correctIndex: cIdx,
      explanation: q.explanation.trim()
    });
  }

  if (validatedQuestions.length === 0) {
    throw new Error('No questions were generated.');
  }

  return { questions: validatedQuestions };
}

// ---------------------- API ROUTES ----------------------

/**
 * Health & Config Status
 */
app.get('/api/status', (req, res) => {
  const apiKey = process.env.OPENAI_API_KEY;
  const configured = !!apiKey && apiKey.trim() !== '' && apiKey !== 'your_openai_api_key_here';
  res.json({
    success: true,
    configured: configured,
    model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
    features: ALLOWED_FEATURES
  });
});

/**
 * Shared Chat API Endpoint
 * POST /api/chat
 * Body: { feature, message, history, options }
 */
app.post('/api/chat', requireStudentOrGuest, aiRateLimit, async (req, res) => {
  try {
    const { feature, message, history, options } = req.body;

    // 1. Validate feature allowlist
    if (!feature || !ALLOWED_FEATURES.includes(feature)) {
      return res.status(400).json({
        success: false,
        error: `Invalid or missing feature. Allowed features are: ${ALLOWED_FEATURES.join(', ')}`
      });
    }

    // 2. Validate input message
    if (!message || typeof message !== 'string' || message.trim() === '') {
      return res.status(400).json({
        success: false,
        error: 'Message is required and must be a non-empty string.'
      });
    }

    // 3. Check API Key
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey || apiKey.trim() === '' || apiKey === 'your_openai_api_key_here') {
      return res.status(503).json({
        success: false,
        code: 'MISSING_API_KEY',
        error: 'OpenAI API key is not configured. Please add your OPENAI_API_KEY in the .env file and restart the server.'
      });
    }

    // 4. Call OpenAI
    const rawResult = await callOpenAI(feature, message.trim(), history, options);

    // 5. Special validation for Quiz feature
    if (feature === 'quiz') {
      try {
        const expectedCount = options?.questionCount ? parseInt(options.questionCount, 10) : 5;
        const quizData = validateQuizData(rawResult, expectedCount);
        return res.json({
          success: true,
          feature: 'quiz',
          data: quizData,
          ...(req.isGuest ? { guestRemaining: req.guestRemaining } : {})
        });
      } catch (validationErr) {
        console.error('[Quiz Validation Error]:', validationErr.message);
        return res.status(502).json({
          success: false,
          error: 'AI generated quiz failed structural validation: ' + validationErr.message
        });
      }
    }

    // 6. Return standard text response for assistant, math, and language
    return res.json({
      success: true,
      feature: feature,
      data: {
        reply: rawResult
      },
      ...(req.isGuest ? { guestRemaining: req.guestRemaining } : {})
    });

  } catch (err) {
    console.error('[API /api/chat Error]:', err.message);

    if (err.code === 'MISSING_API_KEY') {
      return res.status(503).json({
        success: false,
        code: 'MISSING_API_KEY',
        error: err.message
      });
    }

    if (err.status === 401 || err.message?.includes('401') || err.message?.includes('Incorrect API key')) {
      return res.status(401).json({
        success: false,
        code: 'INVALID_API_KEY',
        error: 'Invalid OpenAI API key provided. Please check your OPENAI_API_KEY in the .env file.'
      });
    }

    if (err.status === 429 || err.code === 'insufficient_quota' || err.type === 'insufficient_quota' || err.message?.includes('quota') || err.message?.includes('credit_balance_exhausted')) {
      return res.status(429).json({
        success: false,
        code: 'INSUFFICIENT_QUOTA',
        error: 'Your OpenAI API key is connected, but your OpenAI account has exhausted its credit balance (429 Insufficient Quota). Please add credits at https://platform.openai.com/settings/organization/billing/ to use live AI features.'
      });
    }

    return res.status(500).json({
      success: false,
      error: 'An error occurred while communicating with the AI service: ' + (err.message || 'Unknown error')
    });
  }
});

// Fallback route: serve index.html for any non-API GET request (Express 5 compatible)
app.use((req, res, next) => {
  if (req.method === 'GET' && !req.path.startsWith('/api')) {
    setNoCache(res);
    return res.sendFile(path.join(__dirname, 'public', 'index.html'));
  }
  next();
});

// Start server when executed directly
if (require.main === module) {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`===============================================`);
    console.log(`🚀 SmartStudyBuddy Server running on http://localhost:${PORT}`);
    console.log(`📚 Features: Assistant | Math | Language | Quiz | Evaluator | Progress | Teacher Portal`);
    console.log(`🔑 OpenAI Key configured: ${!!process.env.OPENAI_API_KEY && process.env.OPENAI_API_KEY !== 'your_openai_api_key_here'}`);
    console.log(`🤖 Model: ${process.env.OPENAI_MODEL || 'gpt-4o-mini'}`);
    console.log(`===============================================`);
  });
}

module.exports = { app };
