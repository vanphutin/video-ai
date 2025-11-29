from pydub import AudioSegment
from pydub.effects import normalize
from typing import List, Dict

# ==============================================================
# 1) GROUP SUBTITLES — Gộp nhiều dòng thành 1 câu lớn
# ==============================================================

def group_subtitles(subtitles, max_words=20):
    """
    Gộp nhiều subtitle nhỏ thành câu lớn để TTS mượt hơn.
    - max_words: số từ tối đa cho 1 câu
    """
    groups = []
    current_text = []
    current_start = None
    word_count = 0

    def is_sentence_end(txt):
        return txt.strip().endswith((".", "?", "!", "…"))

    for sub in subtitles:
        txt = sub["text"].strip()
        if not txt:
            continue

        # Bắt đầu câu mới
        if current_start is None:
            current_start = sub["start_ms"]

        current_text.append(txt)
        word_count += len(txt.split())

        # Điều kiện kết thúc câu
        if is_sentence_end(txt) or word_count >= max_words:
            groups.append({
                "text": " ".join(current_text),
                "start_ms": current_start,
                "end_ms": sub["end_ms"],
            })

            # Reset
            current_text = []
            current_start = None
            word_count = 0

    # Nếu còn đoạn cuối
    if current_text:
        groups.append({
            "text": " ".join(current_text),
            "start_ms": current_start,
            "end_ms": subtitles[-1]["end_ms"],
        })

    return groups


# ==============================================================
# 2) BUILD AUDIO — Không chồng tiếng
# ==============================================================

def build_smooth_audio(segments: List[Dict], output_path: str):
    """
    Build audio track KHÔNG chồng giọng:
    - Canh đúng start_ms / end_ms
    - Mỗi segment chỉ nằm trong khoảng thời gian của nó
    - Không crossfade, không "đè" tiếng lên nhau
    """
    print(f"[AUDIO BUILDER] Processing {len(segments)} segments")

    if not segments:
        raise ValueError("No segments to build audio")

    # Tổng thời lượng = end_ms lớn nhất
    total_duration = max(seg["end_ms"] for seg in segments) + 800  # + buffer
    final = AudioSegment.silent(duration=total_duration)

    for i, seg in enumerate(segments):
        audio: AudioSegment = seg["audio"]
        start_ms = int(seg["start_ms"])
        end_ms = int(seg["end_ms"])
        target_duration = max(0, end_ms - start_ms)

        if target_duration == 0:
            continue

        # 1. Normalize volume
        audio = normalize(audio, headroom=0.1)

        # 2. Chuẩn hoá độ dài audio
        actual_duration = len(audio)

        # Nếu dài hơn → cắt bớt
        if actual_duration > target_duration + 50:
            audio = audio[:target_duration]

        # Nếu ngắn hơn → pad thêm silence
        elif actual_duration < target_duration - 50:
            pad = AudioSegment.silent(duration=target_duration - actual_duration)
            audio = audio + pad

        # 3. Fade để đỡ gắt
        audio = audio.fade_in(20).fade_out(20)

        # 4. Overlay vào timeline
        final = final.overlay(audio, position=start_ms)

        if (i + 1) % 10 == 0:
            print(f"[AUDIO BUILDER] Placed {i+1}/{len(segments)} segments")

    print(f"[AUDIO BUILDER] Exporting to {output_path}")
    final.export(
        output_path,
        format="wav",
        parameters=["-ar", "48000", "-ac", "1"],
    )

    print("[AUDIO BUILDER] Done!")
