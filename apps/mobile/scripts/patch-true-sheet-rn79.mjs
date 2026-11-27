import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const baseDir = path.resolve(
  __dirname,
  '../node_modules/@lodev09/react-native-true-sheet/android/src/main/java/com/lodev09/truesheet',
);

const FILES = [
  'TrueSheetContainerViewManager.kt',
  'TrueSheetContentViewManager.kt',
  'TrueSheetFooterViewManager.kt',
  'TrueSheetHeaderViewManager.kt',
  'TrueSheetPeekViewManager.kt',
  'TrueSheetViewManager.kt',
];

const TARGET = 'view.pointerEvents = PointerEvents.parsePointerEvents(pointerEventsStr)';
const REPLACEMENT = 'view.setPointerEvents(PointerEvents.parsePointerEvents(pointerEventsStr))';

let patched = 0;
for (const file of FILES) {
  const fullPath = path.join(baseDir, file);
  if (!fs.existsSync(fullPath)) continue;
  const content = fs.readFileSync(fullPath, 'utf8');
  if (content.includes(TARGET)) {
    fs.writeFileSync(fullPath, content.replaceAll(TARGET, REPLACEMENT), 'utf8');
    patched += 1;
  }
}

if (patched > 0) {
  console.log(
    `[patch-true-sheet-rn79] Patched ${patched} TrueSheet ViewManager file(s) for RN 0.79.`,
  );
}
