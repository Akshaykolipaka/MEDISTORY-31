from functools import lru_cache
import os

DEFAULT_ELEVENLABS_VOICE_ID = "XA3P1cj7XJexe6Zq0ATX"


def clean_env_value(value: str | None) -> str:
    """Strip whitespace and accidental surrounding quotes from an env value."""
    text = (value or "").strip()
    for _ in range(2):
        if len(text) >= 2 and text[0] == text[-1] and text[0] in (chr(34), chr(39)):
            text = text[1:-1].strip()
    return text


class VoicePipelineSettings:
    def __init__(self) -> None:
        self.ELEVENLABS_API_KEY = clean_env_value(os.getenv("ELEVENLABS_API_KEY", ""))
        self.ELEVENLABS_VOICE_ID = (
            clean_env_value(os.getenv("ELEVENLABS_VOICE_ID", "")) or DEFAULT_ELEVENLABS_VOICE_ID
        )
        self.GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")


@lru_cache(maxsize=1)
def get_settings() -> VoicePipelineSettings:
    return VoicePipelineSettings()
