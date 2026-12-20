from __future__ import annotations

from abc import ABC, abstractmethod
from typing import TYPE_CHECKING

from pydantic import BaseModel

if TYPE_CHECKING:
    from app.providers.voice.adapters import CallInfo, DueInfo


class VoiceProviderError(Exception):
    """Provider failure. `code` is VOICE_NOT_CONFIGURED or VOICE_PROVIDER_ERROR."""

    def __init__(self, code: str = "VOICE_PROVIDER_ERROR", message: str | None = None):
        self.code = code
        super().__init__(message or code)


class SessionInfo(BaseModel):
    agent_id: str | None = None
    conversation_token: str | None = None
    signed_url: str | None = None


class VoiceProvider(ABC):
    @abstractmethod
    async def create_session(self, due: DueInfo, call: CallInfo) -> SessionInfo: ...
