/**
 * Parses GitHub Issue Form markdown bodies (`bug.yml`, `feature.yml`) and
 * returns standardized `platform:*` and `priority:*` labels to apply.
 *
 * Usage:
 *   node scripts/ci/triage-issue.mjs --repo roiguri/cookbook --issue 123
 */
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const PLATFORM_PATTERNS = [
  [/-\s*\[[xX]\]\s*Web\b/i, 'platform:web'],
  [/-\s*\[[xX]\]\s*Mobile\s*\(?Android\)?/i, 'platform:mobile'],
  [/-\s*\[[xX]\]\s*Mobile\s*\(?iOS\)?/i, 'platform:ios'],
  [/-\s*\[[xX]\]\s*Backend\b/i, 'platform:backend'],
];

const PRIORITY_PATTERNS = [
  [/\bP0\b/i, 'priority:p0'],
  [/\bP1\b/i, 'priority:p1'],
  [/\bP2\b/i, 'priority:p2'],
];

function extractSection(body, headingRegex) {
  const match = headingRegex.exec(body);
  if (!match) return '';
  const after = body.slice(match.index + match[0].length);
  const nextHeading = /\n###\s+/.exec(after);
  return (nextHeading ? after.slice(0, nextHeading.index) : after).trim();
}

/**
 * Extracts standardized labels from an Issue Form body.
 * @param {string} body
 * @returns {string[]}
 */
export function extractTriageLabels(body) {
  const text = String(body || '');
  const labels = new Set();

  const platformSection = extractSection(text, /###\s+Target Platform\(s\)/i);
  for (const [re, label] of PLATFORM_PATTERNS) {
    if (re.test(platformSection)) labels.add(label);
  }
  // iOS is also a mobile platform
  if (labels.has('platform:ios')) {
    labels.add('platform:mobile');
  }

  const prioritySection = extractSection(text, /###\s+Priority/i);
  for (const [re, label] of PRIORITY_PATTERNS) {
    if (re.test(prioritySection)) {
      labels.add(label);
      break;
    }
  }

  return [...labels].sort();
}

function main() {
  const repoIdx = process.argv.indexOf('--repo');
  const issueIdx = process.argv.indexOf('--issue');
  const repo = repoIdx >= 0 ? process.argv[repoIdx + 1] : process.env.GITHUB_REPOSITORY;
  const issueNumber = issueIdx >= 0 ? process.argv[issueIdx + 1] : '';
  if (!repo || !issueNumber) {
    console.error('Usage: node scripts/ci/triage-issue.mjs --repo <owner/repo> --issue <number>');
    process.exit(1);
  }

  const view = spawnSync(
    'gh',
    ['issue', 'view', String(issueNumber), '--repo', repo, '--json', 'body,labels'],
    { encoding: 'utf8' },
  );
  if (view.status !== 0) {
    console.error(view.stderr || 'Failed to read issue');
    process.exit(view.status || 1);
  }

  const parsed = JSON.parse(view.stdout);
  const existing = new Set((parsed.labels || []).map((l) => l.name));
  const wanted = extractTriageLabels(parsed.body);
  const toAdd = wanted.filter((l) => !existing.has(l));

  if (toAdd.length === 0) {
    console.log(`Issue #${issueNumber}: labels already up to date (${[...existing].join(', ')}).`);
    return;
  }

  const args = ['issue', 'edit', String(issueNumber), '--repo', repo];
  for (const label of toAdd) {
    args.push('--add-label', label);
  }
  const edit = spawnSync('gh', args, { encoding: 'utf8', stdio: 'inherit' });
  if (edit.status !== 0) {
    process.exit(edit.status || 1);
  }
  console.log(`Issue #${issueNumber}: added labels [${toAdd.join(', ')}].`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
