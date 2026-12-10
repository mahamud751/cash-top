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
  'notifications',
  'audit',
];

const routePermissions = {
  '/admin/audit': 'users',
  '/admin/user': 'users',
  '/admin/entry': 'users',
  '/admin/balance': 'users',
  '/admin/reverse': 'users',
  '/admin/rate': 'trading',
  '/admin/fx': 'trading',
  '/admin/autotrade': 'trading',
  '/admin/settings': 'settings',
  '/admin/trader': 'settings',
  '/admin/trader/upload': 'settings',
  '/admin/deposit-page': 'settings',
  '/admin/deposit-page/upload': 'settings',
  '/admin/login-page': 'settings',
  '/admin/login-page/upload': 'settings',
  '/admin/learn': 'settings',
  '/admin/referral': 'settings',
  '/admin/learn/upload': 'settings',
  '/admin/support': 'support',
  '/admin/chats': 'support',
  '/admin/chat': 'support',
  '/admin/chat/auto': 'support',
  '/admin/notices': 'notifications',
  '/admin/notice': 'notifications',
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

const textOf = (value, max) => {
  const text = typeof value === 'string' ? value.trim() : '';
  return text.length > 0 && text.length <= max ? text : '';
};

const welcomeGap = 6 * 60 * 60 * 1000;
const maxChatFile = 2 * 1024 * 1024;
const chatFileTypes = [
  [
    'image/jpeg',
    'jpg',
    'image',
    b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  ],
  [
    'image/png',
    'png',
    'image',
    b => b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')),
  ],
  [
    'image/webp',
    'webp',
    'image',
    b =>
      b.toString('latin1', 0, 4) === 'RIFF' &&
      b.toString('latin1', 8, 12) === 'WEBP',
  ],
  [
    'application/pdf',
    'pdf',
    'pdf',
    b => b.toString('latin1', 0, 5) === '%PDF-',
  ],
];
export const defaultAutoReply = {
  enabled: true,
  welcome:
    'হ্যালো! মেসেজ করার জন্য ধন্যবাদ। আমাদের সাপোর্ট টিম খুব শীঘ্রই আপনাকে উত্তর দেবে।',
  rules: '',
};
// Each line is "keyword, other keyword = reply".
export function parseRules(rules) {
  return String(rules)
    .split('\n')
    .map(line => line.trim())
    .filter(line => line.includes('='))
    .map(line => {
      const at = line.indexOf('=');
      return {
        keywords: line
          .slice(0, at)
          .split(',')
          .map(k => k.trim().toLowerCase())
          .filter(Boolean),
        reply: line.slice(at + 1).trim(),
      };
    })
    .filter(rule => rule.keywords.length && rule.reply);
}

// Live chat: one conversation per user, with messages from the user or support.
export function createChat(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS chat_messages (
      id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL,
      sender TEXT NOT NULL CHECK(sender IN ('user','support')),
      text TEXT NOT NULL, time INTEGER NOT NULL, author TEXT NOT NULL DEFAULT '',
      seen INTEGER NOT NULL DEFAULT 0, request_id TEXT,
      UNIQUE(user_id, request_id)
    );
    CREATE INDEX IF NOT EXISTS chat_user ON chat_messages(user_id, id);
    CREATE TRIGGER IF NOT EXISTS remove_deleted_chat AFTER UPDATE OF deleted ON users
      WHEN NEW.deleted=1 BEGIN DELETE FROM chat_messages WHERE user_id=NEW.id; END;
    CREATE TABLE IF NOT EXISTS chat_files (
      id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, type TEXT NOT NULL,
      data BLOB NOT NULL, time INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS chat_files_user ON chat_files(user_id);
    CREATE TRIGGER IF NOT EXISTS remove_deleted_chat_files AFTER UPDATE OF deleted ON users
      WHEN NEW.deleted=1 BEGIN DELETE FROM chat_files WHERE user_id=NEW.id; END;
  `);
  const columns = db
    .prepare('PRAGMA table_info(chat_messages)')
    .all()
    .map(column => column.name);
  for (const [name, definition] of Object.entries({
    file: "TEXT NOT NULL DEFAULT ''",
    file_name: "TEXT NOT NULL DEFAULT ''",
    file_type: "TEXT NOT NULL DEFAULT ''",
    // 1 marks the note support adds when it ends a chat.
    ended: 'INTEGER NOT NULL DEFAULT 0',
  }))
    if (!columns.includes(name))
      db.exec(`ALTER TABLE chat_messages ADD COLUMN ${name} ${definition}`);
  const fields =
    'id,sender,text,time,file,file_name AS fileName,file_type AS fileType,ended';
  // Older apps show the text; newer ones show their own translation.
  const endedText = 'Chat ended by support.';
  const insertFile = db.prepare('INSERT INTO chat_files VALUES(?,?,?,?,?)');
  const readFile = db.prepare('SELECT type, data FROM chat_files WHERE id=?');
  // Checks an attachment and stores it; returns its served path, name and kind.
  function storeFile(userId, file) {
    requireValue(
      file &&
        typeof file.data === 'string' &&
        /^[A-Za-z0-9+/]+={0,2}$/.test(file.data),
      'Choose a file to send',
    );
    const bytes = Buffer.from(file.data, 'base64');
    requireValue(
      bytes.length > 0 && bytes.length <= maxChatFile,
      'Send a file up to 2 MB',
    );
    const match = chatFileTypes.find(([, , , test]) => test(bytes));
    requireValue(match, 'Send a photo (JPEG, PNG, WebP) or a PDF');
    const [type, ext, kind] = match;
    const id = randomBytes(16).toString('hex');
    insertFile.run(id, userId, type, bytes, Date.now());
    const name =
      typeof file.name === 'string' && file.name.trim()
        ? file.name.trim().slice(0, 120)
        : `${kind === 'pdf' ? 'document' : 'photo'}.${ext}`;
    return { url: `/media/c/${id}.${ext}`, name, kind };
  }
  const after = db.prepare(
    `SELECT ${fields} FROM chat_messages WHERE user_id=? AND id>? ORDER BY id LIMIT 200`,
  );
  const latest = db.prepare(
    `SELECT * FROM (SELECT ${fields} FROM chat_messages WHERE user_id=? ORDER BY id DESC LIMIT 200) ORDER BY id`,
  );
  const insert = db.prepare(
    `INSERT INTO chat_messages(user_id,sender,text,time,author,request_id,file,file_name,file_type)
     VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id,request_id) DO NOTHING`,
  );
  const existing = db.prepare(
    'SELECT id FROM chat_messages WHERE user_id=? AND request_id=?',
  );
  // "seen" marks a message as read by the other side.
  const markSeen = db.prepare(
    'UPDATE chat_messages SET seen=1 WHERE user_id=? AND sender=? AND seen=0',
  );
  const unread = db.prepare(
    'SELECT COUNT(*) AS n FROM chat_messages WHERE user_id=? AND sender=? AND seen=0',
  );
  const conversations = db.prepare(`
    SELECT m.user_id AS userId, COALESCE(u.name,'') AS name,
      COALESCE(u.email,'') AS email, COALESCE(u.phone,'') AS phone,
      CASE WHEN m.text='' AND m.file_type='pdf' THEN '📄 ' || m.file_name
        WHEN m.text='' AND m.file<>'' THEN '📷 Photo' ELSE m.text END AS last,
      m.sender AS lastSender, m.time, m.ended,
      (SELECT COUNT(*) FROM chat_messages x
        WHERE x.user_id=m.user_id AND x.sender='user' AND x.seen=0) AS unread
    FROM chat_messages m LEFT JOIN users u ON u.id=m.user_id
    WHERE m.id=(SELECT MAX(id) FROM chat_messages WHERE user_id=m.user_id)
    ORDER BY m.id DESC`);
  const read = (userId, since) =>
    Number.isSafeInteger(since) && since > 0
      ? after.all(userId, since)
      : latest.all(userId);
  // The admin's view also shows who wrote each support message.
  const afterAll = db.prepare(
    `SELECT ${fields},author FROM chat_messages WHERE user_id=? AND id>? ORDER BY id LIMIT 200`,
  );
  const latestAll = db.prepare(
    `SELECT * FROM (SELECT ${fields},author FROM chat_messages WHERE user_id=? ORDER BY id DESC LIMIT 200) ORDER BY id`,
  );
  const readAll = (userId, since) =>
    Number.isSafeInteger(since) && since > 0
      ? afterAll.all(userId, since)
      : latestAll.all(userId);

  // Auto replies: a welcome message and keyword answers, set in the console.
  db.exec(
    `CREATE TABLE IF NOT EXISTS chat_auto (id INTEGER PRIMARY KEY, data TEXT NOT NULL)`,
  );
  db.prepare('INSERT OR IGNORE INTO chat_auto VALUES(1,?)').run(
    JSON.stringify(defaultAutoReply),
  );
  const readAuto = db.prepare('SELECT data FROM chat_auto WHERE id=1');
  const saveAuto = db.prepare('UPDATE chat_auto SET data=? WHERE id=1');
  const autoSettings = () => ({
    ...defaultAutoReply,
    ...JSON.parse(readAuto.get().data),
  });
  const previousMessage = db.prepare(
    'SELECT time, ended FROM chat_messages WHERE user_id=? AND id<? ORDER BY id DESC LIMIT 1',
  );
  const lastMessage = db.prepare(
    'SELECT ended FROM chat_messages WHERE user_id=? ORDER BY id DESC LIMIT 1',
  );
  const insertEnd = db.prepare(
    `INSERT INTO chat_messages(user_id,sender,text,time,author,seen,ended)
     VALUES(?,'support',?,?,?,0,1)`,
  );
  function autoReply(userId, messageId, text) {
    const auto = autoSettings();
    if (!auto.enabled) return;
    const now = Date.now();
    const before = previousMessage.get(userId, messageId);
    const replies = [];
    // A chat support ended starts over, so it gets the welcome again.
    if (
      auto.welcome &&
      (!before || before.ended || now - before.time >= welcomeGap)
    )
      replies.push(auto.welcome);
    const lower = text.toLowerCase();
    const rule = parseRules(auto.rules).find(r =>
      r.keywords.some(k => lower.includes(k)),
    );
    if (rule) replies.push(rule.reply);
    replies.forEach((reply, i) =>
      insert.run(
        userId,
        'support',
        reply,
        now + i + 1,
        'Auto reply',
        null,
        '',
        '',
        '',
      ),
    );
  }
  function add(userId, sender, data, author = '') {
    const hasFile = data.file !== undefined && data.file !== null;
    const text = hasFile
      ? typeof data.text === 'string'
        ? data.text.trim().slice(0, 2000)
        : ''
      : textOf(data.text, 2000);
    requireValue(hasFile || text, 'Enter a message of up to 2,000 characters');
    const requestId = data.requestId ?? null;
    requireValue(
      requestId === null ||
        (typeof requestId === 'string' && /^[a-z0-9-]{10,80}$/.test(requestId)),
      'Invalid request identifier',
    );
    if (requestId !== null && existing.get(userId, requestId)) return;
    const file = hasFile
      ? storeFile(userId, data.file)
      : { url: '', name: '', kind: '' };
    const result = insert.run(
      userId,
      sender,
      text,
      Date.now(),
      author,
      requestId,
      file.url,
      file.name,
      file.kind,
    );
    // A retried message is stored once, so it is answered once.
    if (sender === 'user' && result.changes)
      autoReply(userId, Number(result.lastInsertRowid), text);
  }
  return {
    unread: userId => unread.get(userId, 'support').n,
    // The user's side: reading marks support's messages as seen.
    forUser(userId, since) {
      markSeen.run(userId, 'support');
      return { messages: read(userId, since), unread: 0 };
    },
    send: (userId, data) => add(userId, 'user', data),
    conversations: () => conversations.all(),
    forSupport(userId, since) {
      markSeen.run(userId, 'user');
      return { messages: readAll(userId, since) };
    },
    file: id => readFile.get(id),
    clearAll() {
      db.exec('DELETE FROM chat_messages; DELETE FROM chat_files;');
    },
    autoSettings,
    saveAuto(data) {
      const welcome =
        typeof data.welcome === 'string' ? data.welcome.trim() : '';
      const rules = typeof data.rules === 'string' ? data.rules.trim() : '';
      requireValue(
        typeof data.enabled === 'boolean' &&
          welcome.length <= 1000 &&
          rules.length <= 4000,
        'Enter a welcome message of up to 1,000 characters and rules of up to 4,000',
      );
      const bad = rules
        .split('\n')
        .map(line => line.trim())
        .find(line => line && !/^[^=]+=.+$/.test(line));
      requireValue(
        !bad,
        `Write each keyword reply as "keyword = reply". Check: ${bad}`,
      );
      saveAuto.run(JSON.stringify({ enabled: data.enabled, welcome, rules }));
    },
    reply: (userId, data, author) => add(userId, 'support', data, author),
    // Ends the chat: adds an "ended" note, marks the user's messages read.
    // The user can still write; that starts a new chat. Returns false when
    // the chat was already ended or has no messages.
    end(userId, author) {
      const last = lastMessage.get(userId);
      requireValue(last, 'This chat has no messages');
      if (last.ended) return false;
      markSeen.run(userId, 'user');
      insertEnd.run(userId, endedText, Date.now(), author);
      return true;
    },
  };
}

// A notice with no recipient is shown to every user.
export function createNotices(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS notices (
    id INTEGER PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL,
    time INTEGER NOT NULL, author TEXT NOT NULL DEFAULT '', request_id TEXT UNIQUE,
    recipient_id INTEGER
  )`);
  if (
    !db.prepare('PRAGMA table_info(notices)').all()
      .some(column => column.name === 'recipient_id')
  )
    db.exec('ALTER TABLE notices ADD COLUMN recipient_id INTEGER');
  db.exec(
    'CREATE INDEX IF NOT EXISTS notices_recipient ON notices(recipient_id, id)',
  );
  const recent = db.prepare(
    `SELECT id,title,body,time FROM notices
     WHERE recipient_id IS NULL OR recipient_id=? ORDER BY id DESC LIMIT 30`,
  );
  const all = db.prepare(
    `SELECT n.id,n.title,n.body,n.time,n.author,n.recipient_id AS recipientId,
       u.name AS recipientName,u.email AS recipientEmail
     FROM notices n LEFT JOIN users u ON u.id=n.recipient_id AND u.deleted=0
     WHERE ? OR n.recipient_id IS NULL
     ORDER BY n.id DESC LIMIT 200`,
  );
  const insert = db.prepare(
    `INSERT INTO notices(title,body,time,author,request_id,recipient_id) VALUES(?,?,?,?,?,?)
     ON CONFLICT(request_id) DO NOTHING`,
  );
  const activeRecipient = db.prepare(
    'SELECT id FROM users WHERE id=? AND deleted=0 AND blocked=0',
  );
  const searchRecipients = db.prepare(
    `SELECT id,name,email FROM users WHERE deleted=0 AND blocked=0
       AND (instr(lower(name),?)>0 OR instr(lower(email),?)>0 OR instr(phone,?)>0)
     ORDER BY name COLLATE NOCASE,id LIMIT 20`,
  );
  const remove = db.prepare(
    'DELETE FROM notices WHERE id=? AND (? OR recipient_id IS NULL)',
  );
  return {
    recent: userId => recent.all(userId),
    list: includeDirect => all.all(Number(includeDirect)),
    recipients(query) {
      const term = textOf(query, 254).toLowerCase();
      requireValue(term.length >= 2, 'Enter at least two characters to search');
      return searchRecipients.all(term, term, term);
    },
    add(data, author = '') {
      const title = textOf(data.title, 120);
      const body = textOf(data.body, 1000);
      requireValue(
        title && body,
        'Enter a title of up to 120 characters and a message of up to 1,000',
      );
      const { recipientId } = data;
      if (recipientId !== undefined) {
        requireValue(
          Number.isSafeInteger(recipientId) &&
            recipientId > 0 &&
            activeRecipient.get(recipientId),
          'Choose an active user',
        );
      }
      return (
        insert.run(
          title,
          body,
          Date.now(),
          author,
          data.requestId ?? null,
          recipientId ?? null,
        ).changes === 1
      );
    },
    remove(id, includeDirect) {
      requireValue(Number.isSafeInteger(id), 'Choose a notification');
      return remove.run(id, Number(includeDirect)).changes === 1;
    },
  };
}
