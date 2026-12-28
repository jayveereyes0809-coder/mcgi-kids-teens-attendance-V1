import {
  AttendanceRecord,
  MasterlistMember,
  SheetFileInfo,
} from '../types/attendance';

// Stores strictly non-secret workspace data for offline use.
// OAuth tokens are never stored here.
const SNAPSHOT_KEY = 'mcgi_kt_offline_snapshot_v1';

export interface OfflineWorkspaceSnapshot {
  userKey: string;
  userLabel: string;
  activeSheet: SheetFileInfo | null;
  records: AttendanceRecord[];
  masterlist: MasterlistMember[];
  deletedMasterlistNames: string[];
  hasUnsavedChanges: boolean;
  savedAt: string;
}

export function saveOfflineSnapshot(snapshot: OfflineWorkspaceSnapshot): void {
  try {
    localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors in private browsing modes.
  }
}

export function loadOfflineSnapshot(): OfflineWorkspaceSnapshot | null {
  try {
    const raw = localStorage.getItem(SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OfflineWorkspaceSnapshot>;
    if (
      !Array.isArray(parsed.records) ||
      !Array.isArray(parsed.masterlist)
    ) {
      return null;
    }
    return {
      userKey: typeof parsed.userKey === 'string' ? parsed.userKey : 'offline',
      userLabel:
        typeof parsed.userLabel === 'string'
          ? parsed.userLabel
          : 'Offline Device',
      activeSheet:
        parsed.activeSheet &&
        typeof parsed.activeSheet.id === 'string' &&
        typeof parsed.activeSheet.name === 'string'
          ? parsed.activeSheet
          : null,
      records: parsed.records,
      masterlist: parsed.masterlist,
      deletedMasterlistNames: Array.isArray(parsed.deletedMasterlistNames)
        ? parsed.deletedMasterlistNames.filter(
            (n): n is string => typeof n === 'string'
          )
        : [],
      hasUnsavedChanges: Boolean(parsed.hasUnsavedChanges),
      savedAt:
        typeof parsed.savedAt === 'string'
          ? parsed.savedAt
          : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function clearOfflineSnapshot(): void {
  try {
    localStorage.removeItem(SNAPSHOT_KEY);
  } catch {
    // ignore
  }
}

export function formatOfflineSavedTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}
