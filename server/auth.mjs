import {
  createHash,
  randomBytes,
  randomInt,
  scrypt,
  timingSafeEqual,
} from 'node:crypto';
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
const normalizeIdentifier = value =>
  text(value)
    .toUpperCase()
    .replace(/[০-৯]/g, digit => String('০১২৩৪৫৬৭৮৯'.indexOf(digit)));
function loginName(value) {
  const id = normalizeIdentifier(value);
  return id.startsWith('ID-') ? id : id.replace(/[\s()-]/g, '');
}
function profile(data, email) {
  const name = text(data.name).replace(/\s+/g, ' ');
  const phone = loginName(data.phone);
  check(
    name.length >= 1 && name.length <= 80 && !/\p{Cc}/u.test(name),
    'Enter a name of 1 to 80 characters',
  );
  check(
    !email || (email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)),
    'Enter a valid email',
  );
  check(
    /^(?:\+?\d{7,15}|ID-\d{4,16})$/.test(phone),
    'Enter a valid mobile number or user ID',
  );
  return { name, phone };
}
function checkPassword(password) {
  check(
    typeof password === 'string' &&
      password.length >= 6 &&
      password.length <= 128,
    'Use a password of 6 to 128 characters',
  );
}
const digest = token => createHash('sha256').update(token).digest('hex');
const bearer = req =>
  /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization || '')?.[1];

export function createAuth(db, take) {
  db.exec(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY, email TEXT UNIQUE COLLATE NOCASE,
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
  // Older databases required an email. Keep account IDs and session references intact.
  if (
    db
      .prepare('PRAGMA table_info(users)')
      .all()
      .find(c => c.name === 'email').notnull
  ) {
    db.exec(`PRAGMA foreign_keys=OFF; BEGIN IMMEDIATE;
      CREATE TABLE migrated_users (
        id INTEGER PRIMARY KEY, email TEXT UNIQUE COLLATE NOCASE,
        name TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '',
        salt TEXT NOT NULL, hash TEXT NOT NULL, time INTEGER NOT NULL,
        blocked INTEGER NOT NULL DEFAULT 0, deleted INTEGER NOT NULL DEFAULT 0,
        admin INTEGER NOT NULL DEFAULT 0
      );
      INSERT INTO migrated_users SELECT id,email,name,phone,salt,hash,time,blocked,deleted,admin FROM users;
      DROP TABLE users; ALTER TABLE migrated_users RENAME TO users;
      COMMIT; PRAGMA foreign_keys=ON;`);
  }
  if (!columns.includes('referral'))
    db.exec("ALTER TABLE users ADD COLUMN referral TEXT NOT NULL DEFAULT ''");
  // Every account has its own 4-digit refer code; referred_by keeps the
  // referrer's account even if the admin later changes their code.
  const userColumns = db
    .prepare('PRAGMA table_info(users)')
    .all()
    .map(column => column.name);
  if (!userColumns.includes('refer_code'))
    db.exec('ALTER TABLE users ADD COLUMN refer_code TEXT');
  if (!userColumns.includes('referred_by'))
    db.exec('ALTER TABLE users ADD COLUMN referred_by INTEGER');
  db.exec(
    'CREATE UNIQUE INDEX IF NOT EXISTS users_refer_code ON users(refer_code)',
  );
  const codeTaken = db.prepare('SELECT id FROM users WHERE refer_code=?');
  function newReferCode() {
    for (let i = 0; i < 200; i++) {
      const code = String(1000 + randomInt(9000));
      if (!codeTaken.get(code)) return code;
    }
    for (let n = 1000; n <= 9999; n++)
      if (!codeTaken.get(String(n))) return String(n);
    throw new HttpError(503, 'No refer codes are left');
  }
  const withoutCode = db
    .prepare('SELECT id FROM users WHERE refer_code IS NULL')
    .all();
  const giveCode = db.prepare('UPDATE users SET refer_code=? WHERE id=?');
  for (const { id } of withoutCode) giveCode.run(newReferCode(), id);
  // Older sign-ups stored the referrer's account number as the code.
  db.exec(`UPDATE users SET referred_by=CAST(referral AS INTEGER)
    WHERE referred_by IS NULL AND referral GLOB '[0-9]*'
      AND CAST(referral AS INTEGER) IN (SELECT id FROM users)`);
  db.exec('CREATE INDEX IF NOT EXISTS users_phone ON users(phone)');
  const byPhone = db.prepare(
    'SELECT * FROM users WHERE phone=? AND deleted=0 LIMIT 2',
  );
  function checkIdentifier(phone, id = 0) {
    if (
      db
        .prepare(
          'SELECT id FROM users WHERE (phone=? OR email=?) AND id<>? AND deleted=0',
        )
        .get(phone, phone, id)
    )
      throw new HttpError(
        409,
        'Mobile number or user ID is already registered',
      );
  }
  // A referral code is the referrer's 4-digit refer code; the two original
  // promotional codes still work but name no one.
  const referrerByCode = db.prepare(
    'SELECT id, name, refer_code FROM users WHERE refer_code=? AND deleted=0 AND blocked=0',
  );
  function referrerPhoto(id) {
    try {
      return (
        db.prepare('SELECT url FROM wallet_photos WHERE user_id=?').get(id)
          ?.url ?? ''
      );
    } catch {
      return '';
    }
  }
  function lookupReferral(value) {
    const code = text(value).toUpperCase();
    if (['TVP-2026', 'GOLD100'].includes(code))
      return { code, name: '', photo: '', referrerId: null };
    const user = /^\d{4}$/.test(code) && referrerByCode.get(code);
    check(user, 'Invalid referral code');
    return {
      code: user.refer_code,
      name: user.name,
      photo: referrerPhoto(user.id),
      referrerId: user.id,
    };
  }
  const find = db.prepare('SELECT * FROM users WHERE email=?');

  function startSession(user) {
    db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now());
    const token = randomBytes(32).toString('hex');
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(
      digest(token),
      user.id,
      Date.now() + sessionLife,
    );
    return { token, email: user.email || user.phone };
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
        ? { email: '', phone: '', admin: 0, referCode: '' }
        : db
            .prepare(
              'SELECT email, phone, admin, refer_code AS referCode FROM users WHERE id=?',
            )
            .get(id);
    },
    // A member edits their own name and phone; email stays the sign-in name.
    updateProfile(user, data) {
      check(user.id !== 0, 'The original demo wallet has no account');
      const { email } = db
        .prepare('SELECT email FROM users WHERE id=?')
        .get(user.id);
      const { name, phone } = profile(data, email);
      if (
        phone !==
        db.prepare('SELECT phone FROM users WHERE id=?').get(user.id).phone
      )
        checkIdentifier(phone, user.id);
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
    async manage(user, data, record, authorize) {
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
        if (row.phone !== phone) checkIdentifier(phone, user.id);
        const owner = find.get(email);
        if (owner && owner.id !== user.id)
          throw new HttpError(409, 'Email is already registered');
        label = 'User details changed';
        apply = () =>
          set('name=?, email=?, phone=?', name, email || null, phone);
      } else if (data.action === 'refer-code') {
        const code = text(data.code);
        check(/^\d{4}$/.test(code), 'Enter a 4-digit refer code');
        const owner = codeTaken.get(code);
        if (owner && owner.id !== user.id)
          throw new HttpError(409, 'This refer code is already used');
        label = `Refer code changed to ${code}`;
        apply = () => set('refer_code=?', code);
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
      authorize();
      check(
        !db.prepare('SELECT deleted FROM users WHERE id=?').get(user.id)
          .deleted,
        'This account was deleted',
      );
      apply();
      record(label);
      db.exec('COMMIT');
    },
    async enter(route, data, address) {
      if (route === '/auth/referral') {
        const { referrerId, ...shown } = lookupReferral(data.code);
        return shown;
      }
      const demo = route === '/auth/demo';
      if (demo) {
        const preview = data.registration === true;
        data = {
          name: 'ডেমো ব্যবহারকারী',
          phone: 'ID-' + randomBytes(6).readUIntBE(0, 6),
          password: randomBytes(12).toString('hex'),
        };
        if (preview) return { identifier: data.phone, password: data.password };
      }
      const email = text(data.email).toLowerCase();
      const password = data.password;
      checkPassword(password);
      if (demo || route === '/auth/register') {
        const { name, phone } = profile(data, email);
        const referred = text(data.referral)
          ? lookupReferral(data.referral)
          : { code: '', referrerId: null };
        if (email && find.get(email))
          throw new HttpError(409, 'Email is already registered');
        checkIdentifier(phone);
        take('register:' + address, 10, 60 * minute);
        const salt = randomBytes(16).toString('hex');
        const hash = (await derive(password, salt, 64)).toString('hex');
        checkIdentifier(phone);
        const result = db
          .prepare(
            'INSERT INTO users(email,name,phone,salt,hash,time,referral,referred_by,refer_code) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING',
          )
          .run(
            email || null,
            name,
            phone,
            salt,
            hash,
            Date.now(),
            referred.code,
            referred.referrerId,
            newReferCode(),
          );
        if (!result.changes)
          throw new HttpError(409, 'Email is already registered');
        return demo
          ? { identifier: phone, password }
          : startSession({ id: Number(result.lastInsertRowid), email, phone });
      }
      const identifier = text(data.identifier || email).toLowerCase();
      check(
        identifier && identifier.length <= 254,
        'Enter your mobile number or user ID',
      );
      const refundAddress = take('login-ip:' + address, 20, 15 * minute);
      const refundUser = take(
        'login-user:' +
          (identifier.includes('@') ? identifier : loginName(identifier)),
        10,
        15 * minute,
      );
      const matches = byPhone.all(loginName(identifier));
      const user = find.get(identifier) || (matches.length === 1 && matches[0]);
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
