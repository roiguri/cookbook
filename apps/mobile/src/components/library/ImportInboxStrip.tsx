import React, { useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { colors, fontStyles, radii, shadows, spacing, statusColors, typeScale } from '@/theme';
import {
  Button,
  ConfirmDialog,
  HorizontalFadeScroll,
  PressableScale,
  useToast,
} from '@/components/ui';
import { useImportJobs } from '@/context/ImportJobsContext';
import { IMPORT_JOB_STATUS, type ImportJob } from '@/services/recipes/import-jobs-service';
import { captureError } from '@/services/logger';

function getJobTitle(job: ImportJob): string {
  if (job.status === IMPORT_JOB_STATUS.READY && job.extractedData?.name) {
    return job.extractedData.name;
  }
  if (job.sourceDomain) {
    return job.sourceDomain;
  }
  if (job.mode === 'image') {
    return 'מתכון מתמונה';
  }
  if (job.mode === 'video') {
    return 'מתכון מסרטון';
  }
  return 'מתכון מקישור';
}

function getJobSubtitle(job: ImportJob): string {
  if (job.status === IMPORT_JOB_STATUS.READY) {
    return job.sourceDomain ? `מוכן לסקירה · ${job.sourceDomain}` : 'מוכן לסקירה ושמירה';
  }
  if (job.status === IMPORT_JOB_STATUS.PROCESSING) {
    return 'מחלץ מתכון ברקע...';
  }
  if (job.status === IMPORT_JOB_STATUS.QUEUED) {
    return 'ממתין לעיבוד ברקע...';
  }
  return job.errorMessage || 'הייבוא נכשל — אפשר לנסות שוב או להזין ידנית.';
}

const STATUS_PRIORITY: Record<string, number> = {
  [IMPORT_JOB_STATUS.READY]: 0,
  [IMPORT_JOB_STATUS.PROCESSING]: 1,
  [IMPORT_JOB_STATUS.QUEUED]: 2,
  [IMPORT_JOB_STATUS.FAILED]: 3,
};

export function ImportInboxStrip() {
  const { jobs, retryJob, deleteJob } = useImportJobs();
  const { showToast } = useToast();
  const { width: screenWidth } = useWindowDimensions();
  const [busyIds, setBusyIds] = useState<Record<string, boolean>>({});
  const [confirmDiscardJob, setConfirmDiscardJob] = useState<ImportJob | null>(null);

  const sortedJobs = useMemo(
    () =>
      [...jobs].sort((a, b) => (STATUS_PRIORITY[a.status] ?? 9) - (STATUS_PRIORITY[b.status] ?? 9)),
    [jobs],
  );

  if (sortedJobs.length === 0) {
    return null;
  }

  const isMulti = sortedJobs.length > 1;
  const carouselCardWidth = Math.min(310, Math.max(264, Math.round(screenWidth * 0.8)));

  const handleOpenReady = (job: ImportJob) => {
    router.push({
      pathname: '/propose-recipe',
      params: { importJobId: job.id },
    });
  };

  const handleManualFallback = (job: ImportJob) => {
    router.push({
      pathname: '/propose-recipe',
      params: { importJobId: job.id, manual: '1' },
    });
  };

  const handleRetry = async (job: ImportJob) => {
    if (busyIds[job.id]) return;
    setBusyIds((prev) => ({ ...prev, [job.id]: true }));
    try {
      await retryJob(job.id);
      showToast('הייבוא נשלח שוב לעיבוד ברקע', 'info');
    } catch (err) {
      captureError(err, { service: 'import-inbox', op: 'retryJob', jobId: job.id });
      showToast('לא הצלחנו לנסות שוב כרגע.', 'error');
    } finally {
      setBusyIds((prev) => {
        const next = { ...prev };
        delete next[job.id];
        return next;
      });
    }
  };

  const executeDismiss = async (job: ImportJob) => {
    if (busyIds[job.id]) return;
    setBusyIds((prev) => ({ ...prev, [job.id]: true }));
    try {
      await deleteJob(job.id);
      setConfirmDiscardJob(null);
      showToast('הייבוא הוסר', 'info');
    } catch (err) {
      captureError(err, { service: 'import-inbox', op: 'deleteJob', jobId: job.id });
      showToast('לא ניתן להסיר כרגע. נסו שוב.', 'error');
    } finally {
      setBusyIds((prev) => {
        const next = { ...prev };
        delete next[job.id];
        return next;
      });
    }
  };

  const requestDismiss = (job: ImportJob) => {
    if (job.status === IMPORT_JOB_STATUS.READY) {
      setConfirmDiscardJob(job);
      return;
    }
    void executeDismiss(job);
  };

  const renderCard = (job: ImportJob) => {
    const isReady = job.status === IMPORT_JOB_STATUS.READY;
    const isFailed = job.status === IMPORT_JOB_STATUS.FAILED;
    const isWorking =
      job.status === IMPORT_JOB_STATUS.QUEUED || job.status === IMPORT_JOB_STATUS.PROCESSING;
    const isBusy = Boolean(busyIds[job.id]);

    return (
      <View
        key={job.id}
        testID={`import-job-card-${job.id}`}
        style={[
          styles.card,
          isMulti && { width: carouselCardWidth },
          isReady && styles.cardReady,
          isFailed && styles.cardFailed,
        ]}
      >
        <View style={styles.cardTopRow}>
          <View
            style={[
              styles.iconWrap,
              isReady && styles.iconWrapReady,
              isFailed && styles.iconWrapFailed,
            ]}
          >
            {isWorking ? (
              <ActivityIndicator size="small" color={colors.primaryDark} />
            ) : isReady ? (
              <Ionicons name="checkmark-circle" size={20} color={colors.primaryDark} />
            ) : (
              <Ionicons name="alert-circle" size={20} color={colors.secondary} />
            )}
          </View>

          <View style={styles.textCol}>
            <Text style={styles.jobTitle} numberOfLines={1}>
              {getJobTitle(job)}
            </Text>
            <Text
              style={[styles.jobSubtitle, isFailed && styles.jobSubtitleError]}
              numberOfLines={2}
            >
              {getJobSubtitle(job)}
            </Text>
          </View>

          {!isReady ? (
            <PressableScale
              testID={`import-job-dismiss-${job.id}`}
              variant="icon"
              disabled={isBusy}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="הסר מהרשימה"
              onPress={() => requestDismiss(job)}
              style={styles.dismissBtn}
            >
              <Ionicons name="close" size={18} color={colors.ink3} />
            </PressableScale>
          ) : null}
        </View>

        {isReady ? (
          <View style={styles.actionsRow}>
            <Button
              testID={`import-job-dismiss-${job.id}`}
              label="הסר"
              variant="ghost"
              size="sm"
              disabled={isBusy}
              onPress={() => requestDismiss(job)}
              style={styles.discardBtn}
            />
            <Button
              testID={`import-job-review-${job.id}`}
              label="סקירה ושמירה"
              variant="primary"
              size="sm"
              disabled={isBusy}
              onPress={() => handleOpenReady(job)}
              style={styles.primaryActionBtn}
            />
          </View>
        ) : null}

        {isFailed ? (
          <View style={styles.actionsRow}>
            <Button
              testID={`import-job-manual-${job.id}`}
              label="הזן ידנית"
              variant="secondary"
              size="sm"
              disabled={isBusy}
              onPress={() => handleManualFallback(job)}
              style={styles.secondaryActionBtn}
            />
            <Button
              testID={`import-job-retry-${job.id}`}
              label="נסה שוב"
              variant="primary"
              size="sm"
              loading={isBusy}
              disabled={isBusy}
              onPress={() => {
                void handleRetry(job);
              }}
              style={styles.primaryActionBtn}
            />
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <View testID="import-inbox-strip" style={styles.container}>
      {isMulti ? (
        <HorizontalFadeScroll contentContainerStyle={styles.carouselRow}>
          {sortedJobs.map(renderCard)}
        </HorizontalFadeScroll>
      ) : (
        <View style={styles.cardsList}>{sortedJobs.map(renderCard)}</View>
      )}

      <ConfirmDialog
        visible={Boolean(confirmDiscardJob)}
        testID="import-job-discard-dialog"
        title="הסרת מתכון מיובא"
        message={
          confirmDiscardJob
            ? `להסיר את "${getJobTitle(confirmDiscardJob)}" מרשימת הייבוא?`
            : 'להסיר את המתכון המיובא?'
        }
        confirmLabel="הסר"
        cancelLabel="ביטול"
        destructive
        loading={Boolean(confirmDiscardJob && busyIds[confirmDiscardJob.id])}
        onConfirm={() => {
          if (confirmDiscardJob) {
            void executeDismiss(confirmDiscardJob);
          }
        }}
        onCancel={() => {
          if (!confirmDiscardJob || !busyIds[confirmDiscardJob.id]) {
            setConfirmDiscardJob(null);
          }
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: spacing.md,
  },
  cardsList: {
    gap: spacing.sm,
  },
  carouselRow: {
    gap: spacing.sm,
    paddingVertical: 2,
  },
  card: {
    backgroundColor: colors.surface1,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: spacing.md,
    gap: spacing.sm,
    ...shadows.level1,
  },
  cardReady: {
    borderColor: colors.primary,
    backgroundColor: colors.surface1,
  },
  cardFailed: {
    borderColor: colors.secondary,
    backgroundColor: statusColors.rejectedBg,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  iconWrap: {
    width: 34,
    height: 34,
    borderRadius: radii.pill,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    marginTop: 1,
  },
  iconWrapReady: {
    backgroundColor: statusColors.approvedBg,
  },
  iconWrapFailed: {
    backgroundColor: colors.surface1,
  },
  textCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  jobTitle: {
    fontSize: typeScale.step0,
    ...fontStyles.bodyBold,
    color: colors.ink,
    textAlign: 'left',
  },
  jobSubtitle: {
    fontSize: typeScale.stepMinus1,
    ...fontStyles.body,
    color: colors.ink2,
    lineHeight: 18,
    textAlign: 'left',
  },
  jobSubtitleError: {
    color: statusColors.rejectedText,
  },
  dismissBtn: {
    padding: 4,
    borderRadius: radii.pill,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: spacing.sm,
    paddingTop: 2,
  },
  discardBtn: {
    minWidth: 68,
  },
  primaryActionBtn: {
    minWidth: 112,
  },
  secondaryActionBtn: {
    minWidth: 96,
  },
});
