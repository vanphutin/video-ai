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


def change_audio_speed(audio: AudioSegment, speed_factor: float) -> AudioSegment:
    """
    Speed up or slow down an AudioSegment.
    - Preserves pitch using pydub.effects.speedup if possible (only speedup > 1.0).
    - If it fails, falls back to raw speedup by changing frame rate.
    """
    if speed_factor == 1.0 or len(audio) <= 150:  # Safe check: don't attempt speedup on tiny segments
        return audio
        
    try:
        from pydub.effects import speedup
        if speed_factor > 1.0:
            if speed_factor > 1.05:
                # speedup returns a segment with changed speed
                return speedup(audio, playback_speed=speed_factor, chunk_size=100, crossfade=15)
            return audio
    except Exception as e:
        print(f"[AUDIO BUILDER] Pitch-preserving speedup failed: {e}. Falling back to frame rate modification.")
        
    # Fallback: modify frame rate (changes pitch slightly, but 100% reliable and fast)
    new_sample_rate = int(audio.frame_rate * speed_factor)
    new_sample_rate = max(8000, min(new_sample_rate, 96000))
    
    altered_audio = audio._spawn(audio.raw_data, overrides={"frame_rate": new_sample_rate})
    return altered_audio.set_frame_rate(audio.frame_rate)


# ==============================================================
# 2) BUILD AUDIO — Tự hồi quy & Tự động co giãn thời gian
# ==============================================================

def build_smooth_audio(segments: List[Dict], output_path: str):
    """
    Build audio track using Autoregressive layout and Smart Speedup:
    - Avoids overlaps and gaps where possible.
    - If a segment is longer than its subtitle slot, speeds it up (up to 1.35x).
    - If still too long, lets it spill over (autoregressive shift) to avoid cutting words.
    - Manages cumulative drift to keep audio aligned with video.
    """
    print(f"[AUDIO BUILDER] Processing {len(segments)} segments")

    if not segments:
        raise ValueError("No segments to build audio")

    # Sort segments by start_ms
    sorted_segs = sorted(segments, key=lambda x: int(x["start_ms"]))

    placed_segments = []
    current_time = 0  # Tracker of timeline end to prevent overlaps
    cumulative_drift = 0  # Total milliseconds of delay introduced by shifts

    for i, seg in enumerate(sorted_segs):
        audio: AudioSegment = seg["audio"]
        orig_start = int(seg["start_ms"])
        orig_end = int(seg["end_ms"])
        orig_duration = max(50, orig_end - orig_start)

        # 1. Normalize volume
        audio = normalize(audio, headroom=0.1)

        actual_duration = len(audio)

        # If there is a gap of silence before this segment, it naturally absorbs previous drift
        if orig_start > current_time:
            gap = orig_start - current_time
            cumulative_drift = max(0, cumulative_drift - gap)

        # Determine target speed ratio
        # If cumulative drift is already large, we speed up slightly more to catch up
        drift_compensation = 1.0
        if cumulative_drift > 1500: # Over 1.5s delay
            drift_compensation = 1.15
        elif cumulative_drift > 800: # Over 0.8s delay
            drift_compensation = 1.08

        speed_factor = 1.0
        if actual_duration > orig_duration:
            # Base ratio needed to fit orig slot
            base_ratio = actual_duration / orig_duration
            # Limit maximum speedup to 1.35x for clarity, but apply drift compensation if needed
            speed_factor = min(base_ratio * drift_compensation, 1.35)
        elif drift_compensation > 1.0:
            # Even if it fits, speed it up slightly to catch up on drift
            speed_factor = min(drift_compensation, 1.2)

        # Apply speed change if significant
        if speed_factor > 1.03:
            try:
                audio = change_audio_speed(audio, speed_factor)
                actual_duration = len(audio)
            except Exception as e:
                print(f"[AUDIO BUILDER] Speed alteration failed for segment {i}: {e}")

        # Fade boundary to avoid sharp click/pop sounds
        fade_val = min(20, int(actual_duration * 0.1))
        if fade_val > 0:
            audio = audio.fade_in(fade_val).fade_out(fade_val)

        # 2. Determine actual placement start
        # Cannot start before current_time (to prevent overlapping previous words),
        # but if orig_start is later, we respect the original start.
        placed_start = max(orig_start, current_time)
        placed_end = placed_start + actual_duration

        placed_segments.append({
            "audio": audio,
            "start": placed_start,
            "end": placed_end
        })

        # Calculate new cumulative drift (how far ahead of original end time we are)
        current_drift = max(0, placed_end - orig_end)
        cumulative_drift = current_drift
        
        # Update timeline pointer
        current_time = placed_end

    # Build final combined audio track using high-performance raw bytes concatenation
    target_sample_rate = 44100
    target_channels = 1
    target_sample_width = 2
    
    raw_parts = []
    current_samples = 0

    for i, pseg in enumerate(placed_segments):
        # Calculate target start sample absolutely to prevent drift accumulation
        target_start_sample = int((pseg["start"] * target_sample_rate) / 1000)
        gap_samples = target_start_sample - current_samples
        
        if gap_samples > 0:
            gap_bytes = b'\x00' * (gap_samples * target_channels * target_sample_width)
            raw_parts.append(gap_bytes)
            current_samples += gap_samples
            
        audio = pseg["audio"].set_frame_rate(target_sample_rate)\
                             .set_channels(target_channels)\
                             .set_sample_width(target_sample_width)
        raw_parts.append(audio.raw_data)
        
        # Audio length in samples
        audio_samples = len(audio.raw_data) // (target_channels * target_sample_width)
        current_samples += audio_samples
        
        if (i + 1) % 50 == 0 or (i + 1) == len(placed_segments):
            print(f"[AUDIO BUILDER] Processed {i+1}/{len(placed_segments)} segments in memory")

    # Append 1s trailing buffer
    target_end_sample = int(((current_time + 1000) * target_sample_rate) / 1000)
    trailing_samples = target_end_sample - current_samples
    if trailing_samples > 0:
        raw_parts.append(b'\x00' * (trailing_samples * target_channels * target_sample_width))

    print(f"[AUDIO BUILDER] Joining audio raw data bytes...")
    full_raw_data = b"".join(raw_parts)

    print(f"[AUDIO BUILDER] Creating final AudioSegment...")
    final = AudioSegment(
        data=full_raw_data,
        sample_width=target_sample_width,
        frame_rate=target_sample_rate,
        channels=target_channels
    )

    print(f"[AUDIO BUILDER] Exporting to {output_path}")
    
    if output_path.endswith(".mp3"):
        final.export(
            output_path,
            format="mp3",
            bitrate="192k",
        )
    else:
        final.export(
            output_path,
            format="wav",
            parameters=["-ar", "48000", "-ac", "1"],
        )

    print("[AUDIO BUILDER] Done!")
