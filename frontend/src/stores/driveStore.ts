import { create } from "zustand";
import toast from "react-hot-toast";
import type {
  DriveStatusResponse,
  DriveFileInfo,
  ChapterInfo,
  DriveProcessRequest,
} from "../types";
import {
  getDriveStatus,
  getDriveAuthUrl,
  driveLogout,
  listDriveFiles,
  processDriveFiles as apiProcessDriveFiles,
  scanCourse as apiScanCourse,
} from "../api/drive";
import { getKV, setKV } from "../api/processing";

interface BreadcrumbEntry {
  id: string;
  name: string;
}

interface DriveState {
  status: DriveStatusResponse | null;
  currentFolderId: string;
  filesFolderId: string | null;
  breadcrumbs: BreadcrumbEntry[];
  files: DriveFileInfo[];
  loading: boolean;
  error: string | null;

  // Course scan
  chapters: ChapterInfo[];
  totalChapters: number;
  hasMore: boolean;
  nextOffset: number;
  scanLoading: boolean;

  // Actions
  checkStatus: () => Promise<void>;
  getAuthUrl: () => Promise<string>;
  logout: () => Promise<void>;
  rememberFolder: (folderId: string, name: string) => Promise<void>;
  navigateTo: (folderId: string, name: string) => Promise<void>;
  navigateBack: () => Promise<void>;
  processDriveFiles: (req: DriveProcessRequest) => Promise<string>;
  scanCourse: (folderId: string) => Promise<void>;
  loadMoreChapters: () => Promise<void>;
}

const ROOT_FOLDER: BreadcrumbEntry = { id: "root", name: "My Drive" };
const DRIVE_FOLDER_KEY = "vidlearn_drive_folder_id";
const DRIVE_BREADCRUMBS_KEY = "vidlearn_drive_breadcrumbs";

function nextBreadcrumbs(
  breadcrumbs: BreadcrumbEntry[],
  folderId: string,
  name: string,
): BreadcrumbEntry[] {
  if (folderId === "root") return [ROOT_FOLDER];

  const existingIndex = breadcrumbs.findIndex((crumb) => crumb.id === folderId);
  if (existingIndex >= 0) return breadcrumbs.slice(0, existingIndex + 1);

  return [...breadcrumbs, { id: folderId, name }];
}

function sanitizeBreadcrumbs(breadcrumbs: BreadcrumbEntry[]): BreadcrumbEntry[] {
  const result: BreadcrumbEntry[] = [];
  const seen = new Set<string>();

  for (const crumb of breadcrumbs) {
    if (!crumb?.id || seen.has(crumb.id)) continue;
    seen.add(crumb.id);
    result.push(crumb);
  }

  return result.length ? result : [ROOT_FOLDER];
}

function readLocalDriveState(): {
  folderId: string;
  breadcrumbs: BreadcrumbEntry[];
  hasSavedState: boolean;
} {
  try {
    const savedFolderId = localStorage.getItem(DRIVE_FOLDER_KEY);
    const folderId = savedFolderId || "root";
    const rawBreadcrumbs = localStorage.getItem(DRIVE_BREADCRUMBS_KEY);
    const parsed = rawBreadcrumbs ? JSON.parse(rawBreadcrumbs) : [ROOT_FOLDER];
    return {
      folderId,
      breadcrumbs: sanitizeBreadcrumbs(Array.isArray(parsed) ? parsed : [ROOT_FOLDER]),
      hasSavedState: !!savedFolderId || !!rawBreadcrumbs,
    };
  } catch {
    return { folderId: "root", breadcrumbs: [ROOT_FOLDER], hasSavedState: false };
  }
}

function writeLocalDriveState(folderId: string, breadcrumbs: BreadcrumbEntry[]) {
  try {
    localStorage.setItem(DRIVE_FOLDER_KEY, folderId);
    localStorage.setItem(DRIVE_BREADCRUMBS_KEY, JSON.stringify(sanitizeBreadcrumbs(breadcrumbs)));
  } catch {
    /* ignore */
  }
}

async function writeDriveState(folderId: string, breadcrumbs: BreadcrumbEntry[]) {
  const safeBreadcrumbs = sanitizeBreadcrumbs(breadcrumbs);
  writeLocalDriveState(folderId, safeBreadcrumbs);
  try {
    await setKV(DRIVE_FOLDER_KEY, folderId);
    await setKV(DRIVE_BREADCRUMBS_KEY, JSON.stringify(safeBreadcrumbs));
  } catch {
    /* ignore KV write failures */
  }
}

const initialDriveState = readLocalDriveState();

export const useDriveStore = create<DriveState>((set, get) => ({
  status: null,
  currentFolderId: initialDriveState.folderId,
  filesFolderId: null,
  breadcrumbs: initialDriveState.breadcrumbs,
  files: [],
  loading: false,
  error: null,

  chapters: [],
  totalChapters: 0,
  hasMore: false,
  nextOffset: 0,
  scanLoading: false,

  async checkStatus() {
    try {
      const status = await getDriveStatus();
      set({ status });
      let restoredFolderId = get().currentFolderId;
      let restoredBreadcrumbs = get().breadcrumbs;

      if (!readLocalDriveState().hasSavedState) {
        try {
          const kv = await getKV();
          const storedFolderId = kv[DRIVE_FOLDER_KEY];
          const storedBreadcrumbs = kv[DRIVE_BREADCRUMBS_KEY];
          if (storedFolderId) {
            restoredFolderId = storedFolderId;
          }
          if (storedBreadcrumbs) {
            try {
              const parsed = JSON.parse(storedBreadcrumbs);
              if (Array.isArray(parsed) && parsed.length)
                restoredBreadcrumbs = sanitizeBreadcrumbs(parsed);
            } catch {
              // Ignore malformed stored breadcrumbs.
            }
          }
        } catch {
          // Non-fatal; continue with local state
        }
      }

      set({ currentFolderId: restoredFolderId, breadcrumbs: restoredBreadcrumbs });
      writeLocalDriveState(restoredFolderId, restoredBreadcrumbs);

      if (
        status.authenticated &&
        !get().loading &&
        (get().files.length === 0 || get().filesFolderId !== restoredFolderId)
      ) {
        await get().navigateTo(restoredFolderId, restoredBreadcrumbs[restoredBreadcrumbs.length - 1]?.name || "My Drive");
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to get drive status";
      set({ error: msg });
    }
  },

  async getAuthUrl() {
    return getDriveAuthUrl();
  },

  async logout() {
    await driveLogout();
    set({ status: { has_credentials: false, authenticated: false } });
  },

  async rememberFolder(folderId, name) {
    const breadcrumbs = nextBreadcrumbs(get().breadcrumbs, folderId, name);
    set({ currentFolderId: folderId, breadcrumbs });
    await writeDriveState(folderId, breadcrumbs);
  },

  async navigateTo(folderId, name) {
    set({ loading: true, error: null });

    // Update breadcrumbs optimistically, trimming if navigating to an existing crumb.
    const prevBreadcrumbs = get().breadcrumbs;
    const breadcrumbs = nextBreadcrumbs(prevBreadcrumbs, folderId, name);
    writeLocalDriveState(folderId, breadcrumbs);
    set({
      breadcrumbs,
      currentFolderId: folderId,
    });

    try {
      const response = await listDriveFiles(folderId);
      set({ files: response.files, filesFolderId: folderId, loading: false });
      await writeDriveState(folderId, get().breadcrumbs);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load folder";
      toast.error("Failed to load folder: " + msg);
      // Rollback breadcrumb on failure
      set({
        breadcrumbs: prevBreadcrumbs,
        currentFolderId: prevBreadcrumbs[prevBreadcrumbs.length - 1].id,
        loading: false,
        error: msg,
      });
      writeLocalDriveState(prevBreadcrumbs[prevBreadcrumbs.length - 1].id, prevBreadcrumbs);
    }
  },

  async navigateBack() {
    const { breadcrumbs } = get();
    if (breadcrumbs.length <= 1) return;

    // Pop last breadcrumb
    const newBreadcrumbs = breadcrumbs.slice(0, -1);
    const parent = newBreadcrumbs[newBreadcrumbs.length - 1];
    writeLocalDriveState(parent.id, newBreadcrumbs);

    set({
      breadcrumbs: newBreadcrumbs,
      currentFolderId: parent.id,
      loading: true,
      error: null,
    });

    try {
      const response = await listDriveFiles(parent.id);
      set({ files: response.files, filesFolderId: parent.id, loading: false });
      await writeDriveState(parent.id, get().breadcrumbs);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load folder";
      toast.error("Failed to load folder: " + msg);
      set({ loading: false, error: msg });
    }
  },

  async processDriveFiles(req) {
    const response = await apiProcessDriveFiles(req);
    return response.job_id;
  },

  async scanCourse(folderId) {
    set({
      scanLoading: true,
      chapters: [],
      totalChapters: 0,
      hasMore: false,
      nextOffset: 0,
    });

    try {
      const result = await apiScanCourse(folderId, 0, 3);
      set({
        chapters: result.chapters,
        totalChapters: result.total_chapters,
        hasMore: result.has_more,
        nextOffset: result.next_offset,
        scanLoading: false,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to scan course";
      toast.error("Failed to scan course: " + msg);
      set({ scanLoading: false });
    }
  },

  async loadMoreChapters() {
    const { currentFolderId, nextOffset, hasMore, scanLoading } = get();
    if (!hasMore || scanLoading) return;

    set({ scanLoading: true });

    try {
      const result = await apiScanCourse(currentFolderId, nextOffset, 3);
      set((state) => ({
        chapters: [...state.chapters, ...result.chapters],
        totalChapters: result.total_chapters,
        hasMore: result.has_more,
        nextOffset: result.next_offset,
        scanLoading: false,
      }));
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to load more chapters";
      toast.error("Failed to load more chapters: " + msg);
      set({ scanLoading: false });
    }
  },
}));
