# Requirements Document

## Introduction

VidLearn AI is a video dubbing and AI-powered learning platform. This document defines the requirements for building the complete React + TypeScript frontend from scratch, achieving 100% feature parity with the existing system design. The frontend covers five pages (Home/Upload, Drive, History, Learn, Settings), a full backend API surface, real-time SSE job progress, Google Drive OAuth integration, AI learning modules, token management, and a key-value settings store. All styling uses Tailwind CSS v4 exclusively. State management uses Zustand. Toast notifications use react-hot-toast.

---

## Glossary

- **System**: The React + TypeScript frontend application
- **API_Layer**: The typed fetch wrapper layer in `src/api/` that communicates with the FastAPI backend
- **JobStore**: The Zustand store managing active jobs, SSE connections, and job history (`jobStore`)
- **DriveStore**: The Zustand store managing Google Drive authentication state and file navigation (`driveStore`)
- **LearnStore**: The Zustand store managing AI learning content, quizzes, practice tasks, and lab data (`learnStore`)
- **SettingsStore**: The Zustand store managing token stats, API keys, and the KV store (`settingsStore`)
- **SSE**: Server-Sent Events connection to `/api/events/:jobId` for real-time job progress
- **JobStatus**: One of `pending | processing | completed | error | cancelled`
- **TTSEngine**: One of `edge | openai | azure`
- **FileSourceType**: One of `link | explorer`
- **Modal**: The generic accessible modal dialog component with focus trap
- **FileDropZone**: The drag-and-drop file input component
- **ProgressCard**: The real-time job progress display component
- **DriveFilePicker**: The Google Drive folder navigation and file selection component
- **CourseScanPanel**: The Drive folder course-structure scanner component
- **TTSVoiceSelector**: The TTS engine and voice selection dropdown component
- **JobHistoryTable**: The tabular job history component with sort, filter, search, and row actions
- **LearningHub**: The tabbed learning interface component (Summary / Quiz / Practice / Lab)
- **TokenManagerPanel**: The API key management and usage stats component
- **Layout**: The persistent application shell (sidebar, header, toast outlet)
- **ApiError**: The typed error class thrown by `apiFetch` on non-2xx HTTP responses
- **KVStore**: The server-side key-value settings store accessed via `/api/kv`
- **Validator**: The `validateUploadForm` pure function in `src/utils/validators.ts`
- **Formatter**: The utility functions in `src/utils/formatters.ts` (duration, date, file size)
- **BreadcrumbTrail**: The ordered array of `{ id, name }` entries tracking Drive folder navigation depth
- **FocusTrap**: The keyboard focus management behavior inside an open Modal

---

## Requirements

### Requirement 1: Application Shell and Routing

**User Story:** As a user, I want a persistent navigation shell and client-side routing, so that I can move between pages without full-page reloads and always see where I am in the app.

#### Acceptance Criteria

1. THE System SHALL render a Layout shell containing a sidebar, a header, and a toast outlet on every page.
2. WHEN the user navigates to `/`, THE System SHALL render the Home/Upload page.
3. WHEN the user navigates to `/drive`, THE System SHALL render the Drive page.
4. WHEN the user navigates to `/history`, THE System SHALL render the History page.
5. WHEN a user navigates to `/learn/:jobId`, THE System SHALL render the Learn page scoped to that `jobId`.
6. WHEN the user navigates to `/settings`, THE System SHALL render the Settings page.
7. THE Layout SHALL highlight exactly one sidebar navigation item corresponding to the currently active route.
8. WHEN the viewport width is at most 640px, THE Layout SHALL collapse the sidebar into a bottom tab bar.
9. WHEN at least one job has `JobStatus` of `pending` or `processing`, THE Layout SHALL display a badge on the History navigation item showing the count of active jobs.
10. THE System SHALL mount a single `<Toaster>` from react-hot-toast within the Layout shell.

---

### Requirement 2: Local File Upload

**User Story:** As a user, I want to upload a local video and SRT file for dubbing, so that I can process my own content without using Google Drive.

#### Acceptance Criteria

1. THE System SHALL render a FileDropZone accepting video MIME types (`video/*`) for the video file input.
2. THE System SHALL render a FileDropZone accepting `.srt` extension for the SRT file input.
3. WHEN a user drags a file over the FileDropZone, THE System SHALL change the drop zone border color and display a "Drop here" overlay.
4. WHEN a user drags a file away from the FileDropZone without dropping, THE System SHALL restore the drop zone to its default visual state.
5. WHEN a user drops a file with an invalid type onto the FileDropZone, THE System SHALL call `toast.error` with a descriptive message and reject the file without calling `onFile`.
6. WHEN a user drops or selects a valid file, THE System SHALL display the file name, file size, and a clear button.
7. WHEN a user clicks the clear button, THE System SHALL remove the selected file and reset the FileDropZone to its empty state.
8. WHILE the FileDropZone `disabled` prop is `true`, THE System SHALL display a reduced-opacity no-drop cursor and ignore all drag and drop events.
9. THE System SHALL render a TTSVoiceSelector for choosing TTS engine and voice.
10. THE System SHALL render a toggle for audio-only mode.
11. WHEN the audio-only toggle is enabled, THE System SHALL hide the video FileDropZone and not require a video file.
12. WHEN a user clicks the Process button, THE Validator SHALL validate the form inputs and return an array of error strings.
13. IF the SRT file is null, THEN THE Validator SHALL include an error message for the missing SRT file.
14. IF `audioOnly` is `false` and the video file is null, THEN THE Validator SHALL include an error message for the missing video file.
15. IF `audioOnly` is `false` and the video file has an invalid MIME type, THEN THE Validator SHALL include an error message for the invalid video type.
16. IF `ttsEngine` is not one of `edge`, `openai`, or `azure`, THEN THE Validator SHALL include an error message for the invalid engine.
17. WHEN validation passes, THE System SHALL call `API_Layer.uploadFiles` with the selected files, audio-only flag, TTS engine, and voice.
18. WHEN `uploadFiles` returns successfully, THE System SHALL navigate to the progress view and subscribe the returned `job_id` to SSE.
19. IF `uploadFiles` throws an `ApiError`, THEN THE System SHALL call `toast.error` with the error message and preserve the current file selections.
20. THE Validator SHALL return an empty array for any combination of valid inputs without throwing.

---

### Requirement 3: Real-Time Job Progress via SSE

**User Story:** As a user, I want to see real-time processing progress, so that I know the status of my dubbing job without manually refreshing.

#### Acceptance Criteria

1. WHEN `useSSE(jobId)` is called, THE System SHALL open an `EventSource` connection to `/api/events/:jobId`.
2. WHEN an SSE event is received, THE System SHALL parse the event data as `JobProgress` and update `JobStore` state.
3. THE System SHALL process SSE events in the order they are received.
4. WHEN `JobProgress.status` is `completed`, `error`, or `cancelled`, THE System SHALL close the `EventSource` and stop processing further events.
5. WHEN the `useSSE` hook is unmounted, THE System SHALL close the `EventSource`.
6. WHEN the `EventSource` fires `onerror`, THE System SHALL schedule a fallback HTTP `GET /api/status/:jobId` call after 3 seconds if the connection has not recovered.
7. AT ALL TIMES during a job's lifecycle, THE System SHALL maintain at most one active `EventSource` per `jobId`.
8. THE ProgressCard SHALL render an animated progress bar reflecting `JobProgress.percent`.
9. WHILE `JobProgress.status` is `pending` or `processing`, THE ProgressCard SHALL display a Cancel button.
10. WHEN `JobProgress.status` is `completed`, THE ProgressCard SHALL display Download and Open Learn buttons.
11. WHEN `JobProgress.status` is `error`, THE ProgressCard SHALL display the error message and a retry affordance.
12. WHEN `JobProgress.status` is `cancelled`, THE ProgressCard SHALL display a "Cancelled" badge.

---

### Requirement 4: Google Drive Integration

**User Story:** As a user, I want to browse my Google Drive and select files for dubbing, so that I can process content stored in the cloud without downloading it first.

#### Acceptance Criteria

1. WHEN the user clicks "Connect Google Drive", THE System SHALL call `API_Layer.getDriveAuthUrl` and open the returned URL in a new browser window.
2. THE DriveStore SHALL expose an `authenticated` flag reflecting the current Drive connection status.
3. WHEN the user navigates into a Drive folder, THE DriveFilePicker SHALL append an entry to the BreadcrumbTrail.
4. WHEN `API_Layer.listDriveFiles` fails, THE System SHALL call `toast.error` and roll back the BreadcrumbTrail to its state before the failed navigation.
5. WHEN the user clicks "Back" in the breadcrumb, THE System SHALL navigate to the parent folder and remove the last entry from the BreadcrumbTrail.
6. WHEN the BreadcrumbTrail length is 1 (root), THE System SHALL treat navigateBack as a no-op.
7. THE BreadcrumbTrail depth SHALL never fall below 1.
8. THE DriveFilePicker SHALL render videos and SRT files in separate columns.
9. WHEN a DriveFileItem has a video MIME type, THE DriveFilePicker SHALL place it in the Videos column.
10. WHEN a DriveFileItem has a `text/plain` or `.srt` association, THE DriveFilePicker SHALL place it in the SRTs column.
11. WHEN a folder has no files, THE DriveFilePicker SHALL display an empty-state message.
12. WHEN the user double-clicks a folder item, THE DriveFilePicker SHALL navigate into that folder.
13. WHEN the user selects a video and an SRT and clicks Process, THE System SHALL call `API_Layer.processDriveFiles` and subscribe the returned `job_id` to SSE.
14. WHEN a Drive session returns HTTP 403, THE System SHALL call `toast.error` indicating the session expired and clear the `authenticated` flag in DriveStore.

---

### Requirement 5: Course Scan with Infinite Scroll

**User Story:** As a user, I want to scan a Drive folder as a course and browse its chapters and lessons, so that I can select individual lessons to process.

#### Acceptance Criteria

1. WHEN `CourseScanPanel` mounts with a `folderId`, THE System SHALL call `API_Layer.scanCourse` with `offset=0`.
2. THE System SHALL append each page of chapters to the existing list without duplicating any `chapter_id`.
3. WHEN `ScanCourseResponse.has_more` is `true`, THE System SHALL display a "Load more" trigger.
4. WHEN the user activates the "Load more" trigger, THE System SHALL call `API_Layer.scanCourse` with the current `nextOffset`.
5. THE `nextOffset` SHALL increase monotonically across all scan API calls for a given folder.
6. THE CourseScanPanel SHALL render chapters as collapsible accordions.
7. WHEN a lesson has a null `srt_id`, THE CourseScanPanel SHALL display a warning icon with a tooltip indicating the missing SRT.
8. THE Formatter SHALL format `duration_ms` as `mm:ss` for display in lesson rows.
9. WHEN a user presses Enter on a lesson row, THE System SHALL call `onSelectLesson` with that lesson's data.
10. WHEN the user navigates lesson rows with arrow keys, THE System SHALL move keyboard focus to the adjacent lesson.

---

### Requirement 6: Job History

**User Story:** As a user, I want to view and manage my past dubbing jobs, so that I can download results, open learning content, or re-process jobs with a different voice.

#### Acceptance Criteria

1. WHEN the History page mounts, THE System SHALL call `JobStore.loadHistory` to fetch all past jobs from `/api/history`.
2. THE JobHistoryTable SHALL display jobs sorted by date with the most recent job first by default.
3. WHEN the user selects a status filter, THE JobHistoryTable SHALL display only rows with the matching `JobStatus`.
4. WHEN the user types in the search input, THE System SHALL apply a 300ms debounce before filtering rows by job name.
5. WHEN the search query is non-empty, THE JobHistoryTable SHALL display only rows whose `name` contains the query string.
6. WHEN the history list is empty, THE System SHALL display an empty-state illustration.
7. WHEN the user clicks Download on a row, THE System SHALL call `API_Layer.downloadJob` for that `jobId`.
8. WHEN the user clicks Open Learn on a row, THE System SHALL navigate to `/learn/:jobId`.
9. WHEN the user clicks Delete on a row, THE System SHALL display a confirmation Modal before calling `API_Layer.deleteJob`.
10. WHEN the user confirms deletion, THE System SHALL remove the row from the table and call `toast.success`.
11. WHEN the user clicks Change Voice on a row, THE System SHALL open a Modal containing a TTSVoiceSelector and a re-process button.
12. WHEN the user confirms a voice change, THE System SHALL call `API_Layer.changeVoice` and subscribe the new `job_id` to SSE.
13. WHEN the viewport width is at most 640px, THE JobHistoryTable SHALL render each row as a card layout.

---

### Requirement 7: Learning Hub

**User Story:** As a user, I want to access AI-generated learning content for a completed job, so that I can study the material covered in the video.

#### Acceptance Criteria

1. WHEN the Learn page mounts with a `jobId`, THE System SHALL call `LearnStore.loadContent(jobId)`.
2. THE LearningHub SHALL render four tabs: Summary, Quiz, Practice, and Lab.
3. THE Summary tab SHALL display the summary text, review points list, highlights list, an IT terms table, and an interview Q&A accordion.
4. WHEN the user opens the Quiz tab and selects a difficulty, THE System SHALL call `LearnStore.loadQuiz(jobId, difficulty)`.
5. THE LearningHub SHALL render quiz questions as multiple-choice items.
6. WHEN the user submits the quiz, THE System SHALL calculate and display the score as the ratio of correct answers to total questions.
7. WHEN the user selects a different quiz difficulty, THE System SHALL load and display the new question set.
8. WHEN the user opens the Practice tab and selects a difficulty, THE System SHALL call `LearnStore.loadPractice(jobId, difficulty)`.
9. THE LearningHub SHALL render practice tasks in a terminal-style interface with a free-text answer input.
10. WHEN the user submits a practice answer, THE System SHALL call `API_Layer.evaluatePractice` and display the AI mentor feedback.
11. WHEN the user opens the Lab tab, THE System SHALL call `LearnStore.generateLab` with the current `jobId`.
12. THE Lab tab SHALL render step-by-step instructions with a hint system that reveals hints progressively.
13. WHEN the user requests a hint, THE System SHALL call `API_Layer.getLabHint` for the current step.
14. IF `LearnStore.loadContent` returns an error, THEN THE System SHALL display an error state with a "Try again" button that retries the load.
15. THE LearningHub SHALL cache learning content in `LearnStore` by `jobId` so that switching tabs does not trigger redundant API calls.

---

### Requirement 8: Token Manager and Settings

**User Story:** As a user, I want to manage my API keys and view AI usage statistics, so that I can control which AI providers are active and monitor token consumption.

#### Acceptance Criteria

1. WHEN the Settings page mounts, THE System SHALL call `SettingsStore.loadTokenStats` to fetch key status and usage stats from `/api/token-manager/stats`.
2. THE TokenManagerPanel SHALL render each API key (OPENAI_API_KEY, GROQ_API_KEY, GEMINI_API_KEY) as a password-type input showing the masked value.
3. WHEN the user enters a new key and saves, THE System SHALL call `API_Layer.updateApiKeys` via POST to `/api/token-manager/keys`.
4. THE System SHALL never store raw API key values in `localStorage` or expose them in any client-side state beyond the masked display value.
5. WHEN the user clicks Reset Stats and confirms, THE System SHALL call `API_Layer.resetTokenStats` and refresh the usage stats display.
6. IF `API_Layer.updateApiKeys` throws an `ApiError`, THEN THE System SHALL call `toast.error` with the error message.
7. THE System SHALL render usage statistics from `TokenStatsResponse.stats` in a table or chart.
8. WHEN the Settings page mounts, THE System SHALL call `SettingsStore.loadKV` to fetch all key-value settings from `/api/kv`.
9. WHEN the user sets a KV entry, THE System SHALL call `API_Layer.setKV` and update the local KV cache.
10. WHEN the user deletes a KV entry, THE System SHALL call `API_Layer.deleteKV` and remove the entry from the local KV cache.

---

### Requirement 9: Modal Accessibility

**User Story:** As a user, I want modals to be fully keyboard-navigable, so that I can use the application without a mouse and meet accessibility standards.

#### Acceptance Criteria

1. WHEN a Modal opens, THE System SHALL move focus to the first focusable element inside the modal.
2. WHEN a Modal is open and the user presses Tab, THE FocusTrap SHALL move focus to the next focusable element inside the modal, wrapping to the first element after the last.
3. WHEN a Modal is open and the user presses Shift+Tab, THE FocusTrap SHALL move focus to the previous focusable element inside the modal, wrapping to the last element before the first.
4. WHEN a Modal is open and the user presses Escape, THE System SHALL call `onClose`.
5. WHEN `closeOnBackdrop` is `true` and the user clicks the backdrop, THE System SHALL call `onClose`.
6. WHEN a Modal is open, THE System SHALL set `overflow: hidden` on `<body>` to prevent background scrolling.
7. WHEN a Modal closes, THE System SHALL return focus to the element that triggered the modal open.
8. THE Modal SHALL have `role="dialog"`, `aria-modal="true"`, and `aria-labelledby` pointing to the modal title element.

---

### Requirement 10: API Layer and Error Handling

**User Story:** As a developer, I want a typed API layer with consistent error handling, so that all API failures surface as structured errors that the UI can handle predictably.

#### Acceptance Criteria

1. THE API_Layer SHALL expose typed async functions for each backend endpoint group: upload, processing, drive, learn, and tokenManager.
2. WHEN an API call returns a non-2xx HTTP status, THE API_Layer SHALL throw an `ApiError` containing the HTTP status code and parsed response body.
3. WHEN an API call encounters a network error, THE API_Layer SHALL throw an `ApiError` with a descriptive message.
4. THE API_Layer SHALL never throw a plain `Error` — all errors SHALL be `ApiError` instances.
5. WHEN `API_Layer.downloadJob` succeeds, THE System SHALL trigger a browser file download with the returned `Blob`.
6. WHEN `API_Layer.cancelJob` succeeds, THE System SHALL update the job's `JobStatus` to `cancelled` in `JobStore`.
7. THE API_Layer functions SHALL not mutate their input parameters.

---

### Requirement 11: TTS Voice Selection

**User Story:** As a user, I want to select a TTS engine and voice before processing, so that I can control how the dubbed audio sounds.

#### Acceptance Criteria

1. THE TTSVoiceSelector SHALL render a dropdown for TTS engine selection with options `edge`, `openai`, and `azure`.
2. WHEN the user changes the TTS engine, THE System SHALL refresh the voice list to show only voices available for that engine.
3. THE TTSVoiceSelector SHALL render a dropdown for voice selection filtered to the selected engine.
4. WHILE a job is processing, THE TTSVoiceSelector SHALL be in a disabled state and reject user interaction.
5. WHEN the `disabled` prop is `true`, THE TTSVoiceSelector SHALL render with reduced opacity and a disabled cursor.

---

### Requirement 12: Formatters and Utilities

**User Story:** As a user, I want dates, durations, and file sizes displayed in human-readable formats, so that information is easy to understand at a glance.

#### Acceptance Criteria

1. WHEN `Formatter.formatDuration` is called with a `duration_ms` value, THE Formatter SHALL return a string in `mm:ss` format.
2. WHEN `Formatter.formatFileSize` is called with a size in bytes, THE Formatter SHALL return a human-readable string with appropriate unit (B, KB, MB, GB).
3. THE Formatter functions SHALL never throw for any non-negative integer input.
4. WHEN `Formatter.formatDuration` is called with `0`, THE Formatter SHALL return `"00:00"`.

---

### Requirement 13: TypeScript and Build Quality

**User Story:** As a developer, I want the entire frontend to compile cleanly with strict TypeScript and pass ESLint, so that the codebase is maintainable and type-safe.

#### Acceptance Criteria

1. THE System SHALL compile with TypeScript strict mode enabled with zero type errors.
2. THE System SHALL produce zero ESLint errors or warnings.
3. THE System SHALL use only Tailwind CSS utility classes for styling, with no inline raw CSS beyond the existing CSS custom-properties in `index.css`.
4. THE System SHALL define all shared TypeScript interfaces and types in `src/types/index.ts`.
5. THE System SHALL organize API functions into separate files per backend router group: `client.ts`, `upload.ts`, `processing.ts`, `drive.ts`, `learn.ts`, `tokenManager.ts`.
6. THE System SHALL implement Zustand stores in `src/stores/` with the state shapes defined in the design document.
7. THE System SHALL implement custom hooks in `src/hooks/`: `useSSE`, `useDebounce`, `useKeyboardShortcut`, `useFocusTrap`.

---

### Requirement 14: Responsive Behavior

**User Story:** As a user, I want the application to work on both desktop and mobile screens, so that I can use it on any device.

#### Acceptance Criteria

1. WHEN the viewport width is at most 640px, THE Layout SHALL collapse the sidebar to a bottom tab bar.
2. WHEN the viewport width is at most 640px, THE JobHistoryTable SHALL render rows as card-style layouts instead of table rows.
3. THE System SHALL use Tailwind CSS responsive prefixes exclusively to implement all responsive layout changes.
4. THE FileDropZone SHALL remain fully functional on touch devices.

---

### Requirement 15: Performance and State Management

**User Story:** As a user, I want the application to stay responsive even with large data sets and multiple active jobs, so that I can work without lag or memory issues.

#### Acceptance Criteria

1. WHEN a job reaches a terminal `JobStatus` (`completed`, `error`, or `cancelled`), THE System SHALL close the associated `EventSource` immediately.
2. THE LearnStore SHALL cache learning content, quiz data, and practice data by `jobId` so that switching between Learn tabs does not trigger redundant API calls.
3. WHEN the history search input changes, THE System SHALL apply a 300ms debounce before filtering the job list.
4. WHEN the `JobHistoryTable` contains more than 100 rows, THE System SHALL virtualize the list to maintain rendering performance.
5. THE DriveStore SHALL not cache Drive file lists beyond the current session; navigating back to a folder SHALL re-fetch its contents.
