# Implementation Plan: Course Study Playlist Mode

## Overview

Triển khai tính năng Course Study Playlist Mode theo thứ tự: Backend API + Models → Frontend Component → Integration. Backend cung cấp endpoint `GET /api/drive/scan-course` với lazy pagination, frontend tạo `CourseStudyComponent` lắng nghe event `vidlearn:enterCourseMode`, quản lý state playlist, và tích hợp vào `app.js`.

## Tasks

- [x] 1. Thêm Pydantic models cho scan-course vào backend
  - Thêm `LessonInfo`, `ChapterInfo`, `ScanCourseResponse` vào `backend/models/responses.py`
  - Đặt sau class `DriveListResponse` hiện có
  - _Requirements: 7.3, 7.4, 7.5_

- [x] 2. Implement endpoint `GET /api/drive/scan-course` trong backend
  - [x] 2.1 Thêm hàm `scan_single_chapter` vào `backend/routers/drive.py`
    - List files trong một chapter folder
    - Tách video (`.mp4`, `.mkv`, `.mov`, `.avi`) và SRT
    - Dùng `find_matching_srt` đã có để ghép đôi từng video
    - Tính `duration_ms` từ SRT nếu video thiếu metadata
    - Bỏ qua chapter không có video, ghi log cảnh báo
    - _Requirements: 1.2, 1.3, 1.5, 1.6, 1.7_

  - [x] 2.2 Thêm route handler `scan_course` vào `backend/routers/drive.py`
    - Query params: `folder_id`, `offset=0`, `limit=1` (max 10)
    - Trả về 403 nếu chưa auth, 404 nếu folder không tồn tại
    - List direct children của thư mục CHA (1 API call)
    - Filter chỉ lấy `mimeType = application/vnd.google-apps.folder`
    - Slice theo `offset:offset+limit`
    - Dùng `asyncio.gather` + `asyncio.to_thread` để scan song song các chapter trong slice
    - Tính `has_more`, `next_offset`, `total_chapters`
    - _Requirements: 1.1, 1.4, 7.1, 7.2, 7.5, 7.6, 7.7, 7.8, 7.9_

  - [ ]* 2.3 Viết property test cho `find_matching_srt` ưu tiên hậu tố tiếng Việt (Hypothesis)
    - **Property 2: SRT matching prefers Vietnamese suffix (_vi/_vn)**
    - **Validates: Requirements 1.3, 1.7**

  - [ ]* 2.4 Viết property test cho pagination metadata của `scan_course` (Hypothesis)
    - **Property 3: Pagination metadata correctness (has_more, next_offset, len(chapters))**
    - **Validates: Requirements 7.2, 7.5**

  - [ ]* 2.5 Viết property test đếm số lần gọi `list_files` đúng bằng số chapter trong trang (Hypothesis)
    - **Property 7: Lazy loading scans only paged chapters**
    - **Validates: Requirements 7.9, 8.1**

- [x] 3. Checkpoint — Đảm bảo tất cả tests backend pass, kiểm tra endpoint với curl hoặc Swagger UI.

- [x] 4. Thêm `DRIVE_SCAN_COURSE` endpoint và method `scanCourse` vào frontend config và API service
  - Thêm `DRIVE_SCAN_COURSE: "/api/drive/scan-course"` vào `client/src/config/index.js`
  - Thêm method `scanCourse(folderId, offset = 0, limit = 1)` vào `client/src/services/apiService.js`
  - _Requirements: 7.1_

- [-] 5. Implement `ProgressTracker` class trong `CourseStudyComponent`
  - [ ] 5.1 Tạo file `client/src/components/courseStudyComponent.js` với class `ProgressTracker`
    - `STORAGE_KEY = 'vidlearn_progress_{folderId}'`
    - `loadProgress()`: parse JSON từ localStorage, nếu lỗi thì xóa key và trả về state trống
    - `markCompleted(lessonKey, jobId)`: lưu `{ state: 'completed', job_id, completedAt }`
    - `getJobId(lessonKey)`: trả về `job_id` đã lưu hoặc `null`
    - LessonKey format: `{chapterId}_{videoId}`
    - _Requirements: 4.1, 4.2, 4.3, 4.4_

  - [ ]* 5.2 Viết property test round-trip cho `ProgressTracker` (fast-check)
    - **Property 4: Progress localStorage round-trip**
    - **Validates: Requirements 4.1, 4.2, 4.3**

- [~] 6. Implement sidebar rendering và lazy loading trong `CourseStudyComponent`
  - [ ] 6.1 Thêm class `CourseStudyComponent` với state management và method khởi tạo
    - State: `folderId`, `folderName`, `chapters[]`, `totalChapters`, `nextOffset`, `hasMore`, `activeLesson`, `isLoadingMore`, `progress`
    - `enter(detail)`: reset state, đọc progress từ localStorage, show `#courseStudyLayout`, ẩn `#uploadSection`, set `#studyCourseName`
    - Lắng nghe `vidlearn:enterCourseMode`
    - _Requirements: 6.1, 6.3, 6.4_

  - [ ] 6.2 Implement `loadFirstChapter()` và `loadMoreChapters()`
    - `loadFirstChapter()`: gọi `scanCourse(folderId, 0, 1)`, populate state, gọi `renderChapter()`, tự động expand chapter đầu tiên
    - `loadMoreChapters()`: gọi với `nextOffset`, append chapter mới, disable/enable nút "Tải thêm chương"
    - `appendLoadMoreBtn()`: hiển thị nút nếu `has_more`, ẩn nếu đã hết
    - `updateSummaryCount()`: cập nhật "X/Y bài | Z chương đã tải"
    - Xử lý lỗi 403 (toast + exit), 404 (toast), network error (toast, giữ state)
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7_

  - [ ] 6.3 Implement `renderChapter()` và `renderLesson()`
    - `renderChapter(chapter)`: render `.folder-node-title` có thể collapse/expand, chứa list lessons
    - `renderLesson(lesson)`: render `.lesson-item` với tên bài, duration (`mm:ss` / `h:mm:ss`), icon trạng thái
    - Icon state: completed = emerald check, processing = yellow spinner, pending = gray, error = red
    - Khôi phục trạng thái từ `ProgressTracker` khi render
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.7_

  - [ ]* 6.4 Viết property test cho `computeProgressRatio` (fast-check)
    - **Property 5: Progress bar matches completion ratio**
    - **Validates: Requirements 2.6, 4.5**

- [~] 7. Implement `Study_Player` — phát bài học và xử lý lồng tiếng
  - [ ] 7.1 Implement `playLesson(lesson)` — phát bài học đã hoàn thành
    - Lấy download URL từ `job_id` đã lưu
    - Hiển thị `#studyPlayerView`, set src cho `#studyResultVideo` hoặc `#studyResultAudio`
    - Set `#studyPlayerTitle`, enable nút `#studyDownloadBtn`
    - Mark lesson item active trong sidebar
    - _Requirements: 3.1_

  - [ ] 7.2 Implement `processLesson(lesson)` — trigger lồng tiếng cho bài pending
    - Gọi `POST /api/drive/process` với `video_id`, `srt_id`, `source_type: 'explorer'`
    - Cập nhật `Lesson_State` thành `processing` trong state và re-render icon
    - Hiển thị `#studyProgressView`, ẩn `#studyPlayerView`
    - _Requirements: 3.2_

  - [ ] 7.3 Implement `showProgressView(jobId)` — SSE subscription và fallback polling
    - Subscribe EventSource tới `/api/events/{jobId}`
    - Cập nhật `#studyProgressFill`, `#studyProgressPercent`, `#studyProgressMessage`
    - Cập nhật trạng thái từng step trong `#studyProgressSteps`
    - Fallback: nếu SSE không kết nối được sau 3s, poll `GET /api/status/{jobId}` mỗi 2s
    - Khi `status = completed`: gọi `onLessonCompleted(lesson, jobId)`
    - Khi `status = error`: cập nhật state thành `error`, hiển thị thông báo + nút "Thử lại"
    - _Requirements: 3.3, 3.4, 3.5_

  - [ ] 7.4 Implement `onLessonCompleted(lesson, jobId)`
    - Cập nhật `Lesson_State` thành `completed`, lưu `job_id` vào state
    - Gọi `ProgressTracker.markCompleted(lessonKey, jobId)`
    - Re-render icon lesson trong sidebar
    - Gọi `updateSummaryCount()`
    - Tự động gọi `playLesson(lesson)`
    - _Requirements: 3.4, 4.1_

  - [ ] 7.5 Implement `onVideoEnded()` — auto-next logic
    - Lắng nghe event `ended` trên `#studyResultVideo` và `#studyResultAudio`
    - Tìm lesson tiếp theo trong cùng chapter, nếu hết chapter thì sang chapter đầu tiên của chapter tiếp theo
    - Nếu không có lesson tiếp theo: hiển thị thông báo "Bạn đã hoàn thành khóa học!"
    - _Requirements: 3.6_

  - [ ]* 7.6 Viết property test cho auto-next navigation (fast-check)
    - **Property 6: Auto-next respects playlist order without crossing boundaries**
    - **Validates: Requirements 3.6**

- [~] 8. Implement Study_Player — learning notes và nút download
  - [ ] 8.1 Implement `handleLearningContent(jobId)` trong Study_Player
    - Lắng nghe click trên `#studyLearnBtn`
    - Hiển thị loading state trong `#studyLearningContent`
    - Gọi `apiService.generateLearningContent(jobId)`
    - Render kết quả (summary, thuật ngữ, câu hỏi) vào `#studyLearningContent`
    - Nếu lỗi: hiển thị thông báo lỗi + nút "Thử lại"
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5_

  - [ ] 8.2 Implement nút download `#studyDownloadBtn`
    - Khi click: gọi `apiService.downloadResult(jobId)` và trigger browser download
    - _Requirements: 3.7_

- [~] 9. Implement `exitCourseMode()` và responsive layout
  - Implement `exitCourseMode()`: ẩn `#courseStudyLayout`, show `#uploadSection`, đóng SSE nếu đang chạy, reset `activeLesson`
  - Lắng nghe click trên `#exitCourseModeBtn`
  - _Requirements: 6.1, 6.2_

- [~] 10. Tích hợp `CourseStudyComponent` vào `app.js`
  - Import `CourseStudyComponent` trong `client/src/app.js`
  - Khởi tạo `this.components.courseStudy = new CourseStudyComponent()` trong `initComponents()`
  - Đảm bảo không xung đột với `setupJobEvents()` đang có
  - _Requirements: 6.3_

- [ ] 11. Checkpoint — Đảm bảo tất cả tests pass, kiểm tra luồng chính: enter course mode → load chapter → click lesson → process → play → auto-next → exit.

- [ ] 12. Viết property-based tests frontend còn lại
  - [ ]* 12.1 Viết property test load-more dùng đúng `next_offset` (fast-check)
    - **Property 8: Load-more passes next_offset to API**
    - **Validates: Requirements 8.3**

- [ ] 13. Checkpoint cuối — Đảm bảo tất cả tests pass, hỏi người dùng nếu cần làm rõ.

## Notes

- Tasks đánh dấu `*` là optional, có thể bỏ qua khi cần MVP nhanh
- Backend tests dùng **Hypothesis** (Python), frontend tests dùng **fast-check** (JS)
- Mỗi property test chạy tối thiểu 100 iterations
- Không tự động vào CourseStudyMode khi tải lại trang (Requirement 6.4)
- Fallback SSE → polling là quan trọng cho UX ổn định (Requirement 3.3)
