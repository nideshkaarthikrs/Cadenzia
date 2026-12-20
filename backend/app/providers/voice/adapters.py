"""Seam between the voice endpoints and Backend's services.

Backend: implement `VoiceBackend` on top of your call_records / compliance
services, then change `get_voice_backend()` and replace `require_demo_context`.
"""
from __future__ import annotations

import hmac
import os
import uuid
from datetime import datetime, timezone
from typing import Any, Literal, Protocol
from uuid import UUID

from fastapi import Header
from pydantic import BaseModel

from app.providers.voice.base import VoiceProvider
from app.providers.voice.elevenlabs import ElevenLabsVoiceProvider
from app.providers.voice.mock import MockVoiceProvider


class VoiceApiError(Exception):
    """Raised anywhere in the voice routes; rendered in the contract error shape."""

    def __init__(self, status: int, code: str, message: str, details: dict[str, Any] | None = None):
        self.status, self.code, self.message, self.details = status, code, message, details or {}
        super().__init__(code)


class DueInfo(BaseModel):
    due_id: UUID
    org_id: UUID
    guardian_first_name: str
    preferred_language: Literal["en", "ta", "hi"]
    institute_name: str
    grievance_contact: str


class CallInfo(BaseModel):
    call_id: UUID
    org_id: UUID
    due_id: UUID
    mode: Literal["live", "mock"]
    ended: bool = False


class ComplianceCheck(BaseModel):
    check: str
    passed: bool
    detail: str


class DemoContext(BaseModel):
    org_id: UUID
    user_id: UUID | None = None


class VoiceBackend(Protocol):
    async def get_due(self, org_id: UUID, due_id: UUID) -> DueInfo | None: ...

    async def check_call_compliance(self, org_id: UUID, due_id: UUID) -> list[ComplianceCheck]:
        """Calling window, frequency caps, opt-out, pause."""
        ...

    async def create_call(self, org_id: UUID, due_id: UUID, mode: str, user_id: UUID | None) -> CallInfo: ...

    async def get_call(self, org_id: UUID, call_id: UUID) -> CallInfo | None: ...

    async def end_call(
        self,
        org_id: UUID,
        call_id: UUID,
        duration_seconds: int,
        language_detected: str,
        transcript: list[dict[str, Any]],
        outcome_code: str,
    ) -> None: ...


# --- TEMP: replace with Backend's services/calls + compliance at Sync 1 ---------------

FIXTURES = {  # key: (guardian first name, preferred language)
    "DEMO_VERIFIED": ("Ramesh", "en"),
    "DEMO_NOT_FOUND": ("Priya", "en"),
    "DEMO_INSTALMENT": ("Lakshmi", "ta"),
    "DEMO_DISCOUNT_REFUND": ("Suresh", "en"),
    "DEMO_COMPLAINT": ("Fatima", "hi"),
}
INSTITUTE_NAME = "Apex Learning Academy, Chennai"
DEMO_ORG_ID = uuid.uuid5(uuid.NAMESPACE_URL, "cadenzia/voice-temp/org")


def fixture_due_id(key: str) -> UUID:
    return uuid.uuid5(uuid.NAMESPACE_URL, f"cadenzia/voice-temp/{key}")


class InMemoryVoiceBackend:
    # TEMP: replace with Backend's services/calls + compliance at Sync 1
    def __init__(self) -> None:
        grievance = os.environ.get("GRIEVANCE_CONTACT") or "+91 44 4000 1234"
        self.dues = {
            fixture_due_id(k): DueInfo(
                due_id=fixture_due_id(k), org_id=DEMO_ORG_ID, guardian_first_name=name,
                preferred_language=lang, institute_name=INSTITUTE_NAME, grievance_contact=grievance,
            )
            for k, (name, lang) in FIXTURES.items()
        }
        self.calls: dict[UUID, CallInfo] = {}
        self.ended: dict[UUID, dict[str, Any]] = {}
        self.blocked: dict[UUID, str] = {}  # due_id -> failing check name (tests/demo)

    async def get_due(self, org_id, due_id):
        due = self.dues.get(due_id)
        return due if due and due.org_id == org_id else None

    async def check_call_compliance(self, org_id, due_id):
        names = {
            "calling_window": "Within 08:00-19:00 IST (or demo override)",
            "frequency_cap": "Under daily/weekly call caps",
            "opt_out": "Guardian has not opted out",
            "reminders_paused": "Reminders are not paused",
        }
        failing = self.blocked.get(due_id)
        return [
            ComplianceCheck(check=c, passed=c != failing, detail=("Blocked: " if c == failing else "") + d)
            for c, d in names.items()
        ]

    async def create_call(self, org_id, due_id, mode, user_id):
        call = CallInfo(call_id=uuid.uuid4(), org_id=org_id, due_id=due_id, mode=mode)
        self.calls[call.call_id] = call
        return call

    async def get_call(self, org_id, call_id):
        call = self.calls.get(call_id)
        return call if call and call.org_id == org_id else None

    async def end_call(self, org_id, call_id, duration_seconds, language_detected, transcript, outcome_code):
        call = await self.get_call(org_id, call_id)
        if call is None:
            return
        call.ended = True
        self.ended[call_id] = dict(
            duration_seconds=duration_seconds, language_detected=language_detected,
            transcript=transcript, outcome_code=outcome_code, ended_at=datetime.now(timezone.utc),
        )


_backend = InMemoryVoiceBackend()


def get_voice_backend() -> VoiceBackend:
    return _backend


def get_voice_provider(mode: str) -> VoiceProvider:
    return ElevenLabsVoiceProvider() if mode == "live" else MockVoiceProvider()


async def require_demo_context(
    x_demo_key: str | None = Header(None),
    x_org_id: str | None = Header(None),
    x_user_id: str | None = Header(None),
) -> DemoContext:
    # TEMP: Backend provides the real dependency.
    expected = os.environ.get("DEMO_ACCESS_KEY")
    if not expected:
        raise VoiceApiError(503, "DEMO_KEY_NOT_CONFIGURED", "Demo access key is not configured")
    if not x_demo_key or not hmac.compare_digest(x_demo_key.encode(), expected.encode()):
        raise VoiceApiError(401, "INVALID_DEMO_KEY", "Missing or invalid demo access key")
    try:
        org_id = UUID(x_org_id or "")
        user_id = UUID(x_user_id) if x_user_id else None
    except ValueError:
        raise VoiceApiError(400, "INVALID_ORG", "X-Org-Id / X-User-Id must be UUIDs") from None
    return DemoContext(org_id=org_id, user_id=user_id)
