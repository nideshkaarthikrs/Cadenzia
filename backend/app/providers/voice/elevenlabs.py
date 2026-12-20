from __future__ import annotations

import os

import httpx

from app.providers.voice.base import SessionInfo, VoiceProvider, VoiceProviderError

BASE_URL = "https://api.elevenlabs.io"
_client: httpx.AsyncClient | None = None


def get_client() -> httpx.AsyncClient:
    """Shared lazily-created client (timeout ~8s)."""
    global _client
    if _client is None or _client.is_closed:
        _client = httpx.AsyncClient(timeout=8.0)
    return _client


async def aclose() -> None:
    global _client
    if _client is not None:
        await _client.aclose()
        _client = None


class ElevenLabsVoiceProvider(VoiceProvider):
    async def create_session(self, due, call) -> SessionInfo:
        api_key = os.environ.get("ELEVENLABS_API_KEY")
        agent_id = os.environ.get("ELEVENLABS_AGENT_ID")
        if not api_key or not agent_id:
            raise VoiceProviderError("VOICE_NOT_CONFIGURED", "ElevenLabs is not configured")
        try:
            resp = await get_client().get(
                f"{BASE_URL}/v1/convai/conversation/token",
                params={"agent_id": agent_id},
                headers={"xi-api-key": api_key},
            )
            resp.raise_for_status()
            token = resp.json().get("token")
        except (httpx.HTTPError, ValueError) as exc:
            # Never include the key or request headers in the message.
            raise VoiceProviderError(
                "VOICE_PROVIDER_ERROR", f"ElevenLabs token request failed ({type(exc).__name__})"
            ) from None
        if not token:
            raise VoiceProviderError("VOICE_PROVIDER_ERROR", "ElevenLabs returned no token")
        return SessionInfo(agent_id=agent_id, conversation_token=token)
