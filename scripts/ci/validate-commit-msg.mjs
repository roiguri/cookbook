/**
 * Validates Conventional Commits and blocks ephemeral Plan footers.
 *
 * Expected header:
 *   <type>(<scope>): <imperative summary, <=72 chars, no trailing period>
 */
const HEADER_RE =
  /^(feat|fix|refactor|docs|test|chore|ci|perf)\((web|mobile|ios|android|shared|backend|functions|rules|docs|ci|workflow|agent|release|repo|e2e|ui)(\/[a-z0-9._-]+)?\): [^\s].*$/;
const ALLOW_AUTO_RE = /^(Merge |Revert |fixup! |squash! |amend! )/;
const PLAN_FOOTER_RE = /^plan\s*:/i;

/**
 * Validates a raw commit message string.
 * @param {string} rawMessage
 * @returns {{ ok: boolean, errors: string[] }}
 */
export function validateCommitMessage(rawMessage) {
  const lines = String(rawMessage || '')
    .split(/\r?\n/)
    .filter((line) => !line.startsWith('#'));

  while (lines.length > 0 && !lines[0].trim()) {
    lines.shift();
  }
  if (lines.length === 0) {
    return { ok: false, errors: ['Empty commit message.'] };
  }

  const header = lines[0];
  if (ALLOW_AUTO_RE.test(header)) {
    return { ok: true, errors: [] };
  }

  const errors = [];
  if (!HEADER_RE.test(header)) {
    errors.push(
      'Header must match `<type>(<scope>): <summary>`.\n' +
        '  Types : feat, fix, refactor, docs, test, chore, ci, perf\n' +
        '  Scopes: web, mobile, ios, android, shared, backend, functions, rules, docs, ci, workflow, agent, release, repo, e2e, ui (optional /subarea)\n' +
        `  Got   : ${JSON.stringify(header)}`,
    );
  }
  if (header.length > 72) {
    errors.push(`Header exceeds 72 characters (${header.length} chars): ${JSON.stringify(header)}`);
  }
  if (header.endsWith('.')) {
    errors.push(`Header must not end with a period: ${JSON.stringify(header)}`);
  }

  for (let i = 1; i < lines.length; i++) {
    if (PLAN_FOOTER_RE.test(lines[i].trim())) {
      errors.push(
        `Line ${i + 1}: do not include ephemeral \`Plan:\` footers in commits (${JSON.stringify(lines[i])}).`,
      );
    }
  }

  return { ok: errors.length === 0, errors };
}
