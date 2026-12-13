import { jest } from '@jest/globals';
import { LayerCakeGame } from 'src/lib/games/layer_cake.js';

function setup(config = {}) {
  document.body.innerHTML = '<div id="host"></div>';
  const host = document.getElementById('host');
  const onComplete = jest.fn();
  const onGameOver = jest.fn();
  const onInteraction = jest.fn();
  const game = new LayerCakeGame(host, {
    toStack: 3,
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
const field = (host) => host.querySelector('.cake-field');
const tap = (host) => {
  const e = new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 });
  field(host).dispatchEvent(e);
};
const dropAt = (game, host, left) => {
  game.state.moving.left = left;
  tap(host);
};
const top = (game) => game.state.layers[game.state.layers.length - 1];
const stacked = (host) => host.querySelector('#cake-stacked').textContent;

describe('LayerCakeGame', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    LayerCakeGame.resetSession();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  test('start card with illustrated tile gates play; base layer on stand, no moving layer yet', () => {
    document.body.innerHTML = '<div id="host"></div>';
    const host = document.getElementById('host');
    const onInteraction = jest.fn();
    const game = new LayerCakeGame(host, { onInteraction });
    game.start();
    expect(host.querySelector('.cake-start-img')).not.toBeNull();
    expect(host.querySelector('.cake-stand-img')).not.toBeNull();
    expect(game.state.layers).toHaveLength(1);
    expect(game.state.moving).toBeNull();
    tap(host);
    expect(game.state.layers).toHaveLength(1);
    host.querySelector('.game-start-btn').click();
    expect(onInteraction).toHaveBeenCalledTimes(1);
    expect(game.state.moving).not.toBeNull();
    game.destroy();
  });

  test('the moving layer slides and bounces within its range', () => {
    const { game } = setup();
    const start = game.state.moving.left;
    advance(300);
    expect(game.state.moving.left).not.toBe(start);
    const seen = new Set();
    for (let i = 0; i < 80; i++) {
      advance(50);
      seen.add(game.state.moving.dir);
      expect(game.state.moving.left).toBeGreaterThanOrEqual(-0.45 - 1e-9);
      expect(game.state.moving.left).toBeLessThanOrEqual(0.85 + 1e-9);
    }
    expect(seen).toEqual(new Set([1, -1]));
    game.destroy();
  });

  test('an offset drop trims the overhang', () => {
    const { host, game } = setup({ toStack: 5 });
    dropAt(game, host, 0.3);
    expect(top(game).left).toBeCloseTo(0.3);
    expect(top(game).width).toBeCloseTo(0.5);
    expect(stacked(host)).toBe('1');
    expect(host.querySelectorAll('.cake-layer--falling')).toHaveLength(1);
    advance(800);
    expect(host.querySelectorAll('.cake-layer--falling')).toHaveLength(0);
    expect(game.state.moving.width).toBeCloseTo(0.5);
    game.destroy();
  });

  test('a near-perfect drop snaps with no trim and golden seam flash', () => {
    const { host, game } = setup({ toStack: 5 });
    dropAt(game, host, 0.205);
    expect(top(game).left).toBeCloseTo(0.2);
    expect(top(game).width).toBeCloseTo(0.6);
    expect(host.querySelectorAll('.cake-layer--falling')).toHaveLength(0);
    expect(top(game).el.classList.contains('cake-layer--perfect-flash')).toBe(true);
    expect(host.querySelector('.cake-toast').textContent).toContain('מושלם');
    game.destroy();
  });

  test('5 consecutive perfect drops place a golden caramel tier and widen the cake', () => {
    const { host, game } = setup({ toStack: 10 });
    // First trim the cake down from 0.60 to 0.45
    dropAt(game, host, 0.35);
    expect(top(game).width).toBeCloseTo(0.45);

    // Now land 5 perfect drops in a row
    for (let i = 0; i < 5; i++) {
      dropAt(game, host, top(game).left);
    }
    expect(top(game).flavor).toBe('gold');
    expect(top(game).width).toBeCloseTo(0.51); // 0.45 + 0.06 widen bonus!
    expect(host.querySelector('.cake-toast').textContent).toContain('התרחבות');
    game.destroy();
  });

  test('easy uses wider base (0.68) and hard uses narrower base (0.50)', () => {
    const easy = setup({ difficulty: 'easy' });
    expect(easy.game.state.layers[0].width).toBeCloseTo(0.68);
    easy.game.destroy();

    LayerCakeGame.resetSession();
    const hard = setup({ difficulty: 'hard' });
    expect(hard.game.state.layers[0].width).toBeCloseTo(0.5);
    hard.game.destroy();
  });

  test('missing the cake entirely loses — possible from the first layer', () => {
    const { host, game, onGameOver, onComplete } = setup();
    advance(5000);
    dropAt(game, host, -0.45);
    advance(800);
    expect(onGameOver).toHaveBeenCalledWith('השכבה נפלה מהעוגה!');
    expect(onComplete).not.toHaveBeenCalled();
    game.destroy();
  });

  test('endless mode reports stacked tower height as score on miss', () => {
    const { host, game, onGameOver } = setup({ difficulty: 'endless', endless: true });
    expect(host.querySelector('#cake-target').textContent).toBe('∞');
    dropAt(game, host, top(game).left);
    dropAt(game, host, top(game).left);
    dropAt(game, host, -0.45); // miss
    advance(800);
    expect(onGameOver).toHaveBeenCalledTimes(1);
    expect(onGameOver.mock.calls[0][1]).toEqual({ score: 2 });
    game.destroy();
  });

  test('stacking toStack layers wins and drops the painted cherry topper', () => {
    const { host, game, onComplete } = setup({ toStack: 3 });
    for (let i = 0; i < 3; i++) dropAt(game, host, top(game).left);
    expect(host.querySelector('.cake-game').classList.contains('cake-game--done')).toBe(true);
    expect(host.querySelector('.cake-cherry-img')).not.toBeNull();
    advance(800);
    expect(onComplete).toHaveBeenCalledTimes(1);
    tap(host);
    expect(game.state.layers).toHaveLength(4);
    game.destroy();
  });

  test('space and enter drop too', () => {
    const { game } = setup({ toStack: 5 });
    for (const init of [{ code: 'Space', key: ' ' }, { key: 'Enter' }]) {
      const n = game.state.layers.length;
      game.state.moving.left = top(game).left;
      window.dispatchEvent(new KeyboardEvent('keydown', init));
      expect(game.state.layers.length).toBe(n + 1);
    }
    game.destroy();
  });

  test('camera scrolls once the cake is tall', () => {
    const { host, game } = setup({ toStack: 20 });
    for (let i = 0; i < 8; i++) dropAt(game, host, top(game).left);
    expect(Number(host.querySelector('.cake-stack').style.getPropertyValue('--cam'))).toBe(3);
    game.destroy();
  });

  test('pause freezes slide behind pause curtain and ignores drops; resume continues', () => {
    const { host, game } = setup();
    advance(200);
    const left = game.state.moving.left;
    game.pause();
    expect(host.querySelector('.cake-game').classList.contains('is-paused')).toBe(true);
    advance(5000);
    expect(game.state.moving.left).toBe(left);
    tap(host);
    expect(game.state.layers).toHaveLength(1);
    game.resume();
    expect(host.querySelector('.cake-game').classList.contains('is-paused')).toBe(false);
    advance(200);
    expect(game.state.moving.left).not.toBe(left);
    game.destroy();
  });

  test('destroy removes listeners and pending callbacks', () => {
    const { host, game, onComplete } = setup({ toStack: 1 });
    dropAt(game, host, top(game).left);
    game.destroy();
    advance(2000);
    expect(onComplete).not.toHaveBeenCalled();
    expect(() =>
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })),
    ).not.toThrow();
    expect(host.innerHTML).toBe('');
  });
});
