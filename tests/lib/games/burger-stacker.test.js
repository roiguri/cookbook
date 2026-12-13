import { jest } from '@jest/globals';
import { BurgerStackerGame, buildBurgerRecipe } from '../../../src/lib/games/burger_stacker.js';

describe('BurgerStackerGame (Phase 3.1)', () => {
  let container;

  beforeEach(() => {
    jest.useFakeTimers();
    BurgerStackerGame.resetSession();
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
    jest.useRealTimers();
  });

  test('buildBurgerRecipe builds expected layer counts with anchored patties and bun-top', () => {
    const easy = buildBurgerRecipe('easy');
    expect(easy).toHaveLength(5);
    expect(easy[0]).toBe('patty');
    expect(easy[easy.length - 1]).toBe('bun-top');

    const medium = buildBurgerRecipe('medium');
    expect(medium).toHaveLength(7);
    expect(medium[0]).toBe('patty');
    expect(medium[3]).toBe('patty');
    expect(medium[medium.length - 1]).toBe('bun-top');

    const hard = buildBurgerRecipe('hard');
    expect(hard).toHaveLength(9);
    expect(hard[0]).toBe('patty');
    expect(hard[4]).toBe('patty');
    expect(hard[hard.length - 1]).toBe('bun-top');

    const endless = buildBurgerRecipe('endless');
    expect(endless).not.toContain('bun-top');
    expect(endless[0]).toBe('patty');
  });

  test('opens on shared start overlay and does NOT auto-start until user clicks Start', () => {
    const onInteraction = jest.fn();
    const game = new BurgerStackerGame(container, {
      difficulty: 'medium',
      difficultyOptions: [
        { key: 'easy', label: 'קל', cleared: false },
        { key: 'medium', label: 'בינוני', cleared: false },
        { key: 'hard', label: 'קשה', cleared: false },
        { key: 'endless', label: 'אינסופי', cleared: false },
      ],
      onInteraction,
    });
    game.start();

    expect(game.isRunning).toBe(false);
    expect(onInteraction).not.toHaveBeenCalled();
    expect(container.querySelector('.game-start-overlay')).not.toBeNull();
    expect(container.querySelector('.burger-start-img')).not.toBeNull();

    // Switching difficulty on start card updates recipe
    container.querySelector('[data-difficulty="hard"]').click();
    expect(game.difficulty).toBe('hard');
    expect(game.targetIngredients).toHaveLength(9);

    // Clicking Start begins the round and fires onInteraction
    container.querySelector('.game-start-btn').click();
    expect(game.isRunning).toBe(true);
    expect(onInteraction).toHaveBeenCalledTimes(1);

    game.destroy();
  });

  test('supports pause and resume cleanly', () => {
    const game = new BurgerStackerGame(container, { skipIntro: true, difficulty: 'easy' });
    game.start();
    expect(game.isRunning).toBe(true);
    expect(game.isPaused).toBe(false);

    game.pause();
    expect(game.isPaused).toBe(true);
    expect(game.spawnerId).toBeNull();

    game.resume();
    expect(game.isPaused).toBe(false);
    expect(game.spawnerId).not.toBeNull();

    game.destroy();
  });

  test('allows strikes on easy, triggers sounds, and wins on bun-top', () => {
    const onComplete = jest.fn();
    const onGameOver = jest.fn();
    const playSound = jest.fn();

    const game = new BurgerStackerGame(container, {
      skipIntro: true,
      difficulty: 'easy',
      onComplete,
      onGameOver,
      playSound,
    });
    game.start();

    // Catching a wrong ingredient on easy (maxStrikes: 2) takes a strike instead of instant loss
    game.handleCatch({ element: document.createElement('div'), type: 'bun-top', isHazard: false });
    expect(game.strikes).toBe(1);
    expect(playSound).toHaveBeenCalledWith('error');
    expect(onGameOver).not.toHaveBeenCalled();

    // Catch all expected ingredients in order to win
    for (const ing of game.targetIngredients) {
      game.handleCatch({ element: document.createElement('div'), type: ing, isHazard: false });
    }
    expect(playSound).toHaveBeenCalledWith('ding');
    expect(onComplete).toHaveBeenCalledWith({ score: 5, perfect: false });

    game.destroy();
  });

  test('Endless Sky-High Tower stacks beyond 7 layers, shifts tower, and reports height on 4th strike', () => {
    const onGameOver = jest.fn();
    const game = new BurgerStackerGame(container, {
      skipIntro: true,
      difficulty: 'endless',
      onGameOver,
    });
    game.start();

    // Stack 8 valid layers
    for (let i = 0; i < 8; i += 1) {
      if (game.targetIngredients.length <= i) game._appendEndlessIngredient();
      const ing = game.targetIngredients[i];
      game.handleCatch({ element: document.createElement('div'), type: ing, isHazard: false });
    }
    expect(game.stack.length - 1).toBe(8);
    expect(game.catcher.style.transform).toContain('translate(-50%,');

    // 3 strikes allowed -> 4th strike ends run with score: 8
    for (let s = 0; s < 4; s += 1) {
      game.handleCatch({
        element: document.createElement('div'),
        type: 'fishbone',
        isHazard: true,
      });
    }
    expect(onGameOver).toHaveBeenCalledWith(expect.any(String), { score: 8 });

    game.destroy();
  });
});
