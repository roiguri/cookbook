import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';
import * as Clipboard from 'expo-clipboard';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { parseYouTubeUrl } from '@cookbook/core/youtube-url';
import { colors, fontStyles, radii, spacing, statusColors, typeScale } from '@/theme';
import { Button, ConfirmDialog, ModalSheet, PressableScale, useToast } from '@/components/ui';
import { useImportJobs } from '@/context/ImportJobsContext';
import { useSession } from '@/context/SessionContext';
import { GameHostModal } from '@/games-host';
import { captureError } from '@/services/logger';
import { NotificationService } from '@/services/users/notification-service';
import {
  RecipeImportService,
  type ExtractedRecipeData,
  type RecipeImportMode,
} from '@/services/recipes/recipe-import-service';
import {
  launchCameraSafely,
  launchImageLibrarySafely,
  waitForModalDismiss,
} from '@/utils/image-picker-helper';

const MAX_IMPORT_IMAGES = 5;
const MAX_IMAGE_EDGE_PX = 1024;

interface ImportImageItem {
  id: string;
  uri: string;
  width?: number;
  height?: number;
  rotating?: boolean;
}

export interface RecipeImportModalProps {
  visible: boolean;
  initialMode?: RecipeImportMode;
  initialUrl?: string;
  initialImageUris?: string[];
  onClose: () => void;
  onExtracted: (result: { data: ExtractedRecipeData; sourceUrl: string | null }) => void;
}

type ModalPhase = 'input' | 'extracting' | 'error';

function isValidWebUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function makeTempId(): string {
  return `imp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

async function prepareImageForGemini(
  item: ImportImageItem,
): Promise<{ base64: string; mimeType: string }> {
  const actions: ImageManipulator.Action[] = [];
  if (item.width && item.height) {
    if (item.width > MAX_IMAGE_EDGE_PX || item.height > MAX_IMAGE_EDGE_PX) {
      if (item.width >= item.height) {
        actions.push({ resize: { width: MAX_IMAGE_EDGE_PX } });
      } else {
        actions.push({ resize: { height: MAX_IMAGE_EDGE_PX } });
      }
    }
  } else {
    actions.push({ resize: { width: MAX_IMAGE_EDGE_PX } });
  }

  const manipulated = await ImageManipulator.manipulateAsync(item.uri, actions, {
    compress: 0.8,
    format: ImageManipulator.SaveFormat.JPEG,
    base64: true,
  });

  if (!manipulated.base64) {
    throw new Error('Failed to encode image as base64');
  }
  return { base64: manipulated.base64, mimeType: 'image/jpeg' };
}

export function RecipeImportModal({
  visible,
  initialMode = 'image',
  initialUrl = '',
  initialImageUris,
  onClose,
  onExtracted,
}: RecipeImportModalProps) {
  const [mode, setMode] = useState<RecipeImportMode>(initialMode);
  const [images, setImages] = useState<ImportImageItem[]>([]);
  const [webUrl, setWebUrl] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [phase, setPhase] = useState<ModalPhase>('input');
  const [extractedData, setExtractedData] = useState<ExtractedRecipeData | null>(null);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [limitNotice, setLimitNotice] = useState<string | null>(null);
  const [pasteNotice, setPasteNotice] = useState<string | null>(null);
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [pickerActive, setPickerActive] = useState(false);
  const [queuingBackground, setQueuingBackground] = useState(false);
  const [pushOptInOpen, setPushOptInOpen] = useState(false);
  const [enablingPush, setEnablingPush] = useState(false);

  const { user } = useSession();
  const { queueUrlJob, queueImageJob } = useImportJobs();
  const { showToast } = useToast();

  const requestIdRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const deliveredRef = useRef(false);
  const prevVisibleRef = useRef(false);
  const pickingRef = useRef(false);
  const preparedImagesRef = useRef<Array<{ base64: string; mimeType: string }> | null>(null);

  const cancelInFlight = useCallback(() => {
    requestIdRef.current += 1;
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
  }, []);

  // Initialize / reset modal state whenever it opens or closes
  useEffect(() => {
    const justOpened = visible && !prevVisibleRef.current;
    prevVisibleRef.current = visible;

    if (justOpened) {
      cancelInFlight();
      deliveredRef.current = false;
      setPickerActive(false);
      pickingRef.current = false;
      setPhase('input');
      setExtractedData(null);
      setSourceUrl(null);
      setErrorMessage(null);
      setLimitNotice(null);
      setPasteNotice(null);
      setConfirmCancelOpen(false);
      setQueuingBackground(false);
      preparedImagesRef.current = null;
      setMode(initialMode);

      if (initialMode === 'video') {
        setVideoUrl(initialUrl || '');
        setWebUrl('');
        setImages([]);
      } else if (initialMode === 'url') {
        setWebUrl(initialUrl || '');
        setVideoUrl('');
        setImages([]);
      } else {
        setWebUrl('');
        setVideoUrl('');
        setImages(
          (initialImageUris || []).slice(0, MAX_IMPORT_IMAGES).map((uri) => ({
            id: makeTempId(),
            uri,
          })),
        );
      }
    } else if (!visible) {
      setPickerActive(false);
      pickingRef.current = false;
      setConfirmCancelOpen(false);
      setPasteNotice(null);
      cancelInFlight();
    }
  }, [visible, initialMode, initialUrl, initialImageUris, cancelInFlight]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      cancelInFlight();
    };
  }, [cancelInFlight]);

  const videoValidation = useMemo(() => {
    const trimmed = videoUrl.trim();
    if (!trimmed) return { valid: false, showError: false };
    const parsed = parseYouTubeUrl(trimmed);
    const valid = Boolean(parsed && parsed.videoId);
    return { valid, showError: !valid };
  }, [videoUrl]);

  const canExtract = useMemo(() => {
    if (mode === 'image') return images.length > 0 && !images.some((i) => i.rotating);
    if (mode === 'url') return isValidWebUrl(webUrl);
    return videoValidation.valid;
  }, [mode, images, webUrl, videoValidation.valid]);

  const extractButtonLabel =
    mode === 'image' ? 'חלץ מתכון' : mode === 'video' ? 'ייבא מסרטון' : 'ייבא מכתובת';

  const switchTab = useCallback((nextMode: RecipeImportMode) => {
    setMode(nextMode);
    setErrorMessage(null);
    setLimitNotice(null);
    setPasteNotice(null);
    setPhase('input');
  }, []);

  const handlePasteUrl = useCallback(async (target: 'url' | 'video') => {
    try {
      const raw = await Clipboard.getStringAsync();
      const trimmed = (raw || '').trim();
      if (!trimmed) {
        setPasteNotice('הלוח ריק — העתיקו קישור ונסו שוב');
        return;
      }
      setPasteNotice(null);
      setErrorMessage(null);
      if (target === 'url') {
        setWebUrl(trimmed);
      } else {
        setVideoUrl(trimmed);
      }
    } catch {
      setPasteNotice('לא ניתן לקרוא מהלוח כרגע');
    }
  }, []);

  const pickImagesFromLibrary = useCallback(async () => {
    if (pickingRef.current) return;
    setLimitNotice(null);
    const remaining = MAX_IMPORT_IMAGES - images.length;
    if (remaining <= 0) {
      setLimitNotice('ניתן להעלות עד 5 תמונות בלבד');
      return;
    }

    pickingRef.current = true;
    setPickerActive(true);
    try {
      await waitForModalDismiss();
      const result = await launchImageLibrarySafely({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        selectionLimit: remaining,
        quality: 0.9,
      });

      if (result.status === 'denied') {
        setErrorMessage('נדרשת הרשאת גישה לגלריה כדי לבחור תמונות.');
        return;
      }
      if (result.status === 'error') {
        setErrorMessage('לא הצלחנו לפתוח את הגלריה. נסו שוב.');
        return;
      }
      if (result.status !== 'picked') return;

      const toAdd = result.assets.slice(0, remaining);
      if (result.assets.length > remaining) {
        setLimitNotice('ניתן להעלות עד 5 תמונות בלבד');
      }

      setImages((prev) => [
        ...prev,
        ...toAdd.map((asset) => ({
          id: makeTempId(),
          uri: asset.uri,
          width: asset.width,
          height: asset.height,
        })),
      ]);
      setErrorMessage(null);
    } finally {
      pickingRef.current = false;
      setPickerActive(false);
    }
  }, [images.length]);

  const capturePhotoWithCamera = useCallback(async () => {
    if (pickingRef.current) return;
    setLimitNotice(null);
    if (images.length >= MAX_IMPORT_IMAGES) {
      setLimitNotice('ניתן להעלות עד 5 תמונות בלבד');
      return;
    }

    const existingPerm = await ImagePicker.getCameraPermissionsAsync();
    if (!existingPerm.granted && !existingPerm.canAskAgain) {
      setErrorMessage('הגישה למצלמה חסומה. אפשר להפעיל אותה בהגדרות האפליקציה במכשיר.');
      return;
    }

    pickingRef.current = true;
    setPickerActive(true);
    try {
      await waitForModalDismiss();
      const result = await launchCameraSafely({
        mediaTypes: ['images'],
        quality: 0.9,
      });

      if (result.status === 'denied') {
        setErrorMessage(
          result.canAskAgain
            ? 'נדרשת הרשאת גישה למצלמה כדי לצלם מתכון.'
            : 'הגישה למצלמה חסומה. אפשר להפעיל אותה בהגדרות האפליקציה במכשיר.',
        );
        return;
      }
      if (result.status === 'error') {
        setErrorMessage('לא הצלחנו לפתוח את המצלמה. נסו שוב.');
        return;
      }
      if (result.status !== 'picked' || !result.assets[0]) return;

      const asset = result.assets[0];
      setImages((prev) => [
        ...prev,
        {
          id: makeTempId(),
          uri: asset.uri,
          width: asset.width,
          height: asset.height,
        },
      ]);
      setErrorMessage(null);
    } finally {
      pickingRef.current = false;
      setPickerActive(false);
    }
  }, [images.length]);

  const rotateImage = useCallback(
    async (id: string, degrees: 90 | -90) => {
      const target = images.find((img) => img.id === id);
      if (!target || target.rotating) return;

      setImages((prev) => prev.map((img) => (img.id === id ? { ...img, rotating: true } : img)));
      try {
        const rotated = await ImageManipulator.manipulateAsync(target.uri, [{ rotate: degrees }], {
          compress: 0.85,
          format: ImageManipulator.SaveFormat.JPEG,
        });
        setImages((prev) =>
          prev.map((img) =>
            img.id === id
              ? {
                  ...img,
                  uri: rotated.uri,
                  width: rotated.width,
                  height: rotated.height,
                  rotating: false,
                }
              : img,
          ),
        );
      } catch {
        setImages((prev) => prev.map((img) => (img.id === id ? { ...img, rotating: false } : img)));
      }
    },
    [images],
  );

  const moveImage = useCallback((index: number, delta: -1 | 1) => {
    setImages((prev) => {
      const nextIndex = index + delta;
      if (nextIndex < 0 || nextIndex >= prev.length) return prev;
      const copy = [...prev];
      const temp = copy[index];
      copy[index] = copy[nextIndex];
      copy[nextIndex] = temp;
      return copy;
    });
  }, []);

  const removeImage = useCallback((index: number) => {
    setLimitNotice(null);
    setImages((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const deliverAndClose = useCallback(
    (data: ExtractedRecipeData | null, url: string | null) => {
      cancelInFlight();
      setConfirmCancelOpen(false);
      setPhase('input');
      if (data && !deliveredRef.current) {
        deliveredRef.current = true;
        onExtracted({ data, sourceUrl: url });
      }
      onClose();
    },
    [cancelInFlight, onClose, onExtracted],
  );

  const handleFillerCloseRequest = useCallback(() => {
    // If extraction already finished, closing still applies extracted data (Web parity)
    if (extractedData) {
      setConfirmCancelOpen(false);
      deliverAndClose(extractedData, sourceUrl);
      return;
    }

    // Tapping close opens confirm dialog; pressing Android hardware back while open dismisses it
    setConfirmCancelOpen((open) => !open);
  }, [extractedData, sourceUrl, deliverAndClose]);

  const handleExtract = useCallback(async () => {
    if (!canExtract) return;

    cancelInFlight();
    const myRequestId = requestIdRef.current;
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setErrorMessage(null);
    setPasteNotice(null);
    setConfirmCancelOpen(false);
    setExtractedData(null);
    setPhase('extracting');

    const activeSourceUrl =
      mode === 'url' ? webUrl.trim() : mode === 'video' ? videoUrl.trim() : null;
    setSourceUrl(activeSourceUrl);

    try {
      let data: ExtractedRecipeData;
      if (mode === 'image') {
        const prepared = await Promise.all(images.map(prepareImageForGemini));
        preparedImagesRef.current = prepared;
        if (requestIdRef.current !== myRequestId) return;
        data = await RecipeImportService.extractFromImages(prepared, {
          signal: controller.signal,
        });
      } else if (mode === 'video') {
        data = await RecipeImportService.extractFromVideo(videoUrl.trim(), {
          signal: controller.signal,
        });
      } else {
        data = await RecipeImportService.extractFromUrl(webUrl.trim(), {
          signal: controller.signal,
        });
      }

      if (requestIdRef.current !== myRequestId) return;

      if (!data || typeof data !== 'object' || Object.keys(data).length === 0) {
        throw new Error('Could not extract: empty response');
      }

      setConfirmCancelOpen(false);
      setExtractedData(data);
    } catch (err: any) {
      if (err?.name === 'AbortError' || requestIdRef.current !== myRequestId) return;
      const hebrewError = RecipeImportService.mapImportErrorToHebrew(err, mode);
      setErrorMessage(hebrewError);
      setConfirmCancelOpen(false);
      setPhase('error');
    }
  }, [canExtract, cancelInFlight, mode, images, webUrl, videoUrl]);

  const handleRetryFromError = useCallback(() => {
    setErrorMessage(null);
    setPhase('input');
  }, []);

  const handleContinueInBackground = useCallback(async () => {
    if (queuingBackground) return;
    setQueuingBackground(true);
    cancelInFlight();

    try {
      let duplicate = false;
      if (mode === 'image') {
        const prepared =
          preparedImagesRef.current && preparedImagesRef.current.length > 0
            ? preparedImagesRef.current
            : await Promise.all(images.map(prepareImageForGemini));
        const res = await queueImageJob(prepared);
        duplicate = res.duplicate;
      } else {
        const rawUrl = mode === 'video' ? videoUrl.trim() : webUrl.trim();
        const res = await queueUrlJob(rawUrl, mode);
        duplicate = res.duplicate;
      }

      setConfirmCancelOpen(false);
      setPhase('input');
      showToast(
        duplicate
          ? 'המתכון הזה כבר בעיבוד או מחכה לך בספרייה'
          : 'המתכון ממשיך לעבוד ברקע — נודיע כשהוא מוכן בספרייה שלך',
        'success',
        4000,
      );
      onClose();

      // Contextual one-time push opt-in prompt if user hasn't enabled notifications yet
      if (user?.uid) {
        const promptKey = `cookbook:import_push_prompted:${user.uid}`;
        try {
          const alreadyPrompted = await AsyncStorage.getItem(promptKey);
          if (!alreadyPrompted) {
            const pushStatus = await NotificationService.getStatus(user.uid);
            if (pushStatus === 'default' || pushStatus === 'granted-unregistered') {
              await AsyncStorage.setItem(promptKey, '1');
              setPushOptInOpen(true);
            }
          }
        } catch {
          // Best-effort prompt; never disrupt import flow
        }
      }
    } catch (err) {
      captureError(err, { service: 'recipe-import', op: 'continueInBackground', mode });
      showToast('לא הצלחנו להעביר לעיבוד ברקע. נסו שוב.', 'error', 4000);
      setPhase('input');
    } finally {
      setQueuingBackground(false);
    }
  }, [
    queuingBackground,
    cancelInFlight,
    mode,
    images,
    videoUrl,
    webUrl,
    queueImageJob,
    queueUrlJob,
    showToast,
    onClose,
    user?.uid,
  ]);

  const handleConfirmPushOptIn = useCallback(async () => {
    if (!user?.uid || enablingPush) return;
    setEnablingPush(true);
    try {
      const result = await NotificationService.enable(user.uid);
      setPushOptInOpen(false);
      if (result.ok) {
        showToast('התראות הופעלו — נודיע כשהמתכון מוכן!', 'success');
      } else if (result.reason === 'denied') {
        showToast('המכשיר חסם התראות. ניתן לאפשר אותן בהגדרות המכשיר.', 'info', 3500);
      }
    } finally {
      setEnablingPush(false);
    }
  }, [user?.uid, enablingPush, showToast]);

  const showInputModal = visible && phase !== 'extracting' && !pickerActive;
  const showFillerModal = visible && phase === 'extracting';

  return (
    <>
      <ModalSheet
        visible={showInputModal}
        onClose={() => deliverAndClose(null, null)}
        testID="ai-import-modal"
        title="ייבא מתכון"
        scrollable={false}
        bodyPadding={false}
        footer={
          <View style={styles.footer}>
            <Button
              label="ביטול"
              variant="secondary"
              onPress={() => deliverAndClose(null, null)}
              style={styles.footerBtn}
            />
            <Button
              testID="ai-extract-btn"
              label={extractButtonLabel}
              variant="primary"
              disabled={!canExtract}
              onPress={handleExtract}
              style={styles.footerBtn}
            />
          </View>
        }
      >
        {/* 3-Tab Switcher */}
        <View style={styles.tabsRow}>
          <PressableScale
            testID="ai-tab-image"
            accessibilityRole="tab"
            accessibilityState={{ selected: mode === 'image' }}
            onPress={() => switchTab('image')}
            style={[styles.tabBtn, mode === 'image' && styles.tabBtnActive]}
          >
            <Ionicons
              name="camera-outline"
              size={16}
              color={mode === 'image' ? colors.buttonColor : colors.ink2}
            />
            <Text
              style={[styles.tabLabel, mode === 'image' && styles.tabLabelActive]}
              numberOfLines={1}
              maxFontSizeMultiplier={1.2}
            >
              תמונה
            </Text>
          </PressableScale>

          <PressableScale
            testID="ai-tab-url"
            accessibilityRole="tab"
            accessibilityState={{ selected: mode === 'url' }}
            onPress={() => switchTab('url')}
            style={[styles.tabBtn, mode === 'url' && styles.tabBtnActive]}
          >
            <Ionicons
              name="link-outline"
              size={16}
              color={mode === 'url' ? colors.buttonColor : colors.ink2}
            />
            <Text
              style={[styles.tabLabel, mode === 'url' && styles.tabLabelActive]}
              numberOfLines={1}
              maxFontSizeMultiplier={1.2}
            >
              קישור
            </Text>
          </PressableScale>

          <PressableScale
            testID="ai-tab-youtube"
            accessibilityRole="tab"
            accessibilityState={{ selected: mode === 'video' }}
            onPress={() => switchTab('video')}
            style={[styles.tabBtn, mode === 'video' && styles.tabBtnActive]}
          >
            <Ionicons
              name="logo-youtube"
              size={16}
              color={mode === 'video' ? colors.buttonColor : colors.ink2}
            />
            <Text
              style={[styles.tabLabel, mode === 'video' && styles.tabLabelActive]}
              numberOfLines={1}
              maxFontSizeMultiplier={1.2}
            >
              YouTube
            </Text>
          </PressableScale>
        </View>

        <ScrollView
          nestedScrollEnabled
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          style={styles.scrollArea}
          contentContainerStyle={styles.scrollBody}
        >
          {/* Inline Recoverable Error Banner */}
          {errorMessage ? (
            <View testID="ai-extract-error" style={styles.errorBanner}>
              <View style={styles.errorTopRow}>
                <Ionicons name="alert-circle" size={20} color={colors.secondary} />
                <Text style={styles.errorBannerText}>{errorMessage}</Text>
              </View>
              <Button
                testID="ai-extract-retry-btn"
                label="נסה שוב"
                variant="secondary"
                size="sm"
                onPress={handleRetryFromError}
              />
            </View>
          ) : null}

          {limitNotice ? (
            <View style={styles.warnBanner}>
              <Text style={styles.warnBannerText}>{limitNotice}</Text>
            </View>
          ) : null}

          {/* TAB 1: Images */}
          {mode === 'image' ? (
            <View style={styles.tabContent}>
              {images.length === 0 ? (
                <View style={styles.uploadBox}>
                  <Ionicons name="images-outline" size={36} color={colors.primary} />
                  <Text style={styles.uploadTitle}>
                    צלמו או בחרו עד {MAX_IMPORT_IMAGES} תמונות של המתכון
                  </Text>
                  <Text style={styles.uploadHint}>
                    מתכון מספר, צילום מסך או פתק בכתב יד — נעבד אותם אוטומטית.
                  </Text>
                  <View style={styles.pickerBtnRow}>
                    <Button
                      testID="ai-pick-gallery-btn"
                      label="בחירה מהגלריה"
                      variant="primary"
                      size="sm"
                      onPress={pickImagesFromLibrary}
                      icon={<Ionicons name="images-outline" size={16} color={colors.buttonColor} />}
                      style={styles.pickerBtn}
                    />
                    <Button
                      testID="ai-pick-camera-btn"
                      label="צילום במצלמה"
                      variant="secondary"
                      size="sm"
                      onPress={capturePhotoWithCamera}
                      icon={<Ionicons name="camera-outline" size={16} color={colors.ink} />}
                      style={styles.pickerBtn}
                    />
                  </View>
                </View>
              ) : (
                <View style={styles.imagesList}>
                  {images.map((img, idx) => (
                    <View key={img.id} style={styles.imageRow}>
                      <View style={styles.thumbWrap}>
                        <Image source={{ uri: img.uri }} style={styles.thumb} contentFit="cover" />
                        {img.rotating ? (
                          <View style={styles.thumbLoader}>
                            <ActivityIndicator size="small" color={colors.buttonColor} />
                          </View>
                        ) : null}
                        <View style={styles.indexBadge}>
                          <Text style={styles.indexBadgeText}>{idx + 1}</Text>
                        </View>
                      </View>

                      <View style={styles.imageControls}>
                        <PressableScale
                          variant="icon"
                          accessibilityLabel="סובב שמאלה"
                          disabled={img.rotating}
                          onPress={() => rotateImage(img.id, -90)}
                          style={styles.iconControlBtn}
                        >
                          <Ionicons name="refresh-outline" size={18} color={colors.ink2} />
                        </PressableScale>
                        <PressableScale
                          variant="icon"
                          accessibilityLabel="סובב ימינה"
                          disabled={img.rotating}
                          onPress={() => rotateImage(img.id, 90)}
                          style={styles.iconControlBtn}
                        >
                          <Ionicons name="reload-outline" size={18} color={colors.ink2} />
                        </PressableScale>
                        <PressableScale
                          variant="icon"
                          accessibilityLabel="הזז למעלה"
                          disabled={idx === 0}
                          onPress={() => moveImage(idx, -1)}
                          style={[styles.iconControlBtn, idx === 0 && styles.controlDisabled]}
                        >
                          <Ionicons name="arrow-up" size={18} color={colors.ink2} />
                        </PressableScale>
                        <PressableScale
                          variant="icon"
                          accessibilityLabel="הזז למטה"
                          disabled={idx === images.length - 1}
                          onPress={() => moveImage(idx, 1)}
                          style={[
                            styles.iconControlBtn,
                            idx === images.length - 1 && styles.controlDisabled,
                          ]}
                        >
                          <Ionicons name="arrow-down" size={18} color={colors.ink2} />
                        </PressableScale>
                        <PressableScale
                          variant="icon"
                          accessibilityLabel="מחק תמונה"
                          onPress={() => removeImage(idx)}
                          style={styles.iconControlBtnDanger}
                        >
                          <Ionicons name="trash-outline" size={18} color={colors.secondary} />
                        </PressableScale>
                      </View>
                    </View>
                  ))}

                  {images.length < MAX_IMPORT_IMAGES ? (
                    <View style={styles.pickerBtnRow}>
                      <Button
                        label="+ הוסף מהגלריה"
                        variant="outline"
                        size="sm"
                        onPress={pickImagesFromLibrary}
                        style={styles.pickerBtn}
                      />
                      <Button
                        label="+ צלם נוספת"
                        variant="secondary"
                        size="sm"
                        onPress={capturePhotoWithCamera}
                        style={styles.pickerBtn}
                      />
                    </View>
                  ) : null}
                </View>
              )}
            </View>
          ) : null}

          {/* TAB 2 & 3: Web URL / YouTube Video */}
          {mode === 'url' || mode === 'video' ? (
            <View style={styles.tabContent}>
              <View style={styles.inputLabelRow}>
                <Text style={[styles.inputLabel, styles.inputLabelFlex]}>
                  {mode === 'url' ? 'הכנס כתובת URL של מתכון:' : 'הכנס קישור לסרטון YouTube:'}
                </Text>
                <PressableScale
                  testID="ai-paste-url-btn"
                  onPress={() => void handlePasteUrl(mode)}
                  accessibilityLabel="הדבק קישור מהלוח"
                  hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                  style={styles.pastePillBtn}
                >
                  <Ionicons name="clipboard-outline" size={14} color={colors.primaryDark} />
                  <Text style={styles.pastePillText} maxFontSizeMultiplier={1.2}>
                    הדבק מהלוח
                  </Text>
                </PressableScale>
              </View>

              <View
                style={[
                  styles.urlInputWrap,
                  mode === 'video' && videoValidation.showError && styles.urlInputInvalid,
                ]}
              >
                <TextInput
                  testID="ai-url-input"
                  value={mode === 'url' ? webUrl : videoUrl}
                  onChangeText={(text) => {
                    if (mode === 'url') {
                      setWebUrl(text);
                    } else {
                      setVideoUrl(text);
                    }
                    if (errorMessage) setErrorMessage(null);
                    if (pasteNotice) setPasteNotice(null);
                  }}
                  placeholder={
                    mode === 'url'
                      ? 'https://example.com/recipe'
                      : 'https://www.youtube.com/watch?v=...'
                  }
                  placeholderTextColor={colors.ink4}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  style={styles.urlInputField}
                />
                {(mode === 'url' ? webUrl : videoUrl).length > 0 ? (
                  <PressableScale
                    variant="icon"
                    testID="ai-clear-url-btn"
                    accessibilityLabel="נקה קישור"
                    hitSlop={8}
                    onPress={() => {
                      if (mode === 'url') {
                        setWebUrl('');
                      } else {
                        setVideoUrl('');
                      }
                      if (errorMessage) setErrorMessage(null);
                      if (pasteNotice) setPasteNotice(null);
                    }}
                    style={styles.clearUrlBtn}
                  >
                    <Ionicons name="close-circle" size={18} color={colors.ink3} />
                  </PressableScale>
                ) : null}
              </View>

              {pasteNotice ? (
                <View testID="ai-paste-notice" style={styles.warnBanner}>
                  <Text style={styles.warnBannerText}>{pasteNotice}</Text>
                </View>
              ) : null}

              <Text style={styles.helpText}>
                {mode === 'url'
                  ? 'הדבק קישור למתכון מאתר בישול כלשהו'
                  : 'תמיכה בסרטונים רגילים וב-Shorts. קישורי youtu.be מתקבלים גם הם.'}
              </Text>

              {mode === 'video' && videoValidation.showError ? (
                <Text style={styles.inlineValidationError}>
                  הקישור אינו סרטון YouTube תקין. הדבק קישור watch, Shorts או youtu.be.
                </Text>
              ) : null}
            </View>
          ) : null}
        </ScrollView>
      </ModalSheet>

      {/* Filler Mini-Game Modal while Gemini extraction runs */}
      <GameHostModal
        visible={showFillerModal}
        mode="filler"
        gameKey="random"
        fillerTestID="ai-filler-game"
        asyncReady={Boolean(extractedData)}
        readyBannerText="המתכון מוכן!"
        readyCtaLabel="צפה במתכון"
        readyCtaTestID="ai-extract-ready-btn"
        loadingText="מעבד את המתכון... הנה משחק קטן בינתיים!"
        backgroundActionLabel="המשך ברקע"
        backgroundActionTestID="ai-continue-background-btn"
        backgroundActionLoading={queuingBackground}
        onBackgroundAction={() => {
          void handleContinueInBackground();
        }}
        onViewResult={() => deliverAndClose(extractedData, sourceUrl)}
        onRequestClose={handleFillerCloseRequest}
        onClose={() => deliverAndClose(extractedData, sourceUrl)}
        overlaySlot={
          <ConfirmDialog
            inline
            visible={confirmCancelOpen}
            testID="ai-cancel-extract-dialog"
            title="ביטול עיבוד"
            message="עיבוד המתכון בתהליך. האם לבטל ולסגור?"
            confirmLabel="בטל עיבוד"
            cancelLabel="המשך"
            destructive
            confirmTestID="ai-cancel-extract-confirm-btn"
            cancelTestID="ai-cancel-extract-keep-btn"
            onConfirm={() => {
              setConfirmCancelOpen(false);
              deliverAndClose(null, null);
            }}
            onCancel={() => setConfirmCancelOpen(false)}
          />
        }
      />

      {/* Contextual one-time push opt-in after sending a recipe to background */}
      <ConfirmDialog
        visible={pushOptInOpen}
        testID="ai-import-push-optin-dialog"
        title="רוצים התראה כשהמתכון מוכן?"
        message="נשלח לכם התראה קצרה ברגע שהמתכון יסיים לעבוד ברקע ויהיה מוכן בספרייה."
        confirmLabel="הפעל התראות"
        cancelLabel="לא עכשיו"
        loading={enablingPush}
        onConfirm={() => {
          void handleConfirmPushOptIn();
        }}
        onCancel={() => {
          if (!enablingPush) setPushOptInOpen(false);
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  tabsRow: {
    flexDirection: 'row',
    gap: spacing.xs,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 10,
    paddingHorizontal: spacing.xs,
    borderRadius: radii.md,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
  },
  tabBtnActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  tabLabel: {
    fontSize: typeScale.stepMinus1,
    ...fontStyles.bodyMedium,
    color: colors.ink2,
    includeFontPadding: false,
  },
  tabLabelActive: {
    color: colors.buttonColor,
    ...fontStyles.bodyBold,
  },
  scrollArea: {
    flexShrink: 1,
  },
  scrollBody: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: spacing.md,
  },
  tabContent: {
    gap: spacing.sm,
  },
  errorBanner: {
    backgroundColor: statusColors.rejectedBg,
    borderWidth: 1,
    borderColor: colors.secondary,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  errorTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  errorBannerText: {
    flex: 1,
    fontSize: typeScale.stepMinus1,
    ...fontStyles.bodyMedium,
    color: statusColors.rejectedText,
    textAlign: 'left',
  },
  warnBanner: {
    backgroundColor: statusColors.pendingBg,
    borderRadius: radii.sm,
    padding: spacing.sm,
  },
  warnBannerText: {
    fontSize: typeScale.stepMinus1,
    ...fontStyles.bodyMedium,
    color: statusColors.pendingText,
    textAlign: 'left',
  },
  uploadBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.lg,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.hairlineStrong,
    backgroundColor: colors.surface1,
    gap: spacing.sm,
  },
  uploadTitle: {
    fontSize: typeScale.step0,
    ...fontStyles.bodyBold,
    color: colors.ink,
    textAlign: 'center',
  },
  uploadHint: {
    fontSize: typeScale.stepMinus1,
    ...fontStyles.body,
    color: colors.ink3,
    textAlign: 'center',
  },
  pickerBtnRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.xs,
    width: '100%',
  },
  pickerBtn: {
    flex: 1,
  },
  imagesList: {
    gap: spacing.sm,
  },
  imageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface1,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: spacing.sm,
    gap: spacing.sm,
  },
  thumbWrap: {
    width: 72,
    height: 72,
    borderRadius: radii.sm,
    overflow: 'hidden',
    backgroundColor: colors.surface2,
    position: 'relative',
  },
  thumb: {
    width: '100%',
    height: '100%',
  },
  thumbLoader: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: statusColors.darkScrim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  indexBadge: {
    position: 'absolute',
    top: 4,
    start: 4,
    minWidth: 20,
    height: 20,
    borderRadius: radii.pill,
    backgroundColor: colors.primaryDark,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
  },
  indexBadgeText: {
    fontSize: 11,
    ...fontStyles.bodyBold,
    color: colors.buttonColor,
    includeFontPadding: false,
  },
  imageControls: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: spacing.xs,
  },
  iconControlBtn: {
    width: 34,
    height: 34,
    borderRadius: radii.sm,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconControlBtnDanger: {
    width: 34,
    height: 34,
    borderRadius: radii.sm,
    backgroundColor: statusColors.rejectedBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controlDisabled: {
    opacity: 0.35,
  },
  inputLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  inputLabel: {
    fontSize: typeScale.stepMinus1,
    ...fontStyles.bodyBold,
    color: colors.ink2,
    textAlign: 'left',
  },
  inputLabelFlex: {
    flexShrink: 1,
  },
  pastePillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: radii.pill,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  pastePillText: {
    fontSize: 12,
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
    includeFontPadding: false,
  },
  urlInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    borderRadius: radii.md,
    paddingHorizontal: spacing.sm,
    gap: spacing.xs,
  },
  urlInputField: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 11,
    paddingHorizontal: spacing.xs,
    fontSize: typeScale.step0,
    ...fontStyles.body,
    color: colors.ink,
    textAlign: 'left',
    writingDirection: 'ltr',
  },
  clearUrlBtn: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  urlInputInvalid: {
    borderColor: colors.secondary,
  },
  helpText: {
    fontSize: typeScale.stepMinus1,
    ...fontStyles.body,
    color: colors.ink3,
    textAlign: 'left',
  },
  inlineValidationError: {
    fontSize: typeScale.stepMinus1,
    ...fontStyles.bodyMedium,
    color: colors.secondary,
    textAlign: 'left',
  },
  footer: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  footerBtn: {
    flex: 1,
  },
});
