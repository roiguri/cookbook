import { jest } from '@jest/globals';
import { CookingMemoryGame } from '../../../src/lib/games/memory_game.js';

describe('CookingMemoryGame (Phase 3.4)', () => {
  let container;

  beforeEach(() => {
    jest.useFakeTimers();
    CookingMemoryGame.resetSession();
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
    jest.useRealTimers();
  });

  test('opens on shared start overlay with memory tile art and switches board size', () => {
    const onInteraction = jest.fn();
    const game = new CookingMemoryGame(container, {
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

    expect(container.querySelector('.game-start-overlay')).not.toBeNull();
    expect(container.querySelector('.memory-start-img')).not.toBeNull();
    expect(container.querySelectorAll('.memory-card')).toHaveLength(12);

    // Switch to Hard -> 16 cards
    container.querySelector('[data-difficulty="hard"]').click();
    expect(container.querySelectorAll('.memory-card')).toHaveLength(16);

    // Click Start -> begins play
    container.querySelector('.game-start-btn').click();
    expect(onInteraction).toHaveBeenCalledTimes(1);

    game.destroy();
  });

  test('Easy mode runs brief opening peek and matching all pairs triggers onComplete', () => {
    const onComplete = jest.fn();
    const playSound = jest.fn();
    const game = new CookingMemoryGame(container, {
      difficulty: 'easy',
      skipIntro: true,
      onComplete,
      playSound,
    });
    game.start();

    const cards = Array.from(container.querySelectorAll('.memory-card'));
    expect(cards).toHaveLength(8);
    // Opening peek flips all cards initially
    expect(cards.every((c) => c.classList.contains('flipped'))).toBe(true);
    jest.advanceTimersByTime(1300);
    expect(cards.every((c) => !c.classList.contains('flipped'))).toBe(true);

    // Match all 4 pairs cleanly
    const pairs = new Map();
    cards.forEach((c) => {
      if (!pairs.has(c.dataset.dish)) pairs.set(c.dataset.dish, []);
      pairs.get(c.dataset.dish).push(c);
    });
    for (const [, [a, b]] of pairs) {
      a.click();
      b.click();
    }
    expect(playSound).toHaveBeenCalledWith('flip');
    expect(playSound).toHaveBeenCalledWith('pop');
    expect(playSound).toHaveBeenCalledWith('ding');

    jest.advanceTimersByTime(500);
    expect(onComplete).toHaveBeenCalledWith({ score: 4, perfect: true });
    game.destroy();
  });

  test('anti-cheat pause masks the board and blocks card clicks', () => {
    const game = new CookingMemoryGame(container, { difficulty: 'medium', skipIntro: true });
    game.start();
    game.pause();
    expect(container.querySelector('.memory-game-shell').classList.contains('is-paused')).toBe(
      true,
    );

    const firstCard = container.querySelector('.memory-card');
    firstCard.click();
    expect(firstCard.classList.contains('flipped')).toBe(false);

    game.resume();
    firstCard.click();
    expect(firstCard.classList.contains('flipped')).toBe(true);
    game.destroy();
  });

  test('Endless Marathon escalates board after clear and reports total pairs on out-of-hearts', () => {
    const onGameOver = jest.fn();
    const game = new CookingMemoryGame(container, {
      difficulty: 'endless',
      skipIntro: true,
      peekMs: 0,
      onGameOver,
    });
    game.start();

    // Clear board 1 (4 pairs)
    const cards = Array.from(container.querySelectorAll('.memory-card'));
    const pairs = new Map();
    cards.forEach((c) => {
      if (!pairs.has(c.dataset.dish)) pairs.set(c.dataset.dish, []);
      pairs.get(c.dataset.dish).push(c);
    });
    for (const [, [a, b]] of pairs) {
      a.click();
      b.click();
    }
    jest.advanceTimersByTime(600);

    // Escalated to board 2 (6 pairs = 12 cards)
    expect(game.endlessBoardIndex).toBe(1);
    expect(container.querySelectorAll('.memory-card')).toHaveLength(12);
    expect(game.totalPairsMatched).toBe(4);

    // Trigger 5 mismatches -> game over reporting score: 4
    const b2 = Array.from(container.querySelectorAll('.memory-card'));
    const cA = b2[0];
    const cB = b2.find((c) => c.dataset.dish !== cA.dataset.dish);
    for (let m = 0; m < 5; m += 1) {
      cA.click();
      cB.click();
      jest.advanceTimersByTime(900);
    }
    expect(onGameOver).toHaveBeenCalledWith(expect.any(String), { score: 4 });
    game.destroy();
  });
});
