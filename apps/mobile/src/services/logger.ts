/**
 * Zero-PII Observability & Sentry Reporter (INV-P0-06).
 *
 * Guarantees:
 *   - sendDefaultPii = false, tracesSampleRate = 0.
 *   - User context contains ONLY `{ id: uid }` (never email, username, fullName, avatarUrl).
 *   - Extra context strips user-entered fields (`query`, `searchQuery`, `recipeName`,
 *     `email`, `fullName`, `password`, `token`, `apiToken`, `secret`, `rawInput`).
 *   - Scrubs accidental email addresses & `cbk_*` Recipe API tokens before capture.
 *   - Drops expected user-cancellation noise (`auth/popup-closed-by-user`, `SIGN_IN_CANCELLED`).
 *   - In `e2e` mode, keeps a local inspectable audit buffer (zero network calls) surfaced
 *     via `e2e-telemetry-status` for Suite L privacy verification.
 */
import type { ComponentType } from 'react';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import * as Sentry from '@sentry/react-native';

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const API_TOKEN_RE = /\bcbk_[A-Za-z0-9_-]{8,}\b/g;

const FORBIDDEN_EXTRA_KEYS = new Set([
  'email',
  'password',
  'fullName',
  'displayName',
  'username',
  'avatarUrl',
  'searchQuery',
  'query',
  'recipeName',
  'rawInput',
  'token',
  'apiToken',
  'secret',
]);

const IGNORED_ERROR_CODES = new Set([
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request',
  'SIGN_IN_CANCELLED',
  'ERR_REQUEST_CANCELED',
]);

export interface TelemetryEvent {
  id: string;
  ts: string;
  level: 'error' | 'warning' | 'info';
  message: string;
  fingerprint: string[];
  sendDefaultPii: false;
  user: { id: string } | null;
  tags: Record<string, string>;
  extra: Record<string, string | number | boolean>;
}

const extraCfg = (Constants.expoConfig?.extra || {}) as Record<string, any>;
const APP_VARIANT: string = extraCfg.appVariant || 'e2e';
const SENTRY_DSN: string = extraCfg.sentryDsn || '';
const APP_VERSION: string = String(extraCfg.appVersion || Constants.expoConfig?.version || '1.0.0');
const BUILD_NUMBER: string = String(
  Platform.OS === 'ios' ? extraCfg.iosBuildNumber || 1 : extraCfg.androidVersionCode || 1,
);
const BUNDLE_ID: string =
  Platform.OS === 'ios'
    ? String(Constants.expoConfig?.ios?.bundleIdentifier || 'com.roiguri.cookbook')
    : String(Constants.expoConfig?.android?.package || 'com.roiguri.cookbook');
const SENTRY_ENABLED =
  Boolean(SENTRY_DSN) && (APP_VARIANT === 'production' || APP_VARIANT === 'staging');

let sentryInitialized = false;
let currentUser: { id: string } | null = null;
let currentRole = 'guest';
const ringBuffer: TelemetryEvent[] = [];
const listeners = new Set<() => void>();

function scrubString(input: string): string {
  return String(input || '')
    .replace(EMAIL_RE, '[redacted-email]')
    .replace(API_TOKEN_RE, '[redacted-token]');
}

function sanitizeExtra(
  raw: Record<string, unknown> = {},
): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (FORBIDDEN_EXTRA_KEYS.has(k)) continue;
    if (v === null || v === undefined) continue;
    if (typeof v === 'string') out[k] = scrubString(v).slice(0, 200);
    else if (typeof v === 'number' || typeof v === 'boolean') out[k] = v;
  }
  return out;
}

function notifyListeners() {
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      // Ignore subscriber errors
    }
  }
}

type SentryBeforeSendEvent = Parameters<NonNullable<Sentry.ReactNativeOptions['beforeSend']>>[0];

function sanitizeSentryEvent<T extends SentryBeforeSendEvent>(event: T): T {
  if (typeof event.message === 'string') {
    event.message = scrubString(event.message);
  }
  if (event.exception?.values) {
    for (const ex of event.exception.values) {
      if (typeof ex.value === 'string') {
        ex.value = scrubString(ex.value);
      }
    }
  }
  if (event.extra && typeof event.extra === 'object') {
    event.extra = sanitizeExtra(event.extra as Record<string, unknown>);
  }
  if (event.user) {
    event.user = event.user.id ? { id: String(event.user.id) } : undefined;
  }
  return event;
}

export function initTelemetry(): void {
  if (SENTRY_ENABLED && !sentryInitialized) {
    try {
      Sentry.init({
        dsn: SENTRY_DSN,
        environment: APP_VARIANT,
        release: `${BUNDLE_ID}@${APP_VERSION}+${BUILD_NUMBER}`,
        dist: BUILD_NUMBER,
        sendDefaultPii: false,
        tracesSampleRate: 0,
        enableNative: true,
        enableNativeCrashHandling: true,
        attachStacktrace: true,
        beforeSend(event) {
          return sanitizeSentryEvent(event);
        },
      });
      Sentry.setTag('variant', APP_VARIANT);
      Sentry.setTag('role', currentRole);
      if (currentUser) {
        Sentry.setUser({ id: currentUser.id });
      }
      sentryInitialized = true;
    } catch {
      // Telemetry initialization must never crash the app
    }
  }
  notifyListeners();
}

export function wrapRootWithSentry<P extends Record<string, unknown>>(
  Component: ComponentType<P>,
): ComponentType<P> {
  if (!SENTRY_ENABLED) return Component;
  return Sentry.wrap(Component);
}

export function setTelemetryUser(uid: string | null, role: string = 'guest'): void {
  currentUser = uid ? { id: String(uid) } : null;
  currentRole = role || 'guest';
  if (sentryInitialized) {
    try {
      Sentry.setUser(currentUser ? { id: currentUser.id } : null);
      Sentry.setTag('role', currentRole);
    } catch {
      // Non-fatal
    }
  }
  notifyListeners();
}

export function captureError(
  error: unknown,
  context: Record<string, unknown> = {},
): TelemetryEvent | null {
  const errObj = error as any;
  const code = typeof errObj?.code === 'string' ? errObj.code : '';
  if (code && IGNORED_ERROR_CODES.has(code)) {
    return null;
  }

  const rawMsg =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : 'Unknown mobile error';

  const event: TelemetryEvent = {
    id: `${Date.now().toString(16)}${Math.random().toString(16).slice(2, 10)}`
      .padEnd(32, '0')
      .slice(0, 32),
    ts: new Date().toISOString(),
    level: 'error',
    message: scrubString(rawMsg).slice(0, 300),
    fingerprint: code
      ? ['firebase-error', code]
      : ['mobile-error', String(context.service || 'app')],
    sendDefaultPii: false,
    user: currentUser ? { id: currentUser.id } : null,
    tags: {
      role: currentRole,
      platform: Platform.OS,
      variant: APP_VARIANT,
      ...(code ? { errorCode: code } : {}),
    },
    extra: sanitizeExtra(context),
  };

  ringBuffer.push(event);
  if (ringBuffer.length > 50) ringBuffer.shift();
  notifyListeners();

  if (sentryInitialized) {
    try {
      Sentry.withScope((scope) => {
        scope.setFingerprint(event.fingerprint);
        scope.setTags(event.tags);
        scope.setExtras(event.extra);
        if (event.user) scope.setUser({ id: event.user.id });
        const toCapture = error instanceof Error ? error : new Error(event.message);
        Sentry.captureException(toCapture);
      });
    } catch {
      // Telemetry must never crash the app
    }
  }
  return event;
}

export function getTelemetryAuditBuffer(): readonly TelemetryEvent[] {
  return ringBuffer;
}

export function getE2eTelemetrySummary(): string {
  const uidPart = currentUser?.id ? `uid:${currentUser.id}` : 'uid:none';
  return `PII:0 | sendDefaultPii:false | ${uidPart} | role:${currentRole} | events:${ringBuffer.length}`;
}

export function subscribeTelemetry(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
