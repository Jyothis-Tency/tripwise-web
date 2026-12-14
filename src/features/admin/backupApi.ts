import apiClient from "../../services/axios";

export type BackupRun = {
  _id: string;
  status: "running" | "success" | "failed";
  trigger: "manual" | "scheduled";
  startedAt: string;
  finishedAt?: string | null;
  fileName?: string | null;
  sizeBytes: number;
  collections: number;
  documents: number;
  deletedFromDrive: boolean;
  error?: string | null;
};

export type BackupStatus = {
  connected: boolean;
  connectionSource?: "database" | "env" | null;
  expectedEmail?: string | null;
  googleEmail?: string | null;
  connectedAt?: string | null;
  enabled: boolean;
  schedules: string[];
  timezone: string;
  keepLast: number;
  lastRun?: BackupRun | null;
};

const base = "/admin/backup";

export const fetchBackupStatus = async () =>
  (await apiClient.get<{ data: BackupStatus }>(`${base}/status`)).data.data;

export const fetchBackupRuns = async () =>
  (await apiClient.get<{ data: BackupRun[] }>(`${base}/runs`)).data.data;

export const fetchGoogleConnectUrl = async () =>
  (await apiClient.get<{ data: { url: string } }>(`${base}/google/connect`)).data.data.url;

export const disconnectGoogle = async () => apiClient.delete(`${base}/google`);

export const updateBackupSettings = async (
  body: Partial<Pick<BackupStatus, "enabled" | "schedules" | "timezone" | "keepLast">>,
) => (await apiClient.put<{ data: BackupStatus }>(`${base}/settings`, body)).data.data;

export const runBackupNow = async () => apiClient.post(`${base}/run`);

export async function downloadBackup(run: BackupRun) {
  const res = await apiClient.get(`${base}/runs/${run._id}/download`, { responseType: "blob" });
  const url = URL.createObjectURL(res.data as Blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = run.fileName || "tripwise-backup.twbk";
  a.click();
  URL.revokeObjectURL(url);
}

export type RestoreRecord = { _id: string; fields: Record<string, string | number | boolean>; warnings: string[] };
export type RestorePreview = {
  backupDate: string;
  inBackup: number;
  alreadyPresent: number;
  missingTotal: number;
  truncated: boolean;
  truncatedScan: boolean;
  records: RestoreRecord[];
};

export const fetchRestoreCollections = async () =>
  (await apiClient.get<{ data: string[] }>(`${base}/restore/collections`)).data.data;

export const previewRestore = async (
  runId: string,
  body: { collection: string; ownerId?: string; from?: string; to?: string },
) =>
  (await apiClient.post<{ data: RestorePreview }>(`${base}/runs/${runId}/restore/preview`, body, { timeout: 180000 }))
    .data.data;

export const applyRestore = async (runId: string, body: { collection: string; ids: string[] }) =>
  (
    await apiClient.post<{ data: { requested: number; foundInBackup: number; inserted: number; skippedExisting: number } }>(
      `${base}/runs/${runId}/restore`,
      body,
      { timeout: 180000 },
    )
  ).data.data;

export type DriveFile = { id: string; name: string; sizeBytes: number; createdAt: string };
export type RestoreLog = {
  _id: string;
  status: "running" | "success" | "failed";
  mode: "replace" | "missing";
  fileName?: string;
  startedAt: string;
  finishedAt?: string | null;
  safetyBackupFile?: string | null;
  results: Array<{ name: string; inBackup: number; inserted: number }>;
  error?: string | null;
};

export const fetchDriveFiles = async () =>
  (await apiClient.get<{ data: DriveFile[] }>(`${base}/drive-files`)).data.data;

export const fetchRestoreLogs = async () =>
  (await apiClient.get<{ data: RestoreLog[] }>(`${base}/restore-logs`)).data.data;

export const startFullRestore = async (body: {
  driveFileId: string;
  mode: "replace" | "missing";
  collections?: string[];
  password: string;
  confirm: string;
}) => (await apiClient.post<{ data: RestoreLog }>(`${base}/full-restore`, body)).data.data;
