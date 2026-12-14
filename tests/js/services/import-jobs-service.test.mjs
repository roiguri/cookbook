import { jest } from '@jest/globals';

const mockFirestore = {
  getDocument: jest.fn(),
  queryDocuments: jest.fn(),
  addDocument: jest.fn(),
  updateDocument: jest.fn(),
  deleteDocument: jest.fn(),
  batchWrite: jest.fn(),
  subscribeCollection: jest.fn(),
  serverTimestamp: jest.fn(() => '__TS__'),
};

const mockStorage = {
  uploadFile: jest.fn(),
  deleteFile: jest.fn(),
};

const mockFunctions = {
  call: jest.fn(),
};

jest.unstable_mockModule('../../../src/js/services/_firebase/firestore-service.js', () => ({
  FirestoreService: mockFirestore,
}));

jest.unstable_mockModule('../../../src/js/services/_firebase/storage-service.js', () => ({
  StorageService: mockStorage,
}));

jest.unstable_mockModule('../../../src/js/services/_firebase/functions-service.js', () => ({
  FunctionsService: mockFunctions,
}));

let ImportJobsService;
let IMPORT_JOB_MODE;
let IMPORT_JOB_STATUS;

describe('Web ImportJobsService', () => {
  beforeAll(async () => {
    ({ ImportJobsService, IMPORT_JOB_MODE, IMPORT_JOB_STATUS } =
      await import('../../../src/js/services/recipes/import-jobs-service.js'));
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('createUrlOrVideoJob normalizes URL, strips tracking params, and writes queued job', async () => {
    mockFirestore.queryDocuments.mockResolvedValue([]);
    mockFirestore.addDocument.mockResolvedValue('job-123');

    const res = await ImportJobsService.createUrlOrVideoJob(
      'u1',
      'https://www.mako.co.il/recipe?utm_source=ig&fbclid=abc',
    );

    expect(res).toEqual({ jobId: 'job-123', duplicate: false });
    expect(mockFirestore.addDocument).toHaveBeenCalledWith(
      'users/u1/import_jobs',
      expect.objectContaining({
        userId: 'u1',
        mode: IMPORT_JOB_MODE.URL,
        status: IMPORT_JOB_STATUS.QUEUED,
        sourceUrl: 'https://www.mako.co.il/recipe',
        sourceDomain: 'mako.co.il',
        tempImagePaths: [],
        extractedData: null,
        errorCode: null,
        errorMessage: null,
        completedAt: null,
      }),
    );
  });

  test('createUrlOrVideoJob detects YouTube video mode and deduplicates active/ready URLs', async () => {
    const existing = [
      {
        id: 'existing-1',
        sourceUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        status: IMPORT_JOB_STATUS.READY,
      },
    ];

    const dup = await ImportJobsService.createUrlOrVideoJob(
      'u1',
      'https://youtu.be/dQw4w9WgXcQ?si=track123',
      { existingJobs: existing },
    );
    expect(dup).toEqual({ jobId: 'existing-1', duplicate: true });
    expect(mockFirestore.addDocument).not.toHaveBeenCalled();

    mockFirestore.addDocument.mockResolvedValue('vid-2');
    const fresh = await ImportJobsService.createUrlOrVideoJob(
      'u1',
      'https://www.youtube.com/watch?v=abc12345678&si=xyz',
      { existingJobs: [] },
    );
    expect(fresh).toEqual({ jobId: 'vid-2', duplicate: false });
    expect(mockFirestore.addDocument).toHaveBeenCalledWith(
      'users/u1/import_jobs',
      expect.objectContaining({ mode: IMPORT_JOB_MODE.VIDEO }),
    );
  });

  test('createImageJob uploads temp images and cleans up if Firestore write fails', async () => {
    mockStorage.uploadFile.mockResolvedValue('https://storage/temp.jpg');
    mockFirestore.batchWrite.mockRejectedValueOnce(new Error('write failed'));

    await expect(
      ImportJobsService.createImageJob('u1', [{ base64: 'aGVsbG8=', mimeType: 'image/jpeg' }]),
    ).rejects.toThrow('write failed');

    expect(mockStorage.uploadFile).toHaveBeenCalledTimes(1);
    expect(mockStorage.deleteFile).toHaveBeenCalledTimes(1);
  });

  test('retryJob resets failed job back to queued and deleteJob removes it', async () => {
    await ImportJobsService.retryJob('u1', 'job-9');
    expect(mockFirestore.updateDocument).toHaveBeenCalledWith(
      'users/u1/import_jobs',
      'job-9',
      expect.objectContaining({
        status: IMPORT_JOB_STATUS.QUEUED,
        errorCode: null,
        errorMessage: null,
        completedAt: null,
        extractedData: null,
      }),
    );

    await ImportJobsService.deleteJob('u1', 'job-9');
    expect(mockFirestore.deleteDocument).toHaveBeenCalledWith('users/u1/import_jobs', 'job-9');
  });
});
