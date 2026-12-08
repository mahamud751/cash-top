import { requireValue } from './accounting.mjs';

// The app's sign-in page: the logo in the round badge, the line under it and
// the "Forgot password?" message. The admin edits them from the console. An
// empty text means the app shows its own built-in translation.
export const loginLanguages = ['en', 'bn', 'hi'];
export const loginTexts = {
  welcome: 60,
  recoverTitle: 60,
  recoverBody: 500,
};
const blankTexts = () =>
  Object.fromEntries(Object.keys(loginTexts).map(key => [key, '']));
// The "Or sign in with" buttons; an empty logo keeps the app's own icon.
export const socialProviders = ['Google', 'Facebook', 'Instagram'];
export const defaultLoginPage = {
  logo: '',
  socialLogos: Object.fromEntries(socialProviders.map(name => [name, ''])),
  texts: Object.fromEntries(loginLanguages.map(lang => [lang, blankTexts()])),
};

// Uploaded login logos share one negative owner id, away from users, trader
// desks and payment-page logos.
export const loginLogoOwner = -11;

// Checks a login page sent by the console. checkLogo validates a logo address.
export function validateLoginPage(page, checkLogo) {
  requireValue(page && typeof page === 'object', 'Enter the login page');
  requireValue(
    page.texts && typeof page.texts === 'object',
    'Enter the login page texts',
  );
  const texts = {};
  for (const lang of loginLanguages) {
    texts[lang] = {};
    for (const [key, max] of Object.entries(loginTexts)) {
      const value = page.texts[lang]?.[key] ?? '';
      requireValue(
        typeof value === 'string' && value.length <= max,
        `Keep each login page text within ${max} characters`,
      );
      texts[lang][key] = value.trim();
    }
  }
  const socialLogos = Object.fromEntries(
    socialProviders.map(name => [
      name,
      checkLogo(page.socialLogos?.[name] ?? ''),
    ]),
  );
  return { logo: checkLogo(page.logo ?? ''), socialLogos, texts };
}

export function createLoginPage(db) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS login_page (id INTEGER PRIMARY KEY, data TEXT NOT NULL)',
  );
  db.prepare('INSERT OR IGNORE INTO login_page VALUES(1,?)').run(
    JSON.stringify(defaultLoginPage),
  );
  // Pages saved before the social logos existed get the empty defaults.
  const read = () => {
    const page = JSON.parse(
      db.prepare('SELECT data FROM login_page WHERE id=1').get().data,
    );
    return {
      ...page,
      socialLogos: { ...defaultLoginPage.socialLogos, ...page.socialLogos },
    };
  };
  const write = page =>
    db
      .prepare('UPDATE login_page SET data=? WHERE id=1')
      .run(JSON.stringify(page));
  // Every uploaded logo address the page uses.
  const logos = () => {
    const page = read();
    return [page.logo, ...Object.values(page.socialLogos)].filter(Boolean);
  };
  return { read, write, logos };
}
