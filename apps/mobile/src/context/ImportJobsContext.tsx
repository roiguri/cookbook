import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  IMPORT_JOB_STATUS,
  ImportJobsService,
  type ImportJob,
  type PreparedImportImage,
  type QueueJobResult,
} from '@/services/recipes/import-jobs-service';
import { WidgetBridge } from '@/services/native/widget-bridge';
import { useSession } from './SessionContext';

export interface ImportJobsContextValue {
  jobs: ImportJob[];
  readyCount: number;
  activeCount: number;
  failedCount: number;
  loading: boolean;
  queueUrlJob: (rawUrl: string, explicitMode?: 'url' | 'video') => Promise<QueueJobResult>;
  queueImageJob: (images: PreparedImportImage[]) => Promise<QueueJobResult>;
  retryJob: (jobId: string) => Promise<void>;
  deleteJob: (jobId: string) => Promise<void>;
}

const ImportJobsContext = createContext<ImportJobsContextValue>({
  jobs: [],
  readyCount: 0,
  activeCount: 0,
  failedCount: 0,
  loading: false,
  queueUrlJob: async () => {
    throw new Error('ImportJobsProvider not mounted');
  },
  queueImageJob: async () => {
    throw new Error('ImportJobsProvider not mounted');
  },
  retryJob: async () => {},
  deleteJob: async () => {},
});

export function ImportJobsProvider({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated, isApproved } = useSession();
  const uid = user?.uid || '';
  const canUseImportJobs = Boolean(isAuthenticated && isApproved && uid);

  const [jobs, setJobs] = useState<ImportJob[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!canUseImportJobs) {
      setJobs([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const unsub = ImportJobsService.subscribeJobs(
      uid,
      (nextJobs) => {
        setJobs(nextJobs);
        setLoading(false);
      },
      () => {
        setLoading(false);
      },
    );

    return () => {
      unsub();
    };
  }, [canUseImportJobs, uid]);

  const queueUrlJob = useCallback(
    async (rawUrl: string, explicitMode?: 'url' | 'video'): Promise<QueueJobResult> => {
      if (!canUseImportJobs) {
        throw new Error('ייבוא מתכון אוטומטי זמין למשתמשים מאושרים בלבד');
      }
      return ImportJobsService.createUrlOrVideoJob(uid, rawUrl, {
        explicitMode,
        existingJobs: jobs,
      });
    },
    [canUseImportJobs, uid, jobs],
  );

  const queueImageJob = useCallback(
    async (images: PreparedImportImage[]): Promise<QueueJobResult> => {
      if (!canUseImportJobs) {
        throw new Error('ייבוא מתכון אוטומטי זמין למשתמשים מאושרים בלבד');
      }
      return ImportJobsService.createImageJob(uid, images);
    },
    [canUseImportJobs, uid],
  );

  const retryJob = useCallback(
    async (jobId: string): Promise<void> => {
      if (!canUseImportJobs) return;
      await ImportJobsService.retryJob(uid, jobId);
    },
    [canUseImportJobs, uid],
  );

  const deleteJob = useCallback(
    async (jobId: string): Promise<void> => {
      if (!uid) return;
      await ImportJobsService.deleteJob(uid, jobId);
    },
    [uid],
  );

  const counts = useMemo(() => {
    let readyCount = 0;
    let activeCount = 0;
    let failedCount = 0;
    for (const job of jobs) {
      if (job.status === IMPORT_JOB_STATUS.READY) readyCount += 1;
      else if (
        job.status === IMPORT_JOB_STATUS.QUEUED ||
        job.status === IMPORT_JOB_STATUS.PROCESSING
      ) {
        activeCount += 1;
      } else if (job.status === IMPORT_JOB_STATUS.FAILED) {
        failedCount += 1;
      }
    }
    return { readyCount, activeCount, failedCount };
  }, [jobs]);

  useEffect(() => {
    WidgetBridge.setReadyImportCount(counts.readyCount);
  }, [counts.readyCount]);

  const value = useMemo<ImportJobsContextValue>(
    () => ({
      jobs,
      readyCount: counts.readyCount,
      activeCount: counts.activeCount,
      failedCount: counts.failedCount,
      loading,
      queueUrlJob,
      queueImageJob,
      retryJob,
      deleteJob,
    }),
    [jobs, counts, loading, queueUrlJob, queueImageJob, retryJob, deleteJob],
  );

  return <ImportJobsContext.Provider value={value}>{children}</ImportJobsContext.Provider>;
}

export function useImportJobs(): ImportJobsContextValue {
  return useContext(ImportJobsContext);
}
