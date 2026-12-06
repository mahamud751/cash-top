import {
  createHash,
  createHmac,
  randomBytes,
  scrypt,
  timingSafeEqual,
} from 'node:crypto';
import { promisify } from 'node:util';
import { HttpError } from './auth.mjs';
import { requireValue } from './accounting.mjs';

const derive = promisify(scrypt);
const digest = token => createHash('sha256').update(token).digest('hex');
const loginWindow = 15 * 60000;
const sessionLife = 8 * 3600000;

export function createAdminSessions(db, pin) {
  db.exec(`CREATE TABLE IF NOT EXISTS admin_sessions (
    token TEXT PRIMARY KEY, expires INTEGER NOT NULL
  )`);
  const add = db.prepare('INSERT INTO admin_sessions VALUES(?,?)');
  const find = db.prepare(
    'SELECT 1 FROM admin_sessions WHERE token=? AND expires>?',
  );
  const remove = db.prepare('DELETE FROM admin_sessions WHERE token=?');
  const prune = db.prepare('DELETE FROM admin_sessions WHERE expires<=?');
  // Tying the digest to the admin key invalidates outstanding tokens on rotation.
  const hash = token => createHmac('sha256', pin).update(token).digest('hex');
  return {
    start() {
      const token = randomBytes(32).toString('hex');
      const now = Date.now();
      prune.run(now);
      add.run(hash(token), now + sessionLife);
      return { token: `admin_${token}` };
    },
    get(req) {
      const token = /^Bearer admin_([a-f0-9]{64})$/.exec(
        req.headers.authorization ?? '',
      )?.[1];
      if (!token) return null;
      const digest = hash(token);
      return find.get(digest, Date.now()) ? digest : null;
    },
    end(token) {
      remove.run(token);
    },
  };
}

export const permissions = [
  'overview',
  'users',
  'deposits',
  'withdrawals',
  'trading',
  'settings',
  'support',
  'audit',
];

const routePermissions = {
  '/admin/audit': 'users',
  '/admin/user': 'users',
  '/admin/entry': 'users',
  '/admin/reverse': 'users',
  '/admin/rate': 'trading',
  '/admin/fx': 'trading',
  '/admin/autotrade': 'trading',
  '/admin/settings': 'settings',
  '/admin/trader': 'settings',
  '/admin/trader/upload': 'settings',
  '/admin/support': 'support',
};

export function createManagement(db, take, audit) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS managers (
      id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE, salt TEXT NOT NULL,
      hash TEXT NOT NULL, permissions TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS manager_sessions (
      token TEXT PRIMARY KEY, manager_id INTEGER NOT NULL REFERENCES managers(id),
      expires INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS manager_sessions_manager ON manager_sessions(manager_id);
  `);
  const find = db.prepare('SELECT * FROM managers WHERE email=?');
  const list = db.prepare(
    'SELECT id,email,permissions,active FROM managers ORDER BY email',
  );
  const clean = row => ({ ...row, permissions: JSON.parse(row.permissions) });
  const emailOf = value =>
    typeof value === 'string' ? value.trim().toLowerCase() : '';
  const validEmail = email =>
    email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  return {
    list: () => list.all().map(clean),
    async login(data, address) {
      const email = emailOf(data.email);
      const ipAttempt = take('manager-login:' + address, 20, loginWindow);
      const emailAttempt = take('manager-account:' + email, 10, loginWindow);
      const manager = validEmail(email) && find.get(email);
      const password =
        typeof data.password === 'string' && data.password.length <= 128
          ? data.password
          : '';
      const hash = await derive(
        password,
        manager?.salt ?? 'invalid-manager-account',
        64,
      );
      const current = manager && find.get(email);
      if (
        !current?.active ||
        current.hash !== manager.hash ||
        !timingSafeEqual(hash, Buffer.from(current.hash, 'hex'))
      )
        throw new HttpError(401, 'Incorrect manager email or password');
      ipAttempt();
      emailAttempt();
      const token = randomBytes(32).toString('hex');
      db.prepare('DELETE FROM manager_sessions WHERE expires<=?').run(
        Date.now(),
      );
      db.prepare('INSERT INTO manager_sessions VALUES(?,?,?)').run(
        digest(token),
        current.id,
        Date.now() + sessionLife,
      );
      return { token: `manager_${token}` };
    },
    session(req) {
      const token = /^Bearer manager_([a-f0-9]{64})$/.exec(
        req.headers.authorization || '',
      )?.[1];
      const row =
        token &&
        db
          .prepare(
            `SELECT managers.id,email,permissions FROM manager_sessions
         JOIN managers ON managers.id=manager_id WHERE token=? AND expires>? AND active=1`,
          )
          .get(digest(token), Date.now());
      return row ? { ...clean(row), token: digest(token) } : null;
    },
    logout(actor) {
      db.prepare('DELETE FROM manager_sessions WHERE token=?').run(actor.token);
    },
    authorize(actor, route, reviewKind) {
      const permission =
        route === '/admin/review'
          ? { deposit: 'deposits', withdraw: 'withdrawals' }[reviewKind]
          : routePermissions[route];
      if (!permission || !actor.permissions.includes(permission))
        throw new HttpError(
          403,
          'Your manager role does not have this permission',
        );
    },
    async save(data) {
      const email = emailOf(data.email);
      requireValue(validEmail(email), 'Enter a valid manager email');
      requireValue(
        Array.isArray(data.permissions) &&
          data.permissions.every(p => permissions.includes(p)),
        'Choose valid manager permissions',
      );
      requireValue(
        typeof data.active === 'boolean',
        'Set the manager account status',
      );
      const old =
        data.id === undefined
          ? null
          : db.prepare('SELECT * FROM managers WHERE id=?').get(data.id);
      requireValue(data.id === undefined || old, 'Manager account not found');
      let { salt, hash } = old ?? {};
      if (!old || data.password) {
        requireValue(
          typeof data.password === 'string' &&
            data.password.length >= 8 &&
            data.password.length <= 128,
          'Use a manager password of 8 to 128 characters',
        );
        salt = randomBytes(16).toString('hex');
        hash = (await derive(data.password, salt, 64)).toString('hex');
      }
      const grants = permissions.filter(p => data.permissions.includes(p));
      db.exec('BEGIN IMMEDIATE');
      requireValue(
        !find.get(email) || find.get(email).id === old?.id,
        'Manager email already exists',
      );
      if (old) {
        const current = db
          .prepare('SELECT * FROM managers WHERE id=?')
          .get(old.id);
        requireValue(
          Object.keys(old).every(key => current[key] === old[key]),
          'Manager changed. Reload and try again.',
        );
        db.prepare(
          'UPDATE managers SET email=?,salt=?,hash=?,permissions=?,active=? WHERE id=?',
        ).run(
          email,
          salt,
          hash,
          JSON.stringify(grants),
          Number(data.active),
          old.id,
        );
        if (old.email !== email || old.hash !== hash || !data.active)
          db.prepare('DELETE FROM manager_sessions WHERE manager_id=?').run(
            old.id,
          );
      } else {
        db.prepare(
          'INSERT INTO managers(email,salt,hash,permissions,active) VALUES(?,?,?,?,?)',
        ).run(email, salt, hash, JSON.stringify(grants), Number(data.active));
      }
      audit.run(
        Date.now(),
        old ? 'Manager updated' : 'Manager created',
        'BDT',
        `${email} (${data.active ? 'active' : 'disabled'}): ${
          grants.join(', ') || 'no permissions'
        }`,
      );
      db.exec('COMMIT');
    },
  };
}

export const supportStatuses = ['open', 'in progress', 'resolved'];

export function createSupport(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS support_requests (
      id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, email TEXT NOT NULL,
      phone TEXT NOT NULL, note TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open',
      reply TEXT NOT NULL DEFAULT '', time INTEGER NOT NULL, updated INTEGER NOT NULL,
      request_id TEXT, UNIQUE(user_id, request_id)
    );
    CREATE INDEX IF NOT EXISTS support_user ON support_requests(user_id, id);
    CREATE TRIGGER IF NOT EXISTS remove_deleted_support AFTER UPDATE OF deleted ON users
      WHEN NEW.deleted=1 BEGIN DELETE FROM support_requests WHERE user_id=NEW.id; END;
  `);
  const fields = 'id,email,phone,note,status,reply,time,updated';
  const own = db.prepare(
    `SELECT ${fields} FROM support_requests WHERE user_id=? ORDER BY id DESC`,
  );
  const all = db.prepare(
    `SELECT ${fields
      .split(',')
      .map(f => 's.' + f)
      .join(',')},users.name
     FROM support_requests s JOIN users ON users.id=s.user_id ORDER BY s.id DESC`,
  );
  return {
    own: id => own.all(id),
    list: () => all.all(),
    add(user, data) {
      const { email, phone, note } = Object.fromEntries(
        ['email', 'phone', 'note'].map(field => [
          field,
          typeof data[field] === 'string' ? data[field].trim() : '',
        ]),
      );
      requireValue(
        email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),
        'Enter a valid support email',
      );
      requireValue(
        phone.length <= 30 &&
          /^\+?[\d\s()-]+$/.test(phone) &&
          phone.replace(/\D/g, '').length >= 7 &&
          phone.replace(/\D/g, '').length <= 15,
        'Enter a valid support phone number',
      );
      requireValue(
        note.length > 0 && note.length <= 1000,
        'Enter a support message of up to 1,000 characters',
      );
      const requestId = data.requestId ?? null;
      requireValue(
        requestId === null ||
          (typeof requestId === 'string' &&
            /^[a-z0-9-]{10,80}$/.test(requestId)),
        'Invalid request identifier',
      );
      const now = Date.now();
      const inserted = db
        .prepare(
          `INSERT INTO support_requests(user_id,email,phone,note,time,updated,request_id)
         VALUES(?,?,?,?,?,?,?) ON CONFLICT(user_id,request_id) DO NOTHING`,
        )
        .run(user.id, email, phone, note, now, now, requestId).changes;
      if (!inserted) {
        const existing = db
          .prepare(
            'SELECT email,phone,note FROM support_requests WHERE user_id=? AND request_id=?',
          )
          .get(user.id, requestId);
        requireValue(
          existing.email === email &&
            existing.phone === phone &&
            existing.note === note,
          'Request identifier already used',
        );
      }
    },
    update(data) {
      const reply = typeof data.reply === 'string' ? data.reply.trim() : '';
      requireValue(
        Number.isSafeInteger(data.id) &&
          Number.isSafeInteger(data.updated) &&
          supportStatuses.includes(data.status) &&
          reply.length <= 1000,
        'Choose a support status and enter a reply of up to 1,000 characters',
      );
      const updated = db
        .prepare(
          'UPDATE support_requests SET status=?,reply=?,updated=? WHERE id=? AND updated=?',
        )
        .run(
          data.status,
          reply,
          Math.max(Date.now(), data.updated + 1),
          data.id,
          data.updated,
        ).changes;
      requireValue(
        updated === 1,
        'Support request changed. Reload and try again.',
      );
    },
  };
}
