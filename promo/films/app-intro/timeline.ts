// Film: the app intro — categories, search, cooking mode, my meal, import; a secret games corner after the credits.
import { at, end, photo, ready, rel } from '../../kit/video/src/timeline';
import { FilmDef, Segment } from '../../kit/video/src/types';

// The film's recorded scenes (films/app-intro/scenes/*.mjs).
const CATEGORIES = 'app-intro/categories';
const SEARCH_COOK = 'app-intro/search-cook';
const MEAL = 'app-intro/meal';
const IMPORT = 'app-intro/import';
const GAMES = 'app-intro/games';

function segments(): Segment[] {
  // Categories: home → jars → Desserts.
  const s1: Segment = { clip: CATEGORIES, from: 0.2, to: end(CATEGORIES, 0.2), speed: 1.15 };
  s1.captions = [{ at: 0.2, text: 'מתכונים מסודרים\nלפי קטגוריות', emph: 'קטגוריות' }];

  // Search "קציצ" → results (cut past the loading skeleton) → open the recipe.
  const s2: Segment = {
    clip: SEARCH_COOK,
    from: 0.2,
    to: at(SEARCH_COOK, 'search-go', 0.35),
    speed: 1.05,
  };
  const s2b: Segment = {
    clip: SEARCH_COOK,
    from: ready(SEARCH_COOK, at(SEARCH_COOK, 'results', -0.35)),
    to: at(SEARCH_COOK, 'open-ktzitzot', 0.35),
    speed: 1,
    hold: 0.2,
  };
  s2.captions = [{ at: 0.2, text: 'מוצאים כל מתכון\nבשניות', emph: 'בשניות', span: 1 }];
  // The recipe page, loaded (cut past the spinner).
  const s3: Segment = {
    clip: SEARCH_COOK,
    from: ready(SEARCH_COOK, at(SEARCH_COOK, 'recipe', -0.35)),
    to: at(SEARCH_COOK, 'cook-toggle-visible', -0.4),
    speed: 1,
    hold: 0.6,
  };
  s3.captions = [{ at: 0.1, text: 'המתכון של אמא,\nתמיד בכיס', emph: 'של אמא' }];

  // Cooking mode, as four continuous beats with short holds so every caption can be read.
  const s4a: Segment = {
    clip: SEARCH_COOK,
    from: at(SEARCH_COOK, 'cook-toggle-visible', -0.4),
    to: at(SEARCH_COOK, 'cook-on'),
    speed: 1,
    hold: 2.0,
    cut: true,
  };
  s4a.captions = [
    { at: 0, text: 'מצב בישול', emph: 'בישול' },
    { at: 1.9, text: 'המסך לא נכבה', emph: 'לא נכבה' },
  ];
  const s4b: Segment = {
    clip: SEARCH_COOK,
    from: at(SEARCH_COOK, 'servings'),
    to: at(SEARCH_COOK, 'ingredients'),
    speed: 1,
    hold: 0.5,
    cut: true,
    shortTaps: ['servings+2', 'servings+3', 'servings+4'],
  };
  s4b.captions = [{ at: 0, text: 'מכפילים כמויות\nבלחיצה', emph: 'מכפילים' }];
  const s4c: Segment = {
    clip: SEARCH_COOK,
    from: at(SEARCH_COOK, 'ingredients'),
    to: at(SEARCH_COOK, 'steps'),
    speed: 1,
    cut: true,
    shortTaps: ['tick-1', 'tick-2'],
  };
  s4c.captions = [{ at: 0, text: 'מסמנים מצרכים', emph: 'מסמנים' }];
  const s4d: Segment = {
    clip: SEARCH_COOK,
    from: at(SEARCH_COOK, 'steps'),
    to: at(SEARCH_COOK, 'to-menu', -0.2),
    speed: 1,
    cut: true,
  };
  s4d.captions = [{ at: 0, text: 'עוקבים אחרי\nכל שלב', emph: 'כל שלב' }];

  // Plan a meal: add קציצות (recipe menu) and אורז של אבא (card +), then My meal + shopping list.
  const s5: Segment = {
    clip: SEARCH_COOK,
    from: at(SEARCH_COOK, 'to-menu', 0.3),
    to: end(SEARCH_COOK, 0.1),
    speed: 1.15,
  };
  const s6: Segment = { clip: MEAL, from: 0.3, to: at(MEAL, 'close-dialog', 0.3), speed: 1.2 };
  const s6b: Segment = {
    clip: MEAL,
    from: ready(MEAL, at(MEAL, 'my-meal', -0.1)),
    to: end(MEAL, 0.2),
    speed: 1,
    hold: 0.4,
  };
  s5.captions = [{ at: 0.1, text: 'מתכננים ארוחה?', emph: 'ארוחה?' }];
  s6.captions = [{ at: 0, text: 'מוסיפים מתכונים\nלארוחה', emph: 'לארוחה' }];
  s6b.captions = [
    { at: 0, text: 'הארוחה שלי', emph: 'הארוחה' },
    {
      at: rel(s6b, at(MEAL, 'ingredients', 0.2)),
      text: 'וכל המצרכים\nברשימה אחת',
      emph: 'ברשימה אחת',
    },
  ];

  // Import: the import tabs and the note, then straight to the filled form.
  const s7: Segment = {
    clip: IMPORT,
    from: ready(IMPORT, at(IMPORT, 'propose-page', -0.2)),
    to: at(IMPORT, 'extract'),
    speed: 1.15,
    hold: 1.1,
  };
  s7.captions = [{ at: 0.1, text: 'מצאתם מתכון?\nקישור, תמונה או סרטון', emph: 'מתכון?' }];
  const s8: Segment = {
    clip: IMPORT,
    from: at(IMPORT, 'form-filled', -0.1),
    to: at(IMPORT, 'form-filled', 2.8),
    speed: 1,
  };
  s8.captions = [{ at: 0.1, text: 'והמתכון נכתב לבד', emph: 'לבד' }];
  return [s1, s2, s2b, s3, s4a, s4b, s4c, s4d, s5, s6, s6b, s7, s8];
}

function postCreditSegments(): Segment[] {
  // A peek at the hidden games corner — how to unlock it stays a secret.
  const p: Segment = { clip: GAMES, from: 0.4, to: end(GAMES, 0.1), speed: 1, hold: 0.6 };
  p.captions = [
    { at: 0.2, text: 'יש באתר\nפינת משחקים סודית', emph: 'סודית' },
    { at: rel(p, at(GAMES, 'scrolled', -0.6)), text: 'תצליחו\nלמצוא אותה?', emph: 'למצוא' },
  ];
  return [p];
}

const film: FilmDef = {
  id: 'app-intro',
  accent: 'green',
  intro: {
    kind: 'montage',
    photos: ['נשיקות של סבתא', 'קציצות של אמא', 'קראמבל תותים', 'מגנום וניל בציפוי רושה'].map(
      photo,
    ),
    title: 'כל המתכונים של המשפחה.\nבמקום אחד.',
    emph: 'במקום אחד',
  },
  segments,
  end: { line: 'היכנסו עם חשבון Google' },
  postCredits: { tease: 'רגע… יש עוד משהו', segments: postCreditSegments, final: '🤫' },
};
export default film;
