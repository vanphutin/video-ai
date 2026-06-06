# Tài liệu Yêu cầu

## Giới thiệu

Tính năng **Chế độ học tập theo playlist (Course Study Playlist Mode)** cho phép người dùng VidLearn AI
chọn một thư mục CHA trên Google Drive, nơi mỗi thư mục con đại diện cho một "chương" học tập.
Hệ thống sẽ quét đệ quy toàn bộ cấu trúc này, ghép đôi video với file phụ đề (.srt) tương ứng,
và hiển thị dưới dạng playlist nhiều chương — tương tự YouTube Playlist.
Người dùng có thể phát từng bài, yêu cầu lồng tiếng AI, và theo dõi tiến trình học tập của mình.

## Bảng chú giải (Glossary)

- **CourseStudyMode**: Chế độ học tập toàn màn hình trong VidLearn AI, khởi động từ sự kiện `vidlearn:enterCourseMode`.
- **Playlist_Manager**: Module frontend (JS) chịu trách nhiệm dựng cây thư mục, quản lý trạng thái bài học, và điều phối giữa UI và API.
- **Drive_Scanner**: Logic backend (Python) duyệt đệ quy thư mục CHA trên Google Drive để trả về cấu trúc chương/bài học.
- **Chapter**: Thư mục con trực tiếp trong thư mục CHA; đại diện cho một chủ đề học tập.
- **Lesson**: Một cặp file (video + .srt tương ứng) nằm trong một Chapter. Lesson là đơn vị học tập nhỏ nhất.
- **Lesson_State**: Trạng thái của một Lesson: `pending` (chưa xử lý), `processing` (đang lồng tiếng), `completed` (đã xong), `error` (lỗi).
- **Study_Sidebar**: Panel bên trái trong CourseStudyMode, hiển thị danh sách Chapter và Lesson dạng cây có thể thu gọn.
- **Study_Player**: Panel chính bên phải trong CourseStudyMode, hiển thị video/audio đã lồng tiếng và bảng ghi chú AI.
- **Progress_Tracker**: Module lưu trữ cục bộ (localStorage) trạng thái hoàn thành của từng Lesson theo `folderId`.
- **API_Drive_Scan**: Endpoint mới `GET /api/drive/scan-course?folder_id=xxx&offset=n&limit=k` trả về cấu trúc Chapter/Lesson theo trang.
- **Lazy_Loader**: Logic frontend trong Playlist_Manager chịu trách nhiệm gọi API từng trang và nối tiếp chapter vào Study_Sidebar.
- **Pagination_Meta**: Metadata phân trang trong response của API_Drive_Scan: `total_chapters`, `has_more`, `next_offset`.

---

## Yêu cầu

### Yêu cầu 1: Quét cấu trúc khóa học từ Google Drive

**User Story:** Là một người học, tôi muốn chọn một thư mục CHA trên Google Drive, để hệ thống tự động nhận diện toàn bộ cấu trúc chương/bài học bên trong.

#### Tiêu chí chấp nhận

1. WHEN người dùng nhấn nút "Vào chế độ học", THE Drive_Scanner SHALL gọi `GET /api/drive/scan-course?folder_id={id}` để quét cấu trúc thư mục CHA.
2. THE Drive_Scanner SHALL trả về danh sách Chapter, trong đó mỗi Chapter chứa danh sách Lesson với các trường: `video_id`, `video_name`, `srt_id`, `srt_name`, `duration_ms`.
3. WHEN thư mục con chứa nhiều file video, THE Drive_Scanner SHALL tạo một Lesson riêng biệt cho mỗi cặp (video, srt) được ghép đôi theo tên file.
4. IF thư mục CHA không chứa thư mục con nào, THEN THE Drive_Scanner SHALL trả về danh sách rỗng và Playlist_Manager SHALL hiển thị thông báo "Thư mục này không có chương học nào".
5. IF một thư mục con không chứa file video nào, THEN THE Drive_Scanner SHALL bỏ qua thư mục đó và ghi log cảnh báo.
6. THE Drive_Scanner SHALL hỗ trợ các định dạng video: `.mp4`, `.mkv`, `.mov`, `.avi`.
7. THE Drive_Scanner SHALL ghép đôi file `.srt` với video dựa trên độ tương đồng tên file cao nhất, ưu tiên file có hậu tố `_vi`, `_vn`.

---

### Yêu cầu 2: Hiển thị Playlist dạng cây nhiều chương

**User Story:** Là một người học, tôi muốn thấy toàn bộ cấu trúc khóa học dưới dạng cây có thể thu gọn, để dễ dàng điều hướng giữa các chương và bài học.

#### Tiêu chí chấp nhận

1. THE Playlist_Manager SHALL hiển thị Study_Sidebar với danh sách Chapter dạng cây có thể thu gọn/mở rộng.
2. WHEN người dùng nhấp vào tiêu đề Chapter, THE Study_Sidebar SHALL thu gọn hoặc mở rộng danh sách Lesson bên trong.
3. THE Study_Sidebar SHALL hiển thị mỗi Lesson với: tên bài học, thời lượng (định dạng `mm:ss` hoặc `h:mm:ss`), và icon trạng thái tương ứng với Lesson_State.
4. WHILE Lesson có trạng thái `completed`, THE Study_Sidebar SHALL hiển thị icon màu xanh lá (emerald) cho bài học đó.
5. WHILE Lesson có trạng thái `processing`, THE Study_Sidebar SHALL hiển thị icon spinner hoạt ảnh màu vàng.
6. THE Playlist_Manager SHALL hiển thị tổng số bài học và số bài đã hoàn thành trong phần tiêu đề sidebar (ví dụ: "3/12 bài").
7. WHEN người dùng vào CourseStudyMode, THE Playlist_Manager SHALL tự động mở rộng Chapter đầu tiên nếu không có bài học nào đang active.

---

### Yêu cầu 3: Phát bài học và lồng tiếng AI tự động

**User Story:** Là một người học, tôi muốn nhấn vào một bài học để xem video đã lồng tiếng AI, và nếu chưa có thì hệ thống tự động xử lý, để tôi không cần thao tác thêm.

#### Tiêu chí chấp nhận

1. WHEN người dùng nhấp vào một Lesson có `Lesson_State = completed`, THE Study_Player SHALL tải và phát file kết quả ngay lập tức.
2. WHEN người dùng nhấp vào một Lesson có `Lesson_State = pending`, THE Playlist_Manager SHALL tự động gửi yêu cầu lồng tiếng đến `POST /api/drive/process` cho cặp (video, srt) tương ứng.
3. WHILE Lesson đang ở trạng thái `processing`, THE Study_Player SHALL hiển thị Study_ProgressView với thanh tiến trình và danh sách bước (phân tích → dịch → TTS → âm thanh → ghép video).
4. WHEN quá trình lồng tiếng hoàn tất, THE Playlist_Manager SHALL tự động cập nhật `Lesson_State` thành `completed` và phát bài học.
5. IF quá trình lồng tiếng thất bại, THEN THE Playlist_Manager SHALL cập nhật `Lesson_State` thành `error` và hiển thị thông báo lỗi trong Study_Player.
6. WHEN một Lesson đang phát kết thúc (video `ended`), THE Playlist_Manager SHALL tự động chuyển đến Lesson tiếp theo trong cùng Chapter, hoặc sang Chapter tiếp theo nếu đã là bài cuối.
7. THE Study_Player SHALL hiển thị nút "Tải bài học" để tải file kết quả của Lesson đang phát.

---

### Yêu cầu 4: Theo dõi tiến trình học tập (Progress Tracking)

**User Story:** Là một người học, tôi muốn hệ thống ghi nhớ các bài học tôi đã xem, để tôi có thể tiếp tục từ nơi dừng lại sau khi đóng trình duyệt.

#### Tiêu chí chấp nhận

1. WHEN người dùng hoàn thành một Lesson (video kết thúc hoặc đã lồng tiếng xong), THE Progress_Tracker SHALL lưu trạng thái `completed` vào localStorage với key `vidlearn_progress_{folderId}`.
2. WHEN người dùng vào CourseStudyMode cho cùng một `folderId`, THE Progress_Tracker SHALL khôi phục trạng thái đã lưu và hiển thị chính xác các bài đã hoàn thành.
3. THE Progress_Tracker SHALL lưu `job_id` của các Lesson đã hoàn thành để Study_Player có thể tải lại kết quả mà không cần xử lý lại.
4. IF dữ liệu localStorage bị hỏng hoặc không hợp lệ, THEN THE Progress_Tracker SHALL xóa dữ liệu đó và khởi tạo lại trạng thái ban đầu mà không hiển thị lỗi cho người dùng.
5. THE Playlist_Manager SHALL hiển thị số bài đã hoàn thành và tổng số bài dưới dạng thanh tiến trình ở đầu Study_Sidebar.

---

### Yêu cầu 5: Tạo ghi chú học tập AI cho từng bài

**User Story:** Là một người học, tôi muốn AI tự động tạo bản tóm tắt và câu hỏi ôn tập sau mỗi bài học, để củng cố kiến thức mà không cần ghi chép thủ công.

#### Tiêu chí chấp nhận

1. WHEN một Lesson chuyển sang `Lesson_State = completed`, THE Study_Player SHALL hiển thị nút "Tạo tài liệu ôn tập" trong panel Study_Player.
2. WHEN người dùng nhấn nút "Tạo tài liệu ôn tập", THE Study_Player SHALL gọi API học tập hiện có (learning_ai) với `job_id` của Lesson đó và hiển thị kết quả trong Study_Player mà không rời trang.
3. THE Study_Player SHALL hiển thị ghi chú AI bao gồm: tóm tắt nội dung, thuật ngữ kỹ thuật, và câu hỏi ôn tập trong panel bên phải.
4. WHILE ghi chú AI đang được tải, THE Study_Player SHALL hiển thị trạng thái loading trong panel ghi chú.
5. IF API tạo ghi chú thất bại, THEN THE Study_Player SHALL hiển thị thông báo lỗi trong panel ghi chú và cho phép người dùng thử lại.

---

### Yêu cầu 6: Điều hướng và thoát khỏi CourseStudyMode

**User Story:** Là một người học, tôi muốn dễ dàng thoát khỏi chế độ học và quay về màn hình chính, để có thể tiếp tục xử lý các video khác.

#### Tiêu chí chấp nhận

1. THE Playlist_Manager SHALL hiển thị nút "Quay lại explorer" ở đầu Study_Sidebar trong CourseStudyMode.
2. WHEN người dùng nhấn "Quay lại explorer", THE Playlist_Manager SHALL ẩn `#courseStudyLayout` và hiển thị lại `#uploadSection` với trạng thái Drive Explorer như trước khi vào CourseStudyMode.
3. THE Playlist_Manager SHALL lắng nghe sự kiện `vidlearn:enterCourseMode` để kích hoạt CourseStudyMode với dữ liệu `{ videos, srts, folderName, folderId }` từ DriveComponent.
4. WHEN người dùng đang ở CourseStudyMode và tải lại trang, THE Playlist_Manager SHALL trở về trạng thái mặc định (không tự động vào CourseStudyMode).
5. WHERE người dùng đang ở trên thiết bị có màn hình nhỏ hơn 1024px, THE Study_Sidebar SHALL hiển thị ở trên cùng thay vì bên trái, và Study_Player SHALL hiển thị bên dưới.

---

### Yêu cầu 7: API endpoint quét cấu trúc khóa học (phân trang theo chapter)

**User Story:** Là một developer tích hợp, tôi muốn có một API endpoint chuyên dụng để truy vấn cấu trúc chương/bài học từ một thư mục Google Drive theo từng trang, để frontend có thể dựng playlist mà không phải chờ toàn bộ dữ liệu khi thư mục có hàng trăm chương.

#### Tiêu chí chấp nhận

1. THE API_Drive_Scan SHALL cung cấp endpoint `GET /api/drive/scan-course?folder_id={id}&offset={n}&limit={k}` trả về HTTP 200 với cấu trúc JSON chứa danh sách Chapter theo trang.
2. THE API_Drive_Scan SHALL hỗ trợ tham số `offset` (mặc định: `0`) và `limit` (mặc định: `1`, tối đa: `10`) để chỉ định vị trí bắt đầu và số lượng Chapter cần lấy trong một lần gọi.
3. THE API_Drive_Scan SHALL trả về mỗi Chapter với các trường: `chapter_id` (folder id), `chapter_name`, `lesson_count`, và mảng `lessons`.
4. THE API_Drive_Scan SHALL trả về mỗi Lesson với các trường: `video_id`, `video_name`, `srt_id` (nullable), `srt_name` (nullable), `duration_ms` (nullable).
5. THE API_Drive_Scan SHALL trả về thêm metadata phân trang: `total_chapters` (tổng số thư mục con), `has_more` (boolean — còn chapter chưa tải), `next_offset` (offset cho lần gọi tiếp theo).
6. IF người dùng chưa xác thực Google Drive, THEN THE API_Drive_Scan SHALL trả về HTTP 403 với message `"User is not authenticated with Google Drive"`.
7. IF `folder_id` không tồn tại hoặc không có quyền truy cập, THEN THE API_Drive_Scan SHALL trả về HTTP 404 với message mô tả lỗi.
8. THE API_Drive_Scan SHALL hoàn thành trong vòng 5 giây cho mỗi lần gọi với `limit=1` và thư mục con có tối đa 30 file.
9. THE API_Drive_Scan SHALL chỉ list files của các thư mục con nằm trong trang hiện tại — không quét toàn bộ thư mục CHA trước.

---

### Yêu cầu 8: Lazy loading chapter trong Study_Sidebar

**User Story:** Là một người học, khi khóa học có rất nhiều chương, tôi muốn hệ thống chỉ tải một chương đầu tiên ngay lập tức, rồi cho tôi nhấn nút để tải thêm từng chương một, để tôi không phải chờ lâu khi vào chế độ học.

#### Tiêu chí chấp nhận

1. WHEN người dùng vào CourseStudyMode, THE Playlist_Manager SHALL chỉ tải chapter đầu tiên (`offset=0, limit=1`) và hiển thị ngay trong Study_Sidebar mà không chờ toàn bộ playlist.
2. IF `has_more = true` trong response đầu tiên, THEN THE Study_Sidebar SHALL hiển thị nút "Tải thêm chương" ở cuối danh sách chapter.
3. WHEN người dùng nhấn "Tải thêm chương", THE Playlist_Manager SHALL gọi API với `offset = next_offset` và `limit=1`, sau đó nối tiếp chapter mới vào cuối Study_Sidebar.
4. WHILE đang tải chapter mới, THE nút "Tải thêm chương" SHALL hiển thị trạng thái loading (spinner) và bị vô hiệu hóa để tránh gọi API trùng lặp.
5. WHEN chapter mới được tải xong, THE Playlist_Manager SHALL tự động mở rộng chapter vừa tải nếu đây là chapter đầu tiên trong toàn bộ playlist.
6. WHEN tất cả chapter đã được tải (`has_more = false`), THE Study_Sidebar SHALL ẩn nút "Tải thêm chương".
7. THE Study_Sidebar SHALL hiển thị thông tin tổng quan ngay từ đầu: tổng số chương (`total_chapters`) và tổng số bài đã biết, cập nhật dần khi có thêm chapter được tải.
8. IF người dùng thoát CourseStudyMode rồi vào lại cùng `folderId`, THE Playlist_Manager SHALL bắt đầu lại từ chapter đầu tiên (không cache cấu trúc playlist giữa các phiên).
