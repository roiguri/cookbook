import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(__dirname, '../node_modules/@lodev09/react-native-true-sheet');

// 1. Android RN 0.79: BaseViewManager.setPointerEvents is a method rather than Kotlin property
const androidDir = path.join(pkgRoot, 'android/src/main/java/com/lodev09/truesheet');
const ANDROID_FILES = [
  'TrueSheetContainerViewManager.kt',
  'TrueSheetContentViewManager.kt',
  'TrueSheetFooterViewManager.kt',
  'TrueSheetHeaderViewManager.kt',
  'TrueSheetPeekViewManager.kt',
  'TrueSheetViewManager.kt',
];
const ANDROID_TARGET = 'view.pointerEvents = PointerEvents.parsePointerEvents(pointerEventsStr)';
const ANDROID_REPLACEMENT =
  'view.setPointerEvents(PointerEvents.parsePointerEvents(pointerEventsStr))';

let patched = 0;
for (const file of ANDROID_FILES) {
  const fullPath = path.join(androidDir, file);
  if (!fs.existsSync(fullPath)) continue;
  const content = fs.readFileSync(fullPath, 'utf8');
  if (content.includes(ANDROID_TARGET)) {
    fs.writeFileSync(fullPath, content.replaceAll(ANDROID_TARGET, ANDROID_REPLACEMENT), 'utf8');
    patched += 1;
  }
}

// 2. iOS RN 0.79: RawEvent exposes `eventTarget` (SharedEventTarget), not RN 0.80+ `shadowNodeFamily`
const iosObserverPath = path.join(pkgRoot, 'ios/core/RNScreensEventObserver.mm');
const IOS_TARGET =
  '      if (auto family = event.shadowNodeFamily.lock()) {\n        Tag screenTag = family->getTag();';
const IOS_REPLACEMENT =
  '      if (auto eventTarget = event.eventTarget) {\n        Tag screenTag = eventTarget->getTag();';

if (fs.existsSync(iosObserverPath)) {
  const content = fs.readFileSync(iosObserverPath, 'utf8');
  if (content.includes(IOS_TARGET)) {
    fs.writeFileSync(iosObserverPath, content.replace(IOS_TARGET, IOS_REPLACEMENT), 'utf8');
    patched += 1;
  }
}

if (patched > 0) {
  console.log(`[patch-true-sheet-rn79] Patched ${patched} TrueSheet file(s) for RN 0.79.`);
}
