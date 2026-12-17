import {
  buildLibraryViews,
  filterLibraryBySource,
  LIBRARY_SORT,
  LIBRARY_SOURCE,
  LIBRARY_VIEW,
  mapLegacyLibraryView,
  sortLibraryRecipes,
} from 'src/js/utils/recipes/library-views.js';

const at = (ms) => ({ toMillis: () => ms });
const mine = [
  {
    id: 'm1',
    name: 'בסבוסה',
    visibility: 'published',
    stage: 'tested',
    prepTime: 40,
    creationTime: at(3),
    ownView: true,
  },
  {
    id: 'm2',
    name: 'אסאדו',
    visibility: 'private',
    stage: 'to-try',
    category: 'main-courses',
    difficulty: 'בינונית',
    servings: 4,
    prepTime: 120,
    ingredients: [{ item: 'אסאדו', amount: 1, unit: 'ק"ג' }],
    instructions: ['צולים בתנור'],
    creationTime: at(1),
    ownView: true,
  },
];
const saved = [
  { id: 's1', name: 'גלידה', prepTime: 15, creationTime: at(2) },
  { id: 'm1', name: 'בסבוסה', prepTime: 40, creationTime: at(3) }, // I saved my own recipe too
];

describe('buildLibraryViews', () => {
  const views = buildLibraryViews(mine, saved);
  const ids = (list) => list.map((r) => r.id);

  it('"all" holds every non-draft recipe once, newest first', () => {
    expect(ids(views[LIBRARY_VIEW.ALL])).toEqual(['m1', 's1', 'm2']);
  });

  it('"mine" is what I wrote; "to-try" what I have not tried', () => {
    expect(ids(views[LIBRARY_VIEW.MINE])).toEqual(['m1', 'm2']);
    expect(ids(views[LIBRARY_VIEW.TO_TRY])).toEqual(['m2']);
  });

  it('"saved" keeps my own recipe version (with its badge fields)', () => {
    expect(ids(views[LIBRARY_VIEW.SAVED])).toEqual(['s1', 'm1']);
    expect(views[LIBRARY_VIEW.SAVED][1].ownView).toBe(true);
  });

  it('includes incomplete private drafts in "drafts", "all", and "to-try" (when stage is to-try)', () => {
    const draft = {
      id: 'd1',
      name: 'עוגה חלקית',
      visibility: 'private',
      stage: 'to-try',
      ownView: true,
      creationTime: at(9),
    };
    const res = buildLibraryViews([...mine, draft], saved);
    expect(ids(res[LIBRARY_VIEW.DRAFTS])).toEqual(['d1']);
    expect(ids(res[LIBRARY_VIEW.ALL])).toContain('d1');
    expect(ids(res[LIBRARY_VIEW.TO_TRY])).toContain('d1');
  });

  it('merges external universal to-try recipes into "to-try" and "all" without duplicates', () => {
    const extToTry = [
      { id: 'f1', name: 'עוגת דבש של דודה', creationTime: at(6) },
      { id: 'm2', name: 'אסאדו', creationTime: at(1) }, // duplicate of own to-try
    ];
    const res = buildLibraryViews(mine, saved, [], extToTry);
    expect(ids(res[LIBRARY_VIEW.TO_TRY])).toEqual(['f1', 'm2']);
    expect(ids(res[LIBRARY_VIEW.ALL])).toEqual(['f1', 'm1', 's1', 'm2']);
  });

  describe('shared with me', () => {
    const shared = [
      { id: 'sh1', name: 'פוקצ׳ה', creationTime: at(5), sharedBy: { name: 'דנה כהן' } },
      { id: 's1', name: 'גלידה', creationTime: at(2), sharedBy: { name: 'אבי לוי' } }, // also saved
    ];
    const withShared = buildLibraryViews(mine, saved, shared);

    it('"shared" lists them as given', () => {
      expect(ids(withShared[LIBRARY_VIEW.SHARED])).toEqual(['sh1', 's1']);
    });

    it('"all" holds them too, once each', () => {
      expect(ids(withShared[LIBRARY_VIEW.ALL])).toEqual(['sh1', 'm1', 's1', 'm2']);
    });

    it('a saved recipe that is shared keeps who shared it', () => {
      expect(withShared[LIBRARY_VIEW.SAVED][0].sharedBy).toEqual({ name: 'אבי לוי' });
    });
  });

  it('works with nothing (a plain user with no favourites)', () => {
    const empty = buildLibraryViews([], []);
    expect(Object.values(empty).every((list) => list.length === 0)).toBe(true);
  });
});

describe('filterLibraryBySource & sortLibraryRecipes & mapLegacyLibraryView', () => {
  const shared = [
    { id: 'sh1', name: 'פוקצ׳ה', prepTime: 30, creationTime: at(5), sharedBy: { name: 'אמא' } },
  ];
  const all = buildLibraryViews(mine, saved, shared)[LIBRARY_VIEW.ALL];

  it('filters by source accurately', () => {
    const savedIds = new Set(['s1', 'm1']);
    expect(filterLibraryBySource(all, LIBRARY_SOURCE.ALL, { savedIds }).length).toBe(4);
    expect(filterLibraryBySource(all, LIBRARY_SOURCE.MINE, { savedIds }).map((r) => r.id)).toEqual([
      'm1',
      'm2',
    ]);
    expect(filterLibraryBySource(all, LIBRARY_SOURCE.SAVED, { savedIds }).map((r) => r.id)).toEqual(
      ['m1', 's1'],
    );
    expect(
      filterLibraryBySource(all, LIBRARY_SOURCE.SHARED, { savedIds }).map((r) => r.id),
    ).toEqual(['sh1']);

    const withDraft = [
      ...all,
      { id: 'd1', name: 'עוגה חלקית', visibility: 'private', stage: 'to-try', ownView: true },
    ];
    expect(
      filterLibraryBySource(withDraft, LIBRARY_SOURCE.DRAFTS, { savedIds }).map((r) => r.id),
    ).toEqual(['d1']);
  });

  it('sorts by newest, fastest (missing time last), and Hebrew alphabetical', () => {
    const withNoTime = [...all, { id: 'nt', name: 'תבשיל', creationTime: at(10) }];
    expect(sortLibraryRecipes(withNoTime, LIBRARY_SORT.FASTEST).map((r) => r.id)).toEqual([
      's1',
      'sh1',
      'm1',
      'm2',
      'nt',
    ]);
    expect(sortLibraryRecipes(all, LIBRARY_SORT.ALPHA).map((r) => r.name)).toEqual([
      'אסאדו',
      'בסבוסה',
      'גלידה',
      'פוקצ׳ה',
    ]);
  });

  it('maps legacy ?view= deep links cleanly', () => {
    expect(mapLegacyLibraryView('mine')).toEqual({ tab: 'all', source: 'mine', onlyDrafts: false });
    expect(mapLegacyLibraryView('saved')).toEqual({
      tab: 'all',
      source: 'saved',
      onlyDrafts: false,
    });
    expect(mapLegacyLibraryView('shared')).toEqual({
      tab: 'all',
      source: 'shared',
      onlyDrafts: false,
    });
    expect(mapLegacyLibraryView('drafts')).toEqual({
      tab: 'all',
      source: 'drafts',
      onlyDrafts: false,
    });
    expect(mapLegacyLibraryView('to-try')).toEqual({
      tab: 'to-try',
      source: 'all',
      onlyDrafts: false,
    });
    expect(mapLegacyLibraryView(undefined)).toEqual({
      tab: 'all',
      source: 'all',
      onlyDrafts: false,
    });
  });
});
