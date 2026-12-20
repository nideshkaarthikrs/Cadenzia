import json
import uuid
from datetime import datetime, timezone

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.v1 import voice_sessions
from app.providers.voice import elevenlabs
from app.providers.voice.adapters import CallInfo, ComplianceCheck, DueInfo, get_voice_backend

SECRET_API_KEY = "sk_test_SUPERSECRET"
ORG = uuid.uuid4()
DUE = uuid.uuid4()
HEADERS: dict[str, str] = {}  # auth is Backend's dashboard_context, overridden away here


class FakeVoiceBackend:
    """In-memory stand-in with the same interface as DbVoiceBackend."""

    def __init__(self):
        self.dues = {DUE: DueInfo(due_id=DUE, org_id=ORG, guardian_first_name="Ramesh", preferred_language="en",
                                  institute_name="Apex Learning Academy, Chennai", grievance_contact="+91 44 4000 1234")}
        self.calls: dict[uuid.UUID, CallInfo] = {}
        self.ended: dict[uuid.UUID, dict] = {}
        self.blocked: dict[uuid.UUID, str] = {}

    async def get_due(self, due_id):
        return self.dues.get(due_id)

    async def check_call_compliance(self, due_id):
        names = ["calling_window", "frequency_caps", "opted_out", "active_pause", "consent", "due_open"]
        return [ComplianceCheck(check=n, passed=n != self.blocked.get(due_id), detail=n) for n in names]

    async def create_call(self, due_id, mode):
        call = CallInfo(call_id=uuid.uuid4(), org_id=ORG, due_id=due_id, mode=mode)
        self.calls[call.call_id] = call
        return call

    async def get_call(self, call_id):
        return self.calls.get(call_id)

    async def end_call(self, call_id, duration_seconds, language_detected, transcript, outcome_code):
        self.calls[call_id].ended = True
        self.ended[call_id] = dict(duration_seconds=duration_seconds, language_detected=language_detected,
                                   transcript=transcript, outcome_code=outcome_code, at=datetime.now(timezone.utc))


@pytest.fixture
def backend():
    return FakeVoiceBackend()


@pytest.fixture
def client(backend, monkeypatch):
    monkeypatch.delenv("ELEVENLABS_API_KEY", raising=False)
    monkeypatch.delenv("ELEVENLABS_AGENT_ID", raising=False)
    app = FastAPI()
    app.include_router(voice_sessions.router, prefix="/api/v1")
    app.dependency_overrides[get_voice_backend] = lambda: backend
    return TestClient(app)


def post_session(client, due=DUE, mode="mock", headers=HEADERS):
    return client.post("/api/v1/voice/sessions", json={"due_id": str(due), "mode": mode}, headers=headers)


def end_body(**kw):
    body = {"duration_seconds": 42, "language_detected": "ta", "outcome_code": "claim_verified",
            "transcript": [{"role": "agent", "text": "Hello", "at": "2026-12-20T10:00:00Z"}]}
    return {**body, **kw}




def test_unknown_due(client):
    r = post_session(client, due=uuid.uuid4())
    assert r.status_code == 404 and r.json()["error"]["code"] == "DUE_NOT_FOUND"


def test_validation_error_shape(client):
    r = client.post("/api/v1/voice/sessions", json={"due_id": "x", "mode": "zzz"}, headers=HEADERS)
    assert r.status_code == 422
    err = r.json()["error"]
    assert err["code"] == "VALIDATION_ERROR" and "details" in err


def test_mock_session_success(client):
    r = post_session(client)
    assert r.status_code == 200
    d = r.json()
    assert d["mode"] == "mock"
    assert d["agent_id"] is None and d["conversation_token"] is None and d["signed_url"] is None
    dv = d["dynamic_variables"]
    assert dv["call_id"] == d["call_id"] and dv["due_id"] == str(DUE)
    assert dv["guardian_first_name"] == "Ramesh"
    assert dv["institute_name"] == "Apex Learning Academy, Chennai"
    assert dv["preferred_language"] == "en" and dv["grievance_contact"]
    assert {c["check"] for c in d["compliance"]} >= {"calling_window", "opted_out", "due_open"}
    assert all(c["passed"] for c in d["compliance"])


def test_compliance_block(client, backend):
    backend.blocked[DUE] = "opted_out"
    r = post_session(client)
    assert r.status_code == 409
    e = r.json()["error"]
    assert e["code"] == "BLOCKED_BY_COMPLIANCE"
    assert [c for c in e["details"]["compliance"] if not c["passed"]][0]["check"] == "opted_out"
    assert backend.calls == {}


def _mock_elevenlabs(monkeypatch, handler):
    monkeypatch.setenv("ELEVENLABS_API_KEY", SECRET_API_KEY)
    monkeypatch.setenv("ELEVENLABS_AGENT_ID", "agent_123")
    c = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    monkeypatch.setattr(elevenlabs, "_client", c)


def test_live_success(client, monkeypatch):
    seen = {}

    def handler(request):
        seen["key"] = request.headers.get("xi-api-key")
        seen["agent"] = request.url.params.get("agent_id")
        return httpx.Response(200, json={"token": "tok_abc", "conversation_id": "c1"})

    _mock_elevenlabs(monkeypatch, handler)
    r = post_session(client, mode="live")
    assert r.status_code == 200
    d = r.json()
    assert d["conversation_token"] == "tok_abc" and d["agent_id"] == "agent_123"
    assert seen == {"key": SECRET_API_KEY, "agent": "agent_123"}
    assert SECRET_API_KEY not in json.dumps(d)


def test_live_provider_failure_ends_call(client, backend, monkeypatch):
    _mock_elevenlabs(monkeypatch, lambda req: httpx.Response(500, text=SECRET_API_KEY))
    r = post_session(client, mode="live")
    assert r.status_code == 502 and r.json()["error"]["code"] == "VOICE_PROVIDER_ERROR"
    assert SECRET_API_KEY not in r.text
    (call_id,) = backend.ended
    assert backend.ended[call_id]["outcome_code"] == "session_failed"


def test_live_not_configured(client):
    r = post_session(client, mode="live")
    assert r.status_code == 503 and r.json()["error"]["code"] == "VOICE_NOT_CONFIGURED"


def test_end_call_and_idempotent(client, backend):
    call_id = post_session(client).json()["call_id"]
    url = f"/api/v1/voice/calls/{call_id}/end"
    assert client.post(url, json=end_body(), headers=HEADERS).json() == {"ok": True}
    stored = backend.ended[uuid.UUID(call_id)]
    assert stored["outcome_code"] == "claim_verified" and len(stored["transcript"]) == 1
    # second end: ok, first result kept
    r = client.post(url, json=end_body(outcome_code="other"), headers=HEADERS)
    assert r.status_code == 200 and r.json() == {"ok": True}
    assert backend.ended[uuid.UUID(call_id)]["outcome_code"] == "claim_verified"



def test_transcript_too_large(client):
    call_id = post_session(client).json()["call_id"]
    url = f"/api/v1/voice/calls/{call_id}/end"
    line = {"role": "user", "text": "hi", "at": "2026-12-20T10:00:00Z"}
    r = client.post(url, json=end_body(transcript=[line] * 501), headers=HEADERS)
    assert r.status_code == 422 and r.json()["error"]["code"] == "VALIDATION_ERROR"
    long = {**line, "text": "x" * 2001}
    assert client.post(url, json=end_body(transcript=[long]), headers=HEADERS).status_code == 422


def test_end_call_unknown(client):
    r = client.post(f"/api/v1/voice/calls/{uuid.uuid4()}/end", json=end_body(), headers=HEADERS)
    assert r.status_code == 404 and r.json()["error"]["code"] == "CALL_NOT_FOUND"
