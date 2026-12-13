import { jest } from '@jest/globals';
import { KnifeSkillsGame } from '../../../src/lib/games/knife_skills.js';

describe('KnifeSkillsGame (Phase 3.3)', () => {
  let container;

  beforeEach(() => {
    jest.useFakeTimers();
    KnifeSkillsGame.resetSession();
    container = document.createElement('div');
    document.body.appendChild(container);
    // Resolve image preloads immediately in jsdom
    global.Image = class {
      set src(_v) {
        if (typeof this.onload === 'function') this.onload();
      }
    };
  });

  afterEach(() => {
    container.remove();
    jest.useRealTimers();
  });

  test('opens on shared start overlay with knife tile art and switches difficulty', async () => {
    const onInteraction = jest.fn();
    const game = new KnifeSkillsGame(container, {
      difficulty: 'medium',
      difficultyOptions: [
        { key: 'easy', label: 'קל', cleared: false },
        { key: 'medium', label: 'בינוני', cleared: false },
        { key: 'hard', label: 'קשה', cleared: false },
        { key: 'endless', label: 'אינסופי', cleared: false },
      ],
      onInteraction,
    });
    await game.start();

    expect(game.state.isRunning).toBe(false);
    expect(container.querySelector('.game-start-overlay')).not.toBeNull();
    expect(container.querySelector('.knife-start-img')).not.toBeNull();
    expect(container.querySelectorAll('.knife-strike-pip')).toHaveLength(3);

    // Switch to Easy -> 4 strike pips
    container.querySelector('[data-difficulty="easy"]').click();
    expect(container.querySelectorAll('.knife-strike-pip')).toHaveLength(4);

    // Click Start -> begins play and fires onInteraction
    container.querySelector('.game-start-btn').click();
    expect(game.state.isRunning).toBe(true);
    expect(onInteraction).toHaveBeenCalledTimes(1);

    game.destroy();
  });

  test('supports pause and resume cleanly', async () => {
    const game = new KnifeSkillsGame(container, { difficulty: 'medium', skipIntro: true });
    await game.start();
    expect(game.state.isRunning).toBe(true);

    game.pause();
    expect(game.state.isPaused).toBe(true);
    expect(game.spawnerId).toBeNull();

    game.resume();
    expect(game.state.isPaused).toBe(false);
    expect(game.spawnerId).not.toBeNull();

    game.destroy();
  });

  test('golden_pomegranate awards +3 slices / +5 score and plays ding sound', async () => {
    const playSound = jest.fn();
    const game = new KnifeSkillsGame(container, {
      difficulty: 'hard',
      skipIntro: true,
      playSound,
    });
    await game.start();

    game.handleProduceSlice({ isBonus: false }, { x: 100, y: 100 });
    expect(game.state.sliced).toBe(1);
    expect(playSound).toHaveBeenCalledWith('slice');

    game.handleProduceSlice({ isBonus: true }, { x: 120, y: 120 });
    expect(game.state.sliced).toBe(4);
    expect(game.state.score).toBe(6);
    expect(playSound).toHaveBeenCalledWith('ding');

    game.destroy();
  });

  test('Endless mode scores fruit + combo bonus and ends on hazard hit with total score', async () => {
    const onGameOver = jest.fn();
    const game = new KnifeSkillsGame(container, {
      difficulty: 'endless',
      skipIntro: true,
      onGameOver,
    });
    await game.start();

    game.handleProduceSlice({ isBonus: false }, { x: 80, y: 80 });
    game.handleProduceSlice({ isBonus: false }, { x: 90, y: 80 });
    // Simulate a 2-fruit combo run
    game.stroke = { runDir: { x: 1, y: 0 }, runCount: 2, runLastPoint: { x: 90, y: 80 } };
    game.finalizeRun();
    expect(game.state.score).toBe(4); // 2 fruits + 2 combo bonus

    game.endRun('hazard', { type: 'bomb' });
    expect(onGameOver).toHaveBeenCalledWith('פגעת בפצצה!', { score: 4 });

    game.destroy();
  });
});
