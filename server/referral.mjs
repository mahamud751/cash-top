import { requireValue } from './accounting.mjs';

// Referral commission, paid into the referrer's wallet as USDT income.
//
// Deposit commission: when the admin approves a deposit request of a referred
// user, the referrer receives a fixed USDT amount. In "first" mode only the
// referred user's first approved deposit pays; in "every" mode each one does.
//
// Daily commission: a referrer with at least dailyMin referred users who have
// deposited receives, once per Dhaka day, dailyRate of those users' total
// deposits.
//
// Each payout has a unique key (deposit:<event id> or daily:<referrer>:<day>),
// so a payout can never be made twice, even if the admin later reverses it.
export const defaultReferralSettings = {
  // USDT in minor units (6 decimals); 0 turns deposit commission off.
  depositBonus: 0,
  depositMode: 'first',
  // Referred users with a deposit needed for the daily commission.
  dailyMin: 50,
  // Basis points per day (100 = 1%); 0 turns daily commission off.
  dailyRate: 0,
};
export const maxDepositBonus = 1000 * 1e6;
export const maxDailyRate = 1000;

export function validateReferralSettings(value) {
  const settings = { ...defaultReferralSettings, ...(value ?? {}) };
  requireValue(
    Number.isSafeInteger(settings.depositBonus) &&
      settings.depositBonus >= 0 &&
      settings.depositBonus <= maxDepositBonus,
    'Enter a deposit commission from 0 to 1,000 USDT',
  );
  requireValue(
    ['first', 'every'].includes(settings.depositMode),
    'Choose which deposits pay commission',
  );
  requireValue(
    Number.isSafeInteger(settings.dailyMin) &&
      settings.dailyMin >= 1 &&
      settings.dailyMin <= 100000,
    'Enter a referral count from 1 to 100,000',
  );
  requireValue(
    Number.isInteger(settings.dailyRate) &&
      settings.dailyRate >= 0 &&
      settings.dailyRate <= maxDailyRate,
    'Enter a daily commission from 0% to 10%',
  );
  return {
    depositBonus: settings.depositBonus,
    depositMode: settings.depositMode,
    dailyMin: settings.dailyMin,
    dailyRate: settings.dailyRate,
  };
}

// rate (basis points) of amount, rounded half up; amounts are never negative.
export function dailyCommission(amount, rate) {
  if (amount <= 0 || rate <= 0) return 0;
  return Number((BigInt(amount) * BigInt(rate) + 5000n) / 10000n);
}

export function createReferral(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS referral_settings (id INTEGER PRIMARY KEY, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS referral_payouts (
      id INTEGER PRIMARY KEY, key TEXT NOT NULL UNIQUE, kind TEXT NOT NULL,
      referrer_id INTEGER NOT NULL, referred_id INTEGER, event_id INTEGER NOT NULL,
      amount INTEGER NOT NULL, base INTEGER NOT NULL DEFAULT 0,
      count INTEGER NOT NULL DEFAULT 0, time INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS referral_payouts_referrer ON referral_payouts(referrer_id);
    CREATE INDEX IF NOT EXISTS referral_payouts_referred ON referral_payouts(referred_id, kind);`);
  db.prepare('INSERT OR IGNORE INTO referral_settings VALUES(1,?)').run(
    JSON.stringify(defaultReferralSettings),
  );
  const read = () =>
    validateReferralSettings(
      JSON.parse(
        db.prepare('SELECT data FROM referral_settings WHERE id=1').get().data,
      ),
    );
  const write = settings =>
    db
      .prepare('UPDATE referral_settings SET data=? WHERE id=1')
      .run(JSON.stringify(settings));
  const paid = db.prepare('SELECT id FROM referral_payouts WHERE key=?');
  const insert = db.prepare(`INSERT INTO referral_payouts
    (key,kind,referrer_id,referred_id,event_id,amount,base,count,time)
    VALUES(?,?,?,?,?,?,?,?,?)`);
  const referrerOf = db.prepare(
    'SELECT r.id, r.name FROM users u JOIN users r ON r.id=u.referred_by WHERE u.id=? AND r.deleted=0 AND r.blocked=0',
  );
  const earlierApproved = db.prepare(
    "SELECT COUNT(*) AS n FROM events WHERE user_id=? AND kind='deposit' AND status='approved' AND id<>?",
  );
  const depositPaidFor = db.prepare(
    "SELECT COUNT(*) AS n FROM referral_payouts WHERE referred_id=? AND kind='deposit'",
  );
  const earnedBy = db.prepare(
    'SELECT event_id, amount FROM referral_payouts WHERE referrer_id=?',
  );
  const list = db.prepare(`SELECT p.id, p.kind, p.referrer_id AS referrerId,
      r.name AS referrerName, p.referred_id AS referredId, u.name AS referredName,
      p.event_id AS eventId, p.amount, p.base, p.count, p.time
    FROM referral_payouts p
    LEFT JOIN users r ON r.id=p.referrer_id
    LEFT JOIN users u ON u.id=p.referred_id
    ORDER BY p.id DESC LIMIT 500`);
  const totalsByReferrer = db.prepare(
    'SELECT referrer_id AS referrerId, SUM(amount) AS earned FROM referral_payouts GROUP BY referrer_id',
  );
  const referrers = db.prepare(
    'SELECT id FROM users WHERE deleted=0 AND blocked=0 AND id IN (SELECT referred_by FROM users WHERE referred_by IS NOT NULL)',
  );
  const referredOf = db.prepare(
    'SELECT id FROM users WHERE referred_by=? AND deleted=0',
  );
  return {
    read,
    write,
    list: () => list.all(),
    earnedByReferrer: () => totalsByReferrer.all(),
    referrers: () => referrers.all().map(row => row.id),
    referredOf: id => referredOf.all(id).map(row => row.id),
    // A referrer's payouts with the event that holds each.
    payoutsOf: id => earnedBy.all(id),
    isPaid: key => !!paid.get(key),
    // The referrer owed commission when this deposit is approved, with its
    // amount, or null. Call inside the transaction that approves the deposit.
    depositCommission(userId, depositId) {
      const settings = read();
      if (!settings.depositBonus) return null;
      const referrer = referrerOf.get(userId);
      if (!referrer || referrer.id === userId) return null;
      if (paid.get(`deposit:${depositId}`)) return null;
      if (
        settings.depositMode === 'first' &&
        (earlierApproved.get(userId, depositId).n > 0 ||
          depositPaidFor.get(userId).n > 0)
      )
        return null;
      return { referrer, amount: settings.depositBonus };
    },
    record(payout) {
      insert.run(
        payout.key,
        payout.kind,
        payout.referrerId,
        payout.referredId ?? null,
        payout.eventId,
        payout.amount,
        payout.base ?? 0,
        payout.count ?? 0,
        payout.time,
      );
    },
  };
}
