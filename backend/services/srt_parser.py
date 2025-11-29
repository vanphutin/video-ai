import pysrt
from typing import List, Dict

def parse_srt(file_path: str) -> List[Dict]:
    """Parse SRT file và trả về list subtitle với timing"""
    subs = pysrt.open(file_path, encoding='utf-8')
    
    result = []
    for sub in subs:
        result.append({
            'index': sub.index,
            'text': sub.text.replace('\n', ' ').strip(),
            'start_ms': sub.start.ordinal,
            'end_ms': sub.end.ordinal
        })
    
    return result