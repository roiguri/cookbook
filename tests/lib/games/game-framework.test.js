import { jest } from '@jest/globals';
import { GameWrapper } from '../../../src/lib/games/game_wrapper.js';
import { gameProgressStore } from '../../../src/lib/games/game_progress.js';
import {
  formatDurationMs,
  renderStarsText,
  showStartOverlay,
} from '../../../src/lib/games/game_start_overlay.js';
import { playGameSound, resetGameAudioForTests } from '../../../src/lib/games/game_audio.js';

describe('Games Framework v2 (Phase 2.2)', () => {
  let host;

  beforeEach(() => {
    jest.useFakeTimers();
    localStorage.clear();
    gameProgressStore.reset();
    resetGameAudioForTests();
    window.matchMedia = jest.fn(() => ({
      matches: false,
      media: '',
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      addListener: jest.fn(),
      removeListener: jest.fn(),
    }));
    host = document.createElement('div');
    document.body.appendChild(host);
  });

  afterEach(() => {
    host.remove();
    jest.useRealTimers();
    delete window.AudioContext;
  });

  test('showStartOverlay renders difficulty pills, stars, and best label and fires callbacks', () => {
    const onDiff = jest.fn();
    const onStart = jest.fn();

    showStartOverlay(host, {
      emoji: '🍔',
      title: 'מגדל ההמבורגר',
      instructions: 'תפסו את המרכיבים',
      stars: 2,
      selectedDifficulty: 'medium',
      difficulties: [
        { key: 'easy', label: 'קל', cleared: true },
        { key: 'medium', label: 'בינוני', cleared: true },
        { key: 'hard', label: 'קשה', cleared: false },
        { key: 'endless', label: 'אינסופי', cleared: false },
      ],
      getBestLabel: (diff) => (diff === 'hard' ? 'השיא שלך: 00:44' : ''),
      onDifficultyChange: onDiff,
      onStart,
    });

    expect(host.querySelector('.game-start-stars').textContent).toBe('★★☆');
    expect(host.querySelector('.game-start-best').hidden).toBe(true);

    const hardPill = host.querySelector('[data-difficulty="hard"]');
    hardPill.click();
    expect(onDiff).toHaveBeenCalledWith('hard');
    expect(hardPill.classList.contains('is-active')).toBe(true);
    expect(host.querySelector('.game-start-best').hidden).toBe(false);
    expect(host.querySelector('.game-start-best').textContent).toBe('השיא שלך: 00:44');

    host.querySelector('.game-start-btn').click();
    expect(onStart).toHaveBeenCalledWith('hard');
    expect(host.querySelector('.game-start-overlay')).toBeNull();
  });

  test('GameWrapper resolves difficulty presets, records wins, shows New Best + Next Difficulty', () => {
    const wrapper = GameWrapper.create('memory', host, { difficulty: 'easy' });
    wrapper.init();

    expect(wrapper.difficulty).toBe('easy');
    expect(wrapper.config.rows).toBe(2);
    expect(host.querySelector('.game-hud-difficulty').textContent).toBe('קל');

    // Simulate gameplay start + 18 seconds + win
    wrapper.startTimer();
    jest.advanceTimersByTime(18000);
    wrapper.onGameComplete({ perfect: true });

    expect(host.querySelector('.overlay-new-best').hidden).toBe(false);
    expect(host.querySelector('.overlay-stars').dataset.stars).toBe('1');
    expect(host.querySelectorAll('.overlay-stars .game-ui-star.is-filled')).toHaveLength(1);
    expect(host.querySelector('.final-time').textContent).toBe('00:18');

    const nextBtn = host.querySelector('.overlay-next-btn');
    expect(nextBtn.hidden).toBe(false);
    expect(nextBtn.textContent).toContain('בינוני');

    // Clicking "Next Difficulty" switches to medium and restarts
    nextBtn.click();
    jest.advanceTimersByTime(350);
    expect(wrapper.difficulty).toBe('medium');
    expect(wrapper.config.rows).toBe(3);
    expect(gameProgressStore.getLastDifficulty('memory')).toBe('medium');

    wrapper.destroy();
  });

  test('GameWrapper supports Endless mode high-score reporting on game over', () => {
    const wrapper = GameWrapper.create('knife', host, { difficulty: 'endless' });
    wrapper.init();

    wrapper.startTimer();
    wrapper.onGameOver('פגעת בפצצה!', { score: 54 });

    expect(host.querySelector('.overlay-new-best').hidden).toBe(false);
    expect(host.querySelector('#overlay-title').textContent).toContain('שיא אינסופי חדש');
    expect(host.querySelector('.final-time').textContent).toBe('54 נק׳');
    expect(gameProgressStore.getGameProgress('knife').tiers.endless.bestScore).toBe(54);

    wrapper.destroy();
  });

  test('GameWrapper HUD mute button toggles store mute and pause button toggles game pause', () => {
    const wrapper = GameWrapper.create('cake', host, { difficulty: 'medium' });
    wrapper.init();

    const muteBtn = host.querySelector('.game-hud-mute');
    expect(muteBtn.dataset.muted).toBe('false');
    expect(muteBtn.querySelector('svg')).not.toBeNull();
    muteBtn.click();
    expect(gameProgressStore.isMuted()).toBe(true);
    expect(muteBtn.dataset.muted).toBe('true');

    const pauseBtn = host.querySelector('.game-hud-pause');
    // Hidden before the game actually starts
    expect(pauseBtn.hidden).toBe(true);

    // Appears once gameplay starts
    wrapper.startTimer();
    expect(pauseBtn.hidden).toBe(false);
    const pauseSpy = jest.spyOn(wrapper.game, 'pause');
    const resumeSpy = jest.spyOn(wrapper.game, 'resume');

    pauseBtn.click();
    expect(pauseSpy).toHaveBeenCalledTimes(1);
    expect(pauseBtn.dataset.state).toBe('paused');

    pauseBtn.click();
    expect(resumeSpy).toHaveBeenCalledTimes(1);
    expect(pauseBtn.dataset.state).toBe('running');

    // Hides again once round ends
    wrapper.onGameOver('נגמר');
    expect(pauseBtn.hidden).toBe(true);

    wrapper.destroy();
  });

  test('GameWrapper hides difficulty UI in asyncReady filler mode', () => {
    const wrapper = GameWrapper.create('memory', host, {
      asyncReady: { text: 'מוכן!', button: 'צפה', onDismiss: jest.fn() },
    });
    wrapper.init();

    expect(host.querySelector('.game-hud-difficulty')).toBeNull();
    wrapper.startTimer();
    wrapper.onGameComplete();
    expect(host.querySelector('.overlay-difficulties').hidden).toBe(true);
    expect(host.querySelector('.overlay-next-btn').hidden).toBe(true);

    wrapper.destroy();
  });

  test('playGameSound respects mute state and safely invokes AudioContext when available', () => {
    const osc = {
      type: 'sine',
      frequency: { setValueAtTime: jest.fn(), exponentialRampToValueAtTime: jest.fn() },
      connect: jest.fn(),
      start: jest.fn(),
      stop: jest.fn(),
    };
    const gain = {
      gain: { setValueAtTime: jest.fn(), exponentialRampToValueAtTime: jest.fn() },
      connect: jest.fn(),
    };
    window.AudioContext = jest.fn(() => ({
      currentTime: 0,
      state: 'running',
      destination: {},
      createOscillator: () => osc,
      createGain: () => gain,
    }));

    expect(playGameSound('ding')).toBe(true);
    expect(osc.start).toHaveBeenCalled();

    gameProgressStore.setMuted(true);
    expect(playGameSound('win')).toBe(false);
    expect(formatDurationMs(65000)).toBe('01:05');
    expect(renderStarsText(3)).toBe('★★★');
  });
});
