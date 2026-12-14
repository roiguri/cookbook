// Film: הספרייה שלי — a handwritten family recipe goes from a note to the family book.
import { at, atType, end, ready, rel } from '../../kit/video/src/timeline';
import { FilmDef, Segment } from '../../kit/video/src/types';

// The film's recorded scenes (films/my-library/scenes/*.mjs).
const IMPORT_SAVE = 'my-library/import-save';
const COOK_SHARE = 'my-library/cook-share';
const APPROVE = 'my-library/approve';
const PUBLISHED = 'my-library/published';
const SAVED_LIBRARY = 'my-library/saved-library';

function segments(): Segment[] {
  // Home: the empty "On your list".
  const s1: Segment = {
    clip: IMPORT_SAVE,
    from: 0.3,
    to: at(IMPORT_SAVE, 'add-tile', 0.35),
    speed: 1.1,
  };
  s1.captions = [{ at: 0.2, text: 'עכשיו יש להם בית.', emph: 'בית.' }];

  // Import: a link or a photo — show the link tab, then take a photo of the note (camera simulated),
  // extract, and go straight to the filled form (no waiting screen).
  const s2: Segment = {
    clip: IMPORT_SAVE,
    from: ready(IMPORT_SAVE, at(IMPORT_SAVE, 'add-tile', 0.35)),
    to: at(IMPORT_SAVE, 'extract'),
    speed: 1.15,
    hold: 0.5,
    cut: true,
    camera: { from: 'camera', to: 'photo-taken', image: 'assets/note.jpg' },
  };
  const s3: Segment = {
    clip: IMPORT_SAVE,
    from: at(IMPORT_SAVE, 'form-filled', -0.6),
    to: at(IMPORT_SAVE, 'form-filled', 2.6),
    speed: 1.1,
  };
  s2.captions = [
    { at: 0.1, text: 'מצרפים קישור\nאו תמונה', emph: 'קישור' },
    { at: rel(s2, at(IMPORT_SAVE, 'camera', -0.2)), text: 'מצלמים את הפתק…', emph: 'הפתק…' },
  ];
  s3.captions = [{ at: 0.1, text: 'והמתכון נכתב לבד', emph: 'לבד' }];

  // Cake photo + save choice ("not yet" → To try).
  const s4: Segment = {
    clip: IMPORT_SAVE,
    from: at(IMPORT_SAVE, 'cake-added', -1.0),
    to: at(IMPORT_SAVE, 'save-confirm', 0.15),
    speed: 1.25,
    hold: 0.3,
  };
  s4.captions = [{ at: 0.1, text: 'מוסיפים תמונה,\nושומרים ל״לנסות״', emph: 'ל״לנסות״' }];

  // Home again (the "saved to To try" toast is still up): the cake waits on the list.
  const s5: Segment = {
    clip: IMPORT_SAVE,
    from: ready(IMPORT_SAVE, at(IMPORT_SAVE, 'logo-home', 0.55)),
    to: end(IMPORT_SAVE, 0.1),
    speed: 1,
  };
  s5.captions = [{ at: 0.1, text: 'מחכה לכם\nעד שתבשלו', emph: 'שתבשלו' }];

  // Open it (cut past the page spinner), cooking mode, mark tested.
  const s6pre: Segment = {
    clip: COOK_SHARE,
    from: at(COOK_SHARE, 'open-cake', -0.6),
    to: at(COOK_SHARE, 'open-cake', 0.3),
    speed: 1,
  };
  const s6: Segment = {
    clip: COOK_SHARE,
    from: ready(COOK_SHARE, at(COOK_SHARE, 'recipe-page', -0.4)),
    to: at(COOK_SHARE, 'tested', 1.2),
    speed: 1.25,
    hold: 0.7,
  };
  s6.captions = [
    {
      at: rel(s6, at(COOK_SHARE, 'menu-open', -0.4)),
      text: 'אפיתם? סמנו —\nוהוא עובר לספרייה',
      emph: 'לספרייה',
    },
  ];
  s6.captions.unshift({
    at: rel(s6, at(COOK_SHARE, 'cook-mode', -0.4)),
    text: 'מצב בישול',
    emph: 'בישול',
  });

  // Send to the family book → pending.
  const s7: Segment = {
    clip: COOK_SHARE,
    from: at(COOK_SHARE, 'tested', 1.2),
    to: at(COOK_SHARE, 'pending', 1.0),
    speed: 1.2,
  };
  s7.captions = [{ at: 0.1, text: 'אהבתם?\nשתפו עם כל המשפחה', emph: 'כל המשפחה' }];

  // Approval: a close-up of the approve button only (no dashboard).
  // End on the pressed button, before the dialog (which shows the dashboard behind it).
  const s8: Segment = {
    clip: APPROVE,
    from: at(APPROVE, 'approve-visible', -0.2),
    to: at(APPROVE, 'approve', 0.02),
    speed: 1,
    hold: 2.3,
  };
  s8.captions = [{ at: 0.1, text: 'מנהלי הספר\nמאשרים ✓', emph: 'מאשרים ✓' }];

  // Published: badge on the recipe page, then the cake in Desserts next to the crumble.
  const s10: Segment = {
    clip: PUBLISHED,
    from: 0.3,
    to: at(PUBLISHED, 'published-badge', 2.0),
    speed: 1,
    hold: 0.9,
  };
  const s11: Segment = {
    clip: PUBLISHED,
    from: ready(PUBLISHED, at(PUBLISHED, 'desserts', 0.6)),
    to: end(PUBLISHED, 0.1),
    speed: 1,
    hold: 0.8,
    highlight: { mark: 'cake-card', at: 0.5 },
  };
  s10.captions = [{ at: 0.1, text: 'פורסם בספר המשפחתי', emph: 'פורסם' }];
  s11.captions = [{ at: 0.1, text: 'ועכשיו כל המשפחה\nיכולה לאפות אותה', emph: 'כל המשפחה' }];

  // Saved recipes → the library.
  const s12: Segment = {
    clip: SAVED_LIBRARY,
    from: 0.4,
    to: atType(SAVED_LIBRARY, 'tap', 'library', 0.3),
    speed: 1.4,
  };
  s12.captions = [{ at: 0.1, text: 'שומרים מתכונים\nבלחיצה על הלב', emph: 'הלב' }];
  const s13: Segment = {
    clip: SAVED_LIBRARY,
    from: ready(SAVED_LIBRARY, atType(SAVED_LIBRARY, 'mark', 'library', -0.1)),
    to: end(SAVED_LIBRARY, 0.1),
    speed: 1.05,
  };
  s13.captions = [{ at: 0.1, text: 'כל המתכונים שלכם\nבמקום אחד', emph: 'במקום אחד' }];
  return [s1, s2, s3, s4, s5, s6pre, s6, s7, s8, s10, s11, s12, s13];
}

const film: FilmDef = {
  id: 'my-library',
  accent: 'red',
  intro: {
    kind: 'photo',
    image: 'assets/note.jpg',
    caption: 'יש לכם מתכונים\nשמחכים שתנסו?',
    emph: 'שתנסו?',
  },
  segments,
  end: { line: 'הספרייה שלי · זמין עכשיו באתר', background: 'assets/cake.jpg' },
};
export default film;
