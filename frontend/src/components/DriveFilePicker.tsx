import { useEffect, useState } from "react";
import { useDriveStore } from "../stores/driveStore";
import { scanCourse as apiScanCourse } from "../api/drive";
import { Spinner } from "./ui/Spinner";
import { EmptyState } from "./ui/EmptyState";
import type { DriveFileInfo } from "../types";

interface DriveFilePickerProps {
  isAuthenticated: boolean;
  selectedVideoId: string | null;
  selectedSrtId: string | null;
  onSelectVideo: (id: string | null) => void;
  onSelectSrt: (id: string | null) => void;
  onAuthRequest: () => void;
  onOpenCourse: (folderId: string, folderName: string) => void;
}

function isVideo(f: DriveFileInfo) {
  const m = f.mimeType;
  const t = f.shortcutDetails?.targetMimeType ?? "";
  const n = f.name.toLowerCase();
  return m.startsWith("video/") || t.startsWith("video/") || /\.(mp4|mkv|mov|avi|flv|wmv)$/.test(n);
}

function isSrt(f: DriveFileInfo) {
  return f.name.toLowerCase().endsWith(".srt");
}

function isFolder(f: DriveFileInfo) {
  return f.mimeType === "application/vnd.google-apps.folder";
}

function hasCourseChapters(res: { total_chapters?: number; chapters?: unknown[] }) {
  return (res.total_chapters ?? 0) > 0 && Array.isArray(res.chapters) && res.chapters.length > 0;
}

const rowStyle = (active: boolean, disabled = false) => ({
  background: active ? "var(--accent-subtle)" : "transparent",
  color: active ? "var(--accent)" : "var(--text-secondary)",
  border: active ? "1px solid var(--accent)33" : "1px solid transparent",
  borderRadius: "0.5rem",
  padding: "0.5rem 0.75rem",
  width: "100%",
  textAlign: "left" as const,
  fontSize: "0.8rem",
  cursor: disabled ? "wait" : "pointer",
  display: "flex",
  alignItems: "center",
  gap: "0.5rem",
  opacity: disabled ? 0.7 : 1,
});

export function DriveFilePicker({
  isAuthenticated,
  selectedVideoId,
  selectedSrtId,
  onSelectVideo,
  onSelectSrt,
  onAuthRequest,
  onOpenCourse,
}: DriveFilePickerProps) {
  const { files, filesFolderId, breadcrumbs, currentFolderId, loading, navigateTo, navigateBack } = useDriveStore();
  const [openingFolderId, setOpeningFolderId] = useState<string | null>(null);
  const showingCurrentFolder = filesFolderId === currentFolderId;
  const busy = loading || !!openingFolderId;

  const visibleFiles = showingCurrentFolder ? files : [];
  const folders = visibleFiles.filter(isFolder);
  const videos = visibleFiles.filter((f) => !isFolder(f) && isVideo(f));
  const srts = visibleFiles.filter((f) => !isFolder(f) && isSrt(f));

  useEffect(() => {
    if (isAuthenticated && !loading && (!showingCurrentFolder || files.length === 0)) {
      navigateTo(currentFolderId, breadcrumbs[breadcrumbs.length - 1]?.name || "My Drive");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, currentFolderId, showingCurrentFolder]);

  if (!isAuthenticated) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl py-14 text-center surface-panel">
        <div className="mb-3 text-4xl">Drive</div>
        <p className="mb-4 text-sm" style={{ color: "var(--text-muted)" }}>
          Connect Google Drive to browse files.
        </p>
        <button type="button" onClick={onAuthRequest} className="rounded-xl px-5 py-2 text-sm font-semibold text-white" style={{ background: "var(--accent)" }}>
          Connect Google Drive
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <nav className="flex flex-wrap items-center gap-1 text-xs" style={{ color: "var(--text-muted)" }}>
        {breadcrumbs.map((crumb, idx) => (
          <span key={`${crumb.id}-${idx}`} className="flex items-center gap-1">
            {idx > 0 && <span>/</span>}
            <button
              type="button"
              onClick={() => {
                if (idx < breadcrumbs.length - 1) {
                  for (let i = 0; i < breadcrumbs.length - 1 - idx; i++) navigateBack();
                }
              }}
              className="transition-colors"
              style={{
                color: idx === breadcrumbs.length - 1 ? "var(--text-primary)" : "var(--text-muted)",
                fontWeight: idx === breadcrumbs.length - 1 ? 650 : 400,
              }}
            >
              {crumb.name}
            </button>
          </span>
        ))}
      </nav>

      {loading || !showingCurrentFolder ? (
        <div className="flex justify-center py-10">
          <Spinner />
        </div>
      ) : files.length === 0 ? (
        <EmptyState message="This folder is empty." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>
              Videos and folders
            </p>
            <div className="space-y-1 rounded-xl p-2 surface-panel">
              {folders.map((f, idx) => (
                <button
                  key={`folder-${f.id}-${idx}`}
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    if (busy) return;
                    setOpeningFolderId(f.id);
                    try {
                      try {
                        const res = await apiScanCourse(f.id, 0, 1);
                        if (hasCourseChapters(res)) {
                          onOpenCourse(f.id, f.name);
                          return;
                        }
                      } catch {
                        // Not a course or scan failed; fallback to normal navigation.
                      }

                      await navigateTo(f.id, f.name);
                    } finally {
                      setOpeningFolderId(null);
                    }
                  }}
                  style={rowStyle(false, busy)}
                >
                  <span>{openingFolderId === f.id ? <Spinner size="sm" /> : "Folder"}</span>
                  <span className="truncate">{f.name}</span>
                  {openingFolderId === f.id && (
                    <span className="ml-auto text-xs" style={{ color: "var(--accent)" }}>Checking...</span>
                  )}
                </button>
              ))}
              {videos.map((f, idx) => (
                <button
                  key={`video-${f.id}-${idx}`}
                  type="button"
                  onClick={() => onSelectVideo(selectedVideoId === f.id ? null : f.id)}
                  style={rowStyle(selectedVideoId === f.id)}
                >
                  <span>Video</span>
                  <span className="truncate">{f.name}</span>
                </button>
              ))}
              {folders.length === 0 && videos.length === 0 && (
                <p className="px-3 py-3 text-center text-xs" style={{ color: "var(--text-muted)" }}>
                  No videos or folders found.
                </p>
              )}
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>
              Subtitles (SRT)
            </p>
            <div className="space-y-1 rounded-xl p-2 surface-panel">
              {srts.map((f, idx) => (
                <button
                  key={`srt-${f.id}-${idx}`}
                  type="button"
                  onClick={() => onSelectSrt(selectedSrtId === f.id ? null : f.id)}
                  style={rowStyle(selectedSrtId === f.id)}
                >
                  <span>SRT</span>
                  <span className="truncate">{f.name}</span>
                </button>
              ))}
              {srts.length === 0 && (
                <p className="px-3 py-3 text-center text-xs" style={{ color: "var(--text-muted)" }}>
                  No SRT files found.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
