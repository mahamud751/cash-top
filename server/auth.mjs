import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const sessionLife = 30 * 86400000;
const minute = 60000;

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function createLimiter() {
  const buckets = new Map();
  setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of buckets)
      if (bucket.reset <= now) buckets.delete(key);
  }, minute).unref();
  // Counts an attempt up front, so parallel guesses cannot slip past the limit.
  // Returns a function that gives the attempt back.
  return function take(key, limit, window) {
    const now = Date.now();
    let bucket = buckets.get(key);
    if (!bucket || bucket.reset <= now) {
      bucket = { count: 0, reset: now + window };
      buckets.set(key, bucket);
    }
    if (bucket.count >= limit)
      throw new HttpError(429, 'Too many attempts. Please try again later.');
    bucket.count++;
    return () => {
      bucket.count--;
    };
  };
}

// Trust the proxy-appended address only when explicitly configured.
export function clientAddress(req) {
  const forwarded = String(req.headers['x-forwarded-for'] || '');
  if (process.env.CASH_TRUST_PROXY === '1' && forwarded)
    return forwarded.split(',').at(-1).trim();
  return req.socket.remoteAddress;
}

const text = value => (typeof value === 'string' ? value.trim() : '');
function check(valid, message) {
  if (!valid) throw new HttpError(400, message);
}
function profile(data, email) {
  const name = text(data.name).replace(/\s+/g, ' ');
  const phone = text(data.phone).replace(/[\s()-]/g, '');
  check(
    name.length >= 1 && name.length <= 80 && !/\p{Cc}/u.test(name),
    'Enter a name of 1 to 80 characters',
  );
  check(
    email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),
    'Enter a valid email',
  );
  check(
    /^\+?\d{7,15}$/.test(phone),
    'Enter a valid phone number of 7 to 15 digits',
  );
  return { name, phone };
}
function checkPassword(password) {
  check(
    typeof password === 'string' &&
      password.length >= 8 &&
      password.length <= 128,
    'Use a password of 8 to 128 characters',
  );
}
const digest = token => createHash('sha256').update(token).digest('hex');
const bearer = req =>
  /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization || '')?.[1];

export function createAuth(db, take) {
  db.exec(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '',
    salt TEXT NOT NULL, hash TEXT NOT NULL, time INTEGER NOT NULL
  ); CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
    expires INTEGER NOT NULL
  );`);
  // Accounts created before these fields keep signing in with their username.
  const columns = db
    .prepare('PRAGMA table_info(users)')
    .all()
    .map(column => column.name);
  if (!columns.includes('email'))
    db.exec('ALTER TABLE users RENAME COLUMN username TO email');
  for (const name of ['name', 'phone'])
    if (!columns.includes(name))
      db.exec(`ALTER TABLE users ADD COLUMN ${name} TEXT NOT NULL DEFAULT ''`);
  for (const name of ['blocked', 'deleted', 'admin'])
    if (!columns.includes(name))
      db.exec(
        `ALTER TABLE users ADD COLUMN ${name} INTEGER NOT NULL DEFAULT 0`,
      );
  const find = db.prepare('SELECT * FROM users WHERE email=?');

  function startSession(user) {
    db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now());
    const token = randomBytes(32).toString('hex');
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(
      digest(token),
      user.id,
      Date.now() + sessionLife,
    );
    return { token, email: user.email };
  }

  return {
    user(req) {
      const token = bearer(req);
      return (
        token &&
        db
          .prepare(
            `SELECT users.id, name FROM sessions
             JOIN users ON users.id=user_id WHERE token=? AND expires>? AND blocked=0`,
          )
          .get(digest(token), Date.now())
      );
    },
    account(id) {
      return id === 0
        ? { email: '', phone: '', admin: 0 }
        : db
            .prepare('SELECT email, phone, admin FROM users WHERE id=?')
            .get(id);
    },
    // A member edits their own name and phone; email stays the sign-in name.
    updateProfile(user, data) {
      check(user.id !== 0, 'The original demo wallet has no account');
      const { email } = db
        .prepare('SELECT email FROM users WHERE id=?')
        .get(user.id);
      const { name, phone } = profile(data, email);
      db.prepare('UPDATE users SET name=?, phone=? WHERE id=?').run(
        name,
        phone,
        user.id,
      );
      return { ...user, name };
    },
    // Changing the password signs out every other device.
    async changePassword(req, user, data) {
      check(user.id !== 0, 'The original demo wallet has no account');
      checkPassword(data.password);
      check(
        typeof data.current === 'string' && data.current.length <= 128,
        'Enter your current password',
      );
      const refund = take('password:' + user.id, 5, 15 * minute);
      const row = db
        .prepare('SELECT salt, hash FROM users WHERE id=?')
        .get(user.id);
      const actual = await derive(data.current, row.salt, 64);
      if (!timingSafeEqual(actual, Buffer.from(row.hash, 'hex')))
        throw new HttpError(400, 'Current password is incorrect');
      refund();
      const salt = randomBytes(16).toString('hex');
      const hash = (await derive(data.password, salt, 64)).toString('hex');
      db.exec('BEGIN IMMEDIATE');
      db.prepare('UPDATE users SET salt=?, hash=? WHERE id=?').run(
        salt,
        hash,
        user.id,
      );
      db.prepare('DELETE FROM sessions WHERE user_id=? AND token<>?').run(
        user.id,
        digest(bearer(req)),
      );
      db.exec('COMMIT');
      return { ok: true };
    },
    logout(req) {
      const token = bearer(req);
      if (token)
        db.prepare('DELETE FROM sessions WHERE token=?').run(digest(token));
      return { ok: true };
    },
    // Applies one admin change to an account and returns its audit label.
    async manage(user, data, record) {
      check(user.id !== 0, 'The original demo wallet has no account');
      const row = db.prepare('SELECT * FROM users WHERE id=?').get(user.id);
      check(!row.deleted, 'This account was deleted');
      const set = (sql, ...values) =>
        db
          .prepare(`UPDATE users SET ${sql} WHERE id=?`)
          .run(...values, user.id);
      const endSessions = () =>
        db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.id);
      let label;
      let apply;
      if (data.action === 'update') {
        const email = text(data.email).toLowerCase();
        const { name, phone } = profile(data, email);
        const owner = find.get(email);
        if (owner && owner.id !== user.id)
          throw new HttpError(409, 'Email is already registered');
        label = 'User details changed';
        apply = () => set('name=?, email=?, phone=?', name, email, phone);
      } else if (data.action === 'password') {
        checkPassword(data.password);
        const salt = randomBytes(16).toString('hex');
        const hash = (await derive(data.password, salt, 64)).toString('hex');
        label = 'User password reset';
        apply = () => {
          set('salt=?, hash=?', salt, hash);
          endSessions();
        };
      } else if (data.action === 'signout') {
        label = 'User signed out';
        apply = endSessions;
      } else if (data.action === 'block') {
        label = 'User blocked';
        apply = () => {
          set('blocked=1');
          endSessions();
        };
      } else if (data.action === 'grant-admin') {
        label = 'Admin access granted';
        apply = () => set('admin=1');
      } else if (data.action === 'revoke-admin') {
        label = 'Admin access removed';
        apply = () => set('admin=0');
      } else if (data.action === 'unblock') {
        label = 'User unblocked';
        apply = () => set('blocked=0');
      } else if (data.action === 'delete') {
        // Keep the row so the id is never reused by another person.
        label = 'User deleted';
        apply = () => {
          set(
            'name=?, email=?, phone=?, salt=?, hash=?, blocked=1, deleted=1, admin=0',
            'Deleted user',
            `deleted-${user.id}`,
            '',
            randomBytes(16).toString('hex'),
            randomBytes(64).toString('hex'),
          );
          endSessions();
        };
      } else throw new HttpError(400, 'Unknown action');
      db.exec('BEGIN IMMEDIATE');
      apply();
      record(label);
      db.exec('COMMIT');
    },
    async enter(route, data, address) {
      const email = text(data.email).toLowerCase();
      const password = data.password;
      check(email && email.length <= 254, 'Enter your email');
      checkPassword(password);
      if (route === '/auth/register') {
        const { name, phone } = profile(data, email);
        take('register:' + address, 10, 60 * minute);
        if (find.get(email))
          throw new HttpError(409, 'Email is already registered');
        const salt = randomBytes(16).toString('hex');
        const hash = (await derive(password, salt, 64)).toString('hex');
        const result = db
          .prepare(
            `INSERT INTO users(email,name,phone,salt,hash,time) VALUES(?,?,?,?,?,?)
             ON CONFLICT DO NOTHING`,
          )
          .run(email, name, phone, salt, hash, Date.now());
        if (!result.changes)
          throw new HttpError(409, 'Email is already registered');
        return startSession({ id: Number(result.lastInsertRowid), email });
      }
      const refundAddress = take('login-ip:' + address, 20, 15 * minute);
      const refundUser = take('login-user:' + email, 10, 15 * minute);
      const user = find.get(email);
      // Derive even for unknown users so response time does not reveal them.
      const actual = await derive(password, user?.salt ?? 'unknown', 64);
      const expected = user ? Buffer.from(user.hash, 'hex') : Buffer.alloc(64);
      if (!timingSafeEqual(actual, expected) || !user)
        throw new HttpError(401, 'Incorrect email or password');
      refundAddress();
      refundUser();
      if (user.blocked) throw new HttpError(403, 'This account is blocked');
      return startSession(user);
    },
  };
}
