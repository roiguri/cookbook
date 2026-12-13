import { jest } from '@jest/globals';
import { PancakeFlipGame } from 'src/lib/games/pancake_flip.js';

// Math.random = 0.5 -> pour after mid-range delay and normal (non-blueberry) pancakes
// Math.random = 0   -> pour after shortest delay (0.3s) and blueberry pancake (< 0.14)
function setup(config = {}, randomVal = 0.5) {
  document.body.innerHTML = '<div id="host"></div>';
  const host = document.getElementById('host');
  jest.spyOn(Math, 'random').mockReturnValue(randomVal);
  const onComplete = jest.fn();
  const onGameOver = jest.fn();
  const onInteraction = jest.fn();
  const game = new PancakeFlipGame(host, {
    toServe: 2,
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

const pan = (host, i = 0) => host.querySelectorAll('.pancake-pan')[i];
const zone = (host, i = 0) => pan(host, i).dataset.zone;
const advance = (ms) => jest.advanceTimersByTime(ms);
const pips = (host) => host.querySelectorAll('.pancake-strike-pip--filled').length;
// Base side time on medium is 3.4s; golden window opens at 60% ≈ 2.04s after pouring.
const POUR_MID_MS = 950; // at random=0.5, firstDelaySec = 0.3 + 0.5*1.1 = 0.85s
const POUR_MIN_MS = 400; // at random=0, firstDelaySec = 0.3s
const TO_GOLDEN_MS = 2300;

describe('PancakeFlipGame', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    PancakeFlipGame.resetSession();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  test('start card with illustrated tile gates play; pans stay empty until התחל', () => {
    document.body.innerHTML = '<div id="host"></div>';
    const host = document.getElementById('host');
    jest.spyOn(Math, 'random').mockReturnValue(0.5);
    const onInteraction = jest.fn();
    const game = new PancakeFlipGame(host, { onInteraction });
    game.start();
    expect(host.querySelector('.pancake-start-img')).not.toBeNull();
    advance(3000);
    expect(zone(host)).toBe('empty');
    expect(onInteraction).not.toHaveBeenCalled();
    host.querySelector('.game-start-btn').click();
    expect(onInteraction).toHaveBeenCalledTimes(1);
    advance(POUR_MID_MS);
    expect(zone(host)).toBe('raw');
    game.destroy();
  });

  test('flip on golden, then serve on golden', () => {
    const { host, game } = setup({ toServe: 5 }, 0.5);
    advance(POUR_MID_MS + TO_GOLDEN_MS);
    expect(zone(host)).toBe('golden');
    pan(host).click();
    expect(pan(host).dataset.side).toBe('2');
    expect(zone(host)).toBe('raw');
    advance(TO_GOLDEN_MS);
    pan(host).click();
    expect(host.querySelector('#pancake-served').textContent).toBe('1');
    expect(zone(host)).toBe('empty');
    game.destroy();
  });

  test('blueberry special pancake awards +2 on serve', () => {
    const { host, game } = setup({ toServe: 5 }, 0); // random 0 -> blueberry!
    advance(POUR_MIN_MS + TO_GOLDEN_MS);
    expect(pan(host).dataset.special).toBe('blueberry');
    pan(host).click(); // flip
    advance(TO_GOLDEN_MS);
    pan(host).click(); // serve
    expect(host.querySelector('#pancake-served').textContent).toBe('2');
    game.destroy();
  });

  test('easy uses 2 skillets and hard uses 4 skillets', () => {
    const easy = setup({ difficulty: 'easy' }, 0.5);
    expect(easy.host.querySelectorAll('.pancake-pan')).toHaveLength(2);
    easy.game.destroy();

    PancakeFlipGame.resetSession();
    const hard = setup({ difficulty: 'hard' }, 0.5);
    expect(hard.host.querySelectorAll('.pancake-pan')).toHaveLength(4);
    expect(hard.host.querySelector('.pancake-stove').classList.contains('pancake-stove--4')).toBe(
      true,
    );
    hard.game.destroy();
  });

  test('tapping a raw pancake is a strike and clears the pan', () => {
    const { host, game } = setup({}, 0.5);
    advance(POUR_MID_MS + 500);
    expect(zone(host)).toBe('raw');
    pan(host).click();
    expect(pips(host)).toBe(1);
    expect(zone(host)).toBe('empty');
    game.destroy();
  });

  test('tapping an empty pan does nothing', () => {
    const { host, game } = setup({}, 0.5);
    pan(host).click();
    expect(pips(host)).toBe(0);
    game.destroy();
  });

  test('a pancake left on the heat burns and costs a strike', () => {
    const { host, game } = setup({ maxStrikes: 9 }, 0.5);
    advance(POUR_MID_MS + 3600);
    expect(zone(host)).toBe('burnt');
    expect(pips(host)).toBe(3);
    advance(900);
    expect(zone(host)).toBe('empty');
    game.destroy();
  });

  test('three strikes ends the run', () => {
    const { onGameOver, onComplete, game } = setup({}, 0.5);
    advance(POUR_MID_MS + 3600 + 600);
    expect(onGameOver).toHaveBeenCalledTimes(1);
    expect(onComplete).not.toHaveBeenCalled();
    game.destroy();
  });

  test('serving toServe pancakes wins', () => {
    const { host, onComplete, onGameOver, game } = setup({ toServe: 2 }, 0.5);
    advance(POUR_MID_MS + TO_GOLDEN_MS);
    pan(host, 0).click();
    pan(host, 1).click();
    advance(TO_GOLDEN_MS);
    pan(host, 0).click();
    pan(host, 1).click();
    advance(600);
    expect(onComplete).toHaveBeenCalledTimes(1);
    advance(5000);
    expect(onGameOver).not.toHaveBeenCalled();
    game.destroy();
  });

  test('endless mode unlocks 4th skillet at 8 served and reports score on game over', () => {
    const { host, game, onGameOver } = setup(
      { difficulty: 'endless', endless: true, maxStrikes: 3, expandAtServed: 2 },
      0, // blueberry (+2) so 1 serve hits expandAtServed=2!
    );
    expect(host.querySelectorAll('.pancake-pan')).toHaveLength(3);
    expect(host.querySelector('#pancake-target').textContent).toBe('∞');

    advance(POUR_MIN_MS + TO_GOLDEN_MS);
    pan(host, 0).click(); // flip all 3 so none burn before side 2 finishes
    pan(host, 1).click();
    pan(host, 2).click();
    advance(TO_GOLDEN_MS);
    pan(host, 0).click(); // serve (+2 -> triggers 4th pan!)
    expect(host.querySelectorAll('.pancake-pan')).toHaveLength(4);

    // Let remaining pans burn to trigger game over with score
    advance(12000);
    expect(onGameOver).toHaveBeenCalledTimes(1);
    expect(onGameOver.mock.calls[0][1].score).toBeGreaterThanOrEqual(2);
    game.destroy();
  });

  test('pause freezes cooking behind pause curtain and ignores taps; resume continues', () => {
    const { host, game } = setup({}, 0.5);
    advance(POUR_MID_MS + 1000);
    const before = pan(host).style.getPropertyValue('--progress');
    game.pause();
    expect(host.querySelector('.pancake-game').classList.contains('is-paused')).toBe(true);
    advance(10000);
    expect(pan(host).style.getPropertyValue('--progress')).toBe(before);
    expect(zone(host)).toBe('raw');
    pan(host).click();
    expect(pips(host)).toBe(0);
    game.resume();
    expect(host.querySelector('.pancake-game').classList.contains('is-paused')).toBe(false);
    advance(1500);
    expect(zone(host)).toBe('golden');
    game.destroy();
  });

  test('destroy stops the loop and pending callbacks', () => {
    const { host, game, onGameOver } = setup({}, 0.5);
    advance(POUR_MID_MS + 3600);
    game.destroy();
    advance(5000);
    expect(onGameOver).not.toHaveBeenCalled();
    expect(host.innerHTML).toBe('');
  });
});
