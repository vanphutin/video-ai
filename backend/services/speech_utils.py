import re

def normalize_spoken_vi(text: str) -> str:
    if not text:
        return text

    import os
    if os.getenv("TTS_NORMALIZE_VI", "true").lower() == "false":
        return text

    rules = [
        (r"\bBây giờ chúng ta sẽ\b", "Giờ mình"),
        (r"\bBây giờ\b", "Giờ"),
        (r"\bChúng ta sẽ\b", "Mình sẽ"),
        (r"\bChúng ta\b", "Mình"),
        (r"\btiến hành\b", ""),
        (r"\bthực hiện\b", "làm"),
        (r"\bsử dụng\b", "dùng"),
        (r"\bthông qua\b", "qua"),
        (r"\bhiện tại\b", ""),
        (r"\s{2,}", " "),
    ]

    for pattern, repl in rules:
        text = re.sub(pattern, repl, text, flags=re.IGNORECASE)

    return text.strip()


def inject_ssml_pauses(text: str) -> str:
    """
    Thêm nhịp nghỉ tự nhiên cho TTS (RẤT QUAN TRỌNG)
    """
    if not text:
        return text

    import os
    # Load pause times from environment
    comma_ms = int(os.getenv("TTS_PAUSE_COMMA_MS", "250").strip())
    period_ms = int(os.getenv("TTS_PAUSE_PERIOD_MS", "400").strip())

    rules = [
        (r"\bGiờ\b", "Giờ,"),
        (r"\bTiếp theo\b", "Tiếp theo,"),
        (r"\bsau đó\b", "sau đó,"),
        (r"\bở đây\b", "ở đây,"),
        (r"\bđơn giản là\b", "đơn giản là,"),
    ]

    for pattern, repl in rules:
        text = re.sub(pattern, repl, text, flags=re.IGNORECASE)

    # Normalize multiple punctuation (like ..., ???, !!!, ,,,) to avoid multiple breaks
    text = re.sub(r'\.{2,}', '.', text)
    text = re.sub(r',+', ',', text)
    text = re.sub(r'\?+', '?', text)
    text = re.sub(r'!+', '!', text)
    text = re.sub(r';+', ';', text)

    # Dấu phẩy, dấu chấm phẩy → nghỉ nhẹ
    text = re.sub(r'([,;])\s*(?!<break)', f'\\1<break time="{comma_ms}ms"/> ', text)

    # Dấu chấm, dấu hỏi, dấu chấm than → nghỉ dài
    text = re.sub(r'([.?!])\s*(?!<break)', f'\\1<break time="{period_ms}ms"/> ', text)

    return text


def format_edge_rate(rate_str: str) -> str:
    rate_str = rate_str.strip()
    if rate_str.endswith("%"):
        return rate_str
    try:
        val = float(rate_str)
        percent = int((val - 1.0) * 100)
        sign = "+" if percent >= 0 else ""
        return f"{sign}{percent}%"
    except ValueError:
        return "+0%"


def format_edge_pitch(pitch_str: str) -> str:
    pitch_str = pitch_str.strip()
    if pitch_str.endswith("Hz"):
        return pitch_str
    if pitch_str.endswith("%"):
        num_part = pitch_str[:-1]
        try:
            val = int(num_part)
            sign = "+" if val >= 0 else ""
            return f"{sign}{val}Hz"
        except ValueError:
            return "+0Hz"
    try:
        val = int(pitch_str)
        sign = "+" if val >= 0 else ""
        return f"{sign}{val}Hz"
    except ValueError:
        return "+0Hz"


