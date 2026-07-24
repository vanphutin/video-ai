# YouTube Vietnamese Audio — local extension

Extension Chrome/Edge Manifest V3 này dùng backend của `video-sub-ai` để tạo audio tiếng Việt và phát đồng bộ ngay trên trang xem YouTube.

## Chạy backend

Từ thư mục project, kích hoạt môi trường Python của bạn rồi chạy:

```powershell
pip install -r backend/requirements.txt
python backend/main.py
```

Backend mặc định chạy tại `http://127.0.0.1:8000`. Project vẫn cần các API key/cấu hình mà pipeline dịch hiện tại đang sử dụng.

## Cài extension local

1. Mở `chrome://extensions` (Chrome) hoặc `edge://extensions` (Edge).
2. Bật **Developer mode**.
3. Chọn **Load unpacked**.
4. Chọn thư mục `youtube-vietnamese-audio-extension` này.
5. Mở hoặc tải lại một URL dạng `https://www.youtube.com/watch?v=...`.

## Sử dụng

1. Chọn dịch vụ TTS và giọng đọc ở bảng phía dưới bên phải. Azure TTS là mặc định.
2. Bấm **Tạo audio Việt** và chờ pipeline hoàn tất.
3. Audio tự phát khi sẵn sàng; video gốc được mute. Nút bật/tắt sẽ khôi phục trạng thái mute ban đầu của video.
4. Play, pause, tua và đổi tốc độ trực tiếp bằng YouTube player; extension tự đồng bộ audio.

Trong **Cấu hình backend**, có thể đổi cổng local nếu backend không chạy ở cổng 8000. Vì lý do an toàn, extension chỉ chấp nhận `localhost` hoặc `127.0.0.1`.

Các lựa chọn TTS hiện có:

- **Azure TTS (mặc định):** Nam Minh, Hoài My.
- **Edge TTS:** Nam Minh, Hoài My.
- **OpenAI TTS:** Alloy, Echo, Fable, Onyx, Nova, Shimmer.

Azure cần `AZURE_SPEECH_KEY` và có thể cấu hình `AZURE_SPEECH_REGION` (mặc định `eastasia`) trong môi trường backend. OpenAI cần API key tương ứng. Khi một engine gặp lỗi, extension hiển thị lỗi của job và không tự âm thầm chuyển sang engine khác.

## Giới hạn hiện tại

- Backend phải luôn chạy trong lúc tạo và tải audio.
- Tốc độ tạo phụ thuộc độ dài video, subtitle YouTube và dịch vụ dịch/TTS.
- Đây là audio phủ cục bộ trong trình duyệt, không sửa hoặc đăng audio lên YouTube.
- Nếu YouTube không có subtitle phù hợp để backend tải, job có thể thất bại và lỗi sẽ hiện trên bảng điều khiển.
