"""Voice session endpoints (Voice AI role).

All errors use the contract shape {"error": {code, message, details}}; the custom
route class renders them (and body validation errors) without a global handler.
"""
from __future__ import annotations

from collections.abc import Callable, Coroutine
from datetime import datetime
from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute
from pydantic import BaseModel, Field, StringConstraints

from app.providers.voice.adapters import (
    DemoContext,
    VoiceApiError,
    VoiceBackend,
    get_voice_backend,
    get_voice_provider,
    require_demo_context,
)
from app.providers.voice.base import VoiceProviderError

MAX_TRANSCRIPT_LINES = 500
MAX_LINE_CHARS = 2000


def error_response(status: int, code: str, message: str, details: dict[str, Any] | None = None) -> JSONResponse:
    return JSONResponse(
        status_code=status,
        content={"error": {"code": code, "message": message, "details": details or {}}},
    )


class ContractRoute(APIRoute):
    def get_route_handler(self) -> Callable[[Request], Coroutine[Any, Any, Response]]:
        original = super().get_route_handler()

        async def handler(request: Request) -> Response:
            try:
                return await original(request)
            except VoiceApiError as e:
                return error_response(e.status, e.code, e.message, e.details)
            except RequestValidationError as e:
                errs = [{"loc": list(x["loc"]), "msg": x["msg"]} for x in e.errors()]
                return error_response(422, "VALIDATION_ERROR", "Invalid request", {"errors": errs})

        return handler


router = APIRouter(tags=["voice"], route_class=ContractRoute)


class SessionRequest(BaseModel):
    due_id: UUID
    mode: Literal["live", "mock"]


class TranscriptLine(BaseModel):
    role: Literal["agent", "user"]
    text: Annotated[str, StringConstraints(max_length=MAX_LINE_CHARS)]
    at: datetime


class EndCallRequest(BaseModel):
    duration_seconds: int = Field(ge=0)
    language_detected: Literal["en", "ta", "hi"]
    transcript: list[TranscriptLine] = Field(max_length=MAX_TRANSCRIPT_LINES)
    outcome_code: str = Field(min_length=1, max_length=64)


@router.post("/voice/sessions")
async def create_session(
    body: SessionRequest,
    ctx: DemoContext = Depends(require_demo_context),
    backend: VoiceBackend = Depends(get_voice_backend),
):
    due = await backend.get_due(ctx.org_id, body.due_id)
    if due is None:
        raise VoiceApiError(404, "DUE_NOT_FOUND", "Due not found")

    checks = await backend.check_call_compliance(ctx.org_id, body.due_id)
    if any(not c.passed for c in checks):
        raise VoiceApiError(
            409, "BLOCKED_BY_COMPLIANCE", "Call blocked by compliance checks",
            {"compliance": [c.model_dump() for c in checks]},
        )

    call = await backend.create_call(ctx.org_id, body.due_id, body.mode, ctx.user_id)
    try:
        session = await get_voice_provider(body.mode).create_session(due, call)
    except VoiceProviderError as e:
        await backend.end_call(ctx.org_id, call.call_id, 0, due.preferred_language, [], "session_failed")
        if e.code == "VOICE_NOT_CONFIGURED":
            raise VoiceApiError(503, "VOICE_NOT_CONFIGURED", "Live voice is not configured") from None
        raise VoiceApiError(502, "VOICE_PROVIDER_ERROR", "Voice provider request failed") from None

    return {
        "call_id": str(call.call_id),
        "mode": body.mode,
        "agent_id": session.agent_id,
        "conversation_token": session.conversation_token,
        "signed_url": session.signed_url,
        "dynamic_variables": {
            "call_id": str(call.call_id),
            "due_id": str(due.due_id),
            "institute_name": due.institute_name,
            "guardian_first_name": due.guardian_first_name,
            "preferred_language": due.preferred_language,
            "grievance_contact": due.grievance_contact,
        },
        "compliance": [c.model_dump() for c in checks],
    }


@router.post("/voice/calls/{call_id}/end")
async def end_call(
    call_id: UUID,
    body: EndCallRequest,
    ctx: DemoContext = Depends(require_demo_context),
    backend: VoiceBackend = Depends(get_voice_backend),
):
    call = await backend.get_call(ctx.org_id, call_id)
    if call is None:
        raise VoiceApiError(404, "CALL_NOT_FOUND", "Call not found")
    # Idempotent: a repeated end (e.g. browser retry) returns ok and keeps the first result.
    if not call.ended:
        await backend.end_call(
            ctx.org_id, call_id, body.duration_seconds, body.language_detected,
            [line.model_dump(mode="json") for line in body.transcript], body.outcome_code,
        )
    return {"ok": True}
