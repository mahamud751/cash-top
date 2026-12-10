import { requireValue } from './accounting.mjs';

// The "How to deposit" and "How to withdraw" pages the app shows. The admin
// edits every text, the WhatsApp number, every logo and the withdrawal
// commission from the console.
export const pageKinds = ['deposit', 'withdraw'];
// The page texts can be written again in Bangla and Hindi; the app shows the
// one for the user's language, or the main (English) text when it is empty.
export const pageLanguages = ['bn', 'hi'];
export const translatedTexts = {
  title: 60,
  steps: 2000,
  binanceTitle: 60,
  binanceText: 2000,
};
const blankTranslations = () =>
  Object.fromEntries(
    pageLanguages.map(lang => [
      lang,
      Object.fromEntries(Object.keys(translatedTexts).map(key => [key, ''])),
    ]),
  );
export const maxMethods = 10;
const methods = [
  'bKash',
  'Nagad',
  'Rocket',
  'Upay',
  'Binance',
  'USDT TRC20',
  'USDT BEP20',
  'Bank',
  'Visa',
  'Mastercard',
].map(name => ({ name, logo: '' }));
export const defaultPages = {
  deposit: {
    title: 'How to deposit',
    steps:
      '1. Choose the amount you want to add.\n2. Send the money with one of the payment methods below.\n3. Enter the order ID of your payment and tap Submit.\n\nNeed help? Tap the WhatsApp icon to chat with us.',
    whatsapp: '+65 8543 8626',
    methods,
    binanceTitle: 'Binance transfer',
    binanceText:
      'Open Binance, go to Pay or Send, and send USDT to our Binance ID. Copy the order ID from the payment details and enter it below.',
    binanceLogo: '',
  },
  withdraw: {
    title: 'How to withdraw',
    steps:
      '1. Enter how much you want to withdraw.\n2. The commission is taken automatically; you see it under the amount.\n3. Tap Order Request. We send the money to you after approval.\n\nNeed help? Tap the WhatsApp icon to chat with us.',
    whatsapp: '+65 8543 8626',
    methods,
    binanceTitle: 'Binance withdrawal',
    binanceText:
      'We send USDT to your Binance account. Send us your Binance ID on WhatsApp before you place the order.',
    binanceLogo: '',
    // Basis points: 500 is 5%.
    commission: 500,
  },
};
// Earlier versions kept only the deposit page under this name.
export const defaultDepositPage = defaultPages.deposit;

// Uploaded logos share one negative owner id, away from users and trader desks.
export const logoOwner = -10;

const text = (value, max, label, required = true) => {
  requireValue(
    typeof value === 'string' &&
      value.length <= max &&
      (!required || value.trim().length > 0),
    `Enter ${label} of up to ${max.toLocaleString('en')} characters`,
  );
  return value.trim();
};

// Checks a page sent by the console. checkLogo validates a logo address.
export function validatePage(kind, page, checkLogo) {
  requireValue(pageKinds.includes(kind), 'Choose the deposit or withdraw page');
  requireValue(page && typeof page === 'object', `Enter the ${kind} page`);
  const whatsapp = text(page.whatsapp, 20, 'a WhatsApp number', false);
  requireValue(
    whatsapp === '' || /^\+?[0-9][0-9 -]{6,18}$/.test(whatsapp),
    'Enter the WhatsApp number with its country code, such as +65 8543 8626',
  );
  requireValue(
    Array.isArray(page.methods) && page.methods.length <= maxMethods,
    `Add up to ${maxMethods} payment methods`,
  );
  const result = {
    title: text(page.title, 60, 'a page title'),
    steps: text(page.steps, 2000, `the ${kind} steps`),
    whatsapp,
    methods: page.methods.map(method => ({
      name: text(method?.name, 40, 'each payment method name'),
      logo: checkLogo(method?.logo ?? ''),
    })),
    binanceTitle: text(page.binanceTitle, 60, 'a Binance box title'),
    binanceText: text(page.binanceText, 2000, 'the Binance steps'),
    binanceLogo: checkLogo(page.binanceLogo ?? ''),
    translations: blankTranslations(),
  };
  for (const lang of pageLanguages)
    for (const [key, max] of Object.entries(translatedTexts))
      result.translations[lang][key] = text(
        page.translations?.[lang]?.[key] ?? '',
        max,
        `the ${lang === 'bn' ? 'Bangla' : 'Hindi'} ${
          key === 'binanceTitle'
            ? 'Binance box title'
            : key === 'binanceText'
            ? 'Binance steps'
            : key === 'steps'
            ? `${kind} steps`
            : 'page title'
        }`,
        false,
      );
  if (kind === 'withdraw') {
    requireValue(
      Number.isInteger(page.commission) &&
        page.commission >= 0 &&
        page.commission <= 5000,
      'Enter a commission from 0% to 50%',
    );
    result.commission = page.commission;
  }
  return result;
}

// The commission on a withdrawal, in the same minor units, rounded half up.
export function commissionOf(amount, basisPoints) {
  return Number((BigInt(amount) * BigInt(basisPoints) + 5000n) / 10000n);
}

export function createPaymentPages(db) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS deposit_page (id INTEGER PRIMARY KEY, data TEXT NOT NULL)',
  );
  // Row 1 is the deposit page, row 2 the withdraw page.
  const row = kind => pageKinds.indexOf(kind) + 1;
  for (const kind of pageKinds)
    db.prepare('INSERT OR IGNORE INTO deposit_page VALUES(?,?)').run(
      row(kind),
      JSON.stringify(defaultPages[kind]),
    );
  // Pages saved before translations existed get empty ones.
  const read = kind => {
    const page = JSON.parse(
      db.prepare('SELECT data FROM deposit_page WHERE id=?').get(row(kind))
        .data,
    );
    const translations = blankTranslations();
    for (const lang of pageLanguages)
      Object.assign(translations[lang], page.translations?.[lang]);
    return { ...page, translations };
  };
  const write = (kind, page) =>
    db
      .prepare('UPDATE deposit_page SET data=? WHERE id=?')
      .run(JSON.stringify(page), row(kind));
  // Every uploaded logo address either page uses.
  const logos = () =>
    pageKinds
      .flatMap(kind => {
        const page = read(kind);
        return [page.binanceLogo, ...page.methods.map(m => m.logo)];
      })
      .filter(Boolean);
  return { read, write, logos };
}
