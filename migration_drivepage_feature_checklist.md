**DrivePage Feature Checklist**

- **Files inspected:** [frontend/src/pages/DrivePage.tsx](frontend/src/pages/DrivePage.tsx), [frontend/src/components/DriveFilePicker.tsx](frontend/src/components/DriveFilePicker.tsx), [frontend/src/components/FileDropZone.tsx](frontend/src/components/FileDropZone.tsx), [frontend/src/components/QueuePanel.tsx](frontend/src/components/QueuePanel.tsx), [frontend/src/stores/driveStore.ts](frontend/src/stores/driveStore.ts) (store referenced), [frontend/src/stores/queueStore.ts](frontend/src/stores/queueStore.ts)

- **Overview:** DrivePage in `frontend` reimplements the main Drive flows found in legacy `client/src/components/driveComponent.js`. The React version uses stores (`driveStore`, `queueStore`, `jobStore`) and composable components (`DriveFilePicker`, `ConfirmJobModal`, `TTSVoiceSelector`, `QueuePanel`).

- **Checklist (Present / Partial / Missing)**

- Auth & Connect
  - Status banner and connect/logout buttons: Present — [DrivePage.tsx](frontend/src/pages/DrivePage.tsx)
  - Polling auth window behavior (open + poll): Present (uses interval with attempts limit) — [DrivePage.tsx](frontend/src/pages/DrivePage.tsx)

- File browsing & breadcrumbs
  - Folder navigation and breadcrumb UI: Present — [DriveFilePicker.tsx](frontend/src/components/DriveFilePicker.tsx)
  - Breadcrumb persistence in storage: Partial — store likely persists, confirm `driveStore` implementation
  - Folder double-click / navigate behavior: Present (navigateTo on click/double-click)

- File selection
  - Video & SRT select UI with active state: Present — [DriveFilePicker.tsx](frontend/src/components/DriveFilePicker.tsx)
  - Active/disabled start button logic: Present — controlled in DrivePage + store

- Link form (Drive link input)
  - Drive link inputs and validation: Missing in DrivePage UI (DriveFilePicker focuses explorer). Legacy link-tab behavior must be checked for parity.

- Start / Queue flows
  - Confirmation modal with summary (Promise-based): Present — `ConfirmJobModal` used by DrivePage
  - Start processing -> API call: Present (driveStore.processDriveFiles)
  - Add to queue flow (queueStore.addToQueue): Present — [DrivePage.tsx](frontend/src/pages/DrivePage.tsx)

- TTS engine / voice selector
  - Global TTS controls and voice population: Present via `TTSVoiceSelector` component

- Toasts / notifications
  - Success/error toasts: Present using `react-hot-toast` in frontend

- SSE / Job tracking
  - SSE subscription and jobStore tracking: Present (jobStore.startJob / subscribeSSE used in DrivePage)

- Timers and intervals
  - Polling intervals (auth, SSE lifecycle) and cleanup: Present (pollRef + clearInterval); verify job SSE cleanup in store

- Drag & Drop / Paste
  - File drag/drop & paste behavior for local upload: Present in `FileDropZone` (frontend) but DrivePage explorer uses picker UI (no paste-to-upload required) — partial parity

- Keyboard & Accessibility
  - Keyboard navigation in picker (focus, Enter/Space activation): Partial — DriveFilePicker uses button elements and keyboard handlers in FileDropZone; verify focus order and ARIA attributes

- Focus behavior / Modals
  - Confirm modal focus/close/overlay: Present (`ConfirmJobModal`)
  - Queue settings modal: Present (QueuePanel modal)

- Validation & Error handling
  - Client-side file validation (size/extensions): Present in `FileDropZone` and shared utils
  - API error handling and toast reporting: Present via try/catch and toasts

- Storage/Session behavior
  - Preferences / last folder saved: Partial — `driveStore` likely stores currentFolderId; confirm exact keys and write-through behavior to server-side `storageService` (legacy used server-backed KV)

- Animations / CSS transitions
  - Visual active/hover styles implemented via CSS variables & Tailwind classes: Present (styling differs but behavior preserved)

- Missing / Risk Items (must verify and migrate if absent)
  - Legacy DriveComponent supported a `link` sub-tab for pasting Drive URLs with `_updateStartBtnFromLink` behavior — not present in DrivePage UI (MISSING). Risk: users who relied on link-based flows won't find it.
  - Exact storage write-through to server-side KV (legacy `storageService.setItem` posts to `/api/kv`) — frontend currently uses localStorage in stores (POTENTIAL BEHAVIORAL DIFFERENCE). Risk: persistence semantics differ.
  - Some hidden business rules from `driveComponent` auto-course detection and `scanCourse` fallback checks should be verified against `driveStore` (PARTIAL — needs confirmation).
  - Confirm keyboard shortcuts mapping from legacy `client/js/main.js` (global hotkeys): likely not fully ported to React app (MISSING/PARTIAL). Risk: power-user shortcuts lost.

- Action items to close gaps
  1. Verify `driveStore` implementation for storage write-through to server KV — if missing, add `storageService` integration to mirror legacy behavior.
  2. Recreate `link` sub-tab UI and paste-to-start behavior in `DrivePage` (or ensure feature intentionally removed and documented). Implement `extractDriveFileId` validation.
  3. Audit `driveStore` and `processDriveFiles` for parity with `apiService.processDriveFiles` payload and error codes.
  4. Verify keyboard shortcuts and global hotkeys; port missing mappings into `useKeyboardShortcut` hook and wire to `DrivePage` actions.
  5. Confirm SSE lifecycle and cleanup in `jobStore` to match legacy `jobService` (close EventSource on completion and on unload).

- Conclusion: `DrivePage` has a high degree of parity for core user flows (browse, select, confirm, start, queue, TTS selection, toasts, SSE). Key gaps to fix before marking the page migrated: `link` sub-tab, server-side KV write-through parity, and ensuring legacy keyboard shortcuts and hidden auto-course rules are present.

Feature checklist saved: [migration_drivepage_feature_checklist.md](migration_drivepage_feature_checklist.md)
