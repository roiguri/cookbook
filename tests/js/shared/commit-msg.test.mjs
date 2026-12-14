import { validateCommitMessage } from '../../../scripts/ci/validate-commit-msg.mjs';

describe('commit-msg hook validation', () => {
  test('accepts valid Conventional Commit headers', () => {
    expect(validateCommitMessage('feat(mobile): add onboarding skip button')).toEqual({
      ok: true,
      errors: [],
    });
    expect(validateCommitMessage('fix(web/router): preserve query params on redirect')).toEqual({
      ok: true,
      errors: [],
    });
    expect(validateCommitMessage('docs(workflow): tighten PR verification proof')).toEqual({
      ok: true,
      errors: [],
    });
  });

  test('allows git auto-generated merge and revert commits', () => {
    expect(validateCommitMessage('Merge pull request #470 from roiguri/staging').ok).toBe(true);
    expect(validateCommitMessage('Revert "feat(mobile): something"').ok).toBe(true);
  });

  test('rejects invalid types, scopes, >72 chars, trailing periods, and Plan footers', () => {
    expect(validateCommitMessage('updated stuff').ok).toBe(false);
    expect(validateCommitMessage('feat(unknown): something').ok).toBe(false);
    expect(validateCommitMessage('fix(web): trailing period.').ok).toBe(false);
    expect(validateCommitMessage(`chore(ci): ${'a'.repeat(70)}`).ok).toBe(false);
    expect(validateCommitMessage('feat(web): add feature\n\nPlan: phase-2-plan.md').ok).toBe(false);
  });
});
