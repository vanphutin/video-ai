from pydub import AudioSegment
from typing import Optional

class TTSCache:
    """Simple in-memory TTS cache"""
    
    def __init__(self, max_size: int = 100):
        self._cache = {}
        self._max_size = max_size
    
    def get(self, text: str) -> Optional[AudioSegment]:
        return self._cache.get(text)
    
    def set(self, text: str, audio: AudioSegment):
        if len(self._cache) >= self._max_size:
            # Remove oldest
            first_key = next(iter(self._cache))
            del self._cache[first_key]
        
        self._cache[text] = audio
    
    def clear(self):
        self._cache.clear()