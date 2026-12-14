import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

function walk(dir, exts) {
  const fullDir = path.join(ROOT, dir);
  if (!fs.existsSync(fullDir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(fullDir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') continue;
    const relPath = path.join(dir, entry.name).replace(/\\/g, '/');
    if (entry.isDirectory()) {
      results.push(...walk(relPath, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(relPath);
    }
  }
  return results;
}

/**
 * Approved exemptions / shrinking allowlists (reviewed case-by-case):
 * - Mini-games (`src/lib/games/`, `src/lib/easter-egg/`): isolated Shadow DOM
 *   canvases with custom sprite/game palettes and local stacking contexts.
 * - Category & difficulty palettes (`badges.css`, `cards.css`): multi-color
 *   category gradients/badges intentionally outside the core brand tokens.
 */
const Z_INDEX_EXEMPT_PREFIXES = ['src/lib/games/'];
const CSS_HEX_EXEMPT_PREFIXES = ['src/lib/games/', 'src/lib/easter-egg/'];
const CSS_HEX_ALLOWLIST = new Set([
  'src/styles/components/badges.css',
  'src/styles/components/cards.css',
]);

describe('Web architecture & design conventions (#430)', () => {
  test('no raw app-level z-index > 10 outside tokens.css and mini-games', () => {
    const files = walk('src', ['.css', '.js', '.html']);
    const violations = [];

    for (const relPath of files) {
      if (relPath === 'src/styles/tokens.css') continue;
      if (Z_INDEX_EXEMPT_PREFIXES.some((prefix) => relPath.startsWith(prefix))) continue;

      const lines = fs.readFileSync(path.join(ROOT, relPath), 'utf8').split('\n');
      lines.forEach((line, idx) => {
        const trimmed = line.trim();
        if (trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*')) return;
        const match = line.match(/z-index\s*:\s*(\d+)/);
        if (match && Number(match[1]) > 10) {
          violations.push(`${relPath}:${idx + 1}: ${trimmed}`);
        }
      });
    }

    expect(violations).toEqual([]);
  });

  test('no un-tokenized non-B/W hex colors in Web CSS outside tokens.css and approved allowlist', () => {
    const files = walk('src', ['.css']);
    const violations = [];

    for (const relPath of files) {
      if (relPath === 'src/styles/tokens.css') continue;
      if (CSS_HEX_EXEMPT_PREFIXES.some((prefix) => relPath.startsWith(prefix))) continue;
      if (CSS_HEX_ALLOWLIST.has(relPath)) continue;

      const lines = fs.readFileSync(path.join(ROOT, relPath), 'utf8').split('\n');
      lines.forEach((line, idx) => {
        const trimmed = line.trim();
        if (trimmed.startsWith('/*') || trimmed.startsWith('*')) return;
        // Strip inline comments and valid CSS token fallbacks like var(--primary, #6a994e)
        const stripped = line
          .replace(/\/\*.*?\*\//g, '')
          .replace(/var\(\s*--[^,)]+,\s*[^)]+\)/g, '');
        const hexMatches = stripped.match(/#[0-9a-fA-F]{3,8}\b/g);
        if (!hexMatches) return;
        const nonBW = hexMatches.filter((c) => !/^#(fff|ffffff|000|000000)$/i.test(c));
        if (nonBW.length > 0) {
          violations.push(`${relPath}:${idx + 1}: [${nonBW.join(', ')}] ${trimmed}`);
        }
      });
    }

    expect(violations).toEqual([]);
  });

  test('no direct firebase/* SDK imports outside src/js/services/ and src/js/config/', () => {
    const files = walk('src', ['.js']);
    const violations = [];

    for (const relPath of files) {
      if (
        relPath.startsWith('src/js/services/') ||
        relPath.startsWith('src/js/config/') ||
        relPath.startsWith('src/js/firebase')
      ) {
        continue;
      }
      const lines = fs.readFileSync(path.join(ROOT, relPath), 'utf8').split('\n');
      lines.forEach((line, idx) => {
        if (/from\s+['"]firebase\//.test(line)) {
          violations.push(`${relPath}:${idx + 1}: ${line.trim()}`);
        }
      });
    }

    expect(violations).toEqual([]);
  });

  test('no em dashes in active workflow/top-level docs and GitHub templates', () => {
    const enforcedFiles = [
      'CLAUDE.md',
      'README.md',
      'docs/WORKFLOW.md',
      'docs/RELEASING.md',
      '.agents/rules/software-factory.md',
      ...walk('.github', ['.md', '.yml', '.yaml']),
    ];
    const violations = [];

    for (const relPath of enforcedFiles) {
      const fullPath = path.join(ROOT, relPath);
      if (!fs.existsSync(fullPath)) continue;
      const lines = fs.readFileSync(fullPath, 'utf8').split('\n');
      lines.forEach((line, idx) => {
        if (line.includes('—')) {
          violations.push(`${relPath}:${idx + 1}: ${line.trim()}`);
        }
      });
    }

    expect(violations).toEqual([]);
  });

  test('no leaked /home/<user> paths or *.ts.net hostnames in tracked non-archive files', () => {
    const scanDirs = [
      'src',
      'apps/mobile/src',
      'apps/mobile/app',
      'functions',
      'packages',
      'scripts',
      'docs',
      '.github',
      '.agents',
    ];
    const exts = ['.js', '.mjs', '.ts', '.tsx', '.css', '.md', '.yml', '.yaml', '.json'];
    const files = ['CLAUDE.md', 'README.md', ...scanDirs.flatMap((d) => walk(d, exts))];
    const leakRe = /\/home\/[a-zA-Z0-9._-]+\/|[a-zA-Z0-9._-]+\.ts\.net\b/;
    const violations = [];

    for (const relPath of files) {
      if (relPath.startsWith('docs/archive/')) continue;
      const fullPath = path.join(ROOT, relPath);
      if (!fs.existsSync(fullPath)) continue;
      const lines = fs.readFileSync(fullPath, 'utf8').split('\n');
      lines.forEach((line, idx) => {
        if (leakRe.test(line)) {
          violations.push(`${relPath}:${idx + 1}: ${line.trim()}`);
        }
      });
    }

    expect(violations).toEqual([]);
  });

  test('every TODO comment in code references a GitHub issue as TODO(#N)', () => {
    const codeDirs = [
      'src',
      'apps/mobile/src',
      'apps/mobile/app',
      'functions',
      'packages',
      'scripts',
      'factory',
    ];
    const exts = ['.js', '.mjs', '.ts', '.tsx', '.css', '.sh'];
    const files = codeDirs.flatMap((d) => walk(d, exts));
    const commentTodoRe = /(?:\/\/|\/\*|\*|#)\s*TODO\b(?!\(#\d+\))/;
    const violations = [];

    for (const relPath of files) {
      const fullPath = path.join(ROOT, relPath);
      if (!fs.existsSync(fullPath)) continue;
      const lines = fs.readFileSync(fullPath, 'utf8').split('\n');
      lines.forEach((line, idx) => {
        if (commentTodoRe.test(line)) {
          violations.push(`${relPath}:${idx + 1}: ${line.trim()}`);
        }
      });
    }

    expect(violations).toEqual([]);
  });
});
