# Kế hoạch nâng cấp giọng đọc TTS — Free/Paid, một người nói, tối ưu Việt–Anh

## 0. Trạng thái tài liệu

- Loại tài liệu: kế hoạch kỹ thuật sẵn sàng để triển khai.
- Phạm vi: backend, frontend web, YouTube extension, API/job/database và kiểm thử.
- Đối tượng sử dụng hiện tại: cá nhân, sinh viên, video công nghệ/giáo dục có một người nói.
- Mục tiêu ưu tiên: rõ, mượt, tự nhiên, đọc đúng thuật ngữ tiếng Anh và không phát sinh chi phí ngoài lựa chọn của user.
- Ngày lập kế hoạch: 2026-07-24.
- Tài liệu này chưa thực hiện thay đổi code chức năng.

## 1. Goal

Nâng pipeline giọng đọc hiện tại thành hệ thống TTS có hai chế độ do user chủ động chọn:

1. **Free**
   - Chỉ sử dụng Edge TTS.
   - Không được tự động gọi Azure hoặc OpenAI.
   - Không phát sinh chi phí TTS.
   - Vẫn phải được hưởng toàn bộ cải tiến về chuẩn hóa tiếng Việt, thuật ngữ tiếng Anh, gộp câu, đồng bộ, time-stretch giữ pitch và mastering.

2. **Paid**
   - User phải chủ động chọn và xác nhận dự toán trước khi chạy.
   - Cho phép chọn `Auto`, `Azure` hoặc `OpenAI`.
   - `Auto` chọn một provider/voice chính cho toàn bộ video theo chất lượng, capability và trần chi phí.
   - Không được vượt trần chi phí đã xác nhận.

Đầu ra cần đạt:

- Một voice chính nhất quán trên toàn video.
- Lời đọc tiếng Việt tự nhiên, không bị cảm giác ghép từng subtitle.
- Thuật ngữ tiếng Anh, từ viết tắt, command, URL, tên file và tên công nghệ được giữ nguyên và đọc đúng.
- Không làm thay đổi cao độ khi ép khớp thời lượng.
- Không âm thầm thay câu lỗi bằng khoảng lặng.
- Backend, frontend, extension và job/API cũ tiếp tục hoạt động.

## 2. Assumptions / constraints

### 2.1. Các quyết định đã chốt

- Video hiện tại chỉ có **một người nói**.
- Không triển khai speaker diarization.
- Không triển khai nhiều voice trong cùng một video.
- Không triển khai voice cloning.
- Loại nội dung chính là công nghệ/giáo dục.
- Nội dung có nhiều thuật ngữ tiếng Anh cần giữ nguyên và đọc trôi chảy trong câu tiếng Việt.
- Tự nhận diện thuật ngữ được kết hợp với từ điển cá nhân; từ điển cá nhân có độ ưu tiên cao nhất.
- Không đặt giới hạn cứng cho thời gian xử lý; ưu tiên chất lượng.
- User tự chọn Free hoặc Paid trước mỗi job.
- Paid có trần chi phí và không được tự ý chạy vượt trần.
- Phải giữ tương thích với backend, web frontend, YouTube extension, API và dữ liệu job cũ.
- Nghiệm thu bao gồm cả nghe A/B và chỉ số kỹ thuật.

### 2.2. Non-goals

- Nhận diện hoặc phân vai nhiều người nói.
- Nhân bản giọng.
- Realtime streaming TTS từng token.
- Tự động mua quota hoặc thay đổi billing của provider.
- Tự động chuyển từ Free sang Paid.
- Xây dựng mô hình TTS riêng hoặc huấn luyện model.
- Dịch vụ multi-tenant, thanh toán cho nhiều user hoặc marketplace giọng đọc.

### 2.3. Ràng buộc an toàn và bảo mật

- Không commit API key hoặc secret thật.
- Credential hiện có trong file môi trường phải được rotate trước khi phát hành thay đổi.
- Log không được chứa API key, toàn bộ request nhạy cảm hoặc nội dung dài không cần thiết.
- Dự toán chi phí phải được backend xác nhận; không tin dữ liệu tính phí do client gửi.
- Mọi thay đổi database phải additive và đọc được bản ghi cũ.

## 3. Research — hiện trạng repository

### 3.1. Modules/subprojects liên quan

- Backend FastAPI: `backend/`
- Frontend React + TypeScript + Vite: `frontend/`
- YouTube browser extension: `youtube-vietnamese-audio-extension/`
- Job data và TTS cache: `backend/data/`

### 3.2. Key files/paths

- Pipeline chính: `backend/services/pipeline.py`
- Provider TTS hiện tại: `backend/services/tts_engine.py`
- Chuẩn hóa câu đọc/thuật ngữ: `backend/services/speech_utils.py`
- Sinh SSML: `backend/services/tts_ssml.py`
- Ghép timeline audio: `backend/services/audio_builder.py`
- Phát hiện thuật ngữ: `backend/services/it_term_discovery.py`
- Cache RAM: `backend/utils/cache.py`
- Theo dõi chi phí: `backend/utils/cost_tracker.py`
- Constants/concurrency: `backend/config/constants.py`
- Job model: `backend/models/domain.py`
- Request model: `backend/models/requests.py`
- Job repository/database: `backend/repositories/job_repository.py`, `backend/core/database.py`
- Upload API: `backend/routers/upload.py`
- YouTube API: `backend/routers/youtube.py`
- Processing/change voice API: `backend/routers/processing.py`
- Frontend voice catalog: `frontend/src/utils/voices.ts`
- Frontend voice selector: `frontend/src/components/TTSVoiceSelector.tsx`
- Home/YouTube screens: `frontend/src/pages/HomePage.tsx`, `frontend/src/pages/YouTubePage.tsx`
- Queue settings: `frontend/src/components/QueuePanel.tsx`
- Frontend contracts: `frontend/src/types/index.ts`, `frontend/src/types/queue.ts`
- Extension UI/API call: `youtube-vietnamese-audio-extension/content.js`

### 3.3. Entrypoints

- Upload local file/SRT: `POST` qua `backend/routers/upload.py`.
- YouTube URL: `POST /api/youtube/process`.
- Drive flow: request model trong `backend/models/requests.py`.
- Change voice: `POST /api/jobs/{job_id}/change-voice`.
- Job execution: `ProcessingPipeline.process`.
- Frontend Home, YouTube, Queue và lịch sử job.
- YouTube extension gửi `tts_engine` và `tts_voice` trực tiếp.

### 3.4. Hiện trạng TTS

- Engine hiện có: Edge, Azure, OpenAI.
- Mặc định trong nhiều flow vẫn không thống nhất:
  - Backend thường mặc định `edge`.
  - Một số frontend state mặc định Edge/HoaiMy.
  - Voice utility khai báo Azure/NamMinh làm default.
  - Extension mặc định Azure.
- TTS chạy song song với `MAX_PARALLEL_TTS_REQUESTS = 5`.
- Cache có RAM và disk.
- Cache key hiện dựa trên text, engine, voice, preserved terms và một version string.
- Pipeline tạo TTS theo từng subtitle được rewrite.
- Audio builder normalize từng đoạn, tăng tốc đoạn dài và đặt lên timeline.
- OpenAI adapter hiện gọi model `tts-1`.
- Azure sử dụng SSML.
- Edge hiện được truyền custom SSML dù thư viện Edge không còn hỗ trợ custom SSML tự do.
- Khi một segment lỗi và không bật strict mode, pipeline có thể thay bằng silence.

### 3.5. Những lỗi/chất lượng kỹ thuật cần xử lý đầu tiên

- `backend/services/tts_engine.py` có nhiều định nghĩa `detect_language`.
- `backend/services/speech_utils.py` có các hàm trùng lặp.
- Nhiều literal tiếng Việt có biểu hiện sai encoding/mojibake.
- Nhận diện ngôn ngữ đang áp dụng cho cả câu, chưa nhận diện span Việt–Anh.
- Catalog provider/voice bị hard-code tại nhiều client.
- Audio speed fallback thay frame rate và có thể làm thay đổi pitch.
- Normalize từng segment với headroom rất sát 0 dB làm âm lượng thiếu ổn định.
- Nối toàn bộ raw audio trong RAM không phù hợp video dài.
- Fallback chưa phân biệt lỗi transient, quota, invalid request và lỗi vĩnh viễn.
- Cache key chưa bao gồm đầy đủ model, rate, pitch, style, glossary version và pipeline version.

### 3.6. Ràng buộc provider đã xác minh

- OpenAI Audio API hỗ trợ `gpt-4o-mini-tts`, instructions và nhiều voice mới hơn `tts-1`.
- Azure TTS hỗ trợ SSML để điều chỉnh ngôn ngữ, pronunciation, rate, pitch và volume.
- `edge-tts` chỉ nên dùng voice/rate/pitch/volume do thư viện hỗ trợ; custom SSML không còn là contract được hỗ trợ.
- Nguồn tham khảo:
  - https://platform.openai.com/docs/api-reference/audio
  - https://learn.microsoft.com/en-us/azure/ai-services/speech-service/text-to-speech
  - https://learn.microsoft.com/en-us/azure/ai-services/speech-service/speech-synthesis-markup
  - https://github.com/rany2/edge-tts

## 4. Analysis

### 4.1. Options

#### Option A — Chỉ sửa lỗi pipeline hiện tại

- Sửa encoding, SSML, model OpenAI và audio builder.
- Ưu điểm: nhanh, ít file mới.
- Nhược điểm: engine contract tiếp tục rải rác; khó bảo đảm Free/Paid và budget; khó test lâu dài.

#### Option B — Thêm Free/Paid nhưng giữ `tts_engine.py` nguyên khối

- Thêm trường tier/budget và điều kiện trong service hiện tại.
- Ưu điểm: ít refactor hơn.
- Nhược điểm: file provider tiếp tục phình lớn; logic retry, cache, cost và capability khó cô lập.

#### Option C — Provider adapters + speech planner + policy Free/Paid

- Tách provider adapter, registry, router, budget guard, glossary renderer và audio mastering.
- Giữ API cũ qua lớp compatibility.
- Ưu điểm: rõ contract, test được, không gọi nhầm Paid, dễ nâng model/provider sau này.
- Nhược điểm: nhiều bước triển khai hơn và cần migration additive.

### 4.2. Decision

- Chọn **Option C**.
- Lý do:
  - Free/Paid là ranh giới liên quan trực tiếp đến tiền nên phải được mô hình hóa thành policy, không chỉ là một dropdown.
  - Chất lượng Việt–Anh cần renderer khác nhau cho Edge, Azure và OpenAI.
  - Một provider/voice chính trên mỗi video giúp âm sắc nhất quán.
  - Speech planner giải quyết độ mượt tốt hơn việc chỉ đổi model.
  - Adapter/provider registry giảm hard-code giữa backend, frontend và extension.

### 4.3. Open questions

- Không còn câu hỏi bắt buộc.
- Model/voice Paid mặc định không hard-code vĩnh viễn trong kế hoạch; registry phải cho phép cấu hình và benchmark trước khi đặt default.

## 5. Q&A results

### 5.1. Outcome/acceptance criteria

- Nâng cấp toàn diện.
- Cân bằng chất lượng, tốc độ và chi phí.
- Tối ưu video công nghệ/giáo dục.
- Đọc rõ tiếng Việt và thuật ngữ tiếng Anh.
- Có benchmark A/B và chỉ số kỹ thuật.

### 5.2. Scope boundaries

- Một người nói, một voice chính trong một video.
- Free hoặc Paid do user chọn.
- Không voice cloning.
- Không diarization.

### 5.3. Constraints

- Dùng cá nhân cho sinh viên.
- Free phải thực sự không phát sinh phí.
- Paid phải có dự toán và giới hạn.
- Không giới hạn cứng thời gian xử lý.
- Giữ tương thích tất cả flow hiện có.

### 5.4. Decisions

- Free = Edge only.
- Paid = Auto/Azure/OpenAI.
- Từ điển cá nhân ưu tiên hơn glossary tự động.
- Paid Auto chọn provider một lần cho toàn job; không đổi giọng giữa các segment.
- Có thể fallback giữa provider theo policy nhưng không được làm thay đổi tier hoặc vượt budget.

## 6. Kiến trúc mục tiêu

```text
Video/SRT/YouTube
       |
       v
Translation + voiceover rewrite
       |
       v
Text normalization + technical term discovery
       |
       v
Personal pronunciation lexicon override
       |
       v
Speech planner: group subtitles into coherent chunks
       |
       v
TTS policy
  - Free: Edge only
  - Paid: Auto/Azure/OpenAI + budget guard
       |
       v
Provider adapter: render input for selected provider
       |
       v
Synthesis + cache + retry/fallback policy
       |
       v
Duration fit without pitch change
       |
       v
Timeline builder + loudness mastering + background ducking
       |
       v
MP3/WAV/MP4 + quality/cost report
```

## 7. Domain model và API contract

### 7.1. Enum/type mới

```python
TTSTier = Literal["free", "paid"]
TTSEngine = Literal["edge", "azure", "openai", "auto"]
BudgetBehavior = Literal["stop", "fallback_free"]
TTSQualityProfile = Literal["balanced", "highest"]
```

### 7.2. Request contract mới

Các field mới đều optional để giữ tương thích:

```json
{
  "tts_tier": "free",
  "tts_engine": "edge",
  "tts_voice": "vi-VN-NamMinhNeural",
  "tts_quality_profile": "balanced",
  "max_tts_cost": 0,
  "budget_behavior": "stop",
  "allow_free_fallback": false,
  "pronunciation_profile_id": null
}
```

Paid Auto:

```json
{
  "tts_tier": "paid",
  "tts_engine": "auto",
  "tts_voice": null,
  "tts_quality_profile": "highest",
  "max_tts_cost": 0.5,
  "budget_behavior": "fallback_free",
  "allow_free_fallback": true,
  "pronunciation_profile_id": "default"
}
```

### 7.3. Validation rules bắt buộc

- `tts_tier=free`:
  - Chỉ chấp nhận `tts_engine=edge`.
  - `max_tts_cost` phải bằng `0` hoặc `null`.
  - Backend tuyệt đối không gọi Azure/OpenAI.
- `tts_tier=paid`:
  - Chấp nhận `auto`, `azure`, `openai`.
  - `max_tts_cost` phải lớn hơn `0`.
  - Phải có estimate được xác nhận hoặc confirmation token.
- `tts_engine=auto` chỉ hợp lệ trong Paid.
- `allow_free_fallback=true` chỉ cho phép Paid fallback xuống Edge; không cho phép Free nâng lên Paid.
- Voice phải thuộc registry của engine đã chọn.

### 7.4. Backward compatibility

- Request cũ có `tts_engine=edge` và không có `tts_tier` → suy ra `free`.
- Request cũ có `tts_engine=azure|openai` → suy ra `paid`.
- Với request Paid cũ không có budget:
  - Các flow nội bộ/job đã tồn tại tiếp tục chạy theo compatibility mode.
  - Request mới từ UI phải đi qua estimate/confirmation.
- Không xóa cột hoặc đổi nghĩa field cũ.
- Response cũ giữ nguyên; field mới được thêm tùy chọn.

### 7.5. Endpoint mới

#### `GET /api/tts/capabilities`

Trả:

- Tiers.
- Provider/model/voice đang khả dụng.
- Capability Việt–Anh.
- Provider có key/config hợp lệ hay không.
- Rate/pitch/style hỗ trợ.
- Giá cấu hình dùng để estimate.

Không trả secret.

#### `POST /api/tts/estimate`

Input:

- Nguồn job hoặc text đã chuẩn bị.
- Tier/engine/profile.
- Voice.
- Budget.

Output:

```json
{
  "estimate_id": "uuid",
  "tier": "paid",
  "selected_engine": "azure",
  "selected_model": "configured-model",
  "character_count": 12345,
  "estimated_cost": 0.18,
  "currency": "USD",
  "expires_at": "ISO-8601",
  "confirmation_token": "signed-short-lived-token"
}
```

#### Pronunciation profile endpoints

- `GET /api/tts/pronunciations`
- `POST /api/tts/pronunciations`
- `PATCH /api/tts/pronunciations/{id}`
- `DELETE /api/tts/pronunciations/{id}`
- `POST /api/tts/preview`

### 7.6. Database migration

Thêm nullable/default columns vào job metadata/table:

- `tts_tier TEXT`
- `tts_model TEXT`
- `tts_quality_profile TEXT`
- `max_tts_cost REAL`
- `estimated_tts_cost REAL`
- `actual_tts_cost REAL`
- `budget_behavior TEXT`
- `allow_free_fallback INTEGER`
- `pronunciation_profile_id TEXT`
- `tts_pipeline_version TEXT`

Thêm bảng:

```text
pronunciation_entries
- id
- profile_id
- term
- normalized_term
- language
- pronunciation
- pronunciation_type
- case_sensitive
- priority
- enabled
- created_at
- updated_at
```

Migration phải:

- Idempotent.
- Không sửa/xóa dữ liệu job cũ.
- Backfill tier theo engine khi đọc hoặc qua migration nhẹ.
- Có test mở database cũ rồi migrate.

## 8. Thiết kế provider layer

### 8.1. Cấu trúc file dự kiến

```text
backend/services/tts/
  __init__.py
  models.py
  registry.py
  policy.py
  budget.py
  cache_key.py
  errors.py
  providers/
    base.py
    edge.py
    azure.py
    openai.py
```

### 8.2. Provider interface

```python
class TTSProvider(Protocol):
    name: str

    async def synthesize(
        self,
        request: SynthesisRequest,
    ) -> SynthesisResult:
        ...

    def estimate_cost(self, request: SynthesisRequest) -> Decimal:
        ...

    def validate_voice(self, voice: str | None) -> str:
        ...
```

`SynthesisRequest` chứa:

- Clean text.
- Provider-rendered text/SSML/instructions.
- Voice/model.
- Language spans.
- Style.
- Rate/pitch/volume hợp lệ.
- Timeout.
- Idempotency/cache metadata.

`SynthesisResult` chứa:

- Audio bytes/AudioSegment.
- Provider/model/voice thực tế.
- Duration.
- Character count.
- Actual/estimated cost.
- Retry/fallback metadata.

### 8.3. Edge adapter

- Chỉ nhận plain text đã chuẩn hóa.
- Dùng tham số `voice`, `rate`, `pitch`, `volume` chính thức.
- Không truyền custom SSML.
- Không gọi cost tracker với chi phí trả phí.
- Không được sử dụng làm cớ để gọi provider Paid khi lỗi trong Free.

### 8.4. Azure adapter

- Render SSML riêng.
- Escape XML an toàn.
- Hỗ trợ `<lang>` cho span tiếng Anh khi voice/capability tương thích.
- Dùng lexicon/pronunciation SSML hợp lệ theo capability.
- Chọn output format cố định phù hợp pipeline để giảm transcoding.
- Phân loại cancellation/error code.

### 8.5. OpenAI adapter

- Model lấy từ registry/config; không hard-code `tts-1`.
- Dùng `instructions` cho phong cách: rõ, bình tĩnh, giọng giảng giải, giữ nhịp tự nhiên.
- Không đưa SSML vào input.
- Voice phải được benchmark với tiếng Việt và Việt–Anh.
- Theo dõi character/request cost theo pricing config có version.

## 9. Free/Paid policy và budget guard

### 9.1. Policy bất biến

```text
Free never calls Paid.
Paid never exceeds confirmed budget.
No job changes tier silently.
One video uses one primary engine/model/voice.
```

### 9.2. Paid Auto selection

Chọn provider một lần trước synthesis dựa trên:

- Provider có credential hợp lệ.
- Voice/model hỗ trợ tiếng Việt.
- Khả năng đọc mixed-language.
- Chất lượng benchmark gần nhất.
- Character count.
- Chi phí estimate.
- Budget còn lại.
- Trạng thái circuit breaker/provider health.

Không chọn provider khác nhau cho từng chunk trong cùng job, trừ khi primary provider lỗi và policy cho phép fallback. Nếu fallback làm thay đổi voice đáng kể:

- Ưu tiên regenerate toàn bộ job bằng provider fallback.
- Không ghép hai âm sắc khác nhau trong cùng video.

### 9.3. Budget reservation

Trước khi tạo task song song:

1. Estimate toàn job.
2. Xác nhận estimate chưa hết hạn.
3. Reserve budget cho job.
4. Mỗi chunk trừ/đối soát phần sử dụng.
5. Không schedule chunk mới nếu phần còn lại không đủ.
6. Khi hoàn tất, release phần reserve dư.

Sử dụng `Decimal`, không dùng float cho quyết định tiền.

### 9.4. Hết budget

- `stop`: dừng có kiểm soát, giữ cache chunk đã tạo, báo số tiền đã dùng.
- `fallback_free`: hỏi/tuân theo xác nhận có sẵn rồi regenerate toàn track bằng Edge hoặc tiếp tục theo chiến lược đã định.
- Không ghép nửa Paid/nửa Free nếu chất giọng không tương đương.

## 10. Xử lý thuật ngữ Việt–Anh

### 10.1. Pipeline thuật ngữ

```text
Raw translated text
  -> Unicode normalization
  -> tokenizer preserving code/URL/file tokens
  -> built-in IT detector
  -> lesson/video detected glossary
  -> personal dictionary overrides
  -> provider-specific renderer
```

### 10.2. Priority

1. Personal dictionary.
2. User custom terms gửi cùng job.
3. Detected lesson glossary.
4. Built-in technical term rules.
5. Provider default pronunciation.

### 10.3. Token types phải test

- Acronym: API, SDK, CPU, GPU, SQL, HTTP, HTTPS.
- Product: Azure, Docker, Kubernetes, Terraform, React, TypeScript.
- Filename: `package.json`, `server.ts`, `.env`.
- Command/code: `kubectl`, `npm install`, `git push`, `C++`, `.NET`.
- URL/domain/IP/version.
- CamelCase/snake_case/kebab-case.
- Số, phần trăm, version, đơn vị kỹ thuật.

### 10.4. Không làm hỏng nội dung

- Không dịch hoặc viết lại token nằm trong glossary.
- Không thêm pause tại dấu chấm bên trong filename/domain.
- Không wrap SSML tag lồng sai.
- Có preview text/SSML/instructions đã render nhưng che thông tin không cần thiết.

## 11. Speech planner — làm giọng đọc mượt

### 11.1. Vấn đề cần giải quyết

Tổng hợp từng subtitle riêng làm:

- Ngữ điệu reset liên tục.
- Pause nhân tạo.
- Âm lượng và tốc độ thiếu nhất quán.
- Provider thiếu ngữ cảnh để phát âm chính xác.

### 11.2. `SpeechChunk`

```python
@dataclass
class SpeechChunk:
    id: str
    text: str
    start_ms: int
    end_ms: int
    subtitle_ids: list[int]
    language_spans: list[LanguageSpan]
    terms: list[PronunciationTerm]
    target_duration_ms: int
    estimated_spoken_duration_ms: int
```

### 11.3. Grouping rules

- Chỉ một speaker nên không cần split theo speaker.
- Ghép khi:
  - Khoảng cách subtitle nhỏ.
  - Chưa kết thúc câu.
  - Không vượt giới hạn ký tự provider.
  - Tổng target duration không quá dài.
- Tách khi:
  - Kết thúc câu/đoạn rõ ràng.
  - Có khoảng im lặng lớn.
  - Chuyển scene/chủ đề nếu metadata có.
  - Vượt provider limit.
- Không dùng `max_words=20` cố định làm tiêu chí duy nhất.

### 11.4. Duration planning

Trước synthesis:

- Ước lượng tốc độ nói theo syllable/word/token.
- Nếu text quá dài so với slot:
  1. Cho voiceover rewriter rút gọn mà không mất ý/term.
  2. Điều chỉnh provider rate trong ngưỡng tự nhiên.
  3. Sau synthesis mới time-stretch nhẹ.

Ngưỡng:

- Provider rate thông thường: `0.92x–1.08x`.
- Time-stretch thông thường: tối đa khoảng `±12%`.
- Chỉ cho phép tới `1.25x` khi cần và phải ghi quality warning.
- Không cắt từ để vừa slot.

## 12. Audio builder và mastering

### 12.1. Thay đổi bắt buộc

- Không thay frame rate để đổi tốc độ.
- Dùng FFmpeg `atempo` hoặc DSP giữ pitch.
- Không normalize từng segment tới sát 0 dB.
- Normalize/loudness toàn track.
- Thêm true-peak limiter.
- Crossfade chỉ dùng tại boundary phù hợp.
- Không dựng toàn bộ video dài bằng một phép `b"".join` khổng lồ.

### 12.2. Timeline strategy

- Đặt chunk theo absolute sample index.
- Cho phép hấp thụ drift bằng khoảng nghỉ.
- Theo dõi drift từng chunk.
- Không để drift cộng dồn không giới hạn.
- Nếu drift vượt ngưỡng, regenerate chunk hoặc rewrite ngắn hơn.

### 12.3. Output targets

- Audio-only:
  - MP3 192 kbps hoặc cấu hình tương đương.
  - Mục tiêu khoảng `-16 LUFS`.
  - True peak không vượt `-1 dBTP`.
- Video:
  - Sample rate phù hợp pipeline merge.
  - Loudness target có thể thấp hơn tùy background.
  - Sidechain ducking cho background/audio gốc thay vì chỉ volume cố định.

### 12.4. Quality report

Mỗi job lưu:

- Duration gốc/đầu ra.
- Drift median/P95/max.
- Chunk phải regenerate.
- Chunk bị stretch trên 8%, 12%, 20%.
- Loudness và true peak.
- Provider/model/voice thực tế.
- Estimate và actual cost.
- Cache hit/miss.
- Retry/fallback.

## 13. Cache design

### 13.1. Cache key mới

Hash canonical JSON chứa:

- Pipeline version.
- Normalized text.
- Provider/model/voice.
- Rate/pitch/volume/style.
- Provider-renderer version.
- Pronunciation terms và profile version.
- Language spans.
- Output format.

### 13.2. Quy tắc

- Không reuse audio giữa hai voice/model khác nhau.
- Glossary thay đổi chỉ invalidate chunk có term liên quan.
- Force regenerate bỏ qua read cache nhưng có thể ghi cache mới.
- Cache file write atomic bằng temp + rename.
- Corrupt cache được xóa có kiểm soát.
- Cleanup không xóa cache đang được job active sử dụng.

## 14. Error handling và fallback

### 14.1. Error taxonomy

- `TTSConfigurationError`
- `TTSAuthenticationError`
- `TTSInvalidVoiceError`
- `TTSRateLimitError`
- `TTSQuotaError`
- `TTSTimeoutError`
- `TTSProviderUnavailableError`
- `TTSContentError`
- `TTSBudgetExceededError`

### 14.2. Retry

- Retry chỉ với timeout, rate limit và transient provider error.
- Exponential backoff + jitter.
- Tôn trọng `Retry-After`.
- Không retry authentication, invalid voice hoặc invalid content vô hạn.
- Concurrency cấu hình theo provider thay vì một constant chung.

### 14.3. Không mất lời âm thầm

- Không thay segment lỗi bằng silence rồi đánh job `completed`.
- Nếu policy cho phép partial output:
  - Job phải ở trạng thái `completed_with_warnings`.
  - UI liệt kê đoạn lỗi.
- Mặc định: dừng job và cho phép resume từ cache.

## 15. Frontend web

### 15.1. UX chọn tier

Hiển thị trước voice selector:

- `Free — Edge TTS, không phát sinh phí`.
- `Paid — Azure/OpenAI, chất lượng cao hơn`.

### 15.2. Free UI

- Engine bị khóa Edge.
- Chọn voice Edge.
- Hiển thị `Chi phí TTS: $0`.
- Có preview.

### 15.3. Paid UI

- Engine: Auto/Azure/OpenAI.
- Voice theo capability backend.
- Quality profile.
- Max cost.
- Cho phép fallback Free.
- Nút `Ước tính`.
- Modal xác nhận gồm provider/model/voice, character count, estimate và budget.
- Chỉ enable `Bắt đầu` khi confirmation còn hiệu lực.

### 15.4. Job progress/history

Hiển thị:

- Tier.
- Provider/model/voice chính.
- Estimate/actual cost.
- Cache/retry/fallback summary.
- Quality warning.
- Nút đổi voice chạy lại TTS nhưng reuse translation/glossary.

### 15.5. Không hard-code voices

- `frontend/src/utils/voices.ts` chỉ giữ fallback tối thiểu cho backend cũ/offline.
- Bình thường lấy catalog từ `/api/tts/capabilities`.
- TypeScript types phải khớp additive backend contract.

## 16. YouTube extension

- Thêm Free/Paid selector.
- Mặc định Free để tránh phí ngoài ý muốn.
- Paid phải estimate và xác nhận như web.
- Lấy capability/voice từ backend.
- Lưu setting tier/engine/voice/budget nhưng không lưu confirmation token lâu dài.
- Không tự chuyển tier khi backend/provider lỗi.
- Giữ đồng bộ audio/video hiện có.
- CORS/API compatibility phải được test với backend local.

## 17. Implementation plan

### Phase 0 — Baseline, secret hygiene và bảo vệ worktree

1. Tạo branch riêng theo convention `codex/tts-free-paid-upgrade` khi bắt đầu implement.
2. Không ghi đè các thay đổi chưa commit hiện có.
3. Rotate credential đã xuất hiện trong workspace.
4. Bảo đảm `.env` không được track; tạo/cập nhật `.env.example`.
5. Chọn 10–20 đoạn benchmark và lưu output baseline.
6. Ghi latency, lỗi, drift, loudness và chi phí baseline.

Deliverable:

- Benchmark manifest.
- Audio baseline.
- Secret handling an toàn.

### Phase 1 — Sửa correctness của lõi TTS

Files:

- `backend/services/tts_engine.py`
- `backend/services/speech_utils.py`
- `backend/services/tts_ssml.py`
- `backend/test_edge_tts.py`
- `backend/test_edge_ssml.py`
- `backend/test_azure_tts.py`

Steps:

1. Chuẩn hóa UTF-8.
2. Xóa định nghĩa hàm trùng.
3. Viết test regression cho tiếng Việt có dấu.
4. Tách Edge plain-text path khỏi Azure SSML path.
5. Nâng OpenAI model thành config/registry-driven.
6. Thêm error taxonomy.
7. Loại bỏ silent-success fallback.

Exit criteria:

- Unit tests mới pass.
- Edge không nhận custom SSML.
- Không còn duplicate function.
- Text Việt–Anh không bị mojibake.

### Phase 2 — Provider adapters và capability registry

Files mới:

- `backend/services/tts/*`
- `backend/config/tts_profiles.py`
- `backend/routers/tts.py`

Files sửa:

- `backend/main.py`
- `backend/requirements.txt`
- `backend/services/pipeline.py`

Steps:

1. Định nghĩa models/interface.
2. Di chuyển Edge/Azure/OpenAI vào adapter.
3. Tạo registry model/voice/capability/pricing.
4. Tạo health/config availability.
5. Thêm `/api/tts/capabilities`.
6. Giữ wrapper tương thích tại `tts_engine.py` trong giai đoạn chuyển đổi.

Exit criteria:

- Pipeline cũ có thể gọi qua compatibility wrapper.
- Mỗi adapter test độc lập bằng mock.
- Client không cần hard-code toàn bộ catalog.

### Phase 3 — Free/Paid contract, estimate và budget

Files:

- `backend/models/domain.py`
- `backend/models/requests.py`
- `backend/core/database.py`
- `backend/repositories/job_repository.py`
- `backend/routers/upload.py`
- `backend/routers/youtube.py`
- `backend/routers/drive.py`
- `backend/routers/processing.py`
- `backend/utils/cost_tracker.py`

Steps:

1. Migration additive.
2. Thêm request/response fields.
3. Viết compatibility inference.
4. Enforce Free=Edge trong backend.
5. Tạo estimate endpoint.
6. Tạo signed confirmation token có TTL.
7. Tạo budget reservation/settlement.
8. Lưu estimate/actual cost.
9. Áp dụng cùng rule cho change voice.

Exit criteria:

- Test chứng minh Free không gọi mock Azure/OpenAI.
- Paid không chạy thiếu confirmation ở flow mới.
- Paid không vượt budget trong concurrency test.
- Database cũ migrate thành công.

### Phase 4 — Pronunciation lexicon

Files mới:

- `backend/services/pronunciation_lexicon.py`
- `backend/repositories/pronunciation_repository.py`
- Test và router tương ứng.

Files sửa:

- `backend/services/it_term_discovery.py`
- `backend/services/speech_utils.py`
- Provider renderers.

Steps:

1. Tạo schema và CRUD.
2. Tokenizer giữ nguyên code/file/URL.
3. Hợp nhất built-in, detected, custom và personal terms.
4. Implement priority.
5. Renderer riêng cho Edge/Azure/OpenAI.
6. Preview endpoint.
7. Cache invalidation theo term.

Exit criteria:

- Corpus thuật ngữ đạt ít nhất 95% rule correctness.
- Không phá filename/domain/code token.
- Personal dictionary luôn ghi đè nguồn thấp hơn.

### Phase 5 — Speech planner

Files mới:

- `backend/services/speech_planner.py`
- `backend/services/spoken_duration.py`

Files sửa:

- `backend/services/pipeline.py`
- `backend/services/ai_rewriter.py`

Steps:

1. Tạo `SpeechChunk`.
2. Group theo punctuation/gap/provider limit.
3. Map chunk về subtitle IDs.
4. Estimate spoken duration.
5. Rút gọn/rewrite khi text quá dài.
6. Dùng một engine/model/voice chính cho toàn job.
7. Synthesis song song theo concurrency provider.

Exit criteria:

- Số boundary tổng hợp giảm rõ so với subtitle count.
- Không vượt provider input limit.
- Mapping timeline giữ đúng.
- A/B cho độ mượt tốt hơn baseline.

### Phase 6 — Audio builder v2

Files:

- `backend/services/audio_builder.py`
- `backend/services/pipeline.py`
- Có thể tạo `backend/services/audio_mastering.py`.

Steps:

1. Thay frame-rate speed hack.
2. Tích hợp time-stretch giữ pitch.
3. Xây timeline theo absolute samples/streaming temp files.
4. Loudness normalization toàn track.
5. True-peak limiter.
6. Background ducking.
7. Quality report.
8. Memory benchmark cho video dài.

Exit criteria:

- Pitch không đổi ngoài sai số đo.
- Drift đạt ngưỡng.
- Không clipping.
- RAM không tăng theo một raw buffer toàn video.

### Phase 7 — Frontend web

Files:

- `frontend/src/types/index.ts`
- `frontend/src/types/queue.ts`
- `frontend/src/api/*`
- `frontend/src/components/TTSVoiceSelector.tsx`
- `frontend/src/components/QueuePanel.tsx`
- `frontend/src/components/ProgressCard.tsx`
- `frontend/src/pages/HomePage.tsx`
- `frontend/src/pages/YouTubePage.tsx`
- Job history components.

Steps:

1. Tier selector.
2. Dynamic capabilities.
3. Estimate + confirmation modal.
4. Budget fields.
5. Pronunciation dictionary UI.
6. Preview voice/term.
7. Job cost/quality display.
8. Backward-compatible UI fallback.

Exit criteria:

- Free/Paid khác biệt rõ.
- Free mặc định ở entrypoints mới.
- Không thể vô tình submit Free với Paid engine.
- Build/lint/tests pass.

### Phase 8 — Extension

Files:

- `youtube-vietnamese-audio-extension/content.js`
- `youtube-vietnamese-audio-extension/README.md`
- Manifest chỉ sửa nếu permission thực sự cần.

Steps:

1. Thêm tier.
2. Dynamic catalog.
3. Paid estimate/confirm.
4. Hiển thị actual provider/cost.
5. Test tạo audio, phát, pause, seek, playback rate và đổi video.

Exit criteria:

- Free không phát sinh phí.
- Paid có confirmation.
- Đồng bộ YouTube không regression.

### Phase 9 — Rollout và cleanup

1. Feature flags:
   - `tts_provider_adapters_v2`
   - `tts_tier_policy`
   - `tts_speech_planner_v2`
   - `tts_audio_builder_v2`
2. Shadow benchmark pipeline cũ/mới.
3. Đặt default Free khi exit criteria đạt.
4. Paid Auto chỉ bật sau benchmark Azure/OpenAI.
5. Xóa compatibility code cũ ở release sau, không cùng release đầu.
6. Cập nhật README/config/operations notes.

## 18. Tests to run

### 18.1. Backend unit

- `detect_language_spans` với Unicode Việt–Anh.
- Normalization không đổi technical token.
- Provider renderer:
  - Edge không SSML.
  - Azure SSML valid XML.
  - OpenAI instructions đúng.
- Cache key canonical/deterministic.
- Personal glossary priority.
- Budget math dùng Decimal.
- Compatibility inference.
- Error classification/retry.
- Duration planner.
- Timeline/drift.

### 18.2. Backend integration

- Free request với mock provider call counter: Azure/OpenAI phải bằng 0.
- Paid estimate → confirmation → process.
- Expired/modified confirmation bị từ chối.
- Concurrent chunks không vượt budget.
- Provider timeout/rate limit/quota.
- Paid fallback theo policy.
- Change voice reuse translation/cache đúng tầng.
- Migration database cũ.
- Cancel/resume job.

### 18.3. Frontend

- Tier form validation.
- Dynamic voice catalog.
- Estimate modal.
- Confirmation expiry.
- Free cost label.
- Paid engine availability.
- Queue settings serialization.
- Backward-compatible response parsing.

### 18.4. Extension manual/integration

- Free create audio.
- Paid estimate/confirm.
- Backend offline.
- Provider unavailable.
- Seek/play/pause/rate sync.
- Navigate sang video khác.
- Reload page và restore non-sensitive settings.

### 18.5. Commands dự kiến

Backend:

```powershell
Set-Location backend
pytest -q
```

Frontend:

```powershell
Set-Location frontend
npm test
npm run lint
npm run build
```

Chỉ dùng command thực tế tồn tại trong `package.json`; nếu script chưa có thì bổ sung có chủ đích trong phase frontend.

## 19. Benchmark và acceptance criteria

### 19.1. Dataset

Tối thiểu:

- 5 video công nghệ tiếng Việt.
- Mỗi video 5–15 phút nếu có thể.
- Đoạn Việt thuần.
- Đoạn Việt xen nhiều tiếng Anh.
- Acronym, command, URL, filename, version và số.
- Subtitle ngắn/dài, khoảng nghỉ nhỏ/lớn.
- Background audio nhẹ và mạnh.

### 19.2. Ba cấu hình so sánh

- Baseline hiện tại.
- Free Edge v2.
- Paid Azure/OpenAI v2.

### 19.3. Subjective metrics

Chấm mù A/B 1–5:

- Độ tự nhiên.
- Độ rõ.
- Phát âm tiếng Việt.
- Phát âm thuật ngữ tiếng Anh.
- Nhịp nghỉ.
- Nhất quán giọng.
- Mức khó chịu do ép tốc độ.
- Đồng bộ với hình.

### 19.4. Technical thresholds

- Free không có Paid provider call.
- Paid actual cost không vượt confirmed max.
- Không có missing speech âm thầm.
- Technical term correctness ≥ 95%.
- Paid MOS mục tiêu ≥ 4.2/5.
- Free MOS mục tiêu ≥ 3.8/5.
- A/B chọn pipeline mới ≥ 75% so với baseline.
- Drift median ≤ 120 ms.
- Drift P95 ≤ 300 ms.
- Drift max ≤ 700 ms hoặc có quality warning rõ.
- True peak ≤ -1 dBTP.
- Audio-only loudness mục tiêu gần -16 LUFS.
- Chunk cần stretch > 1.15x ≤ 1%.
- Không thay đổi pitch có thể nghe thấy/đo thấy ngoài sai số cho phép.
- API/job/extension cũ không regression.

## 20. Risks / edge cases và biện pháp

### 20.1. Edge thay đổi endpoint/hành vi

- Adapter cô lập.
- Health check.
- Free báo lỗi rõ, không nâng tier.

### 20.2. Pricing/model thay đổi

- Pricing nằm trong config có version và timestamp.
- Estimate hiển thị là estimate.
- Registry không hard-code rải rác.

### 20.3. Paid Auto chọn giọng kém

- Benchmark trước khi đặt default.
- Preview.
- Cho user override provider/voice.
- Lưu lựa chọn gần nhất.

### 20.4. Mixed-language pronunciation không hoàn hảo

- Personal glossary.
- Provider-specific rendering.
- Corpus regression.
- Preview từng thuật ngữ.

### 20.5. Text quá dài so với subtitle

- Rewrite ngắn hơn.
- Rate adjustment có giới hạn.
- Regenerate.
- Quality warning thay vì ép tốc độ vô hạn.

### 20.6. Fallback làm đổi âm sắc

- Không trộn tùy tiện giữa provider.
- Ưu tiên regenerate toàn job với fallback voice.
- Nếu không thể, dừng/resume thay vì tạo output không nhất quán.

### 20.7. Worktree đang có nhiều thay đổi

- Không reset/checkout file của user.
- Tách commit theo phase.
- Kiểm tra diff trước mỗi commit.
- Không đưa cache/log vào commit.

### 20.8. Credential bị lộ

- Rotate ngay trước rollout.
- Remove khỏi tracking/history theo quy trình riêng được user duyệt.
- Dùng `.env.example`.
- Thêm secret scanning trong CI khi phù hợp.

## 21. Definition of Done

Tính năng chỉ được xem là hoàn tất khi:

- User chọn rõ Free hoặc Paid ở web và extension.
- Backend enforce Free/Paid độc lập với client.
- Free không gọi Azure/OpenAI trong mọi test.
- Paid có estimate, confirmation và budget guard.
- Một video giữ một provider/model/voice chính.
- Thuật ngữ Việt–Anh đạt threshold.
- Speech planner và audio builder v2 đạt benchmark.
- Không còn silent-success.
- Migration database cũ pass.
- Backend tests, frontend tests/lint/build pass.
- Extension manual test pass.
- Tài liệu cấu hình/provider/chi phí được cập nhật.
- Credential thật không nằm trong source được commit.
- Có feature flag/rollback path.

## 22. Thứ tự commit đề xuất

1. `test(tts): add Vietnamese and mixed-language baseline coverage`
2. `fix(tts): clean encoding, duplicate functions, and Edge synthesis`
3. `refactor(tts): introduce provider adapters and capability registry`
4. `feat(tts): add free and paid tier policy with budget estimates`
5. `feat(tts): add personal pronunciation lexicon`
6. `feat(tts): plan coherent speech chunks`
7. `feat(audio): add pitch-preserving alignment and mastering`
8. `feat(ui): add free paid selection and cost confirmation`
9. `feat(extension): support TTS tiers and dynamic voices`
10. `docs(tts): document configuration, benchmarks, and rollout`

Mỗi commit chỉ stage file thuộc phạm vi tương ứng và không gom các thay đổi unrelated đang có trong worktree.

