import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { timingSafeEqual, randomBytes } from 'node:crypto';
import {
  actions,
  currencies,
  defaultSettings,
  requireValue,
  settleTrade,
  totals,
  validateSettings,
} from './accounting.mjs';

const db = new DatabaseSync(process.env.CASH_DB || 'server/cash.sqlite');
const pin = process.env.CASH_ADMIN_PIN || randomBytes(6).toString('hex');
const port = Number(process.env.PORT || 4100);
db.exec(`CREATE TABLE IF NOT EXISTS events (
 id INTEGER PRIMARY KEY, kind TEXT NOT NULL, amount INTEGER NOT NULL,
 stake INTEGER DEFAULT 0, rate INTEGER DEFAULT 0, status TEXT NOT NULL, time INTEGER NOT NULL
); CREATE TABLE IF NOT EXISTS config (id INTEGER PRIMARY KEY, rate INTEGER NOT NULL);`);
db.exec(
  'CREATE TABLE IF NOT EXISTS receipts (token TEXT PRIMARY KEY, payload TEXT NOT NULL)',
);
const columns = db
  .prepare('PRAGMA table_info(events)')
  .all()
  .map(column => column.name);
const eventColumns = {
  currency: "TEXT NOT NULL DEFAULT 'BDT'",
  note: "TEXT NOT NULL DEFAULT ''",
  reverses: 'INTEGER REFERENCES events(id)',
};
for (const [name, definition] of Object.entries(eventColumns)) {
  if (!columns.includes(name))
    db.exec(`ALTER TABLE events ADD COLUMN ${name} ${definition}`);
}
db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS events_reverses ON events(reverses);
  CREATE INDEX IF NOT EXISTS events_currency ON events(currency, id);
  CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS admin_audit (
    id INTEGER PRIMARY KEY, time INTEGER NOT NULL, action TEXT NOT NULL,
    currency TEXT NOT NULL, detail TEXT NOT NULL
  );`);
db.prepare('INSERT OR IGNORE INTO settings VALUES(1,?)').run(
  JSON.stringify(defaultSettings),
);
const add = db.prepare(
  'INSERT INTO events(kind,amount,stake,rate,status,time) VALUES(?,?,?,?,?,?)',
);
if (!db.prepare('SELECT id FROM config').get()) {
  db.exec('BEGIN');
  db.prepare('INSERT INTO config VALUES(1,625)').run();
  const now = Date.now();
  for (const [i, amount] of [3000, 3000, 2000, 1000, 3000].entries())
    add.run(
      'deposit',
      amount * 100,
      0,
      0,
      'completed',
      now - (10 - i) * 86400000,
    );
  for (const [i, delta] of [120, -60, 240, -30, 180].entries())
    add.run(
      'trade',
      delta * 100,
      300000,
      Math.round((delta / 3000) * 10000),
      'completed',
      now - (4 - i) * 86400000 - 1800000,
    );
  db.exec('COMMIT');
}
const insertEvent =
  db.prepare(`INSERT INTO events(kind,amount,stake,rate,status,time,currency,note,reverses)
  VALUES(?,?,?,?,?,?,?,?,?)`);
const readEvents = db.prepare(
  'SELECT * FROM events WHERE currency=? ORDER BY id DESC',
);
const addAudit = db.prepare(
  'INSERT INTO admin_audit(time,action,currency,detail) VALUES(?,?,?,?)',
);
const readAudit = db.prepare('SELECT * FROM admin_audit ORDER BY id DESC');

function state(currency) {
  const events = readEvents.all(currency);
  return {
    ...totals(events),
    currency,
    events,
    settings: JSON.parse(
      db.prepare('SELECT data FROM settings WHERE id=1').get().data,
    ),
    rate: db.prepare('SELECT rate FROM config WHERE id=1').get().rate,
  };
}

function walletResponse(wallet, admin) {
  if (admin) return { ...wallet, audit: readAudit.all() };
  return {
    ...wallet,
    events: wallet.events.map(({ note, ...entry }) => entry),
  };
}

function respond(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const route = url.pathname;
    const admin = route.startsWith('/admin/');
    if (admin) {
      const actual = Buffer.from(String(req.headers['x-admin-pin'] || ''));
      const expected = Buffer.from(pin);
      if (
        actual.length !== expected.length ||
        !timingSafeEqual(actual, expected)
      ) {
        return respond(res, 403, { error: 'Incorrect admin key' });
      }
    }

    let body = '';
    for await (const chunk of req) {
      body += chunk;
      requireValue(body.length < 8192, 'Request too large');
    }
    const data = JSON.parse(body || '{}');
    const currency = data.currency ?? url.searchParams.get('currency') ?? 'BDT';
    requireValue(currencies.includes(currency), 'Choose a supported currency');
    if (req.method === 'GET') {
      requireValue(
        route === '/wallet' || route === '/admin/audit',
        'Unknown request',
      );
      return respond(res, 200, walletResponse(state(currency), admin));
    }
    requireValue(req.method === 'POST', 'Unknown request');
    if (route === '/admin/unlock')
      return respond(res, 200, walletResponse(state(currency), true));

    const token = data.requestId;
    const payload = JSON.stringify([
      route,
      currency,
      data.amount,
      data.rate,
      data.id,
      data.status,
      data.kind,
      data.note,
      data.settings,
      data.previousSettings,
    ]);
    db.exec('BEGIN IMMEDIATE');
    if (token !== undefined) {
      requireValue(
        typeof token === 'string' && /^[a-z0-9-]{10,80}$/.test(token),
        'Invalid request identifier',
      );
      const receipt = db
        .prepare('SELECT payload FROM receipts WHERE token=?')
        .get(token);
      if (receipt) {
        const legacy = JSON.stringify([route, data.amount, data.rate]);
        requireValue(
          receipt.payload === payload ||
            (currency === 'BDT' &&
              actions.includes(route.slice(1)) &&
              receipt.payload === legacy),
          'Request identifier already used',
        );
        db.exec('COMMIT');
        return respond(res, 200, walletResponse(state(currency), admin));
      }
    }
    const s = state(currency);
    const amount = data.amount;
    const time = Date.now();
    const note = typeof data.note === 'string' ? data.note.trim() : '';
    const record = (kind, value, status = 'completed', options = {}) =>
      insertEvent.run(
        kind,
        value,
        options.stake ?? 0,
        options.rate ?? 0,
        status,
        time,
        currency,
        options.note ?? '',
        options.reverses ?? null,
      );
    const audit = (action, detail) =>
      addAudit.run(time, action, currency, detail);
    if (actions.includes(route.slice(1))) {
      requireValue(
        s.settings.features[route.slice(1)],
        'This feature is disabled',
      );
    }
    if (route === '/deposit') {
      requireValue(
        s.settings.presets[currency].includes(amount),
        'Choose a deposit preset',
      );
      record('deposit', amount);
    } else if (route === '/trade' || route === '/withdraw') {
      requireValue(
        Number.isSafeInteger(amount) && amount > 0 && amount <= s.balance,
        'Enter an amount within your balance',
      );
      if (route === '/trade') {
        requireValue(
          data.rate === s.rate,
          'Rate changed. Refresh before trading.',
        );
        record('trade', settleTrade(amount, s.rate), 'completed', {
          stake: amount,
          rate: s.rate,
        });
      } else record('withdraw', amount, 'pending');
    } else if (route === '/admin/rate') {
      requireValue(
        Number.isInteger(data.rate) && Math.abs(data.rate) <= 10000,
        'Use a rate between −100% and 100%',
      );
      db.prepare('UPDATE config SET rate=? WHERE id=1').run(data.rate);
      audit('Trade rate changed', `${s.rate / 100}% to ${data.rate / 100}%`);
    } else if (route === '/admin/settings') {
      const settings = validateSettings(data.settings);
      if (data.previousSettings !== undefined) {
        requireValue(
          JSON.stringify(validateSettings(data.previousSettings)) ===
            JSON.stringify(s.settings),
          'Settings changed on another device. Discard your changes and try again.',
        );
      }
      db.prepare('UPDATE settings SET data=? WHERE id=1').run(
        JSON.stringify(settings),
      );
      const changes = Object.keys(settings).filter(
        key =>
          JSON.stringify(s.settings[key]) !== JSON.stringify(settings[key]),
      );
      if (changes.length)
        audit(
          'Settings changed',
          changes
            .map(key => {
              const before = JSON.stringify(s.settings[key]);
              const after = JSON.stringify(settings[key]);
              return `${key}: ${before} → ${after}`;
            })
            .join('; '),
        );
    } else if (route === '/admin/review') {
      requireValue(
        ['approved', 'declined'].includes(data.status),
        'Invalid decision',
      );
      requireValue(Number.isSafeInteger(data.id), 'Invalid transaction');
      const changed = db
        .prepare(
          "UPDATE events SET status=? WHERE id=? AND currency=? AND kind='withdraw' AND status='pending'",
        )
        .run(data.status, data.id, currency).changes;
      requireValue(changed === 1, 'Request already reviewed or unavailable');
      audit('Withdrawal ' + data.status, `Transaction #${data.id}`);
    } else if (route === '/admin/entry' || route === '/admin/reverse') {
      requireValue(
        note.length > 0 && note.length <= 200,
        'Enter a reason of up to 200 characters',
      );
      if (route === '/admin/entry') {
        requireValue(
          ['deposit', 'income', 'expense', 'adjustment'].includes(data.kind),
          'Choose an accounting category',
        );
        requireValue(
          Number.isSafeInteger(amount) &&
            (amount > 0 || (data.kind === 'adjustment' && amount < 0)),
          'Enter a valid accounting amount',
        );
        const result = record(data.kind, amount, 'completed', { note });
        audit(
          'Accounting entry recorded',
          `${data.kind} #${result.lastInsertRowid}: ${note}`,
        );
      } else {
        requireValue(Number.isSafeInteger(data.id), 'Invalid transaction');
        const entry = s.events.find(event => event.id === data.id);
        requireValue(
          entry &&
            ['completed', 'approved'].includes(entry.status) &&
            !entry.reverses &&
            !s.events.some(event => event.reverses === entry.id),
          'Transaction cannot be reversed',
        );
        const result = record(entry.kind, -entry.amount, entry.status, {
          note,
          reverses: entry.id,
        });
        audit(
          'Transaction reversed',
          `#${entry.id} offset by #${result.lastInsertRowid}: ${note}`,
        );
      }
    } else throw Error('Unknown action');

    const next = state(currency);
    requireValue(
      next.balance >= 0,
      'This change would make the wallet balance negative',
    );
    if (token)
      db.prepare('INSERT INTO receipts VALUES(?,?)').run(token, payload);
    db.exec('COMMIT');
    respond(res, 200, walletResponse(next, admin));
  } catch (e) {
    if (db.isTransaction) db.exec('ROLLBACK');
    respond(res, 400, { error: e.message });
  }
});
server.listen(port, '127.0.0.1', () =>
  console.log(
    'Cash demo on port',
    server.address().port,
    process.env.CASH_ADMIN_PIN
      ? '(configured admin key)'
      : '• Admin key: ' + pin,
  ),
);
