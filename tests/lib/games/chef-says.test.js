import { jest } from '@jest/globals';
import { ChefSaysGame } from 'src/lib/games/chef_says.js';

function setup({ picks = [0, 1, 2, 3, 0, 1, 2], padDenominator = 4, ...extraConfig } = {}) {
  document.body.innerHTML = '<div id="host"></div>';
  const host = document.getElementById('host');
  let i = 0;
  jest
    .spyOn(Math, 'random')
    .mockImplementation(() => (picks[i++ % picks.length] + 0.5) / padDenominator);
  const onComplete = jest.fn();
  const onGameOver = jest.fn();
  const onInteraction = jest.fn();
  const game = new ChefSaysGame(host, {
    roundsToWin: 3,
    onComplete,
    onGameOver,
    onInteraction,
    ...extraConfig,
  });
  return { host, game, onComplete, onGameOver, onInteraction };
}

const board = (host) => host.querySelector('.chef-board');
const pad = (host, index) => host.querySelector(`.chef-pad[data-index="${index}"]`);
const tap = (host, index) => pad(host, index).click();
const finishPlayback = () => jest.advanceTimersByTime(20000);

describe('ChefSaysGame', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    ChefSaysGame.resetSession();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  test('shows the start card with illustrated tile first; nothing plays until התחל', () => {
    const { host, game, onInteraction } = setup();
    game.start();
    expect(host.querySelector('.game-start-overlay')).not.toBeNull();
    expect(host.querySelector('.chef-start-img')).not.toBeNull();
    expect(board(host).dataset.phase).toBe('idle');
    expect(onInteraction).not.toHaveBeenCalled();

    host.querySelector('.game-start-btn').click();
    expect(host.querySelector('.game-start-overlay')).toBeNull();
    expect(onInteraction).toHaveBeenCalledTimes(1);
    expect(board(host).dataset.phase).toBe('showing');
  });

  test('restart within a session skips the start card', () => {
    const first = setup();
    first.game.start();
    first.game.destroy();

    const second = setup();
    second.game.start();
    expect(second.host.querySelector('.game-start-overlay')).toBeNull();
    expect(board(second.host).dataset.phase).toBe('showing');
  });

  test('taps are ignored while the chef is showing the sequence', () => {
    const { host, game, onGameOver } = setup();
    game.start();
    host.querySelector('.game-start-btn').click();
    tap(host, 3);
    expect(onGameOver).not.toHaveBeenCalled();
  });

  test('lights sequence pads during playback and updates progress dots on taps', () => {
    const { host, game } = setup();
    game.start();
    host.querySelector('.game-start-btn').click();
    jest.advanceTimersByTime(650);
    expect(pad(host, 0).classList.contains('chef-pad--lit')).toBe(true);
    finishPlayback();
    expect(board(host).dataset.phase).toBe('input');
    expect(host.querySelectorAll('.chef-dot').length).toBe(1);
    expect(host.querySelectorAll('.chef-dot--done').length).toBe(0);

    tap(host, 0);
    expect(host.querySelectorAll('.chef-dot--done').length).toBe(1);
  });

  test('repeating every round wins after roundsToWin', () => {
    const { host, game, onComplete, onGameOver } = setup({ roundsToWin: 3 });
    game.start();
    host.querySelector('.game-start-btn').click();

    const seq = [0, 1, 2];
    for (let round = 1; round <= 3; round++) {
      finishPlayback();
      expect(host.querySelector('#chef-round').textContent).toBe(String(round));
      seq.slice(0, round).forEach((p) => tap(host, p));
    }
    jest.advanceTimersByTime(1000);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onGameOver).not.toHaveBeenCalled();
  });

  test('a wrong tap on medium ends the run and names the expected ingredient', () => {
    const { host, game, onGameOver, onComplete } = setup({ difficulty: 'medium' });
    game.start();
    host.querySelector('.game-start-btn').click();
    finishPlayback();
    tap(host, 2); // expected 0 (tomato)
    expect(pad(host, 0).classList.contains('chef-pad--hint')).toBe(true);
    tap(host, 0);
    jest.advanceTimersByTime(1000);
    expect(onGameOver).toHaveBeenCalledTimes(1);
    expect(onGameOver.mock.calls[0][0]).toContain('עגבנייה');
    expect(onComplete).not.toHaveBeenCalled();
  });

  test('easy difficulty grants one second-chance heart and replays the sequence on first mistake', () => {
    const { host, game, onGameOver } = setup({ difficulty: 'easy', roundsToWin: 3 });
    game.start();
    host.querySelector('.game-start-btn').click();
    expect(host.querySelectorAll('.chef-heart--full').length).toBe(2);

    finishPlayback();
    tap(host, 2); // first mistake -> should NOT end run
    expect(host.querySelectorAll('.chef-heart--full').length).toBe(1);
    expect(onGameOver).not.toHaveBeenCalled();

    // After retry delay + replay playback, player can answer again
    finishPlayback();
    expect(board(host).dataset.phase).toBe('input');

    // Second mistake ends the run
    tap(host, 2);
    jest.advanceTimersByTime(1000);
    expect(onGameOver).toHaveBeenCalledTimes(1);
  });

  test('hard difficulty renders 6 illustrated ingredient pads', () => {
    const { host, game } = setup({ difficulty: 'hard', padDenominator: 6, picks: [4, 5] });
    game.start();
    expect(host.querySelectorAll('.chef-pad').length).toBe(6);
    expect(board(host).classList.contains('chef-board--6')).toBe(true);
    expect(host.querySelectorAll('.chef-pad-img').length).toBe(6);
  });

  test('endless mode expands from 4 pads to 6 pads at round 6 and reports completed score', () => {
    const { host, game, onGameOver } = setup({
      difficulty: 'endless',
      endless: true,
      picks: [0, 1, 2, 3, 0, 0],
      padDenominator: 4,
    });
    game.start();
    host.querySelector('.game-start-btn').click();
    expect(host.querySelectorAll('.chef-pad').length).toBe(4);
    expect(host.querySelector('#chef-round-target').textContent).toBe('∞');

    // Clear rounds 1 through 5 on 4-pad board
    const seq = [0, 1, 2, 3, 0];
    for (let round = 1; round <= 5; round++) {
      finishPlayback();
      seq.slice(0, round).forEach((p) => tap(host, p));
      jest.advanceTimersByTime(1000);
    }

    // Round 6 should expand to 6 pads!
    expect(host.querySelectorAll('.chef-pad').length).toBe(6);
    expect(board(host).classList.contains('chef-board--6')).toBe(true);

    // Advance past expand banner + sequence playback, then fail
    finishPlayback();
    tap(host, 5); // wrong (expected 0)
    jest.advanceTimersByTime(1000);
    expect(onGameOver).toHaveBeenCalledTimes(1);
    expect(onGameOver.mock.calls[0][1]).toEqual({ score: 5 });
  });

  test('pause blocks input and replays sequence cleanly when resumed mid-playback', () => {
    const { host, game, onGameOver } = setup();
    game.start();
    host.querySelector('.game-start-btn').click();

    // Pause mid-playback
    game.pause();
    expect(host.querySelector('.chef-game').classList.contains('is-paused')).toBe(true);
    expect(jest.getTimerCount()).toBe(0);

    // Resume replays sequence
    game.resume();
    expect(host.querySelector('.chef-game').classList.contains('is-paused')).toBe(false);
    finishPlayback();
    expect(board(host).dataset.phase).toBe('input');

    // Pause during input blocks taps
    game.pause();
    tap(host, 3);
    expect(onGameOver).not.toHaveBeenCalled();

    game.resume();
    tap(host, 0);
    expect(board(host).dataset.phase).toBe('between');
  });

  test('destroy mid-playback clears pending timers', () => {
    const { host, game, onGameOver, onComplete } = setup();
    game.start();
    host.querySelector('.game-start-btn').click();
    game.destroy();
    expect(jest.getTimerCount()).toBe(0);
    expect(host.innerHTML).toBe('');
    jest.advanceTimersByTime(20000);
    expect(onGameOver).not.toHaveBeenCalled();
    expect(onComplete).not.toHaveBeenCalled();
  });
});
