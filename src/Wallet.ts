export const currencies = ['BDT', 'USDT', 'INR'] as const;
export type Currency = (typeof currencies)[number];
export const actions = ['deposit', 'withdraw', 'trade'] as const;
export type Action = (typeof actions)[number];
export const accountingKinds = [
  'deposit',
  'income',
  'expense',
  'adjustment',
] as const;
export type AccountingKind = (typeof accountingKinds)[number];
export type Entry = {
  id: number;
  kind: Action | AccountingKind;
  amount: number;
  stake: number;
  rate: number;
  status: string;
  time: number;
  note?: string;
  reverses?: number | null;
  /** A referral commission paid to this user, or its reversal. */
  referral?: boolean;
  /** The currency and amount the entry was made in. */
  original?: { amount: number; currency: Currency };
};
export type Settings = {
  name: string;
  currency: Currency;
  features: Record<Action, boolean>;
  presets: Record<Currency, number[]>;
  instructions?: Record<'deposit' | 'withdraw', string>;
  traderVisible?: boolean;
  traderStatsVisible?: boolean;
  /** Numbers for the "Win rate · trades" line set by the admin; null is automatic. */
  traderStats?: { winRate: number | null; trades: number | null };
  /** Title of the trading desk chart; '' keeps the app's own. */
  chartTitle?: string;
};
export type Trader = {
  name: string;
  title: string;
  market: string;
  photo: string;
};
export type SupportRequest = {
  id: number;
  email: string;
  phone: string;
  note: string;
  status: 'open' | 'in progress' | 'resolved';
  reply: string;
  time: number;
  updated: number;
};
export type ChatMessage = {
  id: number;
  sender: 'user' | 'support';
  text: string;
  time: number;
  /** Served path of an attached photo or PDF, or ''. */
  file?: string;
  fileName?: string;
  fileType?: '' | 'image' | 'pdf';
  /** 1 on the note support adds when it ends the chat. */
  ended?: number;
};
export type PaymentMethod = { name: string; logo: string };
export type LearnCard = {
  title: string;
  /** The short description shown on the card. */
  summary: string;
  /** The text of the page the card opens. */
  body: string;
  /** Served path or HTTPS address of the picture, or ''. */
  image: string;
};
export type Learn = { heading: string; cards: LearnCard[] };
/** The "How to deposit" page; the admin edits all of it in the console. */
export type DepositPage = {
  title: string;
  steps: string;
  whatsapp: string;
  methods: PaymentMethod[];
  binanceTitle: string;
  binanceText: string;
  binanceLogo: string;
  /** The texts again in Bangla and Hindi; '' shows the main text. */
  translations?: Partial<
    Record<
      'bn' | 'hi',
      Partial<
        Record<'title' | 'steps' | 'binanceTitle' | 'binanceText', string>
      >
    >
  >;
  /** Withdraw page only: the commission in basis points (500 is 5%). */
  commission?: number;
};
/** The user's referrals and the commission rules; amounts in the chosen currency. */
export type Referral = {
  /** Accounts opened with this user's refer code. */
  invited: number;
  /** Of those, how many have deposited. */
  active: number;
  teamDeposit: number;
  earned: number;
  /** Paid per approved deposit of a referred user; 0 when off. */
  depositBonus: number;
  depositMode: 'first' | 'every';
  /** Referred users with a deposit needed for the daily commission. */
  dailyMin: number;
  /** Daily commission in basis points (100 is 1%); 0 when off. */
  dailyRate: number;
};
export type Notice = { id: number; title: string; body: string; time: number };
export type Wallet = {
  photo?: string;
  trader?: Trader;
  events: Entry[];
  /** Units of each currency one USDT buys, times 10000. */
  fx?: Record<Currency, number>;
  balance: number;
  available?: number;
  support?: SupportRequest[];
  chatUnread?: number;
  notices?: Notice[];
  rateChangedToday?: boolean;
  deposit: number;
  profit: number;
  rate: number;
  income?: number;
  expense?: number;
  adjustment?: number;
  netProfit?: number;
  withdrawn?: number;
  reserved?: number;
  currency?: Currency;
  settings?: Settings;
  depositPage?: DepositPage;
  withdrawPage?: DepositPage;
  /** The dashboard's LEARN section; only cards with a title are sent. */
  learn?: Learn;
  userId?: number;
  /** The 4-digit code this user shares with friends. */
  referCode?: string;
  referral?: Referral;
  name?: string;
  email?: string;
  phone?: string;
  isAdmin?: boolean;
  /** Present after an admin auto trade run. */
  autoTrade?: { users: number; total: number; rate: number };
  users?: {
    id: number;
    name: string;
    email?: string;
    phone?: string;
    pending: number;
  }[];
  audit?: {
    id: number;
    time: number;
    action: string;
    currency: Currency;
    detail: string;
  }[];
};
export type Session = { token: string; email: string };
export const defaultSettings: Settings = {
  name: 'Cash',
  currency: 'USDT',
  features: { deposit: true, withdraw: true, trade: true },
  presets: {
    BDT: [50000, 100000, 200000, 300000],
    USDT: [5000000, 10000000, 20000000, 50000000],
    INR: [50000, 100000, 200000, 300000],
  },
};
const precision = { BDT: 2, USDT: 6, INR: 2 };
const symbols = { BDT: '৳', USDT: '$', INR: '₹' };

let displayDigits: ((text: string) => string) | null = null;
/** Lets the chosen language write amounts in its own digits. */
export function setDisplayDigits(convert: typeof displayDigits) {
  displayDigits = convert;
}
// Bangla and Devanagari keyboards type their own digits.
const toAscii = (value: string) =>
  value
    .replace(/[০-৯]/g, d => String(d.charCodeAt(0) - 0x09e6))
    .replace(/[०-९]/g, d => String(d.charCodeAt(0) - 0x0966));

export function parseAmount(value: string, currency: Currency) {
  const parts = /^(-?)(\d+)(?:\.(\d+))?$/.exec(toAscii(value.trim()));
  const digits = precision[currency];
  if (!parts || (parts[3]?.length ?? 0) > digits) return NaN;
  const units = Number(parts[2] + (parts[3] ?? '').padEnd(digits, '0'));
  return Number.isSafeInteger(units) ? (parts[1] ? -units : units) : NaN;
}

export function inputAmount(amount: number, currency: Currency) {
  const digits = precision[currency];
  const value = String(Math.abs(amount)).padStart(digits + 1, '0');
  const fraction = value.slice(-digits).replace(/0+$/, '');
  return `${amount < 0 ? '-' : ''}${value.slice(0, -digits)}${
    fraction ? '.' + fraction : ''
  }`;
}

export function money(amount: number, currency: Currency) {
  const [whole, fraction = ''] = inputAmount(Math.abs(amount), currency).split(
    '.',
  );
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const text = `${symbols[currency]}${grouped}.${fraction.padEnd(2, '0')}`;
  return displayDigits ? displayDigits(text) : text;
}

export const pnl = (amount: number, currency: Currency) =>
  (amount < 0 ? '−' : '+') + money(amount, currency);

export function estimateTrade(amount: number, rate: number) {
  if (!Number.isSafeInteger(amount) || amount <= 0) return 0;
  return (
    Math.sign(rate) *
    Number(
      (BigInt(amount) * BigInt(Math.abs(rate)) + BigInt(5000)) / BigInt(10000),
    )
  );
}
