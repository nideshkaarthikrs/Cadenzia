from __future__ import annotations

from app.providers.voice.base import SessionInfo, VoiceProvider


class MockVoiceProvider(VoiceProvider):
    async def create_session(self, due, call) -> SessionInfo:
        return SessionInfo()
