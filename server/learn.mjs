import { requireValue } from './accounting.mjs';

// The "LEARN" section on the app dashboard: up to five cards, each with a
// picture, a title and a short description. Tapping a card opens a page with
// the picture, the title and the full text. The admin writes them all in the
// console; a card with no title is hidden in the app.
export const learnCount = 5;
export const learnLimits = { title: 80, summary: 200, body: 5000 };
const blankCard = () => ({ title: '', summary: '', body: '', image: '' });
export const defaultLearn = {
  heading: 'LEARN',
  cards: Array.from({ length: learnCount }, blankCard),
};

// Uploaded pictures share one negative owner id, away from users, trader
// desks, payment logos and login logos.
export const learnOwner = -12;

// Checks the section sent by the console. checkImage validates a picture address.
export function validateLearn(learn, checkImage) {
  requireValue(learn && typeof learn === 'object', 'Enter the Learn section');
  const heading = learn.heading ?? defaultLearn.heading;
  requireValue(
    typeof heading === 'string' &&
      heading.trim().length > 0 &&
      heading.length <= 40,
    'Enter a section name of up to 40 characters',
  );
  requireValue(
    Array.isArray(learn.cards) && learn.cards.length === learnCount,
    `Send all ${learnCount} Learn cards`,
  );
  const cards = learn.cards.map((card, i) => {
    const result = {};
    for (const [key, max] of Object.entries(learnLimits)) {
      const value = card?.[key] ?? '';
      requireValue(
        typeof value === 'string' && value.length <= max,
        `Card ${i + 1}: keep the ${
          key === 'summary' ? 'description' : key === 'body' ? 'page text' : key
        } within ${max.toLocaleString('en')} characters`,
      );
      result[key] = value.trim();
    }
    result.image = checkImage(card?.image ?? '');
    requireValue(
      result.title || (!result.summary && !result.body && !result.image),
      `Card ${i + 1}: enter a title, or clear the card to hide it`,
    );
    return result;
  });
  return { heading: heading.trim(), cards };
}

export function createLearn(db) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS learn (id INTEGER PRIMARY KEY, data TEXT NOT NULL)',
  );
  db.prepare('INSERT OR IGNORE INTO learn VALUES(1,?)').run(
    JSON.stringify(defaultLearn),
  );
  const read = () =>
    JSON.parse(db.prepare('SELECT data FROM learn WHERE id=1').get().data);
  const write = learn =>
    db.prepare('UPDATE learn SET data=? WHERE id=1').run(JSON.stringify(learn));
  // What the app shows: only cards that have a title.
  const shown = () => {
    const { heading, cards } = read();
    return { heading, cards: cards.filter(card => card.title) };
  };
  // Every uploaded picture address the section uses.
  const images = () =>
    read()
      .cards.map(card => card.image)
      .filter(Boolean);
  return { read, write, shown, images };
}
