# Design Document: React + TypeScript Migration (VidLearn AI Frontend)

## Overview

VidLearn AI is a video dubbing and AI-powered learning platform. The backend exposes a rich FastAPI surface covering job processing (SSE progress, cancel, download, history, voice-change), Google Drive integration (OAuth, file browser, course scanner), local file upload, AI learning modules (summaries, quizzes, practice tasks, scenario labs), API key management, and a key-value settings store.

The current `frontend/src` contains only the Vite + React + TypeScript + Tailwind starter template — no application code has been written yet. This migration spec defines how to build the **complete frontend from scratch**, implementing 100% of the backend API surface with full UI fidelity: all business logic, all UI states, all interactions, and all accessibility requirements.

All styling uses **Tailwind CSS v4** (utility-first, no raw CSS beyond the existing CSS custom-properties in `index.css`). State management uses **Zustand**. Toast notifications use **react-hot-toast**. Icons use **FontAwesome React**. The build toolchain is Vite + TypeScript 6 with strict mode.

---

## Architecture

```mermaid
graph TD
    subgraph "Frontend (React + TypeScript + Tailwind)"
        Router["React Router\n(client-side routing)"]
        Pages["Pages\nHome / Upload / Drive / History\nLearn / Settings"]
        Layout["Layout Shell\n(Sidebar, Header, Toast)"]
        Components["Shared Components\nModal, Dropdown, Toast,\nProgress, FileInput, Tooltip"]
        Stores["Zustand Stores\njobStore / driveStore\nlearnStore / settingsStore"]
        Hooks["Custom Hooks\nuseSSE / useJobPolling\nuseDebounce / useKeyboard"]
        API["API Layer\n/src/api/*.ts\n(typed fetch wrappers)"]
    end

    subgraph "Backend (FastAPI)"
        Upload["/api/upload"]
        Processing["/api/events/:id\n/api/status/:id\n/api/cancel/:id\n/api/download/:id\n/api/history\n/api/jobs/:id\n/api/jobs/:id/change-voice"]
        Drive["/api/drive/*"]
        Learning["/api/learn/*"]
        TokenMgr["/api/token-manager/*"]
        KV["/api/kv"]
    end

    Pages --> Layout
    Pages --> Components
    Pages --> Stores
    Pages --> Hooks
    Stores --> API
    Hooks --> API
    API --> Upload
    API --> Processing
    API --> Drive
    API --> Learning
    API --> TokenMgr
    API --> KV
```

---

## Application Routes

```mermaid
graph LR
    Root["/"] --> Home["Home / Upload\n(file upload + drive input)"]
    Root --> Drive["/drive\nDrive Browser"]
    Root --> History["/history\nJob History"]
    Root --> Learn["/learn/:jobId\nLearning Hub"]
    Root --> Settings["/settings\nToken Manager + API Keys"]
```

---

## Sequence Diagrams

### Upload Flow (Local File)

```mermaid
sequenceDiagram
    participant U as User
    participant UI as UploadPage
    participant Store as jobStore
    participant API as api/upload.ts
    participant BE as /api/upload

    U->>UI: Drag-drop or select video + SRT
    UI->>UI: Validate file types, show previews
    U->>UI: Choose TTS engine + voice, toggle audio-only
    U->>UI: Click "Process"
    UI->>Store: setSubmitting(true)
    Store->>API: uploadFiles(formData)
    API->>BE: POST /api/upload (multipart)
    BE-->>API: { job_id, status }
    API-->>Store: job_id received
    Store->>Store: addJob(job_id)
    UI->>UI: Navigate to progress view
    UI->>Store: subscribeSSE(job_id)
    Store->>API: connectSSE(job_id)
    API->>BE: GET /api/events/:job_id (SSE)
    loop SSE events
        BE-->>API: { percent, message, status }
        API-->>Store: updateJobProgress()
        Store-->>UI: re-render progress bar
    end
    BE-->>API: { status: "completed" }
    Store-->>UI: show download + learn buttons
```

### Drive Process Flow

```mermaid
sequenceDiagram
    participant U as User
    participant DrivePage
    participant Store as driveStore
    participant API as api/drive.ts
    participant BE as /api/drive/*

    U->>DrivePage: Click "Connect Google Drive"
    DrivePage->>API: getAuthUrl()
    API->>BE: GET /api/drive/auth_url
    BE-->>API: { auth_url }
    DrivePage->>DrivePage: window.open(auth_url)
    Note over DrivePage: Poll driveStore for auth status
    U->>DrivePage: Select folder in Drive browser
    DrivePage->>API: listFiles(folder_id)
    API->>BE: GET /api/drive/list?folder_id=...
    BE-->>API: DriveListResponse
    DrivePage->>DrivePage: Render file tree (videos + SRTs)
    U->>DrivePage: Select video + SRT, click Process
    DrivePage->>Store: startDriveJob(request)
    Store->>API: processDriveFiles(req)
    API->>BE: POST /api/drive/process
    BE-->>API: { job_id }
    Store->>Store: navigate + subscribe SSE (same as upload flow)
```

### Learning Flow

```mermaid
sequenceDiagram
    participant U as User
    participant LearnPage
    participant Store as learnStore
    participant API as api/learn.ts
    participant BE as /api/learn/*

    U->>LearnPage: Open /learn/:jobId
    LearnPage->>API: getLearningContent(jobId)
    API->>BE: GET /api/learn/:jobId
    BE-->>API: LearningContent (summary, review_points, highlights, it_terms, interview_questions)
    LearnPage->>LearnPage: Render tabs: Summary / Quiz / Practice / Lab
    U->>LearnPage: Click Quiz tab, select difficulty
    LearnPage->>API: getQuiz(jobId, difficulty)
    API->>BE: GET /api/learn/:jobId/quiz?difficulty=medium
    BE-->>API: Quiz questions
    U->>LearnPage: Answer questions, submit
    LearnPage->>LearnPage: Show score + explanations
    U->>LearnPage: Open Practice tab
    LearnPage->>API: getPractice(jobId, difficulty)
    API->>BE: GET /api/learn/:jobId/practice?difficulty=medium
    U->>LearnPage: Submit practice answer
    LearnPage->>API: evaluatePractice(req)
    API->>BE: POST /api/learn/practice/evaluate
    BE-->>API: { correct, feedback }
    LearnPage->>LearnPage: Show mentor feedback
```

---

## Components and Interfaces

### Layout Shell

**Purpose**: Persistent chrome — sidebar navigation, header, toast outlet.

```typescript
interface LayoutProps {
  children: React.ReactNode
}

// Sidebar items driven by route config, not hardcoded
interface NavItem {
  path: string
  label: string
  icon: IconDefinition
  badge?: number  // e.g. active job count
}
```

**Responsibilities**:
- Render sidebar with active route highlight
- Show job-in-progress badge on History nav item
- Mount `<Toaster>` from react-hot-toast
- Responsive: sidebar collapses to bottom tab bar on mobile (`max-w-lg`)

---

### FileDropZone

**Purpose**: Drag-and-drop + click-to-browse for video and SRT files.

```typescript
interface FileDropZoneProps {
  accept: string[]           // e.g. ["video/*", ".srt"]
  label: string
  file: File | null
  onFile: (file: File) => void
  onClear: () => void
  disabled?: boolean
  maxSizeMB?: number
}
```

**Behavior**:
- `dragenter` / `dragleave` / `dragover` / `drop` event listeners
- Visual feedback: border color change + "Drop here" overlay on drag-over
- Validate file type on drop; show error toast if invalid
- Show file name + size + clear button when file selected
- Disabled state: no-drop cursor, reduced opacity

---

### ProgressCard

**Purpose**: Display real-time SSE job progress.

```typescript
interface ProgressCardProps {
  jobId: string
  percent: number
  message: string
  status: JobStatus
  audioOnly: boolean
  onCancel: () => void
  onDownload: () => void
  onLearn: () => void
  onChangeVoice: () => void
}

type JobStatus = 'pending' | 'processing' | 'completed' | 'error' | 'cancelled'
```

**Behavior**:
- Animated progress bar (CSS transition on width)
- Cancel button visible during `pending` / `processing`; disabled once `completed`
- Download + Learn buttons appear on `completed`
- Error state shows error message + retry affordance
- Cancelled state shows "Cancelled" badge

---

### DriveFilePicker

**Purpose**: Navigate Google Drive folders and select video + SRT pairs.

```typescript
interface DriveFilePickerProps {
  isAuthenticated: boolean
  onSelect: (videoId: string | null, srtId: string | null, sourceType: FileSourceType) => void
  onAuthRequest: () => void
}

interface DriveFileItem {
  id: string
  name: string
  mimeType: string
  modifiedTime?: string
  isFolder: boolean
  isShortcut: boolean
  targetMimeType?: string
}
```

**Behavior**:
- Breadcrumb navigation for folder traversal
- Separate columns for Videos and SRTs
- Click-to-select with highlighted row
- Folder double-click navigates into folder
- Empty state when folder has no files
- "Back" breadcrumb resets to parent folder

---

### CourseScanPanel

**Purpose**: Scan a Drive folder as a course and display chapter/lesson tree.

```typescript
interface CourseScanPanelProps {
  folderId: string
  onSelectLesson: (lesson: LessonInfo, chapter: ChapterInfo) => void
}

interface ChapterInfo {
  chapter_id: string
  chapter_name: string
  lesson_count: number
  lessons: LessonInfo[]
}

interface LessonInfo {
  video_id: string
  video_name: string
  srt_id: string | null
  srt_name: string | null
  duration_ms: number | null
}
```

**Behavior**:
- Paginated loading (`limit=1` chapter at a time with "Load more" or infinite scroll trigger)
- Collapsible chapters (accordion)
- Duration formatted as `mm:ss`
- Missing SRT shown with warning icon + tooltip
- Keyboard: `Enter` selects lesson, arrow keys navigate

---

### TTSVoiceSelector

**Purpose**: Pick TTS engine (edge / openai / azure) and voice.

```typescript
interface TTSVoiceSelectorProps {
  engine: TTSEngine
  voice: string | null
  onEngineChange: (engine: TTSEngine) => void
  onVoiceChange: (voice: string | null) => void
  disabled?: boolean
}

type TTSEngine = 'edge' | 'openai' | 'azure'
```

**Behavior**:
- Engine dropdown triggers voice list refresh
- Voice dropdown filters by engine-specific voice list
- Disabled when job is processing

---

### JobHistoryTable

**Purpose**: Tabular list of all past jobs with actions.

```typescript
interface JobHistoryRow {
  id: string
  status: JobStatus
  progress: number
  message: string
  name: string
  date: string
  audio_only: boolean
  tts_engine: string
  tts_voice: string | null
}
```

**Behavior**:
- Sort by date (default: newest first)
- Filter by status (all / completed / error / cancelled)
- Search by job name
- Per-row actions: Download, Open Learn, Change Voice, Delete
- Confirm modal before delete
- "Change Voice" opens a modal with TTSVoiceSelector + re-process trigger
- Responsive: collapses to card layout on mobile
- Empty state with illustration when no jobs

---

### LearningHub

**Purpose**: Tabbed learning interface for a completed job.

```typescript
type LearningTab = 'summary' | 'quiz' | 'practice' | 'lab'

interface LearningHubProps {
  jobId: string
}
```

**Tabs**:
- **Summary** — rendered summary text, review points list, highlights, IT terms table, interview Q&A accordion
- **Quiz** — difficulty selector (basic / medium / advanced), multiple-choice questions, score display, retry
- **Practice** — difficulty selector, terminal-style practice tasks, free-text answer submission, AI mentor evaluation feedback
- **Lab** — multi-job scenario lab, step-by-step instructions, hint system (progressive), evaluation feedback

---

### TokenManagerPanel

**Purpose**: Manage API keys and view AI usage stats.

```typescript
interface KeyStatus {
  is_configured: boolean
  masked: string
}

interface TokenStats {
  stats: Record<string, unknown>
  keys_status: {
    OPENAI_API_KEY: KeyStatus
    GROQ_API_KEY: KeyStatus
    GEMINI_API_KEY: KeyStatus
  }
}
```

**Behavior**:
- Show masked key values
- Password-type inputs for key entry
- Save keys via POST `/api/token-manager/keys`
- Reset usage stats with confirm modal
- Usage stats rendered as a table / chart

---

### Modal

**Purpose**: Generic accessible modal with focus trap.

```typescript
interface ModalProps {
  open: boolean
  onClose: () => void
  title: string
  children: React.ReactNode
  size?: 'sm' | 'md' | 'lg' | 'xl'
  closeOnBackdrop?: boolean
}
```

**Accessibility**:
- `role="dialog"`, `aria-modal="true"`, `aria-labelledby`
- Focus trap: Tab / Shift+Tab cycles within modal
- `Escape` closes modal
- Return focus to trigger element on close

---

### Toast System

Uses **react-hot-toast**. Helper wrappers:

```typescript
const toast = {
  success: (msg: string) => hotToast.success(msg),
  error: (msg: string) => hotToast.error(msg),
  loading: (msg: string) => hotToast.loading(msg),
  dismiss: (id: string) => hotToast.dismiss(id),
}
```

---

## Data Models (TypeScript Types)

```typescript
// --- Jobs ---

export type JobStatus = 'pending' | 'processing' | 'completed' | 'error' | 'cancelled'
export type TTSEngine = 'edge' | 'openai' | 'azure'
export type FileSourceType = 'link' | 'explorer'

export interface JobProgress {
  job_id: string
  percent: number
  message: string
  status: JobStatus
  audio_only?: boolean
}

export interface JobHistoryRow {
  id: string
  status: JobStatus
  progress: number
  message: string
  name: string
  date: string
  audio_only: boolean
  tts_engine: string
  tts_voice: string | null
}

export interface ProcessResponse {
  job_id: string
  status: string
}

export interface ChangeVoiceRequest {
  tts_engine: string
  tts_voice: string | null
}

// --- Drive ---

export interface DriveFileInfo {
  id: string
  name: string
  mimeType: string
  modifiedTime?: string
  videoMediaMetadata?: Record<string, unknown>
  shortcutDetails?: { targetId: string; targetMimeType: string }
}

export interface DriveListResponse {
  files: DriveFileInfo[]
}

export interface DriveStatusResponse {
  has_credentials: boolean
  authenticated: boolean
}

export interface DriveProcessRequest {
  video_id_or_url: string
  srt_id_or_url: string
  source_type: FileSourceType
  audio_only: boolean
  tts_engine: TTSEngine
  tts_voice: string | null
}

export interface LessonInfo {
  video_id: string
  video_name: string
  srt_id: string | null
  srt_name: string | null
  duration_ms: number | null
}

export interface ChapterInfo {
  chapter_id: string
  chapter_name: string
  lesson_count: number
  lessons: LessonInfo[]
}

export interface ScanCourseResponse {
  chapters: ChapterInfo[]
  total_chapters: number
  has_more: boolean
  next_offset: number
}

// --- Learning ---

export interface LearningContent {
  summary: string
  review_points: string[]
  highlights: string[]
  it_terms: Array<{ term: string; definition: string }>
  interview_questions: Record<string, string[]>
}

export interface QuizQuestion {
  question: string
  options: string[]
  correct_index: number
  explanation: string
}

export interface PracticeTask {
  instruction: string
  expected_answer: string
  hint: string
}

export interface EvaluateRequest {
  question: string
  expected_answer: string
  user_input: string
}

export interface EvaluateResponse {
  correct: boolean
  feedback: string
}

export interface LabStep {
  instruction: string
  expected_answer: string
  hint: string
  alternative_approaches: string[]
}

export interface LabData {
  scenario_title: string
  scenario_description: string
  steps: LabStep[]
}

// --- Token Manager ---

export interface KeysStatus {
  is_configured: boolean
  masked: string
}

export interface TokenStatsResponse {
  stats: Record<string, unknown>
  keys_status: {
    OPENAI_API_KEY: KeysStatus
    GROQ_API_KEY: KeysStatus
    GEMINI_API_KEY: KeysStatus
  }
}

// --- KV Store ---
export type KVStore = Record<string, string>
```

---

## Zustand Store Architecture

### jobStore

```typescript
interface JobState {
  // Active jobs map (SSE-connected)
  activeJobs: Record<string, JobProgress>
  // All history rows (from /api/history)
  history: JobHistoryRow[]
  historyLoaded: boolean

  // Actions
  startJob: (jobId: string) => void
  updateProgress: (progress: JobProgress) => void
  cancelJob: (jobId: string) => Promise<void>
  downloadJob: (jobId: string, audioOnly: boolean) => void
  deleteJob: (jobId: string) => Promise<void>
  changeVoice: (jobId: string, req: ChangeVoiceRequest) => Promise<void>
  loadHistory: () => Promise<void>
  subscribeSSE: (jobId: string) => () => void  // returns unsubscribe fn
}
```

### driveStore

```typescript
interface DriveState {
  status: DriveStatusResponse | null
  currentFolderId: string
  breadcrumbs: Array<{ id: string; name: string }>
  files: DriveFileInfo[]
  loading: boolean
  error: string | null

  // Course scan
  chapters: ChapterInfo[]
  totalChapters: number
  hasMore: boolean
  nextOffset: number
  scanLoading: boolean

  // Actions
  checkStatus: () => Promise<void>
  getAuthUrl: () => Promise<string>
  logout: () => Promise<void>
  navigateTo: (folderId: string, name: string) => Promise<void>
  navigateBack: () => void
  processDriveFiles: (req: DriveProcessRequest) => Promise<string>  // returns job_id
  scanCourse: (folderId: string) => Promise<void>
  loadMoreChapters: () => Promise<void>
}
```

### learnStore

```typescript
interface LearnState {
  content: Record<string, LearningContent>    // keyed by jobId
  quiz: Record<string, QuizQuestion[]>         // keyed by `${jobId}_${difficulty}`
  practice: Record<string, PracticeTask[]>
  lab: Record<string, LabData>                 // keyed by ids hash
  loading: Record<string, boolean>

  // Actions
  loadContent: (jobId: string) => Promise<void>
  loadQuiz: (jobId: string, difficulty: string) => Promise<void>
  loadPractice: (jobId: string, difficulty: string) => Promise<void>
  evaluatePractice: (req: EvaluateRequest) => Promise<EvaluateResponse>
  generateLab: (jobIds: string[]) => Promise<void>
  evaluateLab: (req: LabEvaluateRequest) => Promise<EvaluateResponse>
  getHint: (req: LabHintRequest) => Promise<{ hint: string }>
}
```

### settingsStore

```typescript
interface SettingsState {
  tokenStats: TokenStatsResponse | null
  kv: KVStore
  loading: boolean

  // Actions
  loadTokenStats: () => Promise<void>
  updateKeys: (keys: Partial<KeysUpdateRequest>) => Promise<void>
  resetStats: () => Promise<void>
  loadKV: () => Promise<void>
  setKV: (key: string, value: string) => Promise<void>
  deleteKV: (key: string) => Promise<void>
}
```

---

## API Layer

All API functions live in `src/api/`. Each file maps 1:1 to a backend router.

```typescript
// src/api/client.ts
// Base fetch wrapper with error normalization

async function apiFetch<T>(
  path: string,
  options?: RequestInit
): Promise<T>

// Throws typed ApiError on non-2xx responses
class ApiError extends Error {
  status: number
  body: unknown
}
```

```typescript
// src/api/upload.ts
export async function uploadFiles(params: {
  video?: File
  srt: File
  audioOnly: boolean
  ttsEngine: string
  ttsVoice: string | null
}): Promise<ProcessResponse>
```

```typescript
// src/api/processing.ts
export function createSSEConnection(jobId: string): EventSource
export async function getJobStatus(jobId: string): Promise<JobProgress>
export async function cancelJob(jobId: string): Promise<void>
export async function downloadJob(jobId: string): Promise<Blob>
export async function getHistory(): Promise<JobHistoryRow[]>
export async function deleteJob(jobId: string): Promise<void>
export async function changeVoice(jobId: string, req: ChangeVoiceRequest): Promise<void>
export async function getKV(): Promise<KVStore>
export async function setKV(key: string, value: string): Promise<void>
export async function deleteKV(key: string): Promise<void>
```

```typescript
// src/api/drive.ts
export async function getDriveStatus(): Promise<DriveStatusResponse>
export async function getDriveAuthUrl(): Promise<string>
export async function driveLogout(): Promise<void>
export async function listDriveFiles(folderId: string): Promise<DriveListResponse>
export async function processDriveFiles(req: DriveProcessRequest): Promise<ProcessResponse>
export async function scanCourse(folderId: string, offset: number, limit: number): Promise<ScanCourseResponse>
```

```typescript
// src/api/learn.ts
export async function getLearningContent(jobId: string): Promise<LearningContent>
export async function getQuiz(jobId: string, difficulty: string): Promise<QuizQuestion[]>
export async function getPractice(jobId: string, difficulty: string): Promise<PracticeTask[]>
export async function evaluatePractice(req: EvaluateRequest): Promise<EvaluateResponse>
export async function generateLab(jobIds: string[]): Promise<LabData>
export async function evaluateLab(req: LabEvaluateRequest): Promise<EvaluateResponse>
export async function getLabHint(req: LabHintRequest): Promise<{ hint: string }>
```

```typescript
// src/api/tokenManager.ts
export async function getTokenStats(): Promise<TokenStatsResponse>
export async function updateApiKeys(keys: KeysUpdateRequest): Promise<void>
export async function resetTokenStats(): Promise<void>
```

---

## Key Functions with Formal Specifications

### useSSE(jobId: string): JobProgress

**Preconditions:**
- `jobId` is a non-empty string representing an active or recently completed job
- Backend `/api/events/:jobId` SSE endpoint is reachable

**Postconditions:**
- Returns latest `JobProgress` snapshot updated on each SSE event
- On `status === 'completed' | 'error' | 'cancelled'`: closes EventSource and stops updates
- Cleans up EventSource on component unmount
- Falls back to one-time HTTP poll (`/api/status/:jobId`) if SSE fails to connect within 3 seconds

**Loop Invariants:**
- SSE connection is at most one active instance per `jobId`
- All events are delivered in order (SSE guarantee)

---

### uploadFiles(params): Promise\<ProcessResponse\>

**Preconditions:**
- `params.srt` is a non-null File with `.srt` extension
- If `!params.audioOnly`, `params.video` is a non-null video File
- `params.ttsEngine` is one of `'edge' | 'openai' | 'azure'`

**Postconditions:**
- On success: returns `{ job_id, status: 'processing' }`
- On network error or server error: throws `ApiError` with status code and body
- Does not mutate params

---

### driveStore.subscribeSSE(jobId) → unsubscribe

**Preconditions:**
- `jobId` is a valid UUID returned from `/api/upload` or `/api/drive/process`

**Postconditions:**
- Calls `jobStore.updateProgress` for each SSE event
- Returns a cleanup function that closes the EventSource
- Calling cleanup twice is safe (idempotent)

---

### Modal focus trap

**Preconditions:**
- `open === true`
- DOM contains at least one focusable element inside the modal

**Postconditions:**
- First focusable element receives focus when modal opens
- Tab key cycles forward through focusable elements; wraps at last
- Shift+Tab cycles backward; wraps at first
- Escape key calls `onClose()`
- Scroll is locked on `<body>` while open
- On close: focus returns to the element that triggered open

---

## Algorithmic Pseudocode

### SSE Subscription with Fallback

```pascal
PROCEDURE useSSE(jobId: string)
  INPUT: jobId
  OUTPUT: JobProgress (reactive)

  SEQUENCE
    source ← null
    fallbackTimer ← null
    
    PROCEDURE connect()
      source ← new EventSource("/api/events/" + jobId)
      
      source.onmessage ← PROCEDURE(event)
        progress ← JSON.parse(event.data)
        updateState(progress)
        
        IF progress.status IN ["completed", "error", "cancelled"] THEN
          source.close()
          clearTimer(fallbackTimer)
        END IF
      END PROCEDURE
      
      source.onerror ← PROCEDURE()
        // SSE connection dropped — retry is automatic via browser,
        // but set a timeout for hard fallback to HTTP poll
        fallbackTimer ← setTimeout(fallbackPoll, 3000)
      END PROCEDURE
    END PROCEDURE
    
    PROCEDURE fallbackPoll()
      IF source.readyState = CLOSED THEN
        result ← await GET "/api/status/" + jobId
        updateState(result)
      END IF
    END PROCEDURE
    
    connect()
    
    // Cleanup on unmount
    RETURN PROCEDURE cleanup()
      source.close()
      clearTimer(fallbackTimer)
    END PROCEDURE
  END SEQUENCE
END PROCEDURE
```

**Preconditions:** jobId is a valid non-empty string  
**Postconditions:** EventSource is closed when component unmounts  
**Loop Invariants:** Exactly one EventSource per jobId is open at any time

---

### Drive Folder Breadcrumb Navigation

```pascal
PROCEDURE navigateTo(folderId, folderName)
  INPUT: folderId: string, folderName: string
  OUTPUT: updated driveStore state

  SEQUENCE
    SET loading ← true
    
    // Append to breadcrumb trail
    breadcrumbs.push({ id: folderId, name: folderName })
    currentFolderId ← folderId
    
    TRY
      response ← await GET "/api/drive/list?folder_id=" + folderId
      files ← response.files
      SET loading ← false
    CATCH error
      SET loading ← false
      toast.error("Failed to load folder: " + error.message)
      // Roll back breadcrumb on failure
      breadcrumbs.pop()
    END TRY
  END SEQUENCE
END PROCEDURE

PROCEDURE navigateBack()
  IF breadcrumbs.length <= 1 THEN
    RETURN  // Already at root
  END IF
  
  breadcrumbs.pop()
  parent ← breadcrumbs[breadcrumbs.length - 1]
  navigateTo(parent.id, parent.name)  // Will push again — handled by dedup logic
END PROCEDURE
```

---

### Paginated Course Scan (Infinite Scroll)

```pascal
PROCEDURE scanCourse(folderId)
  INPUT: folderId: string

  SEQUENCE
    RESET chapters ← []
    RESET nextOffset ← 0
    RESET hasMore ← true
    
    WHILE hasMore DO
      // Loop invariant: nextOffset = sum of all previously loaded chapters
      result ← await GET "/api/drive/scan-course?folder_id=" + folderId
                          + "&offset=" + nextOffset + "&limit=3"
      
      chapters ← chapters + result.chapters
      nextOffset ← result.next_offset
      hasMore ← result.has_more
      
      // Yield to UI between pages
      yield()
    END WHILE
  END SEQUENCE
END PROCEDURE
```

**Preconditions:** `folderId` is a valid Drive folder the user has read access to  
**Postconditions:** `chapters` contains all chapters discovered in the folder  
**Loop Invariants:** `nextOffset` increases monotonically; no chapter is loaded twice

---

### Form Validation (Upload)

```pascal
PROCEDURE validateUploadForm(video, srt, audioOnly, ttsEngine)
  INPUT: video: File | null, srt: File | null, audioOnly: boolean, ttsEngine: string
  OUTPUT: errors: string[]

  SEQUENCE
    errors ← []
    
    IF srt = null THEN
      errors.push("SRT file is required")
    ELSE IF NOT srt.name.endsWith(".srt") THEN
      errors.push("File must be a .srt subtitle file")
    END IF
    
    IF NOT audioOnly THEN
      IF video = null THEN
        errors.push("Video file is required when not audio-only mode")
      ELSE IF NOT isVideoMimeType(video.type) THEN
        errors.push("File must be a video (mp4, mkv, mov, avi)")
      END IF
    END IF
    
    IF ttsEngine NOT IN ["edge", "openai", "azure"] THEN
      errors.push("Invalid TTS engine selected")
    END IF
    
    RETURN errors
  END SEQUENCE
END PROCEDURE
```

**Preconditions:** All inputs are user-provided values (may be null)  
**Postconditions:** Returns empty array iff all constraints are satisfied; does not mutate inputs

---

## Error Handling

### Error Scenario 1: SSE Connection Failure

**Condition**: `EventSource` fires `onerror` continuously (e.g. network offline, server restart)  
**Response**: After 3s, fall back to single HTTP `GET /api/status/:jobId` to get last known state  
**Recovery**: Show last known progress + "Reconnecting..." indicator; auto-retry SSE every 5s

### Error Scenario 2: Upload Fails Mid-Transfer

**Condition**: `POST /api/upload` returns non-2xx or throws network error  
**Response**: `toast.error("Upload failed: <message>")`, reset form to idle state, preserve file selection  
**Recovery**: User can retry without re-selecting files

### Error Scenario 3: Drive Auth Token Expired

**Condition**: `/api/drive/list` returns 403  
**Response**: `toast.error("Google Drive session expired. Please reconnect.")`, clear `authenticated` from driveStore  
**Recovery**: Show "Reconnect" button that re-triggers OAuth flow

### Error Scenario 4: Learning Content Generation Fails

**Condition**: `/api/learn/:jobId` returns 500  
**Response**: Show error state in Learning tab with "Try again" button  
**Recovery**: Retry button re-calls `learnStore.loadContent(jobId)`

### Error Scenario 5: Job Cancelled by Server Restart

**Condition**: SSE or status poll returns `status: "error"` with message containing "khởi động lại"  
**Response**: Show dedicated "Server restarted" error message (not generic error)  
**Recovery**: User can re-submit from History via Change Voice flow

---

## UI State Machine: Job Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Submitting: User clicks Process
    Submitting --> Processing: job_id received, SSE connected
    Submitting --> Idle: API error (toast shown)
    Processing --> Completed: percent=100 status=completed
    Processing --> Error: status=error
    Processing --> Cancelled: status=cancelled
    Processing --> Processing: SSE percent update
    Completed --> [*]: User downloads or opens Learn
    Error --> Idle: User dismisses
    Cancelled --> Idle: User dismisses
    Completed --> Processing: Change Voice triggered
```

---

## Testing Strategy

### Unit Testing Approach

Test files live alongside source files (`*.test.tsx`). Use **Vitest** (already implicit in Vite ecosystem) + **@testing-library/react**.

Key unit test targets:
- `validateUploadForm()` — all combinations of null/invalid/valid inputs
- `useSSE()` hook — mock EventSource, verify state transitions
- `apiFetch()` — mock fetch, verify error propagation
- Store actions — verify state mutations in isolation
- `Modal` — focus trap behaviour, Escape key, backdrop click

### Property-Based Testing Approach

**Library**: `fast-check`

Properties to verify:
- `validateUploadForm` never throws for any combination of inputs (only returns string[])
- `navigateTo` / `navigateBack` — breadcrumb depth never goes below 1 (root)
- SSE event ordering: events processed in arrival order; final status is always terminal
- KV store: `setKV(key, value)` followed by `getKV()` always contains `{ [key]: value }`

### Integration Testing Approach

- Mock Service Worker (MSW) to stub all `/api/*` endpoints
- Test full upload flow: select files → submit → SSE stream → completed → download
- Test Drive flow: mock auth → list → process → SSE stream
- Test learning flow: open tab → load content → switch difficulty → quiz submit

---

## Performance Considerations

- SSE connections are closed immediately on terminal status (`completed`, `error`, `cancelled`) to avoid leak
- Drive file lists are not cached beyond the current session; navigating back re-fetches
- Learning content is cached in `learnStore` by jobId — no redundant API calls on tab switch
- Course scan uses backend pagination (`limit=3`) to avoid blocking the UI on large courses; renders chapters incrementally
- Debounce history search input: 300ms
- Virtualize `JobHistoryTable` if row count exceeds 100 (use `react-window` if needed)
- All images/icons are SVG or FontAwesome — no raster image loading

---

## Security Considerations

- API keys entered in TokenManager are sent via HTTPS to the backend and stored server-side; they are never stored in `localStorage` or exposed in client state beyond the masked display value
- Google OAuth flow uses a server-side redirect; the frontend only receives the `auth_url` and opens it in a new window — no token handling in the browser
- File inputs validate MIME type and file extension client-side before upload (defence-in-depth; server validates too)
- SSE `EventSource` is created with relative URLs proxied through Vite dev server (`/api/events/...`) — no direct cross-origin connections

---

## File Structure

```
frontend/src/
├── api/
│   ├── client.ts           # Base fetch + ApiError
│   ├── upload.ts
│   ├── processing.ts
│   ├── drive.ts
│   ├── learn.ts
│   └── tokenManager.ts
├── components/
│   ├── layout/
│   │   ├── Layout.tsx
│   │   ├── Sidebar.tsx
│   │   └── Header.tsx
│   ├── ui/
│   │   ├── Modal.tsx
│   │   ├── Tooltip.tsx
│   │   ├── Dropdown.tsx
│   │   ├── Badge.tsx
│   │   ├── Spinner.tsx
│   │   └── EmptyState.tsx
│   ├── FileDropZone.tsx
│   ├── ProgressCard.tsx
│   ├── DriveFilePicker.tsx
│   ├── CourseScanPanel.tsx
│   ├── TTSVoiceSelector.tsx
│   ├── JobHistoryTable.tsx
│   └── LearningHub.tsx
├── pages/
│   ├── HomePage.tsx        # Upload (local + Drive link input)
│   ├── DrivePage.tsx       # Drive browser + course scan
│   ├── HistoryPage.tsx     # Job history
│   ├── LearnPage.tsx       # Learning hub wrapper
│   └── SettingsPage.tsx    # Token manager + KV settings
├── stores/
│   ├── jobStore.ts
│   ├── driveStore.ts
│   ├── learnStore.ts
│   └── settingsStore.ts
├── hooks/
│   ├── useSSE.ts
│   ├── useDebounce.ts
│   ├── useKeyboardShortcut.ts
│   └── useFocusTrap.ts
├── types/
│   └── index.ts            # All shared TypeScript interfaces
├── utils/
│   ├── formatters.ts       # Duration, date, file size formatters
│   └── validators.ts       # validateUploadForm, isVideoMimeType
├── App.tsx                 # Router setup
└── main.tsx                # Entry point
```

---

## Dependencies

All already installed via `package.json`:

| Package | Purpose |
|---|---|
| `react` + `react-dom` v19 | UI framework |
| `typescript` ~6 | Type safety |
| `vite` v8 + `@vitejs/plugin-react` | Build + HMR |
| `tailwindcss` v4 + `@tailwindcss/vite` | Styling |
| `zustand` v5 | State management |
| `react-hot-toast` v2 | Toast notifications |
| `@fortawesome/react-fontawesome` + icon sets | Icons |

Additional dependencies to install:
| Package | Purpose |
|---|---|
| `react-router-dom` v7 | Client-side routing |
| `msw` v2 (devDependency) | API mocking for tests |
| `vitest` (devDependency) | Unit testing |
| `@testing-library/react` (devDependency) | Component testing |
| `fast-check` (devDependency) | Property-based testing |

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: validateUploadForm never throws

*For any* combination of arbitrary inputs (`video`, `srt`, `audioOnly`, `ttsEngine`), `validateUploadForm` SHALL return a `string[]` and never throw an exception.

**Validates: Requirements 2.20, 2.13, 2.14, 2.15, 2.16**

### Property 2: validateUploadForm returns empty array for valid inputs

*For any* valid combination of inputs (non-null `.srt` File, non-null video File with valid MIME type when `audioOnly` is false, valid `ttsEngine`), `validateUploadForm` SHALL return an empty array.

**Validates: Requirements 2.20**

### Property 3: ApiError thrown on non-2xx response

*For any* HTTP response with a status code outside the 2xx range, `apiFetch` SHALL throw an `ApiError` instance containing the status code and parsed body — never a plain `Error`.

**Validates: Requirements 10.2, 10.3, 10.4**

### Property 4: SSE events processed in arrival order

*For any* sequence of SSE events delivered to `useSSE`, the `JobStore` state after processing SHALL reflect the most recently received event, with no event being applied out of order.

**Validates: Requirements 3.3**

### Property 5: Exactly one EventSource per jobId

*For any* `jobId`, calling `subscribeSSE` or `useSSE` multiple times SHALL result in at most one active `EventSource` connection for that `jobId`.

**Validates: Requirements 3.7**

### Property 6: EventSource closed on terminal status

*For any* terminal `JobStatus` value (`completed`, `error`, or `cancelled`), receiving that status via an SSE event SHALL cause `useSSE` to close the `EventSource` immediately and stop state updates.

**Validates: Requirements 3.4, 15.1**

### Property 7: BreadcrumbTrail depth never falls below 1

*For any* sequence of `navigateTo` and `navigateBack` calls, the `BreadcrumbTrail` length SHALL never be less than 1 (the root entry is always preserved).

**Validates: Requirements 4.6, 4.7**

### Property 8: navigateTo rolls back breadcrumb on API failure

*For any* `navigateTo` call where `API_Layer.listDriveFiles` throws, the `BreadcrumbTrail` SHALL be identical to its state before the call was made.

**Validates: Requirements 4.4**

### Property 9: Drive file column classification

*For any* `DriveFileItem`, if its `mimeType` matches a video MIME type it SHALL appear in the Videos column; if it matches a SRT/text association it SHALL appear in the SRTs column; a single file SHALL never appear in both columns.

**Validates: Requirements 4.8, 4.9, 4.10**

### Property 10: Course scan nextOffset increases monotonically and no chapter loaded twice

*For any* series of `scanCourse` and `loadMoreChapters` calls for the same `folderId`, the `nextOffset` SHALL strictly increase with each page, and no `chapter_id` SHALL appear more than once in the accumulated `chapters` array.

**Validates: Requirements 5.5, 5.2**

### Property 11: JobHistoryTable filter returns only matching status rows

*For any* list of `JobHistoryRow` items and any selected status filter, all rows displayed by `JobHistoryTable` SHALL have a `JobStatus` exactly equal to the selected filter value.

**Validates: Requirements 6.3**

### Property 12: JobHistoryTable search returns only matching name rows

*For any* list of `JobHistoryRow` items and any search query string, all rows displayed by `JobHistoryTable` SHALL have a `name` field containing the query string.

**Validates: Requirements 6.5**

### Property 13: JobHistoryTable default sort is newest first

*For any* list of `JobHistoryRow` items, when rendered with no explicit sort applied, the displayed order SHALL be descending by `date`.

**Validates: Requirements 6.2**

### Property 14: KV store round-trip

*For any* non-empty key string and any value string, calling `API_Layer.setKV(key, value)` followed by `API_Layer.getKV()` SHALL return a map containing the entry `{ [key]: value }`.

**Validates: Requirements 8.9**

### Property 15: API keys never stored in localStorage

*For any* sequence of `SettingsStore.updateKeys` calls with arbitrary key values, `localStorage` SHALL not contain any raw API key value.

**Validates: Requirements 8.4**

### Property 16: Modal focus trap wraps forward and backward

*For any* Modal containing N ≥ 1 focusable elements, pressing Tab from the last element SHALL move focus to the first element, and pressing Shift+Tab from the first element SHALL move focus to the last element.

**Validates: Requirements 9.2, 9.3**

### Property 17: ProgressCard button visibility matches JobStatus

*For any* `JobStatus` value, the Cancel button SHALL be visible if and only if the status is `pending` or `processing`; the Download and Learn buttons SHALL be visible if and only if the status is `completed`.

**Validates: Requirements 3.9, 3.10**

### Property 18: Formatter.formatDuration is total for all non-negative integers

*For any* non-negative integer `duration_ms`, `Formatter.formatDuration` SHALL return a string matching the pattern `mm:ss` without throwing.

**Validates: Requirements 12.1, 12.3, 12.4**

### Property 19: Sidebar active route highlight is exclusive

*For any* current route path, the Layout sidebar SHALL highlight exactly one navigation item — the one whose path matches the current route.

**Validates: Requirements 1.7**
