# Implementation Plan: React + TypeScript Migration (VidLearn AI Frontend)

## Overview

Build the complete VidLearn AI frontend from scratch using React 19, TypeScript (strict), Tailwind CSS v4, Zustand v5, and react-hot-toast. Tasks are sequenced so each step integrates into the growing application — no orphaned code. The design document, requirements document, and all type definitions are available as context during implementation.

---

## Tasks

- [x] 1. Project bootstrap and shared foundations
  - Install additional dependencies: `react-router-dom@7`, `fast-check` (dev), `vitest` (dev), `@testing-library/react` (dev), `msw@2` (dev), `@vitejs/plugin-react` (already present), `@fortawesome/fontawesome-svg-core`, `@fortawesome/free-solid-svg-icons`, `@fortawesome/free-brands-svg-icons`, `@fortawesome/react-fontawesome`
  - Create `frontend/src/types/index.ts` with every shared TypeScript interface and type defined in the design document (`JobStatus`, `TTSEngine`, `FileSourceType`, `JobProgress`, `JobHistoryRow`, `ProcessResponse`, `ChangeVoiceRequest`, `DriveFileInfo`, `DriveListResponse`, `DriveStatusResponse`, `DriveProcessRequest`, `LessonInfo`, `ChapterInfo`, `ScanCourseResponse`, `LearningContent`, `QuizQuestion`, `PracticeTask`, `EvaluateRequest`, `EvaluateResponse`, `LabStep`, `LabData`, `LabEvaluateRequest`, `LabHintRequest`, `KeysStatus`, `TokenStatsResponse`, `KeysUpdateRequest`, `KVStore`)
  - Create `frontend/src/utils/formatters.ts` with `formatDuration(ms: number): string` (mm:ss) and `formatFileSize(bytes: number): string`
  - Create `frontend/src/utils/validators.ts` with `validateUploadForm` and `isVideoMimeType`
  - Configure `vitest.config.ts` (or extend `vite.config.ts`) with jsdom environment and testing-library setup
  - _Requirements: 12.1–12.4, 2.12–2.16, 13.4, 13.5_

  - [ ]* 1.1 Write property tests for formatters and validators
    - **Property 18: Formatter.formatDuration is total for all non-negative integers**
    - **Validates: Requirements 12.1, 12.3, 12.4**
    - **Property 1: validateUploadForm never throws**
    - **Validates: Requirements 2.20, 2.13, 2.14, 2.15, 2.16**
    - **Property 2: validateUploadForm returns empty array for valid inputs**
    - **Validates: Requirements 2.20**

- [x] 2. API layer
  - [x] 2.1 Create `frontend/src/api/client.ts`
    - Implement `ApiError` class (extends `Error`) with `status: number` and `body: unknown` fields
    - Implement `apiFetch<T>(path, options?)` that throws `ApiError` on non-2xx; normalises network errors to `ApiError`
    - _Requirements: 10.1–10.4_

  - [ ]* 2.2 Write property test for apiFetch error behaviour
    - **Property 3: ApiError thrown on non-2xx response**
    - **Validates: Requirements 10.2, 10.3, 10.4**

  - [x] 2.3 Create `frontend/src/api/upload.ts`
    - Implement `uploadFiles(params)` building a `FormData` and calling `POST /api/upload`; returns `ProcessResponse`
    - _Requirements: 2.17, 10.7_

  - [x] 2.4 Create `frontend/src/api/processing.ts`
    - Implement `createSSEConnection`, `getJobStatus`, `cancelJob`, `downloadJob` (returns `Blob`), `getHistory`, `deleteJob`, `changeVoice`, `getKV`, `setKV`, `deleteKV`
    - _Requirements: 3.1, 6.1, 6.7, 6.9, 6.12, 8.8–8.10, 10.5, 10.6_

  - [x] 2.5 Create `frontend/src/api/drive.ts`
    - Implement `getDriveStatus`, `getDriveAuthUrl`, `driveLogout`, `listDriveFiles`, `processDriveFiles`, `scanCourse`
    - _Requirements: 4.1, 4.2, 4.13_

  - [x] 2.6 Create `frontend/src/api/learn.ts`
    - Implement `getLearningContent`, `getQuiz`, `getPractice`, `evaluatePractice`, `generateLab`, `evaluateLab`, `getLabHint`
    - _Requirements: 7.1, 7.4, 7.8, 7.10, 7.11, 7.13_

  - [x] 2.7 Create `frontend/src/api/tokenManager.ts`
    - Implement `getTokenStats`, `updateApiKeys`, `resetTokenStats`
    - _Requirements: 8.1, 8.3, 8.5_

  - [ ]* 2.8 Write unit tests for API layer functions
    - Mock `fetch` using `vi.stubGlobal`; verify correct URLs, methods, headers, and error propagation for each function
    - _Requirements: 10.1–10.7_

- [x] 3. Custom hooks
  - [x] 3.1 Create `frontend/src/hooks/useDebounce.ts`
    - Generic `useDebounce<T>(value, delay)` hook returning debounced value
    - _Requirements: 6.4, 15.3_

  - [x] 3.2 Create `frontend/src/hooks/useFocusTrap.ts`
    - Accept a `ref` to the container element; on mount query all focusable elements; intercept Tab / Shift+Tab to cycle within; return focus to trigger element on cleanup
    - _Requirements: 9.1–9.3, 9.7_

  - [ ]* 3.3 Write property test for focus trap wrap behaviour
    - **Property 16: Modal focus trap wraps forward and backward**
    - **Validates: Requirements 9.2, 9.3**

  - [x] 3.4 Create `frontend/src/hooks/useKeyboardShortcut.ts`
    - Accept key + handler; attach/remove `keydown` listener on mount/unmount
    - _Requirements: 9.4_

  - [x] 3.5 Create `frontend/src/hooks/useSSE.ts`
    - Open `EventSource` for `jobId`; parse each message as `JobProgress`; call `jobStore.updateProgress`; close on terminal status; schedule 3s fallback HTTP poll on `onerror`; cleanup on unmount
    - Enforce at-most-one connection per jobId using a module-level map
    - _Requirements: 3.1–3.7, 15.1_

  - [ ]* 3.6 Write property tests for useSSE
    - **Property 4: SSE events processed in arrival order**
    - **Validates: Requirements 3.3**
    - **Property 5: Exactly one EventSource per jobId**
    - **Validates: Requirements 3.7**
    - **Property 6: EventSource closed on terminal status**
    - **Validates: Requirements 3.4, 15.1**

- [x] 4. Checkpoint — Ensure all tests pass, ask the user if questions arise.

- [x] 5. Zustand stores
  - [x] 5.1 Create `frontend/src/stores/jobStore.ts`
    - State: `activeJobs`, `history`, `historyLoaded`
    - Actions: `startJob`, `updateProgress`, `cancelJob`, `downloadJob`, `deleteJob`, `changeVoice`, `loadHistory`, `subscribeSSE`
    - `subscribeSSE` must enforce single-EventSource-per-jobId invariant; return cleanup function; idempotent cleanup
    - `downloadJob` triggers browser file download from Blob
    - _Requirements: 3.1–3.7, 6.1, 6.7–6.12, 10.5, 10.6, 15.1_

  - [x] 5.2 Create `frontend/src/stores/driveStore.ts`
    - State: `status`, `currentFolderId`, `breadcrumbs`, `files`, `loading`, `error`, `chapters`, `totalChapters`, `hasMore`, `nextOffset`, `scanLoading`
    - Actions: `checkStatus`, `getAuthUrl`, `logout`, `navigateTo` (append breadcrumb, rollback on failure), `navigateBack` (no-op when length ≤ 1), `processDriveFiles`, `scanCourse` (reset then paginate), `loadMoreChapters`
    - _Requirements: 4.1–4.7, 4.13, 4.14, 5.1–5.5_

  - [ ]* 5.3 Write property tests for driveStore breadcrumb invariants
    - **Property 7: BreadcrumbTrail depth never falls below 1**
    - **Validates: Requirements 4.6, 4.7**
    - **Property 8: navigateTo rolls back breadcrumb on API failure**
    - **Validates: Requirements 4.4**

  - [ ]* 5.4 Write property tests for course scan monotonicity
    - **Property 10: Course scan nextOffset increases monotonically and no chapter loaded twice**
    - **Validates: Requirements 5.5, 5.2**

  - [x] 5.5 Create `frontend/src/stores/learnStore.ts`
    - State: `content`, `quiz`, `practice`, `lab`, `loading` (keyed caches)
    - Actions: `loadContent`, `loadQuiz`, `loadPractice`, `evaluatePractice`, `generateLab`, `evaluateLab`, `getHint`
    - Cache by `jobId` / `${jobId}_${difficulty}` so tab switches don't re-fetch
    - _Requirements: 7.1, 7.4, 7.7, 7.8, 7.11, 7.14, 7.15, 15.2_

  - [x] 5.6 Create `frontend/src/stores/settingsStore.ts`
    - State: `tokenStats`, `kv`, `loading`
    - Actions: `loadTokenStats`, `updateKeys`, `resetStats`, `loadKV`, `setKV`, `deleteKV`
    - `updateKeys` must never write raw key values to `localStorage`
    - _Requirements: 8.1–8.10_

  - [ ]* 5.7 Write property test for KV round-trip
    - **Property 14: KV store round-trip**
    - **Validates: Requirements 8.9**

  - [ ]* 5.8 Write property test for localStorage key safety
    - **Property 15: API keys never stored in localStorage**
    - **Validates: Requirements 8.4**

- [x] 6. Checkpoint — Ensure all tests pass, ask the user if questions arise.

- [x] 7. Shared UI primitives
  - [x] 7.1 Create `frontend/src/components/ui/Modal.tsx`
    - Props: `open`, `onClose`, `title`, `children`, `size?`, `closeOnBackdrop?`
    - Use `useFocusTrap` hook; set `role="dialog"`, `aria-modal="true"`, `aria-labelledby`; lock body scroll on open; return focus to trigger on close; handle Escape via `useKeyboardShortcut`
    - _Requirements: 9.1–9.8_

  - [ ]* 7.2 Write unit tests for Modal accessibility behaviour
    - Test: focus moves to first focusable element on open; Escape calls `onClose`; backdrop click calls `onClose` when `closeOnBackdrop=true`; body scroll locked while open
    - _Requirements: 9.1, 9.4, 9.5, 9.6_

  - [x] 7.3 Create `frontend/src/components/ui/Tooltip.tsx`, `Dropdown.tsx`, `Badge.tsx`, `Spinner.tsx`, `EmptyState.tsx`
    - Minimal, accessible implementations using Tailwind CSS v4 utilities
    - `Tooltip`: `title` prop + positioning; `Dropdown`: controlled open/close; `Badge`: count variant; `Spinner`: animated; `EmptyState`: illustration slot + message
    - _Requirements: 1.9, 5.7, 6.6_

- [x] 8. FileDropZone component
  - Create `frontend/src/components/FileDropZone.tsx` with all props per design interface
  - Handle `dragenter`, `dragleave`, `dragover`, `drop` events; change border + overlay on drag-over; validate type on drop; call `toast.error` and reject on invalid type; show file name + size + clear button when selected; disabled state: no-drop cursor + reduced opacity + ignore events
  - _Requirements: 2.1–2.8_

  - [ ]* 8.1 Write unit tests for FileDropZone
    - Test: invalid file type shows error toast; valid file calls `onFile`; clear button resets state; disabled ignores drop
    - _Requirements: 2.5–2.8_

- [x] 9. TTSVoiceSelector component
  - Create `frontend/src/components/TTSVoiceSelector.tsx`
  - Engine dropdown (`edge` / `openai` / `azure`); changing engine resets and re-populates voice dropdown with engine-specific voices; disabled state: reduced opacity + disabled cursor; voice list defined as a constant in the component or a utility file
  - _Requirements: 11.1–11.5_

- [x] 10. Layout shell and routing
  - [x] 10.1 Create `frontend/src/components/layout/Sidebar.tsx`
    - NavItems driven by route config array; active route highlighted (exactly one item); badge on History item showing count of `pending | processing` jobs from `jobStore`
    - Responsive: at ≤640px collapse to bottom tab bar using Tailwind responsive prefixes
    - _Requirements: 1.1, 1.7–1.9, 14.1_

  - [ ]* 10.2 Write property test for sidebar active route exclusivity
    - **Property 19: Sidebar active route highlight is exclusive**
    - **Validates: Requirements 1.7**

  - [x] 10.3 Create `frontend/src/components/layout/Header.tsx` and `frontend/src/components/layout/Layout.tsx`
    - `Layout` wraps children, renders `Sidebar`, `Header`, and `<Toaster>` (react-hot-toast)
    - _Requirements: 1.1, 1.10_

  - [x] 10.4 Create `frontend/src/App.tsx` and update `frontend/src/main.tsx`
    - Set up `BrowserRouter` with routes: `/` → `HomePage`, `/drive` → `DrivePage`, `/history` → `HistoryPage`, `/learn/:jobId` → `LearnPage`, `/settings` → `SettingsPage`; wrap in `Layout`
    - _Requirements: 1.2–1.6_

- [x] 11. ProgressCard component
  - Create `frontend/src/components/ProgressCard.tsx`
  - Animated progress bar (CSS `transition` on width via Tailwind); Cancel button visible iff status is `pending | processing`; Download + Learn buttons visible iff `completed`; error state shows message + retry; cancelled state shows "Cancelled" badge
  - _Requirements: 3.8–3.12_

  - [ ]* 11.1 Write property test for ProgressCard button visibility
    - **Property 17: ProgressCard button visibility matches JobStatus**
    - **Validates: Requirements 3.9, 3.10**

- [x] 12. Home / Upload page
  - Create `frontend/src/pages/HomePage.tsx`
  - Render two `FileDropZone`s (video + SRT); `TTSVoiceSelector`; audio-only toggle (hides video dropzone when enabled); Process button calls `validateUploadForm` then `jobStore`/`uploadFiles`; on success navigate to progress view and call `subscribeSSE`; on `ApiError` call `toast.error` and preserve file selections; progress view shows `ProgressCard` for active job
  - _Requirements: 2.1–2.19_

- [x] 13. DriveFilePicker component
  - Create `frontend/src/components/DriveFilePicker.tsx`
  - Breadcrumb trail display; separate Videos and SRT columns; folder double-click navigates into folder; empty state message; selected row highlight; "Connect Google Drive" button calls `getDriveAuthUrl` and opens in new window when not authenticated
  - _Requirements: 4.1–4.12_

  - [ ]* 13.1 Write property test for drive file column classification
    - **Property 9: Drive file column classification**
    - **Validates: Requirements 4.8, 4.9, 4.10**

- [x] 14. CourseScanPanel component
  - Create `frontend/src/components/CourseScanPanel.tsx`
  - On mount call `driveStore.scanCourse`; render chapters as collapsible accordions; "Load more" trigger calls `loadMoreChapters`; missing SRT shown with warning icon + `Tooltip`; duration formatted with `formatDuration`; keyboard: Enter selects lesson, arrow keys move focus between lesson rows
  - _Requirements: 5.1–5.10_

- [x] 15. Drive page
  - Create `frontend/src/pages/DrivePage.tsx`
  - Drive connection status banner; "Connect" / "Disconnect" buttons wired to `driveStore`; tab or toggle between `DriveFilePicker` (individual file) and `CourseScanPanel` (course scan); Process button calls `driveStore.processDriveFiles` then navigates and subscribes SSE; handle 403 → `toast.error` + clear `authenticated`
  - _Requirements: 4.1–4.14_

- [ ] 16. Checkpoint — Ensure all tests pass, ask the user if questions arise.

- [x] 17. JobHistoryTable component
  - Create `frontend/src/components/JobHistoryTable.tsx`
  - Default sort: newest first; status filter dropdown; search input with 300ms debounce (`useDebounce`); per-row actions: Download, Open Learn, Change Voice (opens Modal with `TTSVoiceSelector`), Delete (opens confirm Modal); confirm delete calls `deleteJob` + `toast.success`; confirm voice change calls `changeVoice` + subscribes SSE; empty state with `EmptyState`; at ≤640px render card layout; virtualise list when rows > 100
  - _Requirements: 6.1–6.13, 14.2, 15.3, 15.4_

  - [ ]* 17.1 Write property tests for JobHistoryTable filtering and sorting
    - **Property 11: JobHistoryTable filter returns only matching status rows**
    - **Validates: Requirements 6.3**
    - **Property 12: JobHistoryTable search returns only matching name rows**
    - **Validates: Requirements 6.5**
    - **Property 13: JobHistoryTable default sort is newest first**
    - **Validates: Requirements 6.2**

- [x] 18. History page
  - Create `frontend/src/pages/HistoryPage.tsx`
  - Call `jobStore.loadHistory` on mount; render `JobHistoryTable` with loaded rows; pass action handlers through
  - _Requirements: 6.1_

- [ ] 19. LearningHub component
  - [x] 19.1 Create `frontend/src/components/LearningHub.tsx` skeleton with four tabs: Summary, Quiz, Practice, Lab
    - Tabs implemented as accessible `role="tablist"` / `role="tab"` / `role="tabpanel"` markup
    - _Requirements: 7.2_

  - [x] 19.2 Implement Summary tab
    - Render summary text, review points list, highlights list, IT terms table, interview Q&A accordion; load from `learnStore.content[jobId]`
    - _Requirements: 7.3_

  - [x] 19.3 Implement Quiz tab
    - Difficulty selector (basic / medium / advanced); on select calls `learnStore.loadQuiz`; render multiple-choice questions; on submit calculate and display score (correct/total); retry clears answers; switching difficulty loads new set
    - _Requirements: 7.4–7.7_

  - [x] 19.4 Implement Practice tab
    - Difficulty selector; on select calls `learnStore.loadPractice`; terminal-style interface with free-text input per task; on submit calls `evaluatePractice`; display AI mentor feedback (correct/incorrect + feedback text)
    - _Requirements: 7.8–7.10_

  - [x] 19.5 Implement Lab tab
    - On open calls `learnStore.generateLab([jobId])`; render step-by-step instructions; progressive hint system — button calls `getLabHint` for current step, reveals hint text; evaluate step answers via `learnStore.evaluateLab`
    - _Requirements: 7.11–7.13_

  - [ ]* 19.6 Write unit tests for LearningHub caching behaviour
    - Verify that switching tabs and switching back does not trigger redundant API calls when content is already cached in `learnStore`
    - _Requirements: 7.15, 15.2_

- [x] 20. Learn page
  - Create `frontend/src/pages/LearnPage.tsx`
  - Extract `jobId` from route params; call `learnStore.loadContent(jobId)` on mount; render `LearningHub`; show error state with "Try again" button if `loadContent` fails
  - _Requirements: 7.1, 7.14_

- [x] 21. TokenManagerPanel component
  - Create `frontend/src/components/TokenManagerPanel.tsx`
  - Render three password-type inputs for `OPENAI_API_KEY`, `GROQ_API_KEY`, `GEMINI_API_KEY` each pre-filled with masked value; Save calls `settingsStore.updateKeys`; error calls `toast.error`; Reset Stats button opens confirm Modal → calls `resetTokenStats`; usage stats rendered as table; never write raw key to localStorage
  - _Requirements: 8.1–8.7_

- [x] 22. Settings page
  - Create `frontend/src/pages/SettingsPage.tsx`
  - On mount call `settingsStore.loadTokenStats` and `settingsStore.loadKV`; render `TokenManagerPanel`; render KV settings section with list of key-value pairs, inline edit, add new entry, delete with confirm
  - _Requirements: 8.1–8.10_

- [ ] 23. Checkpoint — Ensure all tests pass, ask the user if questions arise.

- [ ] 24. Integration wiring and end-to-end validation
  - [ ] 24.1 Verify all pages are wired through the Router and render without runtime errors
    - Navigate to each route in tests; assert page-level components mount and make expected store calls
    - _Requirements: 1.2–1.6_

  - [ ] 24.2 Wire MSW handlers for all `/api/*` endpoints and write integration tests for the upload flow
    - Mock `POST /api/upload` → job_id; mock SSE stream events; assert ProgressCard transitions through `pending → processing → completed`; assert Download + Learn buttons appear
    - _Requirements: 2.17–2.19, 3.1–3.12_

  - [ ]* 24.3 Write integration tests for Drive flow
    - Mock `/api/drive/auth_url`, `/api/drive/list`, `/api/drive/process`; assert breadcrumb updates; assert SSE subscription starts after process
    - _Requirements: 4.1–4.14_

  - [ ]* 24.4 Write integration tests for Learn flow
    - Mock `/api/learn/:jobId` and quiz/practice endpoints; assert tab content loads; assert no duplicate API calls on tab switch
    - _Requirements: 7.1–7.15_

- [x] 25. TypeScript and ESLint final pass
  - Run `tsc --noEmit` and fix any remaining type errors
  - Run ESLint and resolve all warnings and errors
  - Confirm zero raw CSS is added beyond `index.css` (Tailwind utilities only)
  - _Requirements: 13.1–13.3_

- [ ] 26. Final checkpoint — Ensure all tests pass, ask the user if questions arise.

---

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP.
- Each task references specific requirements for traceability.
- Checkpoints at tasks 4, 6, 16, 23, and 26 ensure incremental validation throughout the build.
- Property tests use `fast-check` and validate universal correctness properties defined in the design document.
- Unit tests use Vitest + @testing-library/react.
- Integration tests use Vitest + MSW v2 to stub all `/api/*` endpoints.
- All styling uses Tailwind CSS v4 utility classes only — no raw CSS beyond the existing custom properties in `index.css`.
