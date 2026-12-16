import { formatRecipeData } from '../../../packages/cookbook-core/recipe-utils/recipe-data-utils.js';
import {
  computeInstructionsHash,
  flattenRecipeSteps,
  formatCompactTimerDuration,
  formatTimerCountdown,
  resolveStepTimersForRecipe,
} from '../../../packages/cookbook-core/recipe-utils/step-timers.js';

describe('step-timers shared DB resolver and formatters (#481)', () => {
  test('formatCompactTimerDuration and formatTimerCountdown format cleanly', () => {
    expect(formatCompactTimerDuration(45)).toBe('45 שנ׳');
    expect(formatCompactTimerDuration(60)).toBe('דקה');
    expect(formatCompactTimerDuration(900)).toBe('15 דק׳');
    expect(formatCompactTimerDuration(3600)).toBe('שעה');
    expect(formatCompactTimerDuration(5400)).toBe('שעה וחצי');
    expect(formatCompactTimerDuration(7200)).toBe('שעתיים');

    expect(formatTimerCountdown(0)).toBe('00:00');
    expect(formatTimerCountdown(5000)).toBe('00:05');
    expect(formatTimerCountdown(900000)).toBe('15:00');
    expect(formatTimerCountdown(3661000)).toBe('1:01:01');
  });

  test('flattenRecipeSteps handles both flat instructions and staged instructionStages', () => {
    expect(flattenRecipeSteps({ instructions: ['שלב א', '  ', 'שלב ב'] })).toEqual([
      { stepIndex: 0, text: 'שלב א' },
      { stepIndex: 1, text: 'שלב ב' },
    ]);
    expect(
      flattenRecipeSteps({
        instructionStages: [
          { title: 'בצק', instructions: ['לשים', 'מתפיחים שעה'] },
          { title: 'אפייה', instructions: ['אופים 20 דקות'] },
        ],
      }),
    ).toEqual([
      { stepIndex: 0, text: 'לשים', stageTitle: 'בצק' },
      { stepIndex: 1, text: 'מתפיחים שעה', stageTitle: 'בצק' },
      { stepIndex: 2, text: 'אופים 20 דקות', stageTitle: 'אפייה' },
    ]);
  });

  test('resolveStepTimersForRecipe returns DB stepTimers when hash matches and ignores stale/invalid entries', () => {
    const steps = [
      { stepIndex: 0, text: 'מחממים תנור ל-180 מעלות' },
      { stepIndex: 1, text: 'אופים 15-20 דקות עד שמזהיב' },
    ];
    const hash = computeInstructionsHash(steps);

    const resolved = resolveStepTimersForRecipe(
      {
        stepTimers: {
          instructionsHash: hash,
          items: [
            { stepIndex: 1, seconds: 900, maxSeconds: 1200, label: 'אפיית העוגה' },
            { stepIndex: 1, seconds: 5, label: 'קצר מדי' }, // below MIN_STEP_TIMER_SECONDS -> dropped
            { stepIndex: 99, seconds: 600, label: 'מחוץ לטווח' }, // out of bounds -> dropped
          ],
        },
      },
      steps,
    );
    expect(resolved.get(0)).toBeUndefined();
    expect(resolved.get(1)).toEqual([
      { seconds: 900, maxSeconds: 1200, chipLabel: '15 דק׳', label: 'אפיית העוגה' },
    ]);

    // Stale hash -> returns empty Map (no on-device regex fallback)
    const stale = resolveStepTimersForRecipe(
      {
        stepTimers: {
          instructionsHash: 'stale000',
          items: [{ stepIndex: 1, seconds: 900, label: 'ישן' }],
        },
      },
      steps,
    );
    expect(stale.size).toBe(0);
  });

  test('formatRecipeData preserves stepTimers from Firestore docs', () => {
    const stepTimers = {
      instructionsHash: 'abcd1234',
      items: [{ stepIndex: 0, seconds: 120, label: 'טיגון' }],
    };
    const formatted = formatRecipeData({
      id: 'r1',
      name: 'פתיתים',
      instructions: ['מטגנים 2 דקות'],
      stepTimers,
    });
    expect(formatted.stepTimers).toEqual(stepTimers);
  });
});
