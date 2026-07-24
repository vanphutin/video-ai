import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { DriveFilePicker } from "../components/DriveFilePicker";
import { CourseScanPanel } from "../components/CourseScanPanel";
import { TTSVoiceSelector } from "../components/TTSVoiceSelector";
import { ConfirmJobModal } from "../components/ConfirmJobModal";
import { QueuePanel } from "../components/QueuePanel";
import { useDriveStore } from "../stores/driveStore";
import { useJobStore } from "../stores/jobStore";
import { useQueueStore } from "../stores/queueStore";
import { DEFAULT_TTS_ENGINE, DEFAULT_TTS_VOICE, getEngineLabel, getVoiceLabel } from "../utils/voices";
import type { TTSEngine, LessonInfo } from "../types";

type Mode = "picker" | "course";

const S = {
  background: "var(--bg-surface)",
  border: "1px solid var(--border)",
  borderRadius: "0.75rem",
  padding: "1rem",
  boxShadow: "var(--shadow-soft)",
};

export function DrivePage() {
  const navigate = useNavigate();
  const driveStore = useDriveStore();
  const jobStore = useJobStore();
  const queueStore = useQueueStore();

  const [mode, setMode] = useState<Mode>("picker");
  const [activeSubTab, setActiveSubTab] = useState<"explore" | "link">("explore");
  const [selectedVideoId, setSelectedVideoId] = useState<string | null>(null);
  const [selectedSrtId, setSelectedSrtId] = useState<string | null>(null);
  const [driveVideoUrl, setDriveVideoUrl] = useState<string>("");
  const [driveSrtUrl, setDriveSrtUrl] = useState<string>("");
  const [ttsEngine, setTtsEngine] = useState<TTSEngine>(DEFAULT_TTS_ENGINE);
  const [ttsVoice, setTtsVoice] = useState<string | null>(DEFAULT_TTS_VOICE);
  const [audioOnly, setAudioOnly] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [bgVolume, setBgVolume] = useState<number>(0.0);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmMode, setConfirmMode] = useState<"start" | "queue">("start");
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const isAuthenticated = driveStore.status?.authenticated ?? false;

  function openCourse(folderId: string, folderName: string) {
    try {
      localStorage.setItem("vidlearn_last_course", JSON.stringify({ folderId, folderName }));
    } catch {
      // ignore
    }
    navigate(`/course/${encodeURIComponent(folderId)}?name=${encodeURIComponent(folderName || "Course")}`);
  }

  useEffect(() => {
    driveStore.checkStatus();
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onEnter = (e: Event) => {
      const detail = (e as CustomEvent).detail || {};
      const folderId = detail.folderId;
      const folderName = detail.folderName;
      if (folderId) openCourse(folderId, folderName || "Course");
    };
    window.addEventListener("vidlearn:enterCourseMode", onEnter);
    return () => window.removeEventListener("vidlearn:enterCourseMode", onEnter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleConnect() {
    try {
      const url = await driveStore.getAuthUrl();
      window.open(url, "_blank");
      let attempts = 0;
      pollRef.current = setInterval(async () => {
        attempts++;
        await driveStore.checkStatus();
        if (driveStore.status?.authenticated || attempts >= 15) {
          if (pollRef.current) clearInterval(pollRef.current);
        }
      }, 2000);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create Drive auth URL");
    }
  }

  function handleSelectLesson(lesson: LessonInfo) {
    setSelectedVideoId(lesson.video_id);
    setSelectedSrtId(lesson.srt_id);
  }

  function hasRequiredSelection() {
    if (activeSubTab === "link") {
      return audioOnly ? !!driveSrtUrl.trim() : !!driveSrtUrl.trim();
    }
    return !!selectedSrtId && (audioOnly || !!selectedVideoId);
  }

  function validateSelection() {
    if (activeSubTab === "link") {
      if (!driveSrtUrl.trim()) {
        toast.error("Enter an SRT link or file ID");
        return false;
      }
      return true;
    }
    if (!selectedSrtId) {
      toast.error("Select an SRT file");
      return false;
    }
    if (!audioOnly && !selectedVideoId) {
      toast.error("Select a video file");
      return false;
    }
    return true;
  }

  function handleProcessClick() {
    if (!validateSelection()) return;
    setConfirmMode("start");
    setConfirmOpen(true);
  }

  function handleAddToQueueClick() {
    if (!validateSelection()) return;
    setConfirmMode("queue");
    setConfirmOpen(true);
  }

  async function handleConfirm() {
    setConfirmOpen(false);

    if (confirmMode === "queue") {
      queueStore.addToQueue({
        name: activeSubTab === "link" ? driveSrtUrl || "Drive link job" : (selectedSrtId ?? "Drive job"),
        type: "drive",
        videoId: activeSubTab === "link" ? driveVideoUrl || "" : selectedVideoId,
        srtId: activeSubTab === "link" ? driveSrtUrl : selectedSrtId,
        sourceType: activeSubTab === "link" ? "link" : "explorer",
        audioOnly,
        ttsEngine,
        ttsVoice,
        bgVolume,
      });
      toast.success("Added to queue");
      if (activeSubTab === "link") {
        setDriveVideoUrl("");
        setDriveSrtUrl("");
      }
      return;
    }

    setSubmitting(true);
    try {
      const jobId = await driveStore.processDriveFiles({
        video_id_or_url: activeSubTab === "link" ? (driveVideoUrl ?? "") : (selectedVideoId ?? ""),
        srt_id_or_url: activeSubTab === "link" ? (driveSrtUrl ?? "") : (selectedSrtId ?? ""),
        source_type: activeSubTab === "link" ? "link" : "explorer",
        audio_only: audioOnly,
        tts_engine: ttsEngine,
        tts_voice: ttsVoice,
        bg_volume: bgVolume,
      });
      jobStore.startJob(jobId);
      jobStore.subscribeSSE(jobId);
      toast.success("Processing started");
      navigate("/");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Processing failed");
    } finally {
      setSubmitting(false);
      if (activeSubTab === "link") {
        setDriveVideoUrl("");
        setDriveSrtUrl("");
      }
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--accent)" }}>Google Drive</p>
        <h1 className="text-2xl font-bold tracking-tight" style={{ color: "var(--text-primary)" }}>Browse and process</h1>
        <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>
          Browse Drive folders, open course libraries, or process individual Drive files.
        </p>
      </div>

      <div className="flex items-center justify-between rounded-xl px-4 py-3" style={{
        background: isAuthenticated ? "var(--green-subtle)" : "var(--yellow-subtle)",
        border: `1px solid ${isAuthenticated ? "var(--green)" : "var(--yellow)"}22`,
      }}>
        <span className="text-sm font-medium" style={{ color: isAuthenticated ? "var(--green)" : "var(--yellow)" }}>
          {isAuthenticated ? "Google Drive connected" : "Google Drive is not connected"}
        </span>
        {isAuthenticated ? (
          <button type="button" onClick={() => driveStore.logout()} className="rounded-lg px-3 py-1 text-xs font-medium" style={{ background: "var(--bg-elevated)", color: "var(--text-secondary)", border: "1px solid var(--border)" }}>
            Disconnect
          </button>
        ) : (
          <button type="button" onClick={handleConnect} className="rounded-lg px-3 py-1 text-xs font-semibold text-white" style={{ background: "var(--accent)" }}>
            Connect
          </button>
        )}
      </div>

      <div className="flex gap-1 rounded-xl p-1" style={{ background: "var(--bg-elevated)", border: "1px solid var(--border)" }}>
        {(["picker", "course"] as Mode[]).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            className="flex-1 rounded-lg py-1.5 text-sm font-medium"
            style={{
              background: mode === m ? "var(--bg-surface)" : "transparent",
              color: mode === m ? "var(--text-primary)" : "var(--text-muted)",
              boxShadow: mode === m ? "0 1px 3px rgba(0,0,0,0.3)" : "none",
            }}
          >
            {m === "picker" ? "File browser" : "Course scan"}
          </button>
        ))}
      </div>

      {mode === "picker" ? (
        <div className="space-y-3">
          <div className="flex gap-2 rounded-xl p-1" style={{ background: "var(--bg-elevated)", border: "1px solid var(--border)" }}>
            {(["explore", "link"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveSubTab(tab)}
                className="flex-1 rounded-lg py-1.5 text-sm font-medium"
                style={{
                  background: activeSubTab === tab ? "var(--bg-surface)" : "transparent",
                  color: activeSubTab === tab ? "var(--text-primary)" : "var(--text-muted)",
                }}
              >
                {tab === "explore" ? "Browse files" : "Use link"}
              </button>
            ))}
          </div>

          {activeSubTab === "explore" ? (
            <DriveFilePicker
              isAuthenticated={isAuthenticated}
              selectedVideoId={selectedVideoId}
              selectedSrtId={selectedSrtId}
              onSelectVideo={setSelectedVideoId}
              onSelectSrt={setSelectedSrtId}
              onAuthRequest={handleConnect}
              onOpenCourse={openCourse}
            />
          ) : (
            <div className="rounded-xl p-4 surface-panel">
              <label className="mb-2 block text-sm" style={{ color: "var(--text-muted)" }}>Video URL or file ID</label>
              <input
                type="text"
                value={driveVideoUrl}
                onChange={(e) => setDriveVideoUrl(e.target.value)}
                placeholder="https://drive.google.com/... or file ID"
                className="mb-3 w-full rounded-lg px-3 py-2"
                style={{ background: "var(--bg-elevated)", border: "1px solid var(--border)", color: "var(--text-primary)" }}
              />
              <label className="mb-2 block text-sm" style={{ color: "var(--text-muted)" }}>SRT URL or file ID</label>
              <input
                type="text"
                value={driveSrtUrl}
                onChange={(e) => setDriveSrtUrl(e.target.value)}
                placeholder="https://drive.google.com/... or file ID"
                className="w-full rounded-lg px-3 py-2"
                style={{ background: "var(--bg-elevated)", border: "1px solid var(--border)", color: "var(--text-primary)" }}
              />
            </div>
          )}
        </div>
      ) : (
        isAuthenticated && <CourseScanPanel folderId={driveStore.currentFolderId} onSelectLesson={handleSelectLesson} />
      )}

      {isAuthenticated && (
        <div style={S} className="space-y-4">
          <label className="flex cursor-pointer items-center gap-3">
            <input type="checkbox" checked={audioOnly} onChange={(e) => setAudioOnly(e.target.checked)} className="h-4 w-4 rounded" style={{ accentColor: "var(--accent)" }} />
            <span className="text-sm" style={{ color: "var(--text-primary)" }}>Audio only</span>
          </label>

          <TTSVoiceSelector engine={ttsEngine} voice={ttsVoice} onEngineChange={setTtsEngine} onVoiceChange={setTtsVoice} disabled={submitting} />

          {!audioOnly && (
            <div className="space-y-1.5 pt-1">
              <div className="flex justify-between items-center text-sm">
                <span className="font-medium" style={{ color: "var(--text-primary)" }}>Original audio / Background volume</span>
                <span className="text-xs font-semibold px-2 py-0.5 rounded" style={{ background: "var(--bg-elevated)", color: "var(--accent)" }}>
                  {Math.round(bgVolume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={bgVolume}
                onChange={(e) => setBgVolume(parseFloat(e.target.value))}
                disabled={submitting}
                className="w-full h-1.5 rounded-lg appearance-none cursor-pointer bg-slider"
                style={{
                  background: `linear-gradient(to right, var(--accent) 0%, var(--accent) ${bgVolume * 100}%, var(--bg-elevated) ${bgVolume * 100}%, var(--bg-elevated) 100%)`,
                  outline: "none",
                }}
              />
              <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                {bgVolume === 0 ? "Mute original audio entirely (only keep the new voiceover)" : `Keep original audio at ${Math.round(bgVolume * 100)}% mixed with the voiceover.`}
              </p>
            </div>
          )}

          {(selectedVideoId || selectedSrtId) && (
            <div className="space-y-1 rounded-lg px-3 py-2 font-mono text-xs" style={{ background: "var(--bg-elevated)", color: "var(--text-muted)" }}>
              <p>Video: {selectedVideoId ?? "-"}</p>
              <p>SRT: {selectedSrtId ?? "-"}</p>
            </div>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleProcessClick}
              disabled={submitting || !hasRequiredSelection()}
              className="flex-1 rounded-xl py-2.5 text-sm font-semibold text-white"
              style={{ background: submitting ? "var(--bg-elevated)" : "var(--accent)", color: submitting ? "var(--text-muted)" : "#fff" }}
            >
              {submitting ? "Processing..." : "Start processing"}
            </button>
            <button
              type="button"
              onClick={handleAddToQueueClick}
              disabled={submitting || !hasRequiredSelection()}
              className="rounded-xl px-4 py-2.5 text-sm font-semibold"
              style={{ background: "var(--bg-elevated)", color: "var(--text-secondary)", border: "1px solid var(--border)" }}
            >
              Queue
            </button>
          </div>
        </div>
      )}

      <QueuePanel />

      <ConfirmJobModal
        open={confirmOpen}
        items={[
          { icon: "fab fa-google-drive", label: "Source", value: activeSubTab === "link" ? "Google Drive link" : "Google Drive browser" },
          { icon: "fas fa-video", label: "Video", value: activeSubTab === "link" ? (driveVideoUrl || "(Audio only)") : (selectedVideoId ?? "(Audio only)") },
          { icon: "fas fa-file-lines", label: "SRT subtitles", value: activeSubTab === "link" ? (driveSrtUrl || "-") : (selectedSrtId ?? "-") },
          { icon: "fas fa-sliders", label: "Mode", value: audioOnly ? "Audio only" : "Video + audio" },
          { icon: "fas fa-volume-up", label: "Background volume", value: audioOnly ? "N/A" : (bgVolume === 0 ? "Muted" : `${Math.round(bgVolume * 100)}%`) },
          { icon: "fas fa-microphone", label: "TTS engine", value: getEngineLabel(ttsEngine), highlight: true },
          { icon: "fas fa-comment-dots", label: "Voice", value: getVoiceLabel(ttsVoice), highlight: true },
        ]}
        onConfirm={handleConfirm}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
