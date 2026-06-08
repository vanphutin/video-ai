from pydub import AudioSegment
from typing import Optional
import weakref

class TTSCache:
    """Simple in-memory TTS cache"""
    _instances = weakref.WeakSet()
    
    def __init__(self, max_size: int = 100):
        self._cache = {}
        self._max_size = max_size
        TTSCache._instances.add(self)
    
    def get(self, text: str) -> Optional[AudioSegment]:
        return self._cache.get(text)
    
    def set(self, text: str, audio: AudioSegment):
        if len(self._cache) >= self._max_size:
            # Remove oldest
            first_key = next(iter(self._cache))
            del self._cache[first_key]
        
        self._cache[text] = audio

    def delete(self, text: str):
        self._cache.pop(text, None)
    
    def clear(self):
        self._cache.clear()

    @classmethod
    def delete_from_all(cls, texts):
        for instance in list(cls._instances):
            for text in texts:
                instance.delete(text)
