import { useCallback, useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  BarChart3,
  ClipboardEdit,
  ExternalLink,
  FilePlus2,
  FileSpreadsheet,
  LogOut,
  Printer,
  RefreshCw,
  UploadCloud,
  Users,
  WifiOff,
} from 'lucide-react';
import {
  clearCachedToken,
  consumeRedirectSignIn,
  formatAuthError,
  googleSignIn,
  initAuth,
  isUserCancelledAuthError,
  logout,
} from './lib/auth';
import {
  WorkspaceAuthError,
  buildSpreadsheetUrl,
  clearSavedPrioritySheetId,
  createAttendanceSpreadsheet,
  findExistingAttendanceSheets,
  getSavedPrioritySheetId,
  loadSpreadsheetData,
  savePrioritySheetId,
  syncSpreadsheetData,
} from './lib/googleSheets';
import {
  OfflineWorkspaceSnapshot,
  clearOfflineSnapshot,
  loadOfflineSnapshot,
  saveOfflineSnapshot,
} from './lib/offlineStorage';
import {
  APP_TITLE,
  AppView,
  AttendanceRecord,
  MasterlistMember,
  SheetFileInfo,
  createRecordId,
  formatDisplayDate,
  getTodayISO,
  normalizeName,
} from './types/attendance';
import { SignedOutLanding } from './components/SignedOutLanding';
import { EncodeView } from './components/EncodeView';
import { SummaryView } from './components/SummaryView';
import { PreviewView } from './components/PreviewView';
import { MasterlistView } from './components/MasterlistView';
import { ConfirmModal } from './components/ConfirmModal';
import { AppIcon } from './components/AppIcon';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';

interface ModalState {
  title: string;
  description: string;
  details?: string[];
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => Promise<void> | void;
}

export default function App() {
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [view, setView] = useState<AppView>('encode');
  const [activeDate, setActiveDate] = useState<string>(getTodayISO);

  // Sheet & workspace data
  const [availableSheets, setAvailableSheets] = useState<SheetFileInfo[]>([]);
  const [activeSheet, setActiveSheet] = useState<SheetFileInfo | null>(null);
  const [isLoadingSheet, setIsLoadingSheet] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isCreatingSheet, setIsCreatingSheet] = useState(false);
  const [newSheetTitle, setNewSheetTitle] = useState(APP_TITLE);

  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [masterlist, setMasterlist] = useState<MasterlistMember[]>([]);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [confirmModal, setConfirmModal] = useState<ModalState | null>(null);
  const [isModalBusy, setIsModalBusy] = useState(false);

  const [offlineSnapshot, setOfflineSnapshot] =
    useState<OfflineWorkspaceSnapshot | null>(() => loadOfflineSnapshot());
  const [isOfflineMode, setIsOfflineMode] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  // Track Masterlist names the user explicitly deleted or renamed so sync
  // never erases untouched members already saved in Google Sheets.
  const deletedMasterlistNamesRef = useRef<Set<string>>(new Set());

  const userKey = user?.email || user?.uid || offlineSnapshot?.userKey || 'offline';

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  const handleAuthExpired = useCallback(() => {
    clearCachedToken();
    setToken(null);
    setNeedsAuth(true);
    setAuthNotice('Your Google session expired. Please sign in again to continue.');
  }, []);

  const mergeWithOfflineEdits = useCallback(
    (
      key: string,
      sheetRecords: AttendanceRecord[],
      sheetMasterlist: MasterlistMember[]
    ): {
      records: AttendanceRecord[];
      masterlist: MasterlistMember[];
      deletedNames: string[];
      hadUnsavedOffline: boolean;
    } => {
      const snap = loadOfflineSnapshot();
      const belongsToUser =
        snap !== null &&
        snap.hasUnsavedChanges &&
        (snap.userKey === key || snap.userKey === 'offline');

      if (!belongsToUser || !snap) {
        return {
          records: sheetRecords,
          masterlist: sheetMasterlist,
          deletedNames: [],
          hadUnsavedOffline: false,
        };
      }

      const recMap = new Map<string, AttendanceRecord>();
      for (const r of sheetRecords) recMap.set(r.id, r);
      for (const r of snap.records) recMap.set(r.id, r);

      const deletedSet = new Set(
        snap.deletedMasterlistNames.map((n) => normalizeName(n)).filter(Boolean)
      );
      const mlMap = new Map<string, MasterlistMember>();
      for (const m of sheetMasterlist) {
        const norm = normalizeName(m.fullName);
        if (!norm || deletedSet.has(norm)) continue;
        mlMap.set(norm, { ...m, fullName: norm });
      }
      for (const m of snap.masterlist) {
        const norm = normalizeName(m.fullName);
        if (!norm) continue;
        mlMap.set(norm, { ...m, fullName: norm });
      }

      return {
        records: Array.from(recMap.values()),
        masterlist: Array.from(mlMap.values()),
        deletedNames: Array.from(deletedSet),
        hadUnsavedOffline: true,
      };
    },
    []
  );

  const loadWorkspaceForUser = useCallback(
    async (accessToken: string, signedInUser: User) => {
      const key = signedInUser.email || signedInUser.uid || 'default';
      setIsLoadingSheet(true);
      setBannerError(null);

      try {
        const sheets = await findExistingAttendanceSheets(accessToken);
        setAvailableSheets(sheets);

        const savedId = getSavedPrioritySheetId(key);
        let target: SheetFileInfo | null = null;

        if (savedId) {
          target = sheets.find((s) => s.id === savedId) ?? null;
          if (!target) {
            // Try loading saved ID directly in case title was renamed by user.
            try {
              const directData = await loadSpreadsheetData(accessToken, savedId);
              target = { id: savedId, name: directData.title };
              const merged = mergeWithOfflineEdits(
                key,
                directData.records,
                directData.masterlist
              );
              deletedMasterlistNamesRef.current = new Set(merged.deletedNames);
              setAvailableSheets((prev) =>
                prev.some((s) => s.id === savedId) ? prev : [target!, ...prev]
              );
              setActiveSheet(target);
              setRecords(merged.records);
              setMasterlist(merged.masterlist);
              setHasUnsavedChanges(merged.hadUnsavedOffline);
              if (merged.hadUnsavedOffline) {
                showToast('Offline changes restored — tap Sync to Sheet to upload.');
              }
              setIsLoadingSheet(false);
              return;
            } catch (err) {
              if (err instanceof WorkspaceAuthError) throw err;
              clearSavedPrioritySheetId(key);
            }
          }
        }

        // Prioritize the most recently modified existing sheet if one exists.
        if (!target && sheets.length > 0) {
          target = sheets[0];
        }

        if (target) {
          savePrioritySheetId(key, target.id);
          const loaded = await loadSpreadsheetData(accessToken, target.id);
          const merged = mergeWithOfflineEdits(
            key,
            loaded.records,
            loaded.masterlist
          );
          deletedMasterlistNamesRef.current = new Set(merged.deletedNames);
          setActiveSheet({ ...target, name: loaded.title });
          setRecords(merged.records);
          setMasterlist(merged.masterlist);
          setHasUnsavedChanges(merged.hadUnsavedOffline);
          if (merged.hadUnsavedOffline) {
            showToast('Offline changes restored — tap Sync to Sheet to upload.');
          }
        } else {
          const snap = loadOfflineSnapshot();
          const hasFreshOfflineData =
            snap !== null &&
            snap.userKey === 'offline' &&
            (snap.records.length > 0 || snap.masterlist.length > 0);
          deletedMasterlistNamesRef.current = hasFreshOfflineData
            ? new Set(snap.deletedMasterlistNames)
            : new Set();
          setActiveSheet(null);
          setRecords(hasFreshOfflineData ? snap.records : []);
          setMasterlist(hasFreshOfflineData ? snap.masterlist : []);
          setHasUnsavedChanges(hasFreshOfflineData);
        }
      } catch (err) {
        if (err instanceof WorkspaceAuthError) {
          handleAuthExpired();
          return;
        }
        setBannerError(
          err instanceof Error
            ? err.message
            : 'Unable to load Google Sheets. Please retry.'
        );
      } finally {
        setIsLoadingSheet(false);
      }
    },
    [handleAuthExpired, mergeWithOfflineEdits, showToast]
  );

  useEffect(() => {
    let active = true;

    const unsubscribe = initAuth(
      (signedInUser, accessToken) => {
        if (!active) return;
        setUser(signedInUser);
        setToken(accessToken);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
      },
      () => {
        if (!active) return;
        setUser(null);
        setToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      }
    );

    consumeRedirectSignIn()
      .then(async (redirectResult) => {
        if (!active || !redirectResult) return;
        setUser(redirectResult.user);
        setToken(redirectResult.accessToken);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
        await loadWorkspaceForUser(redirectResult.accessToken, redirectResult.user);
      })
      .catch((err) => {
        if (!active) return;
        setAuthNotice(formatAuthError(err));
      });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [loadWorkspaceForUser]);

  // Track online/offline connectivity status reactively.
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Auto-save non-secret workspace data locally so the app works offline
  // and unsaved entries survive reloads or lost signal.
  useEffect(() => {
    if (isCheckingAuth || isLoadingSheet) return;
    if (needsAuth && !isOfflineMode) return;
    if (!activeSheet && records.length === 0 && masterlist.length === 0 && !isOfflineMode) {
      return;
    }

    const snap: OfflineWorkspaceSnapshot = {
      userKey: user?.email || user?.uid || offlineSnapshot?.userKey || 'offline',
      userLabel:
        user?.displayName ||
        user?.email ||
        offlineSnapshot?.userLabel ||
        'Offline Device',
      activeSheet,
      records,
      masterlist,
      deletedMasterlistNames: Array.from(deletedMasterlistNamesRef.current),
      hasUnsavedChanges,
      savedAt: new Date().toISOString(),
    };
    saveOfflineSnapshot(snap);
    setOfflineSnapshot(snap);
  }, [
    activeSheet,
    hasUnsavedChanges,
    isCheckingAuth,
    isLoadingSheet,
    isOfflineMode,
    masterlist,
    needsAuth,
    records,
    user,
  ]);

  const handleContinueOffline = () => {
    const snap = loadOfflineSnapshot();
    if (snap) {
      setOfflineSnapshot(snap);
      setActiveSheet(snap.activeSheet);
      setRecords(snap.records);
      setMasterlist(snap.masterlist);
      setHasUnsavedChanges(snap.hasUnsavedChanges);
      deletedMasterlistNamesRef.current = new Set(snap.deletedMasterlistNames);
    } else {
      setActiveSheet(null);
      setRecords([]);
      setMasterlist([]);
      setHasUnsavedChanges(false);
      deletedMasterlistNamesRef.current.clear();
    }
    setBannerError(null);
    setAuthNotice(null);
    setIsOfflineMode(true);
    showToast('Offline mode active — entries save automatically on this device.');
  };

  const handleLogin = async () => {
    if (!navigator.onLine) {
      const msg =
        'No internet connection right now — your entries stay saved on this device. Connect online to sync.';
      if (isOfflineMode) {
        showToast(msg);
      } else {
        setAuthNotice(msg);
      }
      return;
    }
    setIsLoggingIn(true);
    setAuthNotice(null);
    setBannerError(null);
    try {
      const result = await googleSignIn();
      if (!result) {
        // Redirect flow started on standalone tab.
        return;
      }
      setUser(result.user);
      setToken(result.accessToken);
      setNeedsAuth(false);
      setIsOfflineMode(false);
      await loadWorkspaceForUser(result.accessToken, result.user);
    } catch (err) {
      if (!isUserCancelledAuthError(err)) {
        console.error('Login failed:', err);
      }
      const formatted = formatAuthError(err);
      if (isOfflineMode) {
        setBannerError(formatted);
      } else {
        setAuthNotice(formatted);
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const performGoogleSignOut = async () => {
    setIsModalBusy(true);
    try {
      await logout();
      clearOfflineSnapshot();
      setToken(null);
      setUser(null);
      setNeedsAuth(true);
      setIsOfflineMode(false);
      setActiveSheet(null);
      setAvailableSheets([]);
      setRecords([]);
      setMasterlist([]);
      deletedMasterlistNamesRef.current.clear();
      setHasUnsavedChanges(false);
      setLastSyncedAt(null);
      setBannerError(null);
      setOfflineSnapshot(null);
      setConfirmModal(null);
    } finally {
      setIsModalBusy(false);
    }
  };

  const handleLogout = async () => {
    if (isOfflineMode) {
      setIsOfflineMode(false);
      setNeedsAuth(true);
      setOfflineSnapshot(loadOfflineSnapshot());
      return;
    }
    if (hasUnsavedChanges) {
      setConfirmModal({
        title: 'Sign out with unsaved changes?',
        description:
          'Signing out will clear this account’s local copy from this device so the next person starts fresh. Sync first if you want to save your latest edits to Google Sheets.',
        confirmLabel: 'Sign Out & Clear',
        destructive: true,
        onConfirm: performGoogleSignOut,
      });
      return;
    }
    await performGoogleSignOut();
  };

  const handleCreateFirstSheet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !user) return;
    setIsCreatingSheet(true);
    setBannerError(null);
    try {
      const created = await createAttendanceSpreadsheet(
        token,
        newSheetTitle,
        masterlist
      );
      savePrioritySheetId(userKey, created.id);
      setActiveSheet(created);
      setAvailableSheets((prev) => [created, ...prev.filter((s) => s.id !== created.id)]);
      setHasUnsavedChanges(records.length > 0);
      setLastSyncedAt(
        records.length > 0
          ? null
          : new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      );
      showToast(
        records.length > 0
          ? 'Google Sheet created! Tap Sync to upload your offline attendance entries.'
          : 'Created and set as your priority Google Sheet.'
      );
    } catch (err) {
      if (err instanceof WorkspaceAuthError) {
        handleAuthExpired();
        return;
      }
      setBannerError(
        err instanceof Error ? err.message : 'Failed to create Google Sheet.'
      );
    } finally {
      setIsCreatingSheet(false);
    }
  };

  const requestCreateNewSheet = () => {
    if (!token) return;
    const savedMembers = [...masterlist];
    setConfirmModal({
      title: 'Create a new Google Sheet?',
      description:
        'A fresh spreadsheet will be created and set as your new priority sheet. Your previous spreadsheet will stay safe in Google Drive.',
      details: [
        `New title: ${APP_TITLE} (${formatDisplayDate(activeDate)})`,
        'Includes ATTENDANCE, MASTERLIST, and LOG tabs',
        savedMembers.length > 0
          ? `Copies your ${savedMembers.length} saved Masterlist members to the new sheet`
          : 'Attendance entries will start fresh on the new sheet',
      ],
      confirmLabel: 'Create New Sheet',
      onConfirm: async () => {
        setIsModalBusy(true);
        try {
          const freshTitle = `${APP_TITLE} (${formatDisplayDate(activeDate)})`;
          const created = await createAttendanceSpreadsheet(
            token,
            freshTitle,
            savedMembers
          );
          savePrioritySheetId(userKey, created.id);
          deletedMasterlistNamesRef.current.clear();
          setActiveSheet(created);
          setAvailableSheets((prev) => [created, ...prev]);
          setRecords([]);
          setMasterlist(savedMembers);
          setHasUnsavedChanges(false);
          setLastSyncedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
          setConfirmModal(null);
          showToast(
            savedMembers.length > 0
              ? `New sheet created with ${savedMembers.length} saved Masterlist members.`
              : 'New sheet created and prioritized.'
          );
        } catch (err) {
          if (err instanceof WorkspaceAuthError) {
            setConfirmModal(null);
            handleAuthExpired();
            return;
          }
          setBannerError(
            err instanceof Error ? err.message : 'Failed to create new Google Sheet.'
          );
          setConfirmModal(null);
        } finally {
          setIsModalBusy(false);
        }
      },
    });
  };

  const handleSwitchSheet = async (sheetId: string) => {
    if (!token || sheetId === activeSheet?.id) return;
    const performSwitch = async () => {
      setIsModalBusy(true);
      setIsLoadingSheet(true);
      setBannerError(null);
      try {
        const loaded = await loadSpreadsheetData(token, sheetId);
        const found = availableSheets.find((s) => s.id === sheetId);
        const nextSheet: SheetFileInfo = {
          id: sheetId,
          name: loaded.title,
          modifiedTime: found?.modifiedTime,
        };
        savePrioritySheetId(userKey, sheetId);
        deletedMasterlistNamesRef.current.clear();
        setActiveSheet(nextSheet);
        setRecords(loaded.records);
        setMasterlist(loaded.masterlist);
        setHasUnsavedChanges(false);
        setConfirmModal(null);
        showToast(`Switched priority sheet to "${loaded.title}".`);
      } catch (err) {
        if (err instanceof WorkspaceAuthError) {
          setConfirmModal(null);
          handleAuthExpired();
          return;
        }
        setBannerError(
          err instanceof Error ? err.message : 'Unable to switch spreadsheet.'
        );
        setConfirmModal(null);
      } finally {
        setIsLoadingSheet(false);
        setIsModalBusy(false);
      }
    };

    if (hasUnsavedChanges) {
      setConfirmModal({
        title: 'Switch sheet and discard unsaved changes?',
        description:
          'You have unsaved changes on the current sheet. Switching now will load the selected spreadsheet instead.',
        confirmLabel: 'Discard & Switch',
        destructive: true,
        onConfirm: performSwitch,
      });
    } else {
      await performSwitch();
    }
  };

  const handleReloadFromSheet = async () => {
    if (!token || !activeSheet) return;
    const doReload = async () => {
      setIsModalBusy(true);
      setIsLoadingSheet(true);
      setBannerError(null);
      try {
        const loaded = await loadSpreadsheetData(token, activeSheet.id);
        deletedMasterlistNamesRef.current.clear();
        setRecords(loaded.records);
        setMasterlist(loaded.masterlist);
        setHasUnsavedChanges(false);
        setConfirmModal(null);
        showToast('Reloaded latest data from Google Sheets.');
      } catch (err) {
        if (err instanceof WorkspaceAuthError) {
          setConfirmModal(null);
          handleAuthExpired();
          return;
        }
        setBannerError(
          err instanceof Error ? err.message : 'Failed to reload from Google Sheets.'
        );
        setConfirmModal(null);
      } finally {
        setIsLoadingSheet(false);
        setIsModalBusy(false);
      }
    };

    if (hasUnsavedChanges) {
      setConfirmModal({
        title: 'Reload from Google Sheets?',
        description:
          'Unsaved local edits will be replaced by the data currently saved in Google Sheets.',
        confirmLabel: 'Discard & Reload',
        destructive: true,
        onConfirm: doReload,
      });
    } else {
      await doReload();
    }
  };

  const requestSyncToSheet = () => {
    if (isOfflineMode || !token) {
      void handleLogin();
      return;
    }
    if (!isOnline) {
      showToast('Offline right now — changes are saved on this device. Sync when back online.');
      return;
    }
    if (!activeSheet) return;
    const dateRows = records.filter((r) => r.date === activeDate);
    setConfirmModal({
      title: `Sync data to "${activeSheet.name}"?`,
      description:
        'This will update the ATTENDANCE, MASTERLIST, and LOG tabs in your priority Google Sheet so it is ready to print and send.',
      details: [
        `ATTENDANCE tab date: ${formatDisplayDate(activeDate)} (${dateRows.length} entries)`,
        `Breakdown: ${dateRows.filter((r) => r.category === 'TEENS').length} Teens · ${
          dateRows.filter((r) => r.category === 'SENIOR').length
        } Senior · ${dateRows.filter((r) => r.category === 'JUNIOR').length} Junior`,
        `MASTERLIST tab: preserves all saved members (${masterlist.length} loaded locally)`,
        `LOG tab: ${records.length} total attendance records across all dates`,
      ],
      confirmLabel: 'Confirm & Sync',
      onConfirm: async () => {
        setIsModalBusy(true);
        setIsSyncing(true);
        setBannerError(null);
        try {
          const syncResult = await syncSpreadsheetData(token, activeSheet.id, {
            attendanceDate: activeDate,
            records,
            masterlist,
            deletedMasterlistNames: Array.from(deletedMasterlistNamesRef.current),
          });
          deletedMasterlistNamesRef.current.clear();
          setMasterlist(syncResult.masterlist);
          setHasUnsavedChanges(false);
          setLastSyncedAt(
            new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          );
          setConfirmModal(null);
          showToast(
            syncResult.preservedCount > 0
              ? `Synced — kept ${syncResult.preservedCount} saved Masterlist member(s) from Google Sheet.`
              : 'Synced to Google Sheet — ready to print & send.'
          );
        } catch (err) {
          if (err instanceof WorkspaceAuthError) {
            setConfirmModal(null);
            handleAuthExpired();
            return;
          }
          setBannerError(
            err instanceof Error
              ? err.message
              : 'Failed to sync to Google Sheets. Please try again.'
          );
          setConfirmModal(null);
        } finally {
          setIsSyncing(false);
          setIsModalBusy(false);
        }
      },
    });
  };

  const handleSaveRecord = (
    data: Omit<AttendanceRecord, 'id'>,
    editingId: string | null,
    alsoSaveToMasterlist: boolean
  ) => {
    if (editingId) {
      setRecords((prev) =>
        prev.map((r) => (r.id === editingId ? { ...data, id: editingId } : r))
      );
      showToast(`Updated ${data.fullName}.`);
    } else {
      setRecords((prev) => [...prev, { ...data, id: createRecordId() }]);
      showToast(`Added ${data.fullName} to ${data.category}.`);
    }

    if (alsoSaveToMasterlist) {
      const normalized = normalizeName(data.fullName);
      deletedMasterlistNamesRef.current.delete(normalized);
      setMasterlist((prev) => {
        if (prev.some((m) => normalizeName(m.fullName) === normalized)) {
          return prev;
        }
        return [
          ...prev,
          {
            id: createRecordId(),
            fullName: normalized,
            age: data.age,
            category: data.category,
          },
        ];
      });
    }

    setHasUnsavedChanges(true);
  };

  const handleSaveBulkRecords = (
    entries: Array<Omit<AttendanceRecord, 'id'>>,
    alsoSaveToMasterlist: boolean
  ) => {
    if (entries.length === 0) return;
    const withIds: AttendanceRecord[] = entries.map((entry) => ({
      ...entry,
      id: createRecordId(),
    }));
    setRecords((prev) => [...prev, ...withIds]);

    let addedToMaster = 0;
    if (alsoSaveToMasterlist) {
      for (const entry of entries) {
        const norm = normalizeName(entry.fullName);
        if (norm) deletedMasterlistNamesRef.current.delete(norm);
      }
      setMasterlist((prev) => {
        const seen = new Set(prev.map((m) => normalizeName(m.fullName)));
        const nextMembers: MasterlistMember[] = [];
        for (const entry of entries) {
          const norm = normalizeName(entry.fullName);
          if (!norm || seen.has(norm)) continue;
          seen.add(norm);
          nextMembers.push({
            id: createRecordId(),
            fullName: norm,
            age: entry.age,
            category: entry.category,
          });
        }
        addedToMaster = nextMembers.length;
        return nextMembers.length > 0 ? [...prev, ...nextMembers] : prev;
      });
    }

    setHasUnsavedChanges(true);
    showToast(
      addedToMaster > 0
        ? `Added ${entries.length} attendance entries (${addedToMaster} saved to Masterlist).`
        : `Added ${entries.length} attendance entries.`
    );
  };

  const requestDeleteRecord = (record: AttendanceRecord) => {
    setConfirmModal({
      title: 'Delete attendance entry?',
      description: `Remove ${record.fullName} from ${formatDisplayDate(
        record.date
      )} (${record.category} · ${record.gathering} - ${record.via})?`,
      details: ['Click Sync to Sheet afterward to update Google Sheets.'],
      confirmLabel: 'Delete Entry',
      destructive: true,
      onConfirm: () => {
        setRecords((prev) => prev.filter((r) => r.id !== record.id));
        setHasUnsavedChanges(true);
        setConfirmModal(null);
        showToast(`Removed ${record.fullName}.`);
      },
    });
  };

  const handleSaveMember = (
    data: Omit<MasterlistMember, 'id'>,
    editingId: string | null
  ) => {
    const nextNorm = normalizeName(data.fullName);
    deletedMasterlistNamesRef.current.delete(nextNorm);

    if (editingId) {
      const existing = masterlist.find((m) => m.id === editingId);
      if (existing) {
        const prevNorm = normalizeName(existing.fullName);
        if (prevNorm && prevNorm !== nextNorm) {
          deletedMasterlistNamesRef.current.add(prevNorm);
        }
      }
      setMasterlist((prev) =>
        prev.map((m) =>
          m.id === editingId ? { ...data, fullName: nextNorm, id: editingId } : m
        )
      );
      showToast(`Updated ${nextNorm} in Masterlist.`);
    } else {
      setMasterlist((prev) => [
        ...prev,
        { ...data, fullName: nextNorm, id: createRecordId() },
      ]);
      showToast(`Added ${nextNorm} to Masterlist.`);
    }
    setHasUnsavedChanges(true);
  };

  const handleSaveBulkMembers = (
    entries: Array<Omit<MasterlistMember, 'id'>>
  ) => {
    if (entries.length === 0) return;
    for (const entry of entries) {
      const norm = normalizeName(entry.fullName);
      if (norm) deletedMasterlistNamesRef.current.delete(norm);
    }

    let addedCount = 0;
    let skippedCount = 0;

    setMasterlist((prev) => {
      const seen = new Set(prev.map((m) => normalizeName(m.fullName)));
      const next: MasterlistMember[] = [];
      for (const entry of entries) {
        const norm = normalizeName(entry.fullName);
        if (!norm || seen.has(norm)) {
          skippedCount += 1;
          continue;
        }
        seen.add(norm);
        next.push({
          id: createRecordId(),
          fullName: norm,
          age: entry.age,
          category: entry.category,
        });
      }
      addedCount = next.length;
      return next.length > 0 ? [...prev, ...next] : prev;
    });

    if (addedCount > 0) {
      setHasUnsavedChanges(true);
    }
    showToast(
      skippedCount > 0
        ? `Added ${addedCount} members (${skippedCount} already in Masterlist).`
        : `Added ${addedCount} members to Masterlist.`
    );
  };

  const requestDeleteMember = (member: MasterlistMember) => {
    setConfirmModal({
      title: 'Remove member from Masterlist?',
      description: `Remove ${member.fullName} (${member.category}) from your Masterlist? Existing attendance history will not be deleted.`,
      details: ['Click Sync to Sheet afterward to remove this member from Google Sheets.'],
      confirmLabel: 'Remove Member',
      destructive: true,
      onConfirm: () => {
        deletedMasterlistNamesRef.current.add(normalizeName(member.fullName));
        setMasterlist((prev) => prev.filter((m) => m.id !== member.id));
        setHasUnsavedChanges(true);
        setConfirmModal(null);
        showToast(`Removed ${member.fullName} from Masterlist.`);
      },
    });
  };

  // Loading state while Firebase Auth initializes
  if (isCheckingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F8FA]">
        <div className="flex flex-col items-center gap-3">
          <div className="h-7 w-7 animate-spin rounded-full border-2 border-[#CBD5E1] border-t-[#1B437A]" />
          <p className="text-xs text-[#64748B]">Checking session...</p>
        </div>
      </div>
    );
  }

  // Signed-out gate (with optional offline workspace access)
  if (needsAuth && !isOfflineMode) {
    return (
      <SignedOutLanding
        onSignIn={handleLogin}
        isSigningIn={isLoggingIn}
        notice={authNotice}
        offlineSnapshot={offlineSnapshot}
        onContinueOffline={handleContinueOffline}
      />
    );
  }

  const navItems: Array<{ id: AppView; label: string; icon: typeof ClipboardEdit }> = [
    { id: 'encode', label: 'Encode', icon: ClipboardEdit },
    { id: 'summary', label: 'Summary', icon: BarChart3 },
    { id: 'preview', label: 'Preview', icon: Printer },
    { id: 'masterlist', label: 'Masterlist', icon: Users },
  ];

  const viewLabels: Record<AppView, string> = {
    encode: 'Encode',
    summary: 'Summary',
    preview: 'Preview',
    masterlist: 'Masterlist',
  };

  return (
    <div className="min-h-screen bg-[#F2F6FC] text-[#0F172A] lg:flex">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden w-64 shrink-0 flex-col bg-[#122F5C] text-white lg:flex">
        <div className="flex items-center gap-3 border-b border-white/15 px-5 py-5">
          <AppIcon size="md" className="ring-1 ring-white/25" />
          <p className="font-display text-[13px] font-bold leading-snug tracking-tight text-white">
            {APP_TITLE}
          </p>
        </div>

        {/* Priority Sheet Selector */}
        <div className="border-b border-white/15 px-5 py-4">
          <p className="text-[11px] font-medium text-[#BFDBFE]">
            {isOfflineMode ? 'Offline Workspace' : 'Priority Google Sheet'}
          </p>

          {isOfflineMode ? (
            <div className="mt-2 space-y-2">
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FCD34D]">
                <WifiOff className="h-3.5 w-3.5 shrink-0" />
                Saved on this device
              </p>
              {activeSheet && (
                <p className="truncate text-[11px] text-[#DBEAFE]" title={activeSheet.name}>
                  {activeSheet.name}
                </p>
              )}
              <button
                type="button"
                onClick={handleLogin}
                disabled={isLoggingIn}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-[#F5B82E] px-2.5 py-1.5 text-[11px] font-semibold text-[#0F172A] transition-colors hover:bg-[#FCD34D] disabled:opacity-60"
              >
                <UploadCloud className="h-3.5 w-3.5" />
                {isLoggingIn ? 'Connecting...' : 'Connect Google to Sync'}
              </button>
            </div>
          ) : isLoadingSheet ? (
            <div className="mt-2 h-8 w-full animate-pulse rounded bg-white/15" />
          ) : activeSheet ? (
            <div className="mt-2 space-y-2">
              {availableSheets.length > 1 ? (
                <select
                  aria-label="Select priority spreadsheet"
                  value={activeSheet.id}
                  onChange={(e) => handleSwitchSheet(e.target.value)}
                  className="h-9 w-full rounded-md border border-white/20 bg-white/10 px-2.5 text-xs font-medium text-white outline-none focus:border-[#F5B82E]"
                >
                  {availableSheets.map((s) => (
                    <option key={s.id} value={s.id} className="text-[#0F172A]">
                      {s.name}
                    </option>
                  ))}
                </select>
              ) : (
                <p className="truncate text-xs font-semibold text-white" title={activeSheet.name}>
                  {activeSheet.name}
                </p>
              )}

              <div className="flex items-center gap-3 text-[11px]">
                <button
                  type="button"
                  onClick={handleReloadFromSheet}
                  className="inline-flex items-center gap-1 font-medium text-[#DBEAFE] hover:text-white whitespace-nowrap"
                >
                  <RefreshCw className="h-3 w-3" />
                  Reload
                </button>
                <span className="text-white/30" aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={requestCreateNewSheet}
                  className="inline-flex items-center gap-1 font-semibold text-[#F5B82E] hover:text-[#FCD34D] whitespace-nowrap"
                >
                  <FilePlus2 className="h-3 w-3" />
                  New Sheet
                </button>
              </div>
            </div>
          ) : (
            <p className="mt-1.5 text-xs text-[#CBD5E1]">
              No sheet created yet.
            </p>
          )}
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 space-y-1 px-3 py-4" aria-label="Primary navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                className={`flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white text-[#122F5C] shadow-sm'
                    : 'text-[#DBEAFE] hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#D97706]' : ''}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Account Footer */}
        <div className="space-y-3 border-t border-white/15 px-5 py-4">
          <PWAInstallButton variant="sidebar" />
          <div>
            <p className="truncate text-xs font-medium text-white">
              {isOfflineMode
                ? offlineSnapshot?.userLabel || 'Offline Device'
                : user?.displayName || 'Google Account'}
            </p>
            <p className="truncate text-[11px] text-[#BFDBFE]">
              {isOfflineMode ? 'Local storage backup active' : user?.email || ''}
            </p>
            <button
              type="button"
              onClick={handleLogout}
              className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-medium text-[#DBEAFE] transition-colors hover:text-[#FCA5A5]"
            >
              <LogOut className="h-3.5 w-3.5" />
              {isOfflineMode ? 'Exit Offline' : 'Sign out'}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar (compact single-row; stays under 15% on mobile) */}
        <header className="no-print sticky top-0 z-30 border-b border-[#E4E7EC] bg-white">
          <div className="flex h-13 items-center justify-between gap-2 px-3 sm:h-14 sm:gap-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-2 text-sm sm:gap-2.5">
              <AppIcon size="sm" className="lg:hidden" />
              <span className="hidden truncate text-[#64748B] sm:inline">
                {APP_TITLE}
              </span>
              <span className="hidden text-[#CBD5E1] sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="truncate font-display text-sm font-semibold text-[#122F5C] sm:text-base">
                {viewLabels[view]}
              </h1>
              {activeSheet && hasUnsavedChanges && (
                <span className="hidden text-xs font-medium text-[#B45309] md:inline whitespace-nowrap shrink-0">
                  · Unsaved changes
                </span>
              )}
              {activeSheet && !hasUnsavedChanges && lastSyncedAt && (
                <span className="hidden text-xs text-[#15803D] md:inline whitespace-nowrap shrink-0">
                  · Synced {lastSyncedAt}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {isOfflineMode ? (
                <button
                  type="button"
                  onClick={handleLogin}
                  disabled={isLoggingIn}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#B45309] px-3 text-xs font-medium text-white transition-colors hover:bg-[#92400E] disabled:opacity-60 sm:px-3.5 whitespace-nowrap shrink-0"
                >
                  <UploadCloud className="h-3.5 w-3.5" />
                  <span>{isLoggingIn ? 'Connecting...' : 'Sync'}</span>
                  <span className="hidden sm:inline"> via Google</span>
                </button>
              ) : activeSheet ? (
                <>
                  <a
                    href={buildSpreadsheetUrl(activeSheet.id)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hidden h-9 items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3 text-xs font-medium text-[#334155] transition-colors hover:bg-[#F8FAFC] sm:inline-flex whitespace-nowrap shrink-0"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open Sheet
                  </a>
                  <button
                    type="button"
                    onClick={requestSyncToSheet}
                    disabled={isSyncing || isLoadingSheet}
                    className={`inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-xs font-medium text-white transition-colors disabled:opacity-60 sm:px-3.5 whitespace-nowrap shrink-0 ${
                      hasUnsavedChanges
                        ? 'bg-[#B45309] hover:bg-[#92400E]'
                        : 'bg-[#1B437A] hover:bg-[#153561]'
                    }`}
                  >
                    <UploadCloud className="h-3.5 w-3.5" />
                    <span>{isSyncing ? 'Syncing...' : 'Sync'}</span>
                    <span className="hidden sm:inline"> to Sheet</span>
                  </button>
                </>
              ) : null}
            </div>
          </div>

          {/* Mobile 4-tab bar fitting 100% screen width */}
          <nav
            className="grid grid-cols-4 gap-1 border-t border-[#F1F5F9] px-2 py-1.5 lg:hidden"
            aria-label="Mobile navigation"
          >
            {navItems.map((item) => {
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setView(item.id)}
                  className={`rounded-md px-1 py-2 text-center text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#122F5C] text-white'
                      : 'text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        </header>

        {/* Inline Feedback Banners */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-3 py-4 sm:px-6 sm:py-6 lg:px-8 lg:py-8">
          {/* Mobile Priority Sheet Bar (scrolls naturally, doesn't crowd sticky header) */}
          <div className="no-print mb-4 rounded-lg border border-[#E4E7EC] bg-white p-3 lg:hidden">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-semibold tracking-wide text-[#64748B]">
                  {isOfflineMode ? 'OFFLINE MODE' : 'PRIORITY SHEET'}
                  {hasUnsavedChanges ? ' · Unsaved' : ''}
                  {!isOfflineMode && activeSheet && !hasUnsavedChanges && lastSyncedAt
                    ? ` · Synced ${lastSyncedAt}`
                    : ''}
                </p>
                {isOfflineMode ? (
                  <p className="truncate text-xs font-semibold text-[#92400E]">
                    {activeSheet ? activeSheet.name : 'Saved on this device'}
                  </p>
                ) : activeSheet ? (
                  availableSheets.length > 1 ? (
                    <select
                      aria-label="Select priority spreadsheet"
                      value={activeSheet.id}
                      onChange={(e) => handleSwitchSheet(e.target.value)}
                      className="mt-1 h-9 w-full rounded-md border border-[#CBD5E1] bg-white px-2 text-xs font-medium text-[#0F172A] outline-none focus:border-[#1B437A]"
                    >
                      {availableSheets.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <p className="truncate text-xs font-semibold text-[#0F172A]">
                      {activeSheet.name}
                    </p>
                  )
                ) : (
                  <p className="text-xs text-[#64748B]">No sheet created yet</p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <PWAInstallButton variant="inline" />
                <button
                  type="button"
                  onClick={handleLogout}
                  className="shrink-0 rounded-md border border-[#E4E7EC] px-2.5 py-1.5 text-[11px] font-medium text-[#64748B] hover:text-[#B91C1C]"
                >
                  {isOfflineMode ? 'Exit' : 'Sign out'}
                </button>
              </div>
            </div>

            {isOfflineMode ? (
              <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[#F1F5F9] pt-2 text-[11px]">
                <span className="inline-flex items-center gap-1 text-[#92400E]">
                  <WifiOff className="h-3 w-3 shrink-0" />
                  Auto-saved locally
                </span>
                <button
                  type="button"
                  onClick={handleLogin}
                  disabled={isLoggingIn}
                  className="font-semibold text-[#1B437A] underline whitespace-nowrap"
                >
                  {isLoggingIn ? 'Connecting...' : 'Connect Google'}
                </button>
              </div>
            ) : activeSheet ? (
              <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-[#F1F5F9] pt-2 text-[11px]">
                <a
                  href={buildSpreadsheetUrl(activeSheet.id)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-[#1B437A]"
                >
                  <ExternalLink className="h-3 w-3" />
                  Open Sheet
                </a>
                <button
                  type="button"
                  onClick={handleReloadFromSheet}
                  className="inline-flex items-center gap-1 font-medium text-[#475569]"
                >
                  <RefreshCw className="h-3 w-3" />
                  Reload
                </button>
                <button
                  type="button"
                  onClick={requestCreateNewSheet}
                  className="inline-flex items-center gap-1 font-medium text-[#B45309]"
                >
                  <FilePlus2 className="h-3 w-3" />
                  New Sheet
                </button>
              </div>
            ) : null}
          </div>
          {bannerError && (
            <div
              className="no-print mb-6 flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]"
              role="alert"
            >
              <span>{bannerError}</span>
              {activeSheet && (
                <button
                  type="button"
                  onClick={handleReloadFromSheet}
                  className="text-xs font-semibold underline whitespace-nowrap"
                >
                  Retry
                </button>
              )}
            </div>
          )}

          {toastMessage && (
            <div
              className="no-print mb-6 rounded-md border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-2.5 text-xs font-medium text-[#166534]"
              role="status"
            >
              {toastMessage}
            </div>
          )}

          {isLoadingSheet ? (
            <div className="space-y-4">
              <div className="h-44 w-full animate-pulse rounded-lg border border-[#E4E7EC] bg-white" />
              <div className="h-64 w-full animate-pulse rounded-lg border border-[#E4E7EC] bg-white" />
            </div>
          ) : !activeSheet && !isOfflineMode ? (
            /* First-time Sheet Creation Screen */
            <section className="mx-auto max-w-xl rounded-lg border border-[#E4E7EC] bg-white p-8">
              <FileSpreadsheet className="h-6 w-6 text-[#1B437A]" />
              <h2 className="mt-4 text-xl font-bold text-[#0F172A]">
                Create your first Google Sheet
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#475569]">
                No existing <strong>{APP_TITLE}</strong> spreadsheet was found
                in your Google Drive yet. Create it once below and this app will
                automatically prioritize and reuse it every time you return.
              </p>

              <form onSubmit={handleCreateFirstSheet} className="mt-6 space-y-4">
                <div>
                  <label
                    htmlFor="sheet-title"
                    className="mb-1.5 block text-xs font-medium text-[#334155]"
                  >
                    Spreadsheet Title
                  </label>
                  <input
                    id="sheet-title"
                    type="text"
                    value={newSheetTitle}
                    onChange={(e) => setNewSheetTitle(e.target.value)}
                    required
                    className="h-10 w-full rounded-md border border-[#CBD5E1] bg-white px-3 text-sm text-[#0F172A] outline-none focus:border-[#1B437A] focus:ring-2 focus:ring-[#1B437A]/15"
                  />
                </div>

                <div className="border-t border-[#E4E7EC] pt-4 text-xs text-[#64748B]">
                  Creates three ready-to-use tabs: <strong>ATTENDANCE</strong>{' '}
                  (formatted with Teens, Senior, and Junior sections),{' '}
                  <strong>MASTERLIST</strong>, and <strong>LOG</strong>.
                </div>

                <button
                  type="submit"
                  disabled={isCreatingSheet}
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md bg-[#1B437A] px-5 text-sm font-medium text-white transition-colors hover:bg-[#153561] disabled:opacity-60"
                >
                  <FilePlus2 className="h-4 w-4" />
                  {isCreatingSheet
                    ? 'Creating spreadsheet...'
                    : 'Create Google Sheet'}
                </button>
              </form>
            </section>
          ) : (
            <>
              {view === 'encode' && (
                <EncodeView
                  activeDate={activeDate}
                  onChangeDate={setActiveDate}
                  records={records}
                  masterlist={masterlist}
                  onSaveRecord={handleSaveRecord}
                  onSaveBulkRecords={handleSaveBulkRecords}
                  onRequestDeleteRecord={requestDeleteRecord}
                />
              )}

              {view === 'summary' && (
                <SummaryView
                  records={records}
                  activeDate={activeDate}
                  onSelectDateToEncode={(d) => {
                    setActiveDate(d);
                    setView('encode');
                  }}
                  onRequestDeleteRecord={requestDeleteRecord}
                />
              )}

              {view === 'preview' && (
                <PreviewView
                  activeDate={activeDate}
                  onChangeDate={setActiveDate}
                  records={records}
                  masterlist={masterlist}
                  activeSheetId={isOfflineMode ? null : (activeSheet?.id ?? null)}
                />
              )}

              {view === 'masterlist' && (
                <MasterlistView
                  masterlist={masterlist}
                  onSaveMember={handleSaveMember}
                  onSaveBulkMembers={handleSaveBulkMembers}
                  onRequestDeleteMember={requestDeleteMember}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Confirmation Modal for all mutating & destructive actions */}
      <ConfirmModal
        open={confirmModal !== null}
        title={confirmModal?.title ?? ''}
        description={confirmModal?.description ?? ''}
        details={confirmModal?.details}
        confirmLabel={confirmModal?.confirmLabel}
        destructive={confirmModal?.destructive}
        busy={isModalBusy}
        onCancel={() => {
          if (!isModalBusy) setConfirmModal(null);
        }}
        onConfirm={() => {
          void confirmModal?.onConfirm();
        }}
      />
      <OfflineIndicator />
    </div>
  );
}
