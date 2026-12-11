import http from 'node:http';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { timingSafeEqual, randomBytes, createHash } from 'node:crypto';
import {
  actions,
  currencies,
  defaultSettings,
  requireValue,
  settleTrade,
  totals,
  validateSettings,
} from './accounting.mjs';
import {
  clientAddress,
  createAuth,
  createLimiter,
  HttpError,
} from './auth.mjs';

import {
  createAdminSessions,
  createChat,
  createManagement,
  createNotices,
  createSupport,
  permissions,
} from './management.mjs';
import {
  commissionOf,
  createPaymentPages,
  logoOwner,
  validatePage,
} from './deposit-page.mjs';
import {
  createLoginPage,
  loginLogoOwner,
  validateLoginPage,
} from './login-page.mjs';
import { createLearn, learnOwner, validateLearn } from './learn.mjs';
import {
  createReferral,
  dailyCommission,
  validateReferralSettings,
} from './referral.mjs';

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
const take = createLimiter();
const auth = createAuth(db, take);
const columns = db
  .prepare('PRAGMA table_info(events)')
  .all()
  .map(column => column.name);
const eventColumns = {
  currency: "TEXT NOT NULL DEFAULT 'BDT'",
  note: "TEXT NOT NULL DEFAULT ''",
  reverses: 'INTEGER REFERENCES events(id)',
  user_id: 'INTEGER NOT NULL DEFAULT 0',
};
for (const [name, definition] of Object.entries(eventColumns)) {
  if (!columns.includes(name))
    db.exec(`ALTER TABLE events ADD COLUMN ${name} ${definition}`);
}
db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS events_reverses ON events(reverses);
  CREATE INDEX IF NOT EXISTS events_currency ON events(currency, id);
  CREATE INDEX IF NOT EXISTS events_user ON events(user_id, currency, id);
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
  db.prepare(`INSERT INTO events(kind,amount,stake,rate,status,time,currency,note,reverses,user_id)
  VALUES(?,?,?,?,?,?,?,?,?,?)`);
const addAudit = db.prepare(
  'INSERT INTO admin_audit(time,action,currency,detail) VALUES(?,?,?,?)',
);
const readAudit = db.prepare('SELECT * FROM admin_audit ORDER BY id DESC');
const management = createManagement(db, take, addAudit);
const adminSessions = createAdminSessions(db, pin);
const support = createSupport(db);
const chat = createChat(db);
const notices = createNotices(db);
const paymentPages = createPaymentPages(db);
const loginPage = createLoginPage(db);
const learn = createLearn(db);
const referral = createReferral(db);
const rateDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Dhaka',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const lastRateChange = db.prepare(
  "SELECT time FROM admin_audit WHERE action='Trade rate changed' ORDER BY id DESC LIMIT 1",
);
const readRateChanges = db.prepare(
  "SELECT time, detail FROM admin_audit WHERE action='Trade rate changed' ORDER BY time DESC, id DESC",
);
function rateHistory() {
  return readRateChanges.all().flatMap(({ time, detail }) => {
    const change =
      /^(-?\d+(?:\.\d+)?)% to (-?\d+(?:\.\d+)?)%(?: · by (.+))?$/.exec(detail);
    if (!change) return [];
    const [, from, to, actor] = change;
    const previous = Math.round(Number(from) * 100);
    const rate = Math.round(Number(to) * 100);
    return previous === rate
      ? []
      : [{ time, previous, rate, actor: actor ?? 'Administrator' }];
  });
}
function rateChangedToday(time = Date.now()) {
  const last = lastRateChange.get();
  return !!last && rateDay.format(last.time) === rateDay.format(time);
}
const readSettings = () =>
  validateSettings(
    JSON.parse(db.prepare('SELECT data FROM settings WHERE id=1').get().data),
  );

// User 0 holds the wallet that existed before accounts were added.
const originalWallet = { id: 0, name: 'Original demo wallet' };
const readUsers = db.prepare(`SELECT users.id, name, email, phone,
  (SELECT COUNT(*) FROM events WHERE user_id=users.id
    AND kind IN ('deposit','withdraw') AND status='pending') AS pending
  FROM users ORDER BY name COLLATE NOCASE, users.id`);

function targetUser(id) {
  if (id === 0) return originalWallet;
  const user =
    Number.isSafeInteger(id) &&
    db.prepare('SELECT id, name FROM users WHERE id=?').get(id);
  requireValue(user, 'Unknown user');
  return user;
}

db.exec(`CREATE TABLE IF NOT EXISTS wallet_photos (user_id INTEGER PRIMARY KEY, url TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS desk_profiles (currency TEXT PRIMARY KEY, name TEXT NOT NULL,
    title TEXT NOT NULL, market TEXT NOT NULL, photo TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS uploads (id TEXT PRIMARY KEY, user_id INTEGER NOT NULL,
    type TEXT NOT NULL, data BLOB NOT NULL, time INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS uploads_user ON uploads(user_id);
  CREATE TRIGGER IF NOT EXISTS remove_deleted_wallet_photo AFTER UPDATE OF deleted ON users
    WHEN NEW.deleted=1 BEGIN DELETE FROM wallet_photos WHERE user_id=NEW.id; END;
  CREATE TRIGGER IF NOT EXISTS remove_deleted_uploads AFTER UPDATE OF deleted ON users
    WHEN NEW.deleted=1 BEGIN DELETE FROM uploads WHERE user_id=NEW.id; END;`);
// Uploaded photos are served at /media/u/<id>.<ext>; ids are random.
const uploadPath = /^\/media\/u\/([a-f0-9]{32})\.(?:jpg|png|webp)$/;
const imageTypes = [
  [
    'image/jpeg',
    'jpg',
    bytes => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
  ],
  [
    'image/png',
    'png',
    bytes =>
      bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')),
  ],
  [
    'image/webp',
    'webp',
    bytes =>
      bytes.toString('latin1', 0, 4) === 'RIFF' &&
      bytes.toString('latin1', 8, 12) === 'WEBP',
  ],
];
const maxUpload = 2 * 1024 * 1024;
// Stores a photo for one owner (a user id, or a negative id for a trader desk),
// replacing that owner's previous upload, and returns its served path.
function storeImage(owner, image, link, keepOthers = false) {
  requireValue(
    typeof image === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(image),
    'Choose a photo to upload',
  );
  const bytes = Buffer.from(image, 'base64');
  requireValue(
    bytes.length > 0 && bytes.length <= maxUpload,
    'Use a photo up to 2 MB',
  );
  const match = imageTypes.find(([, , test]) => test(bytes));
  requireValue(match, 'Use a JPEG, PNG or WebP photo');
  const [type, ext] = match;
  const id = randomBytes(16).toString('hex');
  const url = `/media/u/${id}.${ext}`;
  db.exec('BEGIN IMMEDIATE');
  try {
    if (!keepOthers)
      db.prepare('DELETE FROM uploads WHERE user_id=?').run(owner);
    db.prepare('INSERT INTO uploads VALUES(?,?,?,?,?)').run(
      id,
      owner,
      type,
      bytes,
      Date.now(),
    );
    link(url);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
function saveUpload(user, image) {
  storeImage(user.id, image, url =>
    db
      .prepare(
        'INSERT INTO wallet_photos VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET url=excluded.url',
      )
      .run(user.id, url),
  );
}
// Trader desk photos are owned by a negative id per currency.
const deskOwner = currency => -1 - currencies.indexOf(currency);
const dropUnused = db.prepare(
  "DELETE FROM uploads WHERE user_id=? AND ? NOT LIKE '/media/u/' || id || '.%'",
);
const readUpload = db.prepare('SELECT type, data FROM uploads WHERE id=?');
const readPhoto = db.prepare('SELECT url FROM wallet_photos WHERE user_id=?');
const readDesk = db.prepare(
  'SELECT name,title,market,photo FROM desk_profiles WHERE currency=?',
);
for (const code of currencies) {
  db.prepare('INSERT OR IGNORE INTO desk_profiles VALUES(?,?,?,?,?)').run(
    code,
    'রাফি ইসলাম',
    'ডেমো ফরেক্স ট্রেডার',
    'EUR/USD',
    '/media/trader.jpg',
  );
}
function traderDetails(trader) {
  return ['name', 'title', 'market'].map(field => {
    const value = trader?.[field];
    requireValue(
      typeof value === 'string' &&
        value.trim().length > 0 &&
        value.length <= 80,
      'Enter a trader name, title and market of up to 80 characters each',
    );
    return value.trim();
  });
}
const saveTrader = db.prepare(
  'UPDATE desk_profiles SET name=?,title=?,market=?,photo=? WHERE currency=?',
);
function photoUrl(value, bundled) {
  requireValue(
    typeof value === 'string' && value.length <= 2048,
    'Enter a photo URL up to 2048 characters',
  );
  const url = value.trim();
  if (url && url !== bundled && !uploadPath.test(url)) {
    requireValue(
      URL.canParse(url) && new URL(url).protocol === 'https:',
      'Use an HTTPS photo URL',
    );
  }
  return url;
}
// Exchange rates: how many units of each currency one USDT buys, x10000.
db.exec(
  'CREATE TABLE IF NOT EXISTS fx (currency TEXT PRIMARY KEY, per_usdt INTEGER NOT NULL)',
);
const defaultFx = { BDT: 1220000, INR: 880000 };
for (const [code, value] of Object.entries(defaultFx))
  db.prepare('INSERT OR IGNORE INTO fx VALUES(?,?)').run(code, value);
const fxScale = 10000;
const precisionOf = { BDT: 2, USDT: 6, INR: 2 };
// Minor units as plain text, such as 25.00 or 1.5 for USDT.
function plainAmount(amount, currency) {
  const places = precisionOf[currency];
  const text = (amount / 10 ** places).toFixed(places);
  return places > 2 ? text.replace(/(\.\d\d\d*?)0+$/, '$1') : text;
}
function readFx() {
  const fx = { USDT: fxScale };
  for (const row of db.prepare('SELECT currency, per_usdt FROM fx').all())
    fx[row.currency] = row.per_usdt;
  return fx;
}
// Converts an amount in minor units of one currency into another's.
function convert(amount, from, to, fx) {
  if (from === to) return amount;
  const top = BigInt(amount) * 10n ** BigInt(precisionOf[to]) * BigInt(fx[to]);
  const bottom = 10n ** BigInt(precisionOf[from]) * BigInt(fx[from]);
  const sign = top < 0n ? -1n : 1n;
  return Number((sign * (sign * top * 2n + bottom)) / (2n * bottom));
}
const readUserEvents = db.prepare(
  'SELECT * FROM events WHERE user_id=? ORDER BY id DESC',
);
// Each user has one wallet. Entries keep the currency they were made in and
// are shown, and added up, in whichever currency is chosen, at the admin rate.
function walletTotals(events, currency, fx) {
  const sums = {};
  for (const code of currencies) {
    const ledger = events.filter(event => event.currency === code);
    if (!ledger.length) continue;
    for (const [key, value] of Object.entries(totals(ledger)))
      sums[key] = (sums[key] ?? 0) + convert(value, code, currency, fx);
  }
  const result = totals([]);
  for (const key of Object.keys(result)) result[key] = sums[key] ?? 0;
  // Converting each ledger separately can leave a rounding remainder.
  if (result.balance < 0 && result.balance >= -currencies.length)
    result.balance = 0;
  result.available = result.balance - result.reserved;
  if (result.available < 0 && result.available >= -currencies.length)
    result.available = 0;
  return result;
}
function state(currency, user) {
  const fx = readFx();
  const stored = readUserEvents.all(user.id);
  const events = stored.map(event => ({
    ...event,
    amount: convert(event.amount, event.currency, currency, fx),
    stake: convert(event.stake, event.currency, currency, fx),
    original: { amount: event.amount, currency: event.currency },
  }));
  const account = auth.account(user.id) ?? { email: '', phone: '', admin: 0 };
  return {
    ...walletTotals(stored, currency, fx),
    currency,
    userId: user.id,
    referCode: account.referCode ?? '',
    name: user.name,
    email: account.email,
    phone: account.phone,
    // Only accounts marked as admin see the Admin menu in the app.
    isAdmin: account.admin === 1,
    photo: readPhoto.get(user.id)?.url ?? '',
    trader: readDesk.get(currency),
    events,
    fx,
    settings: readSettings(),
    depositPage: paymentPages.read('deposit'),
    withdrawPage: paymentPages.read('withdraw'),
    learn: learn.shown(),
    rate: db.prepare('SELECT rate FROM config WHERE id=1').get().rate,
    rateChangedToday: rateChangedToday(),
  };
}

// A referrer's team: referred accounts, how many have deposited, and their
// total deposits in USDT minor units.
function teamOf(referrerId, fx) {
  const referred = referral.referredOf(referrerId);
  let active = 0;
  let deposit = 0;
  for (const id of referred) {
    const total = walletTotals(readUserEvents.all(id), 'USDT', fx).deposit;
    if (total > 0) {
      active++;
      deposit += total;
    }
  }
  return { invited: referred.length, active, deposit };
}
// Pays a referrer commission as USDT income in their wallet. Call inside a
// transaction; the payout key makes a second payment impossible.
function payReferral({
  key,
  kind,
  referrerId,
  referredId,
  amount,
  base,
  count,
  note,
  time,
}) {
  const event = insertEvent.run(
    'income',
    amount,
    0,
    0,
    'completed',
    time,
    'USDT',
    note,
    null,
    referrerId,
  );
  referral.record({
    key,
    kind,
    referrerId,
    referredId,
    eventId: Number(event.lastInsertRowid),
    amount,
    base,
    count,
    time,
  });
}
// What the app shows about the user's referrals, in the chosen currency.
function referralSummary(wallet) {
  const fx = readFx();
  const settings = referral.read();
  const team = teamOf(wallet.userId, fx);
  const ids = new Set(referral.payoutsOf(wallet.userId).map(p => p.event_id));
  // Commission entries, less any the admin reversed.
  const earned = wallet.events
    .filter(e => ids.has(e.id) || ids.has(e.reverses))
    .reduce((sum, e) => sum + e.amount, 0);
  return {
    ids,
    summary: {
      invited: team.invited,
      active: team.active,
      teamDeposit: convert(team.deposit, 'USDT', wallet.currency, fx),
      earned,
      depositBonus: convert(settings.depositBonus, 'USDT', wallet.currency, fx),
      depositMode: settings.depositMode,
      dailyMin: settings.dailyMin,
      dailyRate: settings.dailyRate,
    },
  };
}

// Daily referral commission: once per Dhaka day, every referrer with enough
// referred users who deposited earns the daily rate of their total deposits.
function payDailyReferrals(now = Date.now()) {
  const settings = referral.read();
  if (!settings.dailyRate || db.isTransaction) return null;
  const day = rateDay.format(now);
  const fx = readFx();
  db.exec('BEGIN IMMEDIATE');
  try {
    let paidTo = 0;
    let total = 0;
    for (const referrerId of referral.referrers()) {
      const key = `daily:${referrerId}:${day}`;
      if (referral.isPaid(key)) continue;
      const team = teamOf(referrerId, fx);
      if (team.active < settings.dailyMin) continue;
      const amount = dailyCommission(team.deposit, settings.dailyRate);
      if (!amount) continue;
      payReferral({
        key,
        kind: 'daily',
        referrerId,
        amount,
        base: team.deposit,
        count: team.active,
        note: `Referral daily commission ${day}: ${
          settings.dailyRate / 100
        }% of ${plainAmount(team.deposit, 'USDT')} USDT team deposits (${
          team.active
        } users)`,
        time: now,
      });
      paidTo++;
      total += amount;
    }
    if (paidTo)
      addAudit.run(
        now,
        'Referral daily commission paid',
        'USDT',
        `${day}: ${paidTo} referrers at ${
          settings.dailyRate / 100
        }%, total ${plainAmount(total, 'USDT')} USDT`,
      );
    db.exec('COMMIT');
    return { paidTo, total };
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK');
    console.error('Daily referral commission failed:', error.message);
    return null;
  }
}

function walletResponse(wallet, admin) {
  const { ids, summary } = referralSummary(wallet);
  wallet = {
    ...wallet,
    referral: summary,
    events: wallet.events.map(e =>
      ids.has(e.id) || ids.has(e.reverses) ? { ...e, referral: true } : e,
    ),
  };
  if (admin) {
    const { pending } = db
      .prepare(
        "SELECT COUNT(*) AS pending FROM events WHERE user_id=0 AND kind IN ('deposit','withdraw') AND status='pending'",
      )
      .get();
    return {
      ...wallet,
      audit: readAudit.all(),
      users: [{ ...originalWallet, pending }, ...readUsers.all()],
    };
  }
  return {
    ...wallet,
    support: support.own(wallet.userId),
    chatUnread: chat.unread(wallet.userId),
    notices: notices.recent(wallet.userId),
    events: wallet.events.map(({ note, ...entry }) => entry),
  };
}

const readAllEvents = db.prepare(
  'SELECT user_id, currency, kind, amount, status FROM events',
);
const readPending = db.prepare(`
  SELECT e.id,e.user_id,e.currency,e.amount,e.time,e.kind,e.note,
    COALESCE(u.name,'Original demo wallet') AS name
  FROM events e LEFT JOIN users u ON u.id=e.user_id
  WHERE e.kind=? AND e.status='pending' ORDER BY e.id
`);
// Wallet totals the admin can set directly, and the entry kind that moves each.
const editableTotals = {
  balance: 'adjustment',
  deposit: 'deposit',
  profit: 'trade',
  income: 'income',
  expense: 'expense',
  adjustment: 'adjustment',
  withdrawn: 'withdraw',
};
const editableLabels = {
  balance: 'Balance',
  deposit: 'Deposits',
  profit: 'Trading P/L',
  income: 'Other income',
  expense: 'Expenses',
  adjustment: 'Adjustments',
  withdrawn: 'Withdrawn',
};
// Accounts opened with a referral code, with the referrer when the code is a Refer No.
const readReferrals = db.prepare(`
  SELECT u.id, u.name, u.phone, u.time, u.referral AS code,
    u.refer_code AS referCode, r.id AS referrerId, r.name AS referrerName,
    r.phone AS referrerPhone, r.refer_code AS referrerCode
  FROM users u
  LEFT JOIN users r ON r.id = u.referred_by
  WHERE u.referral <> '' AND u.deleted = 0
  ORDER BY u.id DESC`);
// Each referrer's team and the commission paid to them, in USDT.
function referralTeams(fx) {
  const earned = new Map(
    referral.earnedByReferrer().map(r => [r.referrerId, r.earned]),
  );
  return referral.referrers().map(referrerId => ({
    referrerId,
    ...teamOf(referrerId, fx),
    earned: earned.get(referrerId) ?? 0,
  }));
}
function overview(actor) {
  const can = permission => !actor || actor.permissions.includes(permission);
  const pending = can('withdrawals') ? readPending.all('withdraw') : [];
  const pendingDeposits = can('deposits') ? readPending.all('deposit') : [];
  const fx = readFx();
  const result = {
    identity: actor
      ? { email: actor.email, permissions: actor.permissions }
      : null,
    permissions,
    users: [],
    pending,
    pendingDeposits,
    audit: can('audit') ? readAudit.all() : [],
    fx: can('trading') || can('overview') ? fx : undefined,
    settings: can('settings') || can('trading') ? readSettings() : undefined,
    depositPage: can('settings') ? paymentPages.read('deposit') : undefined,
    withdrawPage: can('settings') ? paymentPages.read('withdraw') : undefined,
    loginPage: can('settings') ? loginPage.read() : undefined,
    learn: can('settings') ? learn.read() : undefined,
    trader: can('settings')
      ? Object.fromEntries(currencies.map(code => [code, readDesk.get(code)]))
      : undefined,
    rate:
      can('trading') || can('overview')
        ? db.prepare('SELECT rate FROM config WHERE id=1').get().rate
        : undefined,
    rateChangedToday: can('trading') && rateChangedToday(),
    rateHistory: can('trading') ? rateHistory() : undefined,
    managers: actor ? undefined : management.list(),
    support: can('support') ? support.list() : [],
    referrals: can('users') ? readReferrals.all() : undefined,
    referralSettings:
      can('users') || can('settings') ? referral.read() : undefined,
    referralPayouts: can('users') ? referral.list() : undefined,
    referralTeams: can('users') ? referralTeams(fx) : undefined,
    chats: can('support') ? chat.conversations() : [],
    chatAuto: can('support') ? chat.autoSettings() : undefined,
    notices: can('notifications') ? notices.list(can('users')) : [],
  };
  if (!can('overview') && !can('users')) return result;
  const users = [
    {
      ...originalWallet,
      email: '',
      phone: '',
      blocked: 0,
      deleted: 0,
      admin: 0,
    },
    ...db
      .prepare(
        'SELECT id, name, email, phone, time, blocked, deleted, admin, refer_code AS referCode FROM users ORDER BY id DESC',
      )
      .all(),
  ];
  const groups = new Map();
  for (const event of readAllEvents.all()) {
    if (!groups.has(event.user_id)) groups.set(event.user_id, []);
    groups.get(event.user_id).push(event);
  }
  const wallets = users.map(user => ({
    ...user,
    wallets: Object.fromEntries(
      currencies.map(code => [
        code,
        walletTotals(groups.get(user.id) ?? [], code, fx),
      ]),
    ),
  }));
  if (can('users')) result.users = wallets;
  if (can('overview')) {
    result.summary = {
      accounts: users.filter(u => u.id && !u.deleted).length,
      blocked: users.filter(u => u.blocked && !u.deleted).length,
      wallets: Object.fromEntries(
        currencies.map(code => [
          code,
          Object.fromEntries(
            Object.keys(totals([])).map(key => [
              key,
              wallets.reduce((sum, user) => sum + user.wallets[code][key], 0),
            ]),
          ),
        ]),
      ),
    };
  }
  return result;
}

// Admin auto trade: trades every active wallet's available balance once at the
// current demo rate. The result is recorded as a normal demo trade, in BDT.
function autoTrade(requestId, actor) {
  requireValue(
    typeof requestId === 'string' && /^[a-z0-9-]{10,80}$/.test(requestId),
    'Invalid request identifier',
  );
  const token = `autotrade:${requestId}`;
  const standalone = !db.isTransaction;
  if (standalone) db.exec('BEGIN IMMEDIATE');
  try {
    const receipt = db
      .prepare('SELECT payload FROM receipts WHERE token=?')
      .get(token);
    if (receipt) {
      if (standalone) db.exec('COMMIT');
      return JSON.parse(receipt.payload);
    }
    const rate = db.prepare('SELECT rate FROM config WHERE id=1').get().rate;
    const settings = readSettings();
    requireValue(settings.features.trade, 'Trading is turned off');
    requireValue(rate !== 0, 'Set a trade rate other than 0% first');
    const wallets = [
      originalWallet,
      ...db
        .prepare('SELECT id, name FROM users WHERE deleted=0 AND blocked=0')
        .all(),
    ];
    const time = Date.now();
    let users = 0;
    let total = 0;
    for (const wallet of wallets) {
      const { available } = state('BDT', wallet);
      if (available <= 0) continue;
      const result = settleTrade(available, rate);
      if (result === 0) continue;
      insertEvent.run(
        'trade',
        result,
        available,
        rate,
        'completed',
        time,
        'BDT',
        'Auto trade by admin',
        null,
        wallet.id,
      );
      users++;
      total += result;
    }
    const summary = { ok: true, users, total, rate };
    addAudit.run(
      time,
      'Auto trade run',
      'BDT',
      `${users} wallets at ${rate / 100}%, total ${total / 100} BDT${
        actor ? ` · by ${actor}` : ''
      }`,
    );
    db.prepare('INSERT INTO receipts VALUES(?,?)').run(
      token,
      JSON.stringify(summary),
    );
    if (standalone) db.exec('COMMIT');
    return summary;
  } catch (error) {
    if (standalone && db.isTransaction) db.exec('ROLLBACK');
    throw error;
  }
}

// Console files are read again on every request, so design changes show up
// on reload without restarting the server. If a read fails (for example while
// an editor is saving), the last good copy is served.
const consoleFile = (name, type) => {
  const path = new URL(`./console/${name}`, import.meta.url);
  let last = readFileSync(path);
  return {
    type,
    get body() {
      try {
        last = readFileSync(path);
      } catch {}
      return last;
    },
  };
};
const consoleFiles = {
  '/media/profile.jpg': {
    type: 'image/jpeg',
    body: readFileSync(new URL('./media/profile.jpg', import.meta.url)),
  },
  '/media/trader.jpg': {
    type: 'image/jpeg',
    body: readFileSync(new URL('./media/trader.jpg', import.meta.url)),
  },
  '/console': consoleFile('index.html', 'text/html; charset=utf-8'),
  '/console/app.js': consoleFile('app.js', 'text/javascript; charset=utf-8'),
  '/console/style.css': consoleFile('style.css', 'text/css; charset=utf-8'),
};
// The page links its script and styles with a version taken from their
// contents, so a browser or CDN copy kept from before an update is never used.
const consoleAssetVersion = (route) =>
  createHash('sha256')
    .update(consoleFiles[route].body)
    .digest('hex')
    .slice(0, 12);
const consolePage = (file) =>
  file.body
    .toString('utf8')
    .replace(
      /(["'])(\/console\/(?:app\.js|style\.css))\1/g,
      (_, quote, route) =>
        `${quote}${route}?v=${consoleAssetVersion(route)}${quote}`,
    );
function sendConsole(res, file) {
  const body =
    file === consoleFiles['/console'] ? consolePage(file) : file.body;
  res.writeHead(200, {
    'Content-Type': file.type,
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy':
      "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
  });
  res.end(body);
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
    const route = url.pathname === '/console/' ? '/console' : url.pathname;
    const file = req.method === 'GET' && consoleFiles[route];
    if (file) return sendConsole(res, file);
    const chatFile =
      req.method === 'GET' &&
      /^\/media\/c\/([a-f0-9]{32})\.(?:jpg|png|webp|pdf)$/.exec(route);
    if (chatFile) {
      take('ip:' + clientAddress(req), 300, 60000);
      const file = chat.file(chatFile[1]);
      if (!file) throw new HttpError(404, 'File not found');
      res.writeHead(200, {
        'Content-Type': file.type,
        'Cache-Control': 'private, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
      });
      return res.end(Buffer.from(file.data));
    }
    const uploaded = req.method === 'GET' && uploadPath.exec(route);
    if (uploaded) {
      take('ip:' + clientAddress(req), 300, 60000);
      const image = readUpload.get(uploaded[1]);
      if (!image) throw new HttpError(404, 'Photo not found');
      res.writeHead(200, {
        'Content-Type': image.type,
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
      });
      return res.end(Buffer.from(image.data));
    }
    const admin = route.startsWith('/admin/');
    const managerLogin =
      route === '/admin/manager/login' && req.method === 'POST';
    let actor;
    let adminSession;
    const address = clientAddress(req);
    let sessionUser = admin ? undefined : auth.user(req);
    if (sessionUser) take('user:' + sessionUser.id, 120, 60000);
    else if (!admin) take('ip:' + address, 300, 60000);
    if (admin && !managerLogin) {
      if (
        !req.headers['x-admin-pin'] &&
        req.headers.authorization?.startsWith('Bearer admin_')
      ) {
        adminSession = adminSessions.get(req);
        if (!adminSession) throw new HttpError(401, 'Admin session expired');
      } else if (
        !req.headers['x-admin-pin'] &&
        req.headers.authorization?.startsWith('Bearer manager_')
      ) {
        actor = management.session(req);
        if (!actor) throw new HttpError(401, 'Manager session expired');
      } else {
        const refund = req.headers['x-admin-pin']
          ? take('admin:' + address, 5, 15 * 60000)
          : () => {};
        const actual = Buffer.from(String(req.headers['x-admin-pin'] || ''));
        const expected = Buffer.from(pin);
        if (
          actual.length !== expected.length ||
          !timingSafeEqual(actual, expected)
        )
          throw new HttpError(403, 'Incorrect admin key');
        refund();
      }
    }

    // Photo uploads arrive as base64, so they get a larger limit.
    const limit =
      (route === '/profile/upload' && sessionUser) ||
      (route === '/admin/trader/upload' && admin) ||
      (route === '/admin/deposit-page/upload' && admin) ||
      (route === '/admin/login-page/upload' && admin) ||
      (route === '/admin/learn/upload' && admin) ||
      // Five pages of text, which may be in Bangla (3 bytes a letter).
      (route === '/admin/learn' && admin) ||
      (route === '/chat' && sessionUser) ||
      (route === '/admin/chat' && admin)
        ? 3 * 1024 * 1024
        : 8192;
    requireValue(
      !(Number(req.headers['content-length']) >= limit),
      'Request too large',
    );
    let body = '';
    for await (const chunk of req) {
      body += chunk;
      requireValue(body.length < limit, 'Request too large');
    }
    const data = JSON.parse(body || '{}');
    if (route.startsWith('/auth/')) {
      requireValue(req.method === 'POST', 'Unknown request');
      if (route === '/auth/logout') return respond(res, 200, auth.logout(req));
      // The sign-in page reads its logo and texts before anyone signs in.
      if (route === '/auth/login-page')
        return respond(res, 200, loginPage.read());
      requireValue(
        [
          '/auth/login',
          '/auth/register',
          '/auth/referral',
          '/auth/demo',
        ].includes(route),
        'Unknown request',
      );
      return respond(res, 200, await auth.enter(route, data, address));
    }
    if (!admin && sessionUser) sessionUser = auth.user(req);
    if (!admin && !sessionUser) throw new HttpError(401, 'Please sign in');
    if (managerLogin)
      return respond(res, 200, await management.login(data, address));
    if (adminSession && !adminSessions.get(req))
      throw new HttpError(401, 'Admin session expired');
    if (route === '/admin/session' && req.method === 'POST') {
      if (!req.headers['x-admin-pin'])
        throw new HttpError(403, 'Enter the admin key to open a session');
      return respond(res, 200, adminSessions.start());
    }
    if (route === '/admin/logout' && req.method === 'POST') {
      if (actor) management.logout(actor);
      if (adminSession) adminSessions.end(adminSession);
      return respond(res, 200, { ok: true });
    }
    if (actor) {
      actor = management.session(req);
      if (!actor) throw new HttpError(401, 'Manager session expired');
      if (route === '/admin/manager/logout' && req.method === 'POST') {
        management.logout(actor);
        return respond(res, 200, { ok: true });
      }
      if (route !== '/admin/overview') {
        const kind =
          route === '/admin/review' && Number.isSafeInteger(data.id)
            ? db.prepare('SELECT kind FROM events WHERE id=?').get(data.id)
                ?.kind
            : undefined;
        management.authorize(actor, route, kind);
      }
    }
    if (route === '/admin/overview' && req.method === 'GET')
      return respond(res, 200, overview(actor));
    if (route === '/admin/managers' && req.method === 'POST') {
      await management.save(data);
      return respond(res, 200, { ok: true });
    }
    if (route === '/admin/support' && req.method === 'POST') {
      const time = Date.now();
      db.exec('BEGIN IMMEDIATE');
      support.update(data);
      addAudit.run(
        time,
        'Support request updated',
        'BDT',
        `Request #${data.id}: ${data.status}${
          actor ? ` · by ${actor.email}` : ''
        }`,
      );
      db.exec('COMMIT');
      return respond(res, 200, { ok: true });
    }
    if (route === '/admin/chats' && req.method === 'GET')
      return respond(res, 200, { chats: chat.conversations() });
    if (route === '/admin/chat/auto' && req.method === 'POST') {
      chat.saveAuto(data);
      addAudit.run(
        Date.now(),
        'Chat auto replies updated',
        'BDT',
        `${data.enabled ? 'On' : 'Off'} · by ${
          actor?.email ?? 'Administrator'
        }`,
      );
      return respond(res, 200, { chatAuto: chat.autoSettings() });
    }
    if (route === '/admin/chat') {
      const id = targetUser(
        Number(data.userId ?? url.searchParams.get('userId')),
      ).id;
      const author = actor?.email ?? 'Administrator';
      if (req.method === 'POST' && data.end === true) {
        if (chat.end(id, author))
          addAudit.run(
            Date.now(),
            'Chat ended',
            'BDT',
            `User #${id} · by ${author}`,
          );
      } else if (req.method === 'POST') chat.reply(id, data, author);
      const since = Number(data.after ?? url.searchParams.get('after') ?? 0);
      return respond(res, 200, chat.forSupport(id, since));
    }
    if (route === '/admin/notices' && req.method === 'GET') {
      if (actor && !actor.permissions.includes('users'))
        throw new HttpError(403, 'User access is required to choose a recipient');
      return respond(res, 200, {
        recipients: notices.recipients(url.searchParams.get('q')),
      });
    }
    if (route === '/admin/notice' && req.method === 'POST') {
      const author = actor?.email ?? 'Administrator';
      const includeDirect = !actor || actor.permissions.includes('users');
      if (data.recipientId !== undefined && !includeDirect)
        throw new HttpError(403, 'User access is required to choose a recipient');
      db.exec('BEGIN IMMEDIATE');
      try {
        if (data.deleteId !== undefined) {
          if (notices.remove(data.deleteId, includeDirect))
            addAudit.run(
              Date.now(),
              'Notification deleted',
              'BDT',
              `#${data.deleteId} · by ${author}`,
            );
        } else if (notices.add(data, author)) {
          const recipient =
            data.recipientId === undefined ? 'all users' : `user #${data.recipientId}`;
          addAudit.run(
            Date.now(),
            'Notification sent',
            'BDT',
            `${data.title} · to ${recipient} · by ${author}`,
          );
        }
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      return respond(res, 200, { notices: notices.list(includeDirect) });
    }
    if (route === '/chat' && !admin) {
      if (req.method === 'POST') chat.send(sessionUser.id, data);
      const since = Number(data.after ?? url.searchParams.get('after') ?? 0);
      return respond(res, 200, chat.forUser(sessionUser.id, since));
    }
    const user = admin
      ? targetUser(Number(data.userId ?? url.searchParams.get('userId') ?? 0))
      : sessionUser;
    const currency = data.currency ?? url.searchParams.get('currency') ?? 'BDT';
    requireValue(currencies.includes(currency), 'Choose a supported currency');
    if (route === '/support' && req.method === 'POST') {
      support.add(user, data);
      return respond(res, 200, walletResponse(state(currency, user), false));
    }
    const response = (wallet, extra = {}) => ({
      ...(actor ? { ok: true } : walletResponse(wallet, admin)),
      ...extra,
    });
    if (req.method === 'GET') {
      requireValue(
        route === '/wallet' || route === '/admin/audit',
        'Unknown request',
      );
      const wallet = walletResponse(state(currency, user), admin);
      if (actor) {
        // Account details do not grant access to the global audit log.
        delete wallet.audit;
      }
      return respond(res, 200, wallet);
    }
    requireValue(req.method === 'POST', 'Unknown request');
    if (route === '/admin/unlock')
      return respond(res, 200, walletResponse(state(currency, user), true));

    if (route === '/profile/photo') {
      db.prepare(
        'INSERT INTO wallet_photos VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET url=excluded.url',
      ).run(user.id, photoUrl(data.photo, '/media/profile.jpg'));
      // Drop an uploaded photo once the profile no longer points at it.
      dropUnused.run(user.id, readPhoto.get(user.id)?.url ?? '');
      return respond(res, 200, walletResponse(state(currency, user), false));
    }
    if (route === '/profile/upload' && !admin) {
      saveUpload(user, data.image);
      return respond(res, 200, walletResponse(state(currency, user), false));
    }
    if (route === '/profile' && !admin) {
      const updated = auth.updateProfile(user, data);
      return respond(res, 200, walletResponse(state(currency, updated), false));
    }
    if (route === '/profile/password' && !admin) {
      await auth.changePassword(req, user, data);
      return respond(res, 200, walletResponse(state(currency, user), false));
    }
    if (route === '/admin/deposit-page/upload') {
      // Stores a logo; the console puts its address in the page before saving.
      let url = '';
      storeImage(logoOwner, data.image, link => (url = link), true);
      return respond(res, 200, { url });
    }
    if (route === '/admin/deposit-page') {
      // data.kind picks the page; older consoles only sent the deposit page.
      const kind = data.kind ?? 'deposit';
      const page = validatePage(kind, data.page, logo => photoUrl(logo, ''));
      paymentPages.write(kind, page);
      // Drop uploaded logos neither page uses any more.
      const used = paymentPages
        .logos()
        .map(url => uploadPath.exec(url)?.[1])
        .filter(Boolean);
      db.prepare(
        `DELETE FROM uploads WHERE user_id=? AND id NOT IN (${used
          .map(() => '?')
          .join(',')})`,
      ).run(logoOwner, ...used);
      addAudit.run(
        Date.now(),
        kind === 'withdraw' ? 'Withdraw page updated' : 'Deposit page updated',
        currency,
        actor?.email ?? '',
      );
      return respond(res, 200, { [`${kind}Page`]: paymentPages.read(kind) });
    }
    if (route === '/admin/learn/upload') {
      // Stores a picture; the console puts its address in a card before saving.
      let url = '';
      storeImage(learnOwner, data.image, link => (url = link), true);
      return respond(res, 200, { url });
    }
    if (route === '/admin/learn') {
      learn.write(validateLearn(data.learn, image => photoUrl(image, '')));
      // Drop uploaded pictures no card uses any more.
      const used = learn
        .images()
        .map(url => uploadPath.exec(url)?.[1])
        .filter(Boolean);
      db.prepare(
        `DELETE FROM uploads WHERE user_id=? AND id NOT IN (${used
          .map(() => '?')
          .join(',')})`,
      ).run(learnOwner, ...used);
      addAudit.run(
        Date.now(),
        'Learn section updated',
        currency,
        actor?.email ?? '',
      );
      return respond(res, 200, { learn: learn.read() });
    }
    if (route === '/admin/referral') {
      const before = referral.read();
      const settings = validateReferralSettings(data.referral);
      referral.write(settings);
      const changes = Object.keys(settings)
        .filter(key => settings[key] !== before[key])
        .map(key => `${key}: ${before[key]} → ${settings[key]}`);
      if (changes.length)
        addAudit.run(
          Date.now(),
          'Referral commission changed',
          'USDT',
          changes.join('; ') + (actor ? ` · by ${actor.email}` : ''),
        );
      // A newly set daily rate starts paying today.
      payDailyReferrals();
      return respond(res, 200, { referralSettings: referral.read() });
    }
    if (route === '/admin/login-page/upload') {
      // Stores a logo; the console puts its address in the page before saving.
      let url = '';
      storeImage(loginLogoOwner, data.image, link => (url = link), true);
      return respond(res, 200, { url });
    }
    if (route === '/admin/login-page') {
      const page = validateLoginPage(data.page, logo => photoUrl(logo, ''));
      loginPage.write(page);
      // Drop uploaded logos the login page no longer uses.
      const used = loginPage
        .logos()
        .map(url => uploadPath.exec(url)?.[1])
        .filter(Boolean);
      db.prepare(
        `DELETE FROM uploads WHERE user_id=? AND id NOT IN (${used
          .map(() => '?')
          .join(',')})`,
      ).run(loginLogoOwner, ...used);
      addAudit.run(
        Date.now(),
        'Login page updated',
        currency,
        actor?.email ?? '',
      );
      return respond(res, 200, { loginPage: loginPage.read() });
    }
    if (route === '/admin/trader/upload') {
      const fields =
        data.trader === undefined
          ? traderDetails(readDesk.get(currency))
          : traderDetails(data.trader);
      storeImage(deskOwner(currency), data.image, url =>
        saveTrader.run(...fields, url, currency),
      );
      addAudit.run(
        Date.now(),
        'Trader photo uploaded',
        currency,
        actor?.email ?? '',
      );
      return respond(
        res,
        200,
        response(state(currency, user), { trader: readDesk.get(currency) }),
      );
    }
    if (route === '/admin/autotrade') {
      // Also returns the selected wallet, so the app can show the new state.
      const summary = autoTrade(data.requestId, actor?.email);
      return respond(
        res,
        200,
        response(state(currency, user), { autoTrade: summary }),
      );
    }
    if (route === '/admin/user') {
      const authorizeChange = () => {
        if (!actor) return;
        const current = management.session(req);
        if (!current) throw new HttpError(401, 'Manager session expired');
        management.authorize(current, route);
        if (
          auth.account(user.id)?.admin ||
          ['grant-admin', 'revoke-admin'].includes(data.action)
        )
          throw new HttpError(
            403,
            'Only the administrator can manage admin accounts',
          );
      };
      authorizeChange();
      await auth.manage(
        user,
        data,
        label =>
          addAudit.run(
            Date.now(),
            label,
            currency,
            `User #${user.id}${actor ? ` · by ${actor.email}` : ''}`,
          ),
        authorizeChange,
      );
      return respond(res, 200, { ok: true });
    }

    const requestId = data.requestId;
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
      data.fx,
      ...(route === '/admin/trader' ? [data.trader] : []),
      ...(route === '/deposit' && data.orderId !== undefined
        ? [data.orderId]
        : []),
      ...(route === '/withdraw' && data.account !== undefined
        ? [data.method, data.account]
        : []),
      ...(route === '/admin/rate' && data.apply ? ['apply'] : []),
    ]);
    db.exec('BEGIN IMMEDIATE');
    // Request identifiers are scoped to each user.
    const token = user.id === 0 ? requestId : `${user.id}:${requestId}`;
    const autoTradeId = () =>
      'rate-' +
      createHash('sha256')
        .update(token ?? randomBytes(16))
        .digest('hex');
    if (requestId !== undefined) {
      requireValue(
        typeof requestId === 'string' && /^[a-z0-9-]{10,80}$/.test(requestId),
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
        const run =
          route === '/admin/rate' &&
          data.apply &&
          db
            .prepare('SELECT payload FROM receipts WHERE token=?')
            .get(`autotrade:${autoTradeId()}`);
        const extra = run ? { autoTrade: JSON.parse(run.payload) } : {};
        return respond(res, 200, response(state(currency, user), extra));
      }
    }
    const s = state(currency, user);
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
        options.currency ?? currency,
        options.note ?? '',
        options.reverses ?? null,
        user.id,
      );
    const audit = (action, detail) => {
      const global = [
        '/admin/rate',
        '/admin/settings',
        '/admin/fx',
        '/admin/trader',
      ].includes(route);
      addAudit.run(
        time,
        action,
        currency,
        (global ? detail : `User #${user.id}: ${detail}`) +
          (actor ? ` · by ${actor.email}` : ''),
      );
    };
    let autoTradeResult;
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
      // Older apps send no order ID; the new deposit page always does.
      const orderId =
        data.orderId === undefined ? '' : String(data.orderId).trim();
      requireValue(
        data.orderId === undefined ||
          (typeof data.orderId === 'string' &&
            orderId.length > 0 &&
            orderId.length <= 80),
        'Enter the order ID of your payment',
      );
      record('deposit', amount, 'pending', {
        note: orderId ? `Order ID: ${orderId}` : '',
      });
    } else if (route === '/trade' || route === '/withdraw') {
      requireValue(
        Number.isSafeInteger(amount) && amount > 0 && amount <= s.available,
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
      } else {
        // The commission is taken from the amount; the user receives the rest.
        const page = paymentPages.read('withdraw');
        const rate = page.commission ?? 0;
        const fee = commissionOf(amount, rate);
        // Where to send the money. Older apps send no account; the new
        // withdraw page always does, with one of the page's payment methods
        // when the admin has listed any.
        const account =
          data.account === undefined ? '' : String(data.account).trim();
        requireValue(
          data.account === undefined ||
            (typeof data.account === 'string' &&
              account.length > 0 &&
              account.length <= 80),
          'Enter the account number to receive the money',
        );
        const method =
          typeof data.method === 'string' ? data.method.trim() : '';
        requireValue(
          data.account === undefined ||
            (page.methods.length === 0 && !method) ||
            page.methods.some(m => m.name === method),
          'Choose how you want to receive the money',
        );
        const payTo = account
          ? `Pay to: ${method ? `${method} ` : ''}${account}`
          : '';
        const fees = rate
          ? `Commission ${rate / 100}%: ${plainAmount(
              fee,
              currency,
            )} ${currency} · Pay out: ${plainAmount(
              amount - fee,
              currency,
            )} ${currency}`
          : '';
        record('withdraw', amount, 'pending', {
          note: [payTo, fees].filter(Boolean).join(' · '),
        });
      }
    } else if (route === '/admin/rate') {
      requireValue(
        Number.isInteger(data.rate) && Math.abs(data.rate) <= 10000,
        'Use a rate between −100% and 100%',
      );
      requireValue(data.rate !== s.rate, 'Enter a different trade rate');
      if (rateChangedToday(time))
        throw new HttpError(
          409,
          'The trade rate can only change once per day (Dhaka time)',
        );
      db.prepare('UPDATE config SET rate=? WHERE id=1').run(data.rate);
      audit('Trade rate changed', `${s.rate / 100}% to ${data.rate / 100}%`);
      if (data.apply === true && data.rate !== 0)
        autoTradeResult = autoTrade(autoTradeId(), actor?.email);
    } else if (route === '/admin/fx') {
      const before = readFx();
      for (const code of Object.keys(defaultFx)) {
        const value = data.fx?.[code];
        requireValue(
          Number.isSafeInteger(value) && value > 0 && value <= 1e12,
          'Enter a positive exchange rate for each currency',
        );
      }
      for (const code of Object.keys(defaultFx))
        db.prepare('UPDATE fx SET per_usdt=? WHERE currency=?').run(
          data.fx[code],
          code,
        );
      audit(
        'Exchange rate changed',
        Object.keys(defaultFx)
          .map(
            code =>
              `1 USDT = ${before[code] / fxScale} → ${
                data.fx[code] / fxScale
              } ${code}`,
          )
          .join('; '),
      );
    } else if (route === '/admin/trader') {
      const trader = data.trader;
      saveTrader.run(
        ...traderDetails(trader),
        photoUrl(trader.photo, '/media/trader.jpg'),
        currency,
      );
      dropUnused.run(deskOwner(currency), readDesk.get(currency).photo);
      audit('Trader profile updated', trader.name.trim());
    } else if (route === '/admin/settings') {
      const settings = validateSettings(data.settings, s.settings);
      if (data.previousSettings !== undefined) {
        requireValue(
          JSON.stringify(
            validateSettings(data.previousSettings, s.settings),
          ) === JSON.stringify(s.settings),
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
      const entry = s.events.find(event => event.id === data.id);
      requireValue(
        entry &&
          ['deposit', 'withdraw'].includes(entry.kind) &&
          entry.status === 'pending',
        'Request already reviewed or unavailable',
      );
      if (entry.kind === 'withdraw' && data.status === 'approved') {
        const original = entry.original;
        requireValue(
          state(original.currency, user).balance >= original.amount,
          'The wallet no longer has enough funds for this withdrawal',
        );
      }
      db.prepare('UPDATE events SET status=? WHERE id=?').run(
        data.status,
        data.id,
      );
      audit(
        (entry.kind === 'deposit' ? 'Deposit ' : 'Withdrawal ') + data.status,
        `Transaction #${data.id}`,
      );
      const owed =
        entry.kind === 'deposit' &&
        data.status === 'approved' &&
        referral.depositCommission(user.id, data.id);
      if (owed) {
        payReferral({
          key: `deposit:${data.id}`,
          kind: 'deposit',
          referrerId: owed.referrer.id,
          referredId: user.id,
          amount: owed.amount,
          // The deposit, in USDT like the commission.
          base: convert(
            entry.original.amount,
            entry.original.currency,
            'USDT',
            readFx(),
          ),
          note: `Referral commission: deposit #${data.id} by ${
            user.name || `User #${user.id}`
          }`,
          time,
        });
        addAudit.run(
          time,
          'Referral commission paid',
          'USDT',
          `User #${owed.referrer.id}: ${plainAmount(
            owed.amount,
            'USDT',
          )} USDT for deposit #${data.id} of User #${user.id}`,
        );
      }
    } else if (route === '/admin/balance') {
      // Sets one wallet total to an exact value with a single entry of the
      // matching kind. The change is worked out from the current totals, so a
      // stale screen cannot double-apply it, and every other total follows.
      const field = data.field ?? 'balance';
      const kind = editableTotals[field];
      requireValue(kind, 'Choose a wallet total to edit');
      const target = data.value ?? data.balance;
      requireValue(
        Number.isSafeInteger(target) &&
          (target >= 0 || field === 'profit' || field === 'adjustment'),
        'Enter an amount of 0 or more',
      );
      requireValue(
        note.length <= 200,
        'Enter a reason of up to 200 characters',
      );
      const change = target - s[field];
      requireValue(change !== 0, 'The amount is already this value');
      const result = record(kind, change, 'completed', {
        note: note || 'Edited by admin',
      });
      audit(
        `${editableLabels[field]} edited`,
        `${kind} #${result.lastInsertRowid}: ${s[field]} → ${target}${
          note ? ` (${note})` : ''
        }`,
      );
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
        const result = record(
          entry.kind,
          -entry.original.amount,
          entry.status,
          { note, reverses: entry.id, currency: entry.original.currency },
        );
        audit(
          'Transaction reversed',
          `#${entry.id} offset by #${result.lastInsertRowid}: ${note}`,
        );
      }
    } else throw Error('Unknown action');

    const next = state(currency, user);
    requireValue(
      next.balance >= 0 &&
        (!['/admin/entry', '/admin/reverse', '/admin/balance'].includes(
          route,
        ) ||
          next.available >= 0 ||
          next.available >= s.available),
      'This change would leave insufficient wallet funds',
    );
    if (requestId !== undefined)
      db.prepare('INSERT INTO receipts VALUES(?,?)').run(token, payload);
    db.exec('COMMIT');
    respond(
      res,
      200,
      response(next, autoTradeResult ? { autoTrade: autoTradeResult } : {}),
    );
  } catch (e) {
    if (db.isTransaction) db.exec('ROLLBACK');
    respond(res, e.status ?? 400, { error: e.message });
  }
});
// Daily referral commission is checked every 10 minutes and paid once per
// Dhaka day, starting at the first check after midnight.
payDailyReferrals();
setInterval(() => payDailyReferrals(), 10 * 60000).unref();
server.listen(port, '127.0.0.1', () =>
  console.log(
    'Cash demo on port',
    server.address().port,
    process.env.CASH_ADMIN_PIN
      ? '(configured admin key)'
      : '• Admin key: ' + pin,
  ),
);
