import re

TECH_TERM_LANG = "en-US"
TECH_TERM_PATTERN = re.compile(
    r"("
    r"\b[A-Za-z][A-Za-z0-9_-]*(?:\.[A-Za-z0-9_-]+)+\b"
    r"|\b(?:API|CLI|CPU|CSS|DNS|DOM|EC2|EKS|GPU|HTML|HTTP|HTTPS|IAM|ID|IP|JSON|SDK|SQL|SSH|SSL|TLS|TS|URL|URI|UUID|VPC|YAML)\b"
    r"|\b(?:AWS|Azure|Docker|Dockerfile|Kubernetes|Terraform|TypeScript|JavaScript|Node\.js|React)\b"
    r"|\b(?:backend|frontend|server|database|endpoint|provider|module|image|container|repository|registry|package|component|function|class|hook|variable|instance|cluster|bucket|subnet)\b"
    r")",
    re.IGNORECASE,
)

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

    # Dấu hỏi, dấu chấm than → nghỉ dài
    text = re.sub(r'([?!])\s*(?!<break)', f'\\1<break time="{period_ms}ms"/> ', text)

    # Dấu chấm câu → nghỉ dài, nhưng không ngắt file/code token như server.ts, package.json, Node.js.
    text = re.sub(r'\.(?![A-Za-z0-9_-])\s*(?!<break)', f'.<break time="{period_ms}ms"/> ', text)

    return text


def wrap_english_technical_terms_for_ssml(text: str) -> str:
    """Wrap code/file/IT tokens so Vietnamese voices pronounce them with English phonetics."""
    if not text:
        return text

    import os
    if os.getenv("TTS_ENGLISH_TERM_LANG_TAGS", "true").lower() == "false":
        return text

    def wrap_segment(segment: str) -> str:
        return TECH_TERM_PATTERN.sub(lambda match: f'<lang xml:lang="{TECH_TERM_LANG}">{match.group(0)}</lang>', segment)

    # Preserve existing SSML tags such as <break .../>.
    parts = re.split(r"(<[^>]+>)", text)
    return "".join(part if part.startswith("<") and part.endswith(">") else wrap_segment(part) for part in parts)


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
    if not text:
        return text

    import os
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

    text = re.sub(r"\.{2,}", ".", text)
    text = re.sub(r",+", ",", text)
    text = re.sub(r"\?+", "?", text)
    text = re.sub(r"!+", "!", text)
    text = re.sub(r";+", ";", text)
    text = re.sub(r"([,;])\s*(?!<break)", f'\\1<break time="{comma_ms}ms"/> ', text)
    text = re.sub(r"([?!])\s*(?!<break)", f'\\1<break time="{period_ms}ms"/> ', text)
    text = re.sub(r"\.(?![A-Za-z0-9_-])\s*(?!<break)", f'.<break time="{period_ms}ms"/> ', text)
    return text


def wrap_english_technical_terms_for_ssml(text: str, extra_terms: list[str] | None = None) -> str:
    """Wrap dynamic lesson terms and generic IT tokens with an English language tag."""
    if not text:
        return text

    import os
    if os.getenv("TTS_ENGLISH_TERM_LANG_TAGS", "true").lower() == "false":
        return text

    dynamic_terms = sorted(
        {str(term).strip() for term in (extra_terms or []) if str(term).strip()},
        key=len,
        reverse=True,
    )

    def wrap_match(value: str) -> str:
        return f'<lang xml:lang="{TECH_TERM_LANG}">{value}</lang>'

    def wrap_segment(segment: str) -> str:
        wrapped = segment
        for term in dynamic_terms:
            flags = 0 if re.fullmatch(r"[A-Z0-9/.-]{2,}", term) else re.IGNORECASE
            pattern = re.compile(rf"(?<![A-Za-z0-9_]){re.escape(term)}(?![A-Za-z0-9_])", flags)
            parts = re.split(r'(<lang xml:lang="en-US">.*?</lang>|<[^>]+>)', wrapped, flags=re.DOTALL)
            wrapped = "".join(
                part if part.startswith("<") and part.endswith(">")
                else pattern.sub(lambda match: wrap_match(match.group(0)), part)
                for part in parts
            )
        inner_parts = re.split(r'(<lang xml:lang="en-US">.*?</lang>|<[^>]+>)', wrapped, flags=re.DOTALL)
        return "".join(
            part if part.startswith("<") and part.endswith(">")
            else TECH_TERM_PATTERN.sub(lambda match: wrap_match(match.group(0)), part)
            for part in inner_parts
        )

    parts = re.split(r"(<[^>]+>)", text)
    return "".join(part if part.startswith("<") and part.endswith(">") else wrap_segment(part) for part in parts)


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


