import { jest } from '@jest/globals';
import { GardenHarvestGame } from 'src/lib/games/garden_harvest.js';

// Fake timers drive the rAF loop. Math.random is scripted per test:
// with 0.5 every pop is a vegetable (worm chance 0.24, golden 0.08 -> 0.32..1.0 is veg).
function setup(config = {}, random = 0.5) {
  document.body.innerHTML = '<div id="host"></div>';
  const host = document.getElementById('host');
  jest.spyOn(Math, 'random').mockReturnValue(random);
  const onComplete = jest.fn();
  const onGameOver = jest.fn();
  const onInteraction = jest.fn();
  const game = new GardenHarvestGame(host, {
    toHarvest: 3,
    maxStrikes: 3,
    onComplete,
    onGameOver,
    onInteraction,
    ...config,
  });
  game.start();
  host.querySelector('.game-start-btn')?.click();
  return { host, game, onComplete, onGameOver, onInteraction };
}

const advance = (ms) => jest.advanceTimersByTime(ms);
const upHoles = (host) => [...host.querySelectorAll('.garden-hole[data-state="up"]')];
const pips = (host) => host.querySelectorAll('.garden-strike-pip--filled').length;
const harvested = (host) => host.querySelector('#garden-harvested').textContent;
const FIRST_POP_MS = 450;

describe('GardenHarvestGame', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    GardenHarvestGame.resetSession();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  test('start card with illustrated tile gates play; nothing pops before התחל', () => {
    document.body.innerHTML = '<div id="host"></div>';
    const host = document.getElementById('host');
    const onInteraction = jest.fn();
    const game = new GardenHarvestGame(host, { onInteraction });
    game.start();
    expect(host.querySelector('.garden-start-img')).not.toBeNull();
    advance(3000);
    expect(upHoles(host)).toHaveLength(0);
    host.querySelector('.game-start-btn').click();
    expect(onInteraction).toHaveBeenCalledTimes(1);
    advance(FIRST_POP_MS);
    expect(upHoles(host)).toHaveLength(1);
    game.destroy();
  });

  test('tapping a vegetable harvests it and renders illustrated sprite', () => {
    const { host, game } = setup({ toHarvest: 10 });
    advance(FIRST_POP_MS);
    const [hole] = upHoles(host);
    expect(hole.dataset.kind).toBe('veg');
    expect(hole.querySelector('.garden-item-img').getAttribute('src')).toBeTruthy();
    hole.click();
    expect(harvested(host)).toBe('1');
    expect(hole.dataset.state).toBe('hit');
    hole.click(); // double tap on the same item counts once
    expect(harvested(host)).toBe('1');
    game.destroy();
  });

  test('tapping a rare golden carrot grants +3 harvest', () => {
    // medium wormChance 0.24, goldenChance 0.08 -> roll 0.28 hits golden!
    const { host, game } = setup({ toHarvest: 10 }, 0.28);
    advance(FIRST_POP_MS);
    const [hole] = upHoles(host);
    expect(hole.dataset.kind).toBe('golden');
    hole.click();
    expect(harvested(host)).toBe('3');
    expect(hole.dataset.popLabel).toContain('+3');
    game.destroy();
  });

  test('a vegetable that sinks unpicked is not a strike', () => {
    const { host, game } = setup({ maxStrikes: 9 });
    advance(FIRST_POP_MS + 1750);
    expect(host.querySelector('.garden-hole[data-state="missed"]')).not.toBeNull();
    advance(10000);
    expect(pips(host)).toBe(0);
    game.destroy();
  });

  test('tapping a worm is a strike; an untouched worm is not', () => {
    const { host, game } = setup({ maxStrikes: 9 }, 0.1);
    advance(FIRST_POP_MS);
    const [worm] = upHoles(host);
    expect(worm.dataset.kind).toBe('worm');
    worm.click();
    expect(pips(host)).toBe(1);
    advance(5000);
    expect(pips(host)).toBe(1);
    game.destroy();
  });

  test('tapping an empty hole does nothing', () => {
    const { host, game } = setup();
    host.querySelector('.garden-hole').click();
    expect(pips(host)).toBe(0);
    expect(harvested(host)).toBe('0');
    game.destroy();
  });

  test('never more than maxUp items above ground', () => {
    const { host, game } = setup({ maxStrikes: 99, difficulty: 'medium' }, 0.1);
    for (let i = 0; i < 40; i++) {
      advance(100);
      expect(
        host.querySelectorAll('.garden-hole:not([data-state="empty"])').length,
      ).toBeLessThanOrEqual(3);
    }
    game.destroy();
  });

  test('harvesting toHarvest wins; strikes up to maxStrikes lose', () => {
    const win = setup({ toHarvest: 2 });
    let picked = 0;
    for (let i = 0; i < 50 && picked < 2; i++) {
      advance(100);
      for (const h of upHoles(win.host)) {
        h.click();
        picked++;
      }
    }
    advance(500);
    expect(win.onComplete).toHaveBeenCalledTimes(1);
    win.game.destroy();

    const lose = setup({ maxStrikes: 2 }, 0.1);
    advance(FIRST_POP_MS);
    upHoles(lose.host)[0].click();
    advance(1000);
    upHoles(lose.host)[0].click();
    advance(500);
    expect(lose.onGameOver).toHaveBeenCalledWith('הגינה נשארה בלי קציר!');
    lose.game.destroy();
  });

  test('endless mode builds streak multiplier and reports score on game over', () => {
    const { host, game, onGameOver } = setup(
      { difficulty: 'endless', endless: true, maxStrikes: 1 },
      0.5,
    );
    expect(host.querySelector('#garden-target').textContent).toBe('∞');

    // Harvest 6 veggies in a row -> streak 6 activates x2 multiplier!
    for (let i = 0; i < 6; i++) {
      advance(1000);
      const [h] = upHoles(host);
      h.click();
    }
    expect(host.querySelector('.garden-streak').hidden).toBe(false);
    expect(host.querySelector('.garden-streak').textContent).toBe('×2');
    expect(Number(harvested(host))).toBe(7); // 5×1 + 1×2 = 7

    // Now force a worm and tap it to end endless run
    Math.random.mockReturnValue(0.05);
    advance(1000);
    const worm = upHoles(host).find((h) => h.dataset.kind === 'worm');
    worm.click();
    advance(500);
    expect(onGameOver).toHaveBeenCalledTimes(1);
    expect(onGameOver.mock.calls[0][1]).toEqual({ score: 7 });
    game.destroy();
  });

  test('pause freezes the bed with pause curtain and ignores taps; resume continues', () => {
    const { host, game } = setup({ toHarvest: 10 });
    advance(FIRST_POP_MS);
    const [hole] = upHoles(host);
    game.pause();
    expect(host.querySelector('.garden-game').classList.contains('is-paused')).toBe(true);
    advance(10000);
    expect(hole.dataset.state).toBe('up');
    expect(upHoles(host)).toHaveLength(1);
    hole.click();
    expect(harvested(host)).toBe('0');
    game.resume();
    expect(host.querySelector('.garden-game').classList.contains('is-paused')).toBe(false);
    hole.click();
    expect(harvested(host)).toBe('1');
    game.destroy();
  });

  test('destroy stops the loop and pending callbacks', () => {
    const { host, game, onComplete } = setup({ toHarvest: 1 });
    advance(FIRST_POP_MS);
    upHoles(host)[0].click();
    game.destroy();
    advance(3000);
    expect(onComplete).not.toHaveBeenCalled();
    expect(host.innerHTML).toBe('');
  });
});
