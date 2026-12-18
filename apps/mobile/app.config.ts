import fs from 'node:fs';
import path from 'node:path';
import type { ConfigContext, ExpoConfig } from 'expo/config';
import { withAndroidManifest, withGradleProperties, withMainActivity } from 'expo/config-plugins';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { withShareReceiver } = require('./plugins/withShareReceiver');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { withAndroidWidgets } = require('./plugins/withAndroidWidgets');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { withCookTimers } = require('./plugins/withCookTimers');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { withPngLauncherIcons } = require('./plugins/withPngLauncherIcons');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const mobileVersion = require('./version.json') as {
  version: string;
  androidVersionCode: number;
  iosBuildNumber: number;
};

type AppVariant = 'e2e' | 'staging' | 'production';

const VARIANT = (process.env.APP_VARIANT || 'e2e') as AppVariant;
const ENABLE_APPLE_PAID = process.env.EXPO_ENABLE_APPLE_PAID_ENTITLEMENTS === 'true';
const PROD_PROJECT_ID = 'my-cook-book-67fde';

const VARIANT_META: Record<
  AppVariant,
  {
    name: string;
    bundleId: string;
    scheme: string;
    configDir: string;
    iconDir: 'dev' | 'staging' | 'prod';
    adaptiveBg: string;
  }
> = {
  e2e: {
    name: 'Cookbook (E2E)',
    bundleId: 'com.roiguri.cookbook.e2e',
    scheme: 'cookbook-e2e',
    configDir: 'config/e2e',
    iconDir: 'dev',
    adaptiveBg: '#0daed1',
  },
  staging: {
    name: 'Cookbook (Staging)',
    bundleId: 'com.roiguri.cookbook.staging',
    scheme: 'cookbook-staging',
    configDir: 'config/staging',
    iconDir: 'staging',
    adaptiveBg: '#3744cf',
  },
  production: {
    name: 'Cookbook',
    bundleId: 'com.roiguri.cookbook',
    scheme: 'cookbook',
    configDir: 'config/production',
    iconDir: 'prod',
    adaptiveBg: '#2a9b69',
  },
};

function existingConfigFile(relPath: string): string | undefined {
  const full = path.resolve(__dirname, relPath);
  return fs.existsSync(full) ? `./${relPath}` : undefined;
}

function readPlistString(xml: string, key: string): string {
  const re = new RegExp(`<key>${key}<\\/key>\\s*<string>([^<]+)<\\/string>`);
  return xml.match(re)?.[1]?.trim() || '';
}

function loadGoogleAuthConfig(configDir: string) {
  let webClientId = '';
  let iosClientId = '';
  let iosUrlScheme = 'com.googleusercontent.apps.cookbook-e2e';

  const androidPath = path.resolve(__dirname, `${configDir}/google-services.json`);
  if (fs.existsSync(androidPath)) {
    const raw = fs.readFileSync(androidPath, 'utf8');
    if (VARIANT !== 'production' && raw.includes(PROD_PROJECT_ID)) {
      throw new Error(
        `Refusing to load production Firebase project (${PROD_PROJECT_ID}) into ${VARIANT} build.`,
      );
    }
    const parsed = JSON.parse(raw);
    const client = (parsed.client || [])[0] || {};
    const oauthClients: Array<{ client_id?: string; client_type?: number }> = [
      ...(client.oauth_client || []),
      ...(client.services?.appinvite_service?.other_platform_oauth_client || []),
    ];
    const webClient = oauthClients.find((c) => c.client_type === 3 && c.client_id);
    if (webClient?.client_id) {
      webClientId = webClient.client_id;
    }
    const iosClientFromJson = oauthClients.find((c) => c.client_type === 2 && c.client_id);
    if (iosClientFromJson?.client_id) {
      iosClientId = iosClientFromJson.client_id;
    }
  }

  const iosPlistPath = path.resolve(__dirname, `${configDir}/GoogleService-Info.plist`);
  if (fs.existsSync(iosPlistPath)) {
    const xml = fs.readFileSync(iosPlistPath, 'utf8');
    if (VARIANT !== 'production' && xml.includes(PROD_PROJECT_ID)) {
      throw new Error(
        `Refusing to load production Firebase project (${PROD_PROJECT_ID}) into ${VARIANT} build.`,
      );
    }
    const plistClientId = readPlistString(xml, 'CLIENT_ID');
    const plistReversedId = readPlistString(xml, 'REVERSED_CLIENT_ID');
    if (plistClientId) iosClientId = plistClientId;
    if (plistReversedId) iosUrlScheme = plistReversedId;
  }

  return { webClientId, iosClientId, iosUrlScheme };
}

function loadFirebaseConfigFromGoogleServices(relPath: string) {
  const full = path.resolve(__dirname, relPath);
  if (!fs.existsSync(full)) return null;
  const raw = fs.readFileSync(full, 'utf8');
  if (VARIANT !== 'production' && raw.includes(PROD_PROJECT_ID)) {
    throw new Error(
      `Refusing to load production Firebase project (${PROD_PROJECT_ID}) into ${VARIANT} build.`,
    );
  }
  const parsed = JSON.parse(raw);
  const projectInfo = parsed.project_info || {};
  const client = (parsed.client || [])[0] || {};
  return {
    apiKey: client.api_key?.[0]?.current_key || '',
    authDomain: `${projectInfo.project_id}.firebaseapp.com`,
    projectId: projectInfo.project_id || '',
    storageBucket: projectInfo.storage_bucket || '',
    messagingSenderId: projectInfo.project_number || '',
    appId: client.client_info?.mobilesdk_app_id || '',
  };
}

export default ({ config }: ConfigContext): ExpoConfig => {
  const meta = VARIANT_META[VARIANT] || VARIANT_META.e2e;
  const googleServicesFile = existingConfigFile(`${meta.configDir}/google-services.json`);
  const googleServiceInfoPlist = existingConfigFile(`${meta.configDir}/GoogleService-Info.plist`);
  const googleAuth = loadGoogleAuthConfig(meta.configDir);

  const firebaseConfig =
    VARIANT === 'staging' || VARIANT === 'production'
      ? loadFirebaseConfigFromGoogleServices(`${meta.configDir}/google-services.json`)
      : {
          apiKey: 'demo-cookbook-e2e-key',
          authDomain: 'demo-cookbook.firebaseapp.com',
          projectId: 'demo-cookbook',
          storageBucket: 'demo-cookbook.appspot.com',
          messagingSenderId: '000000000000',
          appId: '1:000000000000:web:cookbooke2e',
        };

  const plugins: NonNullable<ExpoConfig['plugins']> = [
    'expo-router',
    [
      'expo-localization',
      {
        supportedLocales: {
          ios: ['he', 'en'],
          android: ['he', 'en'],
        },
      },
    ],
    [
      '@react-native-google-signin/google-signin',
      {
        iosUrlScheme: googleAuth.iosUrlScheme,
      },
    ],
    [
      'expo-notifications',
      {
        icon: './assets/notification-icon.png',
        color: '#6a994e',
      },
    ],
    [
      'expo-image-picker',
      {
        photosPermission: 'האפליקציה זקוקה לגישה לתמונות כדי להוסיף תמונות מתכון ולייבא מתכונים.',
        cameraPermission: 'האפליקציה זקוקה לגישה למצלמה כדי לצלם תמונות מתכון או לסרוק מתכון.',
      },
    ],
    'expo-screen-orientation',
    'expo-web-browser',
    ...(VARIANT === 'production' || VARIANT === 'staging'
      ? [
          [
            '@sentry/react-native/expo',
            {
              url: 'https://sentry.io/',
              project: 'cookbook-mobile',
              organization: 'roiguridev',
            },
          ] as [string, Record<string, string>],
        ]
      : []),
  ];

  // Physical-device Apple capabilities requiring a paid Apple Developer account
  // stay cleanly disabled by default in $0 v1 and flip on in Phase 6.
  const iosPaidEntitlements = ENABLE_APPLE_PAID
    ? {
        associatedDomains: [
          'applinks:cookbook.roiguri.com',
          'applinks:our-kitchen-chronicles.netlify.app',
        ],
        entitlements: {
          'aps-environment': VARIANT === 'production' ? 'production' : 'development',
        },
      }
    : {};

  const appLinkPaths = [
    '/recipe/',
    '/categories',
    '/my-meal',
    '/my-recipes',
    '/propose-recipe',
    '/grandmas-cooking',
    '/dashboard',
    '/games',
  ];
  const androidAppLinkFilters =
    VARIANT === 'production' || VARIANT === 'staging'
      ? ['cookbook.roiguri.com', 'our-kitchen-chronicles.netlify.app'].map((host) => ({
          action: 'VIEW',
          autoVerify: true,
          category: ['BROWSABLE', 'DEFAULT'],
          data: appLinkPaths.map((pathPrefix) => ({
            scheme: 'https',
            host,
            pathPrefix,
          })),
        }))
      : undefined;

  const iconPath = `./assets/icons/${meta.iconDir}/wooden-spoon-maskable-512.png`;
  const splashImagePath = `./assets/icons/${meta.iconDir}/wooden-spoon-512.png`;

  const baseConfig: ExpoConfig = {
    ...config,
    name: meta.name,
    slug: 'cookbook-mobile',
    version: mobileVersion.version || '1.0.0',
    scheme: meta.scheme,
    icon: iconPath,
    splash: {
      image: splashImagePath,
      resizeMode: 'contain',
      backgroundColor: '#faf6ec',
    },
    orientation: 'default',
    userInterfaceStyle: 'light',
    newArchEnabled: true,
    extra: {
      appVariant: VARIANT,
      appVersion: mobileVersion.version || '1.0.0',
      androidVersionCode: mobileVersion.androidVersionCode || 1,
      iosBuildNumber: mobileVersion.iosBuildNumber || 1,
      useDtu: VARIANT === 'e2e' || process.env.EXPO_PUBLIC_USE_DTU === 'true',
      applePaidEntitlementsEnabled: ENABLE_APPLE_PAID,
      supportsRTL: true,
      forcesRTL: true,
      canonicalUrl:
        process.env.EXPO_PUBLIC_CANONICAL_URL ||
        process.env.EXPO_PUBLIC_WEB_URL ||
        (VARIANT === 'production'
          ? 'https://cookbook.roiguri.com'
          : 'https://our-kitchen-chronicles.netlify.app'),
      firebaseConfig,
      googleAuth: {
        webClientId: googleAuth.webClientId,
        iosClientId: googleAuth.iosClientId,
      },
      sentryDsn:
        VARIANT === 'production'
          ? process.env.EXPO_PUBLIC_SENTRY_DSN_PRODUCTION || ''
          : VARIANT === 'staging'
            ? process.env.EXPO_PUBLIC_SENTRY_DSN_STAGING || ''
            : '',
    },
    ios: {
      bundleIdentifier: meta.bundleId,
      buildNumber: String(mobileVersion.iosBuildNumber || 1),
      supportsTablet: true,
      infoPlist: {
        CFBundleDevelopmentRegion: 'he',
        CFBundleLocalizations: ['he', 'en'],
        ...(VARIANT === 'e2e' ? { NSAppTransportSecurity: { NSAllowsLocalNetworking: true } } : {}),
      },
      ...(googleServiceInfoPlist ? { googleServicesFile: googleServiceInfoPlist } : {}),
      ...iosPaidEntitlements,
    },
    android: {
      package: meta.bundleId,
      versionCode: mobileVersion.androidVersionCode || 1,
      edgeToEdgeEnabled: true,
      adaptiveIcon: {
        foregroundImage: iconPath,
        backgroundColor: meta.adaptiveBg,
      },
      ...(androidAppLinkFilters ? { intentFilters: androidAppLinkFilters } : {}),
      ...(googleServicesFile ? { googleServicesFile } : {}),
    },
    plugins,
  };

  const withShareManifest = withAndroidManifest(baseConfig, (mod) => {
    const app = mod.modResults.manifest.application?.[0];
    if (app) {
      app.$['android:supportsRtl'] = 'true';
      if (VARIANT === 'e2e') {
        app.$['android:usesCleartextTraffic'] = 'true';
      }
    }
    return mod;
  });

  const withLightweightShare = withPngLauncherIcons(
    withCookTimers(withAndroidWidgets(withShareReceiver(withShareManifest))),
  );

  const withEdgeToEdgeProp = withGradleProperties(withLightweightShare, (mod) => {
    const existing = mod.modResults.find(
      (item) => item.type === 'property' && item.key === 'edgeToEdgeEnabled',
    );
    if (existing && existing.type === 'property') {
      existing.value = 'true';
    } else {
      mod.modResults.push({
        type: 'property',
        key: 'edgeToEdgeEnabled',
        value: 'true',
      });
    }
    return mod;
  });

  // Normalize Android ACTION_SEND intents (shared URLs/images) into app-scheme deep links
  // AND fix RN 0.79 ReactActivityDelegate permission callback stalling when permissions
  // (such as CAMERA) are already granted without an Activity pause/resume cycle.
  return withMainActivity(withEdgeToEdgeProp, (mod) => {
    let contents = mod.modResults.contents;

    const requiredImports = [
      'import android.content.Intent',
      'import android.content.pm.PackageManager',
      'import android.net.Uri',
      'import android.os.Build',
      'import android.os.Handler',
      'import android.os.Looper',
      'import androidx.core.content.ContextCompat',
      'import com.facebook.react.modules.core.PermissionListener',
      'import java.io.File',
      'import java.io.FileOutputStream',
    ];
    const missingImports = requiredImports.filter((imp) => !contents.includes(imp));
    if (missingImports.length > 0 && contents.includes('import com.facebook.react.ReactActivity')) {
      contents = contents.replace(
        'import com.facebook.react.ReactActivity',
        `${missingImports.join('\n')}\nimport com.facebook.react.ReactActivity`,
      );
    }

    if (!contents.includes('normalizeShareIntent(')) {
      if (contents.includes('super.onCreate(null)')) {
        contents = contents.replace(
          'super.onCreate(null)',
          'normalizeShareIntent(intent)?.let { setIntent(it) }\n    super.onCreate(null)',
        );
      }

      const onNewIntentBlock = `override fun onNewIntent(intent: Intent) {
    val normalized = normalizeShareIntent(intent) ?: intent
    setIntent(normalized)
    super.onNewIntent(normalized)
  }`;

      if (contents.includes('override fun onNewIntent(')) {
        contents = contents.replace(
          /override fun onNewIntent\(intent:\s*Intent\)\s*\{[\s\S]*?\n  \}/,
          onNewIntentBlock,
        );
      } else if (/override fun onCreate\(savedInstanceState: Bundle\?\)/.test(contents)) {
        contents = contents.replace(
          /(override fun onCreate\(savedInstanceState: Bundle\?\) \{[\s\S]*?\n  \})/,
          `$1\n\n  ${onNewIntentBlock}`,
        );
      }

      const shareHelpers = `
  private fun normalizeShareIntent(incoming: Intent?): Intent? {
    if (incoming?.action != Intent.ACTION_SEND) return null
    val mimeType = incoming.type ?: ""
    val sharedText = incoming.getStringExtra(Intent.EXTRA_TEXT)?.trim()
    if (!sharedText.isNullOrEmpty() && !mimeType.startsWith("image/", ignoreCase = true)) {
      val deepLink =
        Uri.Builder()
          .scheme("${meta.scheme}")
          .authority("propose-recipe")
          .appendQueryParameter("sharedText", sharedText)
          .build()
      return Intent(Intent.ACTION_VIEW, deepLink)
    }
    if (mimeType.startsWith("image/", ignoreCase = true)) {
      val streamUri: Uri? =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
          incoming.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
        } else {
          @Suppress("DEPRECATION")
          incoming.getParcelableExtra(Intent.EXTRA_STREAM) as? Uri
        }
      if (streamUri != null) {
        val localUri = copySharedImageToCache(streamUri, mimeType) ?: streamUri.toString()
        val deepLink =
          Uri.Builder()
            .scheme("${meta.scheme}")
            .authority("propose-recipe")
            .appendQueryParameter("importImage", localUri)
            .build()
        return Intent(Intent.ACTION_VIEW, deepLink)
      }
      if (!sharedText.isNullOrEmpty()) {
        val deepLink =
          Uri.Builder()
            .scheme("${meta.scheme}")
            .authority("propose-recipe")
            .appendQueryParameter("sharedText", sharedText)
            .build()
        return Intent(Intent.ACTION_VIEW, deepLink)
      }
    }
    return null
  }

  private fun copySharedImageToCache(sourceUri: Uri, mimeType: String): String? {
    return try {
      val ext =
        when {
          mimeType.contains("png", ignoreCase = true) -> "png"
          mimeType.contains("webp", ignoreCase = true) -> "webp"
          mimeType.contains("gif", ignoreCase = true) -> "gif"
          else -> "jpg"
        }
      val input = contentResolver.openInputStream(sourceUri) ?: return null
      val targetFile = File(cacheDir, "shared-import-\${System.currentTimeMillis()}.\$ext")
      input.use { src ->
        FileOutputStream(targetFile).use { dst ->
          src.copyTo(dst)
        }
      }
      Uri.fromFile(targetFile).toString()
    } catch (_: Exception) {
      null
    }
  }
`;

      const lastBraceIdx = contents.lastIndexOf('}');
      if (lastBraceIdx !== -1) {
        contents = `${contents.slice(0, lastBraceIdx)}${shareHelpers}}\n`;
      }
    }

    if (!contents.includes('activePermissionListener')) {
      const permissionHelpers = `
  private var activePermissionListener: PermissionListener? = null
  private var activePermissionRequestCode: Int = -1

  override fun requestPermissions(
    permissions: Array<String>,
    requestCode: Int,
    listener: PermissionListener?
  ) {
    if (
      listener != null &&
        permissions.isNotEmpty() &&
        permissions.all {
          ContextCompat.checkSelfPermission(this, it) == PackageManager.PERMISSION_GRANTED
        }
    ) {
      val granted = IntArray(permissions.size) { PackageManager.PERMISSION_GRANTED }
      Handler(Looper.getMainLooper()).post {
        listener.onRequestPermissionsResult(requestCode, permissions, granted)
      }
      return
    }
    activePermissionRequestCode = requestCode
    activePermissionListener = listener
    super.requestPermissions(permissions, requestCode, null)
  }

  override fun onRequestPermissionsResult(
    requestCode: Int,
    permissions: Array<String>,
    grantResults: IntArray
  ) {
    super.onRequestPermissionsResult(requestCode, permissions, grantResults)
    val listener = activePermissionListener
    if (listener != null && activePermissionRequestCode == requestCode) {
      Handler(Looper.getMainLooper()).post {
        val consumed = listener.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (consumed && activePermissionListener === listener) {
          activePermissionListener = null
          activePermissionRequestCode = -1
        }
      }
    }
  }
`;

      const lastBraceIdx = contents.lastIndexOf('}');
      if (lastBraceIdx !== -1) {
        contents = `${contents.slice(0, lastBraceIdx)}${permissionHelpers}}\n`;
      }
    }

    mod.modResults.contents = contents;
    return mod;
  });
};
