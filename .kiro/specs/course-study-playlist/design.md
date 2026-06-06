# Design: Course Study Playlist Mode

## Overview

Tính năng **Course Study Playlist Mode** biến VidLearn AI thành một trình học tập theo khóa học hoàn chỉnh.
Người dùng chọn một thư mục CHA trên Google Drive (mỗi thư mục con = một chương), hệ thống quét và hiển thị
dưới dạng playlist cây nhiều chương trong `#courseStudyLayout` đã có sẵn. Điểm then chốt là **lazy loading**:
chỉ tải chapter đầu tiên ngay lập tức, sau đó dùng nút "Tải thêm chương" để tải tiếp — tránh chờ đợi khi
khóa học có hàng trăm chương.

Luồng chính:
1. Người dùng duyệt Drive Explorer → nhấn "Vào chế độ học" → DriveComponent dispatch `vidlearn:enterCourseMode`
2. **CourseStudyComponent** (mới) lắng nghe event, gọi `GET /api/drive/scan-course?folder_id=xxx&offset=0&limit=1`
3. Backend quét chỉ chapter đầu, trả về structure + pagination meta
4. Frontend render sidebar, người dùng nhấn bài → nếu chưa có thì trigger lồng tiếng, nếu đã xong thì phát ngay
5. Khi video kết thúc → auto-next; progress lưu localStorage

---

## Architecture

```mermaid
graph TB
    subgraph Frontend
        DC[DriveComponent<br/>driveComponent.js] -->|dispatch vidlearn:enterCourseMode| CSC
        CSC[CourseStudyComponent<br/>courseStudyComponent.js]
        CSC -->|calls| API_CS[apiService.scanCourse]
        CSC -->|calls| API_PROC[apiService.processDriveFiles]
        CSC -->|reads/writes| PT[ProgressTracker<br/>localStorage]
        CSC -->|listens SSE| ES[EventSource /api/events/:jobId]
        CSC --> DOM_SIDEBAR[#studyLessonList sidebar]
        CSC --> DOM_PLAYER[#studyPlayerView player]
        CSC --> DOM_PROGRESS[#studyProgressView]
    end

    subgraph Backend
        EP_SCAN[GET /api/drive/scan-course] --> DSC[drive_scanner logic]
        DSC -->|1. list root children| GDM[GoogleDriveManager.list_files]
        DSC -->|2. slice offset:limit| SLICE[chapter slice]
        DSC -->|3. concurrent scan chapters| GDM
        DSC -->|4. pair video+srt| PAIR[find_matching_srt]
        EP_PROC[POST /api/drive/process] --> PPL[ProcessingPipeline - existing]
        EP_EVENTS[GET /api/events/:jobId] --> PM[ProgressManager SSE - existing]
    end

    API_CS -->|HTTP GET| EP_SCAN
    API_PROC -->|HTTP POST| EP_PROC
    ES -->|SSE stream| EP_EVENTS
```

**Quyết định kiến trúc:**

- `CourseStudyComponent` là module JS độc lập, không sửa `app.js` ngoài việc import và khởi tạo nó.
- Backend endpoint mới `scan-course` tái sử dụng `GoogleDriveManager.list_files` và `find_matching_srt` đã có.
- Không có state phức tạp phía backend — toàn bộ playlist state quản lý ở frontend + localStorage.
- Concurrent scanning của chapters trong một trang dùng `asyncio.gather` với ThreadPoolExecutor.

---

## Components and Interfaces

### Frontend: CourseStudyComponent

File: `client/src/components/courseStudyComponent.js`

```
CourseStudyComponent
├── State
│   ├── folderId: string
│   ├── folderName: string
│   ├── chapters: Chapter[]           // loaded so far
│   ├── totalChapters: number         // từ API meta
│   ├── nextOffset: number            // cho lazy load
│   ├── hasMore: boolean
│   ├── activeLesson: LessonRef | null
│   ├── isLoadingMore: boolean
│   └── progress: ProgressMap         // từ localStorage
│
├── Initialization
│   ├── listen('vidlearn:enterCourseMode')
│   └── enter(detail) → reset state, show layout, loadFirstChapter()
│
├── API Layer
│   ├── loadFirstChapter()            // offset=0, limit=1
│   ├── loadMoreChapters()            // offset=nextOffset, limit=1
│   └── processLesson(lesson)         // POST /api/drive/process
│
├── Sidebar Rendering
│   ├── renderChapter(chapter)        // .folder-node-title + .folder-node-lessons
│   ├── renderLesson(lesson)          // .lesson-item với state icon
│   ├── appendLoadMoreBtn()           // nút "Tải thêm chương"
│   └── updateSummaryCount()          // "X/Y bài | Z chương đã tải"
│
├── Player
│   ├── playLesson(lesson)            // load video/audio URL
│   ├── showProgressView(jobId)       // subscribe SSE, update steps
│   ├── onVideoEnded()                // auto-next logic
│   └── handleLearningContent(jobId)  // gọi learning_ai
│
└── Progress Tracker
    ├── STORAGE_KEY = 'vidlearn_progress_{folderId}'
    ├── loadProgress() → ProgressMap
    ├── markCompleted(lessonKey, jobId)
    └── getJobId(lessonKey) → string | null
```

**LessonKey format:** `{chapterId}_{videoId}` — duy nhất trong mỗi khóa học.

### Backend: scan-course endpoint

File: `backend/routers/drive.py` (thêm endpoint mới)

```python
GET /api/drive/scan-course
  Query params:
    folder_id: str        # ID thư mục CHA
    offset: int = 0       # chapter offset (0-indexed)
    limit: int = 1        # số chapter per page (max 10)

Response 200:
  {
    "chapters": [
      {
        "chapter_id": str,
        "chapter_name": str,
        "lesson_count": int,
        "lessons": [
          {
            "video_id": str,
            "video_name": str,
            "srt_id": str | null,
            "srt_name": str | null,
            "duration_ms": int | null
          }
        ]
      }
    ],
    "total_chapters": int,
    "has_more": bool,
    "next_offset": int
  }

Response 403: {"detail": "User is not authenticated with Google Drive"}
Response 404: {"detail": "Folder not found or access denied"}
```

**Scanning algorithm** (quan trọng — tránh full scan):

```python
async def scan_course(folder_id, offset, limit):
    # Step 1: List direct children của thư mục CHA (1 API call)
    all_children = GoogleDriveManager.list_files(folder_id)
    
    # Step 2: Filter chỉ lấy folders (chapters)
    all_chapters = [f for f in all_children 
                    if f['mimeType'] == 'application/vnd.google-apps.folder']
    total = len(all_chapters)
    
    # Step 3: Slice theo offset/limit — KHÔNG scan toàn bộ
    page_chapters = all_chapters[offset : offset + limit]
    
    # Step 4: Concurrent scan từng chapter trong slice
    results = await asyncio.gather(*[
        scan_single_chapter(ch) for ch in page_chapters
    ])
    
    return {
        "chapters": results,
        "total_chapters": total,
        "has_more": (offset + limit) < total,
        "next_offset": offset + len(results)
    }
```

### Frontend: apiService extension

Thêm method `scanCourse` vào `client/src/services/apiService.js`:

```javascript
async scanCourse(folderId, offset = 0, limit = 1) {
  return this.request(
    `/api/drive/scan-course?folder_id=${folderId}&offset=${offset}&limit=${limit}`
  );
}
```

Thêm endpoint constant vào `client/src/config/index.js`:
```javascript
DRIVE_SCAN_COURSE: "/api/drive/scan-course",
```

---

## Data Models

### Backend: Pydantic models (thêm vào `backend/models/responses.py`)

```python
class LessonInfo(BaseModel):
    video_id: str
    video_name: str
    srt_id: Optional[str] = None
    srt_name: Optional[str] = None
    duration_ms: Optional[int] = None

class ChapterInfo(BaseModel):
    chapter_id: str
    chapter_name: str
    lesson_count: int
    lessons: List[LessonInfo]

class ScanCourseResponse(BaseModel):
    chapters: List[ChapterInfo]
    total_chapters: int
    has_more: bool
    next_offset: int
```

### Frontend: JS data structures (runtime, không serialize)

```javascript
// Chapter (từ API response)
{
  chapter_id: string,
  chapter_name: string,
  lesson_count: number,
  lessons: LessonInfo[]
}

// LessonInfo (từ API, enriched với state)
{
  video_id: string,
  video_name: string,
  srt_id: string | null,
  srt_name: string | null,
  duration_ms: number | null,
  // runtime state:
  state: 'pending' | 'processing' | 'completed' | 'error',
  job_id: string | null    // sau khi xử lý xong
}

// ProgressMap (localStorage)
// Key: vidlearn_progress_{folderId}
// Value: JSON.stringify({
//   version: 1,
//   folderId: string,
//   lessons: {
//     [lessonKey]: { state: 'completed', job_id: string, completedAt: ISO8601 }
//   }
// })
```

### localStorage Schema

```
Key:   vidlearn_progress_{folderId}
Value: {
  "version": 1,
  "folderId": "abc123",
  "lessons": {
    "{chapterId}_{videoId}": {
      "state": "completed",
      "job_id": "uuid-v4",
      "completedAt": "2025-01-01T00:00:00.000Z"
    }
  }
}
```

Nếu parse thất bại → xóa key → khởi tạo `{ version: 1, folderId, lessons: {} }`.

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Cấu trúc response của scan-course

*For any* thư mục Drive với N chapter con, mỗi chapter và lesson được trả về bởi `scan_course` SHALL chứa đầy đủ các trường bắt buộc: `chapter_id`, `chapter_name`, `lesson_count`, và mỗi lesson có `video_id`, `video_name`.

**Validates: Requirements 1.2, 7.3, 7.4**

### Property 2: Thuật toán ghép đôi video-srt ưu tiên hậu tố tiếng Việt

*For any* tên video và danh sách SRTs trong đó có một SRT tên giống video nhất và một SRT tên giống nhưng có hậu tố `_vi` hoặc `_vn`, hàm `find_matching_srt` SHALL trả về SRT có hậu tố tiếng Việt.

**Validates: Requirements 1.3, 1.7**

### Property 3: Pagination metadata luôn nhất quán về mặt toán học

*For any* tổ hợp hợp lệ `(total_chapters, offset, limit)`, response của `scan_course` SHALL thỏa mãn:
- `has_more == (offset + limit) < total_chapters`
- `next_offset == offset + len(chapters)`
- `len(chapters) == min(limit, max(0, total_chapters - offset))`

**Validates: Requirements 7.2, 7.5**

### Property 4: Progress round-trip qua localStorage

*For any* `folderId` và tập hợp `completedLessons` bất kỳ, sau khi `markCompleted()` cho mỗi lesson rồi gọi `loadProgress()`, kết quả phải chứa đúng và đủ các lesson đã đánh dấu kèm `job_id` tương ứng.

**Validates: Requirements 4.1, 4.2, 4.3**

### Property 5: Progress bar ratio khớp với trạng thái thực tế

*For any* danh sách lesson với trạng thái bất kỳ (pending/completed/processing/error), giá trị hiển thị trong progress bar phải bằng `completedCount / totalCount` với `completedCount` là số lesson có state = `completed`.

**Validates: Requirements 2.6, 4.5**

### Property 6: Auto-next không vượt boundary playlist

*For any* vị trí bài học trong playlist (không phải bài cuối của chapter cuối), khi sự kiện `video ended` xảy ra, bài học kế tiếp phải là lesson liền kề trong cùng chapter, hoặc lesson đầu tiên của chapter tiếp theo nếu đã ở cuối chapter.

**Validates: Requirements 3.6**

### Property 7: Lazy loading chỉ scan đúng số chapter trong trang

*For any* lần gọi `scan_course(folder_id, offset, limit)`, số lượng lần gọi `GoogleDriveManager.list_files` đến các thư mục con (chapter) phải bằng đúng `min(limit, total_chapters - offset)` — không nhiều hơn.

**Validates: Requirements 7.9, 8.1**

### Property 8: Pagination load-more dùng đúng next_offset

*For any* trạng thái phân trang với `next_offset = N`, khi người dùng nhấn "Tải thêm chương", API call tiếp theo SHALL được gửi với `offset = N`.

**Validates: Requirements 8.3**

---

## Error Handling

| Tình huống | Hành vi |
|---|---|
| `scan-course` trả về 403 | Hiện toast "Phiên đăng nhập hết hạn, vui lòng kết nối lại Drive" + exit course mode |
| `scan-course` trả về 404 | Hiện toast "Không tìm thấy thư mục, vui lòng thử lại" |
| `scan-course` network error | Hiện toast lỗi, giữ nguyên state hiện tại (không crash) |
| Chapter không có video nào | Chapter bị loại khỏi response (backend logic), không hiển thị |
| Lồng tiếng thất bại (state = error) | Lesson icon đỏ, hiện message lỗi trong Study_Player, nút "Thử lại" |
| localStorage parse error | Xóa key hỏng, khởi tạo lại progress trống, không hiện lỗi cho user |
| Video ended + không có lesson tiếp theo | Hiện thông báo "Bạn đã hoàn thành khóa học!" trong Study_Player |
| SSE timeout / disconnect | Fallback: poll `GET /api/status/:jobId` mỗi 2s |

---

## Testing Strategy

### Unit Tests (example-based)

Tập trung vào các hành vi cụ thể:

- `find_matching_srt`: test với các fixture tên file cụ thể (exact match, prefix match, Vietnamese suffix priority)
- `scan_course` pagination slicing: test với folder có 0, 1, 5, 10 chapters; verify slice logic
- `ProgressTracker.loadProgress()`: test với localStorage hỏng → không throw, trả về state trống
- `CourseStudyComponent.enter()`: verify layout toggle (show courseStudyLayout, hide uploadSection)
- Authentication guard: call `scan-course` without token → verify 403
- Non-existent folder: call `scan-course` with bad folder_id → verify 404

### Property-Based Tests

Dùng thư viện **Hypothesis** (Python backend) và **fast-check** (JavaScript frontend).
Mỗi property test chạy tối thiểu **100 iterations**.

**Backend (Hypothesis):**

```python
# Property 2: SRT matching với Vietnamese suffix priority
# Feature: course-study-playlist, Property 2: srt matching prefers _vi/_vn suffix
@given(
    video_name=st.from_regex(r'[A-Za-z0-9 _-]{3,30}'),
    srt_suffix=st.sampled_from(['_vi', '_vn', '_VI', '_VN'])
)
def test_srt_matching_prefers_vietnamese(video_name, srt_suffix):
    base = video_name
    srts = [
        {'id': '1', 'name': f'{base}.srt'},           # generic match
        {'id': '2', 'name': f'{base}{srt_suffix}.srt'} # Vietnamese match
    ]
    result = find_matching_srt(f'{base}.mp4', srts)
    assert result['id'] == '2'

# Property 3: Pagination math
# Feature: course-study-playlist, Property 3: pagination metadata correctness
@given(
    total=st.integers(min_value=0, max_value=100),
    offset=st.integers(min_value=0, max_value=100),
    limit=st.integers(min_value=1, max_value=10)
)
def test_pagination_metadata_correctness(total, offset, limit):
    chapters_available = max(0, total - offset)
    expected_count = min(limit, chapters_available)
    expected_has_more = (offset + limit) < total
    expected_next_offset = offset + expected_count
    # verify with mocked GoogleDriveManager
    ...

# Property 7: Scan chỉ gọi list_files đúng số lần
# Feature: course-study-playlist, Property 7: lazy loading scans only paged chapters
@given(
    total_chapters=st.integers(min_value=1, max_value=20),
    offset=st.integers(min_value=0, max_value=19),
    limit=st.integers(min_value=1, max_value=10)
)
def test_scan_calls_only_paged_chapters(total_chapters, offset, limit):
    expected_scan_count = min(limit, max(0, total_chapters - offset))
    # mock list_files, count calls to chapter folders
    ...
```

**Frontend (fast-check):**

```javascript
// Property 4: Progress round-trip
// Feature: course-study-playlist, Property 4: progress localStorage round-trip
fc.assert(fc.property(
  fc.string(), // folderId
  fc.array(fc.record({ lessonKey: fc.string(), jobId: fc.uuid() }), { maxLength: 20 }),
  (folderId, lessons) => {
    const tracker = new ProgressTracker(folderId);
    lessons.forEach(({ lessonKey, jobId }) => tracker.markCompleted(lessonKey, jobId));
    const restored = tracker.loadProgress();
    return lessons.every(({ lessonKey, jobId }) =>
      restored.lessons[lessonKey]?.state === 'completed' &&
      restored.lessons[lessonKey]?.job_id === jobId
    );
  }
), { numRuns: 100 });

// Property 5: Progress bar ratio
// Feature: course-study-playlist, Property 5: progress bar matches completion ratio
fc.assert(fc.property(
  fc.array(fc.record({ state: fc.constantFrom('pending', 'completed', 'processing', 'error') }), { minLength: 1 }),
  (lessons) => {
    const completed = lessons.filter(l => l.state === 'completed').length;
    const ratio = computeProgressRatio(lessons);
    return ratio === completed / lessons.length;
  }
), { numRuns: 100 });

// Property 6: Auto-next navigation
// Feature: course-study-playlist, Property 6: auto-next respects playlist order
fc.assert(fc.property(
  fc.array(
    fc.record({ chapter_id: fc.uuid(), lessons: fc.array(fc.record({ video_id: fc.uuid() }), { minLength: 1 }) }),
    { minLength: 1 }
  ),
  (chapters) => {
    const manager = new PlaylistManager(chapters);
    // test every non-last position
    for (let ci = 0; ci < chapters.length; ci++) {
      for (let li = 0; li < chapters[ci].lessons.length; li++) {
        const isLastInChapter = li === chapters[ci].lessons.length - 1;
        const isLastChapter = ci === chapters.length - 1;
        if (isLastInChapter && isLastChapter) continue; // last lesson of last chapter
        const next = manager.getNextLesson(ci, li);
        if (isLastInChapter) {
          assert(next.chapterIndex === ci + 1 && next.lessonIndex === 0);
        } else {
          assert(next.chapterIndex === ci && next.lessonIndex === li + 1);
        }
      }
    }
    return true;
  }
), { numRuns: 100 });

// Property 8: Load-more uses correct next_offset
// Feature: course-study-playlist, Property 8: load-more passes next_offset to API
fc.assert(fc.property(
  fc.integer({ min: 0, max: 50 }), // next_offset
  (nextOffset) => {
    const spy = jest.fn().mockResolvedValue({ chapters: [], has_more: false, next_offset: nextOffset, total_chapters: nextOffset });
    const component = new CourseStudyComponent({ scanCourse: spy });
    component.state.nextOffset = nextOffset;
    component.loadMoreChapters();
    expect(spy).toHaveBeenCalledWith(expect.any(String), nextOffset, 1);
    return true;
  }
), { numRuns: 100 });
```

### Integration Tests

- `GET /api/drive/scan-course` với Drive thật (hoặc mock service): verify full JSON shape, response time < 5s với limit=1
- SSE stream: verify events flow từ `process_drive_job` qua `ProgressManager` đến client
- End-to-end: enter course mode → load chapter → click lesson → process → play → auto-next → progress saved
