import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { colors, fontStyles, radii, shadows, spacing, statusColors, typeScale } from '@/theme';
import { Badge, Button, PressableScale, useToast } from '@/components/ui';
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

export function ImportInboxStrip() {
  const { jobs, retryJob, deleteJob } = useImportJobs();
  const { showToast } = useToast();
  const [busyIds, setBusyIds] = useState<Record<string, boolean>>({});

  if (jobs.length === 0) {
    return null;
  }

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

  const handleDismiss = async (job: ImportJob) => {
    if (busyIds[job.id]) return;
    setBusyIds((prev) => ({ ...prev, [job.id]: true }));
    try {
      await deleteJob(job.id);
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

  return (
    <View testID="import-inbox-strip" style={styles.container}>
      <View style={styles.headerRow}>
        <View style={styles.headerTitleGroup}>
          <Ionicons name="sparkles" size={16} color={colors.primaryDark} />
          <Text style={styles.heading}>מתכונים שייבאת</Text>
          <Badge label={String(jobs.length)} tone="primary" />
        </View>
      </View>

      <View style={styles.cardsList}>
        {jobs.map((job) => {
          const isReady = job.status === IMPORT_JOB_STATUS.READY;
          const isFailed = job.status === IMPORT_JOB_STATUS.FAILED;
          const isWorking =
            job.status === IMPORT_JOB_STATUS.QUEUED || job.status === IMPORT_JOB_STATUS.PROCESSING;
          const isBusy = Boolean(busyIds[job.id]);

          return (
            <View
              key={job.id}
              testID={`import-job-card-${job.id}`}
              style={[styles.card, isReady && styles.cardReady, isFailed && styles.cardFailed]}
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

                <PressableScale
                  testID={`import-job-dismiss-${job.id}`}
                  variant="icon"
                  disabled={isBusy}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityRole="button"
                  accessibilityLabel="הסר מהרשימה"
                  onPress={() => {
                    void handleDismiss(job);
                  }}
                  style={styles.dismissBtn}
                >
                  <Ionicons name="close" size={18} color={colors.ink3} />
                </PressableScale>
              </View>

              {isReady ? (
                <View style={styles.actionsRow}>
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
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: spacing.md,
    gap: spacing.sm,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xs,
  },
  headerTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  heading: {
    fontSize: typeScale.step0,
    ...fontStyles.bodyBold,
    color: colors.ink,
    textAlign: 'left',
  },
  cardsList: {
    gap: spacing.sm,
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
  primaryActionBtn: {
    minWidth: 112,
  },
  secondaryActionBtn: {
    minWidth: 96,
  },
});
