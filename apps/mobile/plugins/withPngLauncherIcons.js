/**
 * Expo Config Plugin: PNG Android Launcher Icons for Firebase App Distribution.
 *
 * Expo prebuild emits `.webp` files in `res/mipmap-*` by default, which
 * Firebase App Distribution's APK icon extractor fails to parse (causing a
 * generic letter placeholder in distribution emails and App Tester).
 *
 * This plugin replaces `ic_launcher.webp` and `ic_launcher_round.webp` in
 * every standard density folder with 32-bit `.png` bitmaps generated from the
 * configured `config.icon` while keeping `mipmap-anydpi-v26` adaptive icons
 * intact for Android 8+ devices.
 */
const fs = require('node:fs');
const path = require('node:path');
const { withDangerousMod } = require('@expo/config-plugins');
const { generateImageAsync } = require('@expo/image-utils');

const MIPMAP_DENSITIES = [
  { folder: 'mipmap-mdpi', size: 48 },
  { folder: 'mipmap-hdpi', size: 72 },
  { folder: 'mipmap-xhdpi', size: 96 },
  { folder: 'mipmap-xxhdpi', size: 144 },
  { folder: 'mipmap-xxxhdpi', size: 192 },
];

function withPngLauncherIcons(config) {
  return withDangerousMod(config, [
    'android',
    async (mod) => {
      const iconRelPath = mod.icon;
      if (!iconRelPath || typeof iconRelPath !== 'string') {
        return mod;
      }

      const projectRoot = mod.modRequest.projectRoot;
      const sourceIconPath = path.resolve(projectRoot, iconRelPath);
      if (!fs.existsSync(sourceIconPath)) {
        return mod;
      }

      const resDir = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/res');

      for (const { folder, size } of MIPMAP_DENSITIES) {
        const targetDir = path.join(resDir, folder);
        if (!fs.existsSync(targetDir)) {
          fs.mkdirSync(targetDir, { recursive: true });
        }

        const { source } = await generateImageAsync(
          { projectRoot, cacheType: 'android-png-launcher-icons' },
          {
            src: sourceIconPath,
            width: size,
            height: size,
            resizeMode: 'cover',
            backgroundColor: '#faf6ec',
          },
        );

        for (const baseName of ['ic_launcher', 'ic_launcher_round']) {
          const webpPath = path.join(targetDir, `${baseName}.webp`);
          if (fs.existsSync(webpPath)) {
            fs.unlinkSync(webpPath);
          }
          fs.writeFileSync(path.join(targetDir, `${baseName}.png`), source);
        }
      }

      return mod;
    },
  ]);
}

module.exports = { withPngLauncherIcons };
