import { extractTriageLabels } from '../../../scripts/ci/triage-issue.mjs';

describe('Issue Form auto-triage label extraction', () => {
  test('extracts platforms and priority from a bug form body', () => {
    const body = `
### Target Platform(s)

- [x] Web (Vite SPA)
- [ ] Mobile (Android)
- [x] Mobile (iOS)
- [x] Backend (Functions / Firestore / Storage)

### Priority

P1 - High (broken core workflow, workaround exists)
`;
    expect(extractTriageLabels(body)).toEqual([
      'platform:backend',
      'platform:ios',
      'platform:mobile',
      'platform:web',
      'priority:p1',
    ]);
  });

  test('handles mobile-only P2 feature requests cleanly', () => {
    const body = `
### Target Platform(s)

- [ ] Web (Vite SPA)
- [x] Mobile (Android)

### Priority

P2 - Normal (polish, enhancement, or tech debt)
`;
    expect(extractTriageLabels(body)).toEqual(['platform:mobile', 'priority:p2']);
  });

  test('returns empty array for unstructured issue bodies', () => {
    expect(extractTriageLabels('Just a plain text issue')).toEqual([]);
  });
});
