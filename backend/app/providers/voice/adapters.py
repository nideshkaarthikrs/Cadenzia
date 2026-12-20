"""Seam between the voice session endpoints and Backend's services.

`DbVoiceBackend` wraps Backend's request Context (auth via `dashboard_context`),
`services.calls.create_call/end_call` and `services.routing.compliance`.
Tests swap it for an in-memory fake through `get_voice_backend`.
"""
from __future__ import annotations

import os
from typing import Any, Literal, Protocol
from uuid import UUID

from fastapi import Depends
from pydantic import BaseModel

from app import models as m
from app.core import ApiError, Context, dashboard_context, get
from app.providers.voice.base import VoiceProvider
from app.providers.voice.elevenlabs import ElevenLabsVoiceProvider
from app.providers.voice.mock import MockVoiceProvider
from app.services import calls as call_service
from app.services.routing import check, compliance

DEFAULT_GRIEVANCE_CONTACT = "+91 44 4000 1234"


class VoiceApiError(Exception):
    """Raised in the voice routes; rendered in the contract error shape (with details)."""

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


class VoiceBackend(Protocol):
    async def get_due(self, due_id: UUID) -> DueInfo | None: ...

    async def check_call_compliance(self, due_id: UUID) -> list[ComplianceCheck]: ...

    async def create_call(self, due_id: UUID, mode: str) -> CallInfo:
        """Reserve and COMMIT the call before any external token request."""
        ...

    async def get_call(self, call_id: UUID) -> CallInfo | None: ...

    async def end_call(
        self, call_id: UUID, duration_seconds: int, language_detected: str,
        transcript: list[dict[str, Any]], outcome_code: str,
    ) -> None: ...


async def _get_or_none(ctx: Context, table, entity_id):
    try:
        return await get(ctx.db, table, ctx.org_id, entity_id)
    except ApiError as e:
        if e.status == 404:
            return None
        raise


def _call_info(row) -> CallInfo:
    return CallInfo(
        call_id=row["id"], org_id=row["organization_id"], due_id=row["due_id"],
        mode=row["mode"], ended=row["ended_at"] is not None,
    )


class DbVoiceBackend:
    def __init__(self, ctx: Context):
        self.ctx = ctx

    async def get_due(self, due_id):
        due = await _get_or_none(self.ctx, m.dues, due_id)
        if due is None:
            return None
        guardian = await get(self.ctx.db, m.guardians, self.ctx.org_id, due["guardian_id"])
        lang = guardian["preferred_language"] if guardian["preferred_language"] in ("en", "ta", "hi") else "en"
        demo_contact = os.environ.get("GRIEVANCE_CONTACT", "").strip() if self.ctx.org["is_seeded"] else ""
        return DueInfo(
            due_id=due["id"], org_id=self.ctx.org_id,
            guardian_first_name=(guardian["name"] or "").split(" ")[0] or "Guardian",
            preferred_language=lang, institute_name=self.ctx.org["name"],
            grievance_contact=demo_contact or self.ctx.org.get("grievance_contact") or DEFAULT_GRIEVANCE_CONTACT,
        )

    async def check_call_compliance(self, due_id):
        due = await get(self.ctx.db, m.dues, self.ctx.org_id, due_id)
        guardian = await get(self.ctx.db, m.guardians, self.ctx.org_id, due["guardian_id"])
        checks = await compliance(
            self.ctx, due, guardian, "voice", allow_demo_complaint=self.ctx.org["is_seeded"],
        )
        # create_call also refuses closed dues; surface it as a visible check.
        checks.append(check("due_open", due["status"] in ("open", "partially_paid"), f"Due status: {due['status']}"))
        return [ComplianceCheck(**c) for c in checks]

    async def create_call(self, due_id, mode):
        row = await call_service.create_call(self.ctx, due_id, mode)
        await self.ctx.db.commit()
        return _call_info(row)

    async def get_call(self, call_id):
        row = await _get_or_none(self.ctx, m.calls, call_id)
        return _call_info(row) if row else None

    async def end_call(self, call_id, duration_seconds, language_detected, transcript, outcome_code):
        await call_service.end_call(
            self.ctx, call_id, duration_seconds, language_detected, transcript, outcome_code,
        )
        await self.ctx.db.commit()


async def get_voice_backend(ctx: Context = Depends(dashboard_context)) -> VoiceBackend:
    return DbVoiceBackend(ctx)


def get_voice_provider(mode: str) -> VoiceProvider:
    return ElevenLabsVoiceProvider() if mode == "live" else MockVoiceProvider()
