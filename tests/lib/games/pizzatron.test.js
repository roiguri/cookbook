import { jest } from '@jest/globals';
import { PizzatronGame } from '../../../src/lib/games/pizzatron.js';

describe('PizzatronGame (Phase 3.2)', () => {
  let container;

  beforeEach(() => {
    jest.useFakeTimers();
    PizzatronGame.resetSession();
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
    jest.useRealTimers();
  });

  test('scales active baskets by difficulty (4 / 5 / 6) and ramps belt speed as spawns increase', () => {
    const easy = new PizzatronGame(container, { difficulty: 'easy', skipIntro: true });
    expect(easy.getActiveToppings()).toHaveLength(4);
    const easyStart = easy.currentBeltSpeed();
    easy.state.spawnCounter = 5;
    expect(easy.currentBeltSpeed()).toBeGreaterThan(easyStart);
    easy.destroy();

    const medium = new PizzatronGame(container, { difficulty: 'medium', skipIntro: true });
    expect(medium.getActiveToppings()).toHaveLength(5);
    expect(medium.currentBeltSpeed()).toBeGreaterThan(easyStart);
    medium.destroy();

    const hard = new PizzatronGame(container, { difficulty: 'hard', skipIntro: true });
    expect(hard.getActiveToppings()).toHaveLength(6);
    expect(hard.currentBeltSpeed()).toBeGreaterThan(medium.currentBeltSpeed());
    hard.destroy();
  });

  test('opens on shared start overlay with pizza tile art and supports difficulty switching', () => {
    const onInteraction = jest.fn();
    const game = new PizzatronGame(container, {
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
    expect(container.querySelector('.game-start-overlay')).not.toBeNull();
    expect(container.querySelector('.pizzatron-start-img')).not.toBeNull();
    expect(container.querySelectorAll('.pizzatron-tray-basket')).toHaveLength(5);

    // Switch to Hard -> tray updates to 6 baskets
    container.querySelector('[data-difficulty="hard"]').click();
    expect(container.querySelectorAll('.pizzatron-tray-basket')).toHaveLength(6);

    // Click Start -> begins play and fires onInteraction
    container.querySelector('.game-start-btn').click();
    expect(game.isRunning).toBe(true);
    expect(onInteraction).toHaveBeenCalledTimes(1);

    game.destroy();
  });

  test('supports pause and resume cleanly', () => {
    const game = new PizzatronGame(container, { difficulty: 'easy', skipIntro: true });
    game.start();
    expect(game.isRunning).toBe(true);

    game.pause();
    expect(game.isPaused).toBe(true);
    expect(game.spawnerId).toBeNull();

    game.resume();
    expect(game.isPaused).toBe(false);
    expect(game.spawnerId).not.toBeNull();

    game.destroy();
  });

  test('tracks strikes on wrong orders and reports score on win and Endless game over', () => {
    const onGameOver = jest.fn();
    const playSound = jest.fn();
    const game = new PizzatronGame(container, {
      difficulty: 'endless',
      skipIntro: true,
      onGameOver,
      playSound,
    });
    game.start();

    // Complete 2 pizzas
    game.onCorrectOrder();
    game.onCorrectOrder();
    expect(game.state.ordersCompleted).toBe(2);

    // 3 wrong pizzas reach the box (maxStrikes: 3) -> game over with score: 2
    const fakeWrongPizza = () => ({
      phase: 'riding',
      requiredToppings: { tomato: 1 },
      currentToppings: {},
      pizzaEl: document.createElement('div'),
      markEl: document.createElement('div'),
      removalTimer: null,
    });

    game.handlePizzaArrival(fakeWrongPizza());
    expect(game.state.strikes).toBe(1);
    expect(playSound).toHaveBeenCalledWith('error');
    expect(onGameOver).not.toHaveBeenCalled();

    game.handlePizzaArrival(fakeWrongPizza());
    expect(game.state.strikes).toBe(2);
    expect(onGameOver).not.toHaveBeenCalled();

    game.handlePizzaArrival(fakeWrongPizza());
    jest.advanceTimersByTime(1000);
    expect(onGameOver).toHaveBeenCalledWith(expect.any(String), { score: 2 });

    game.destroy();
  });
});
