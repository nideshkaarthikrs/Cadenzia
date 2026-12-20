#!/usr/bin/env python3
"""Create/update the ElevenLabs agent, its webhook tools and the tool secret.

Stdlib only (Python 3.12). Idempotent: re-running updates in place.
  python3 agent/scripts/apply_agent.py --dry-run
  python3 agent/scripts/apply_agent.py
  python3 agent/scripts/apply_agent.py --only-tools
Endpoints (verified against api.elevenlabs.io OpenAPI, 2026-12-20):
  GET/POST /v1/convai/secrets, PATCH /v1/convai/secrets/{id}
  GET/POST /v1/convai/tools, PATCH /v1/convai/tools/{id}
  POST /v1/convai/agents/create, PATCH /v1/convai/agents/{id}
"""
import argparse, copy, json, os, re, sys, urllib.error, urllib.parse, urllib.request
from pathlib import Path

AGENT_DIR = Path(__file__).resolve().parent.parent
ROOT = AGENT_DIR.parent
STATE = AGENT_DIR / ".state.json"
API = "https://api.elevenlabs.io"
SECRET_NAME = "voice_tool_secret"
# Schema default voice from the OpenAPI (TTSConversationalConfig.voice_id); used only as a fallback.
FALLBACK_VOICE = "cjVigY5qzO86Huf0OWal"


def load_env() -> dict:
    env = {}
    f = ROOT / ".env"
    if f.exists():
        for line in f.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            k = k.strip().removeprefix("export ").strip()
            v = v.strip()
            if len(v) >= 2 and v[0] == v[-1] and v[0] in "'\"":
                v = v[1:-1]
            env[k] = v
    env.update({k: v for k, v in os.environ.items() if v != ""})
    return env


def sub(obj, mapping: dict):
    """Replace exact {PLACEHOLDER} tokens in all strings (leaves {{dynamic_vars}} alone)."""
    if isinstance(obj, str):
        for k, v in mapping.items():
            obj = obj.replace("{" + k + "}", v)
        return obj
    if isinstance(obj, list):
        return [sub(x, mapping) for x in obj]
    if isinstance(obj, dict):
        return {k: sub(v, mapping) for k, v in obj.items()}
    return obj


def redact(obj, secrets):
    s = json.dumps(obj, ensure_ascii=False, indent=2)
    for sec in secrets:
        if sec:
            s = s.replace(sec, "<REDACTED>")
    return s


class Client:
    def __init__(self, key):
        self.key = key

    def call(self, method, path, body=None):
        data = None if body is None else json.dumps(body).encode()
        req = urllib.request.Request(API + path, data=data, method=method,
                                     headers={"xi-api-key": self.key, "Content-Type": "application/json",
                                              "Accept": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                raw = r.read()
                return json.loads(raw) if raw else {}
        except urllib.error.HTTPError as e:
            detail = e.read().decode(errors="replace")[:1500].replace(self.key, "<REDACTED>")
            sys.exit(f"ERROR {method} {path} -> HTTP {e.code}: {detail}")
        except urllib.error.URLError as e:
            sys.exit(f"ERROR {method} {path}: {e.reason}")


def load_state():
    try:
        return json.loads(STATE.read_text())
    except (FileNotFoundError, json.JSONDecodeError):
        return {}


def save_state(st):
    STATE.write_text(json.dumps(st, indent=2) + "\n")


def build_agent(env, tool_ids, voices):
    cfg = json.loads((AGENT_DIR / "agent_config.json").read_text(encoding="utf-8"))
    fl = json.loads((AGENT_DIR / "fixed_lines.json").read_text(encoding="utf-8"))
    conv = lambda s: re.sub(r"\{(\w+)\}", r"{{\1}}", s)
    cc = cfg["conversation_config"]
    cc["agent"]["prompt"]["prompt"] = (AGENT_DIR / "system_prompt.md").read_text(encoding="utf-8")
    cc["agent"]["prompt"]["tool_ids"] = tool_ids
    # first messages always come from fixed_lines.json so they cannot drift
    cc["agent"]["first_message"] = conv(fl["en"]["opening"])
    for lg in ("ta", "hi"):
        cc["language_presets"][lg]["overrides"]["agent"]["first_message"] = conv(fl[lg]["opening"])
    cfg = sub(cfg, {"VOICE_ID_EN": voices["en"], "VOICE_ID_TA": voices["ta"], "VOICE_ID_HI": voices["hi"]})
    fh = env.get("FRONTEND_HOST", "").strip()
    if fh:
        fh = re.sub(r"^https?://", "", fh).rstrip("/")
        al = cfg["platform_settings"]["auth"]["allowlist"]
        if {"hostname": fh} not in al:
            al.append({"hostname": fh})
    return cfg


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dry-run", action="store_true", help="print payloads (secrets redacted), no network calls")
    ap.add_argument("--only-tools", action="store_true", help="only create/update secret + tools (re-point URLs)")
    a = ap.parse_args()
    env = load_env()

    missing = [k for k in ("ELEVENLABS_API_KEY", "VOICE_TOOL_SECRET", "BACKEND_URL") if not env.get(k)]
    if missing:
        sys.exit("Missing env vars: " + ", ".join(missing) + "\nSet them in the repo-root .env or the shell.")
    key, secret = env["ELEVENLABS_API_KEY"], env["VOICE_TOOL_SECRET"]
    backend = env["BACKEND_URL"].rstrip("/")
    if backend.endswith("/api/v1"):
        backend = backend[: -len("/api/v1")]
    if not backend.startswith("https://") and not a.dry_run:
        print("WARNING: BACKEND_URL is not https; ElevenLabs needs a public HTTPS URL (e.g. tunnel).", file=sys.stderr)
    voices = {lg: env.get(f"VOICE_ID_{lg.upper()}") or "" for lg in ("en", "ta", "hi")}
    for lg, v in voices.items():
        if not v:
            print(f"WARNING: VOICE_ID_{lg.upper()} not set; using the API's default voice {FALLBACK_VOICE}. "
                  "Pick a voice from your ElevenLabs voice library and set VOICE_ID_EN/TA/HI "
                  "(Tamil/Hindi quality depends on the voice).", file=sys.stderr)
            voices[lg] = FALLBACK_VOICE

    tools = json.loads((AGENT_DIR / "tools.json").read_text(encoding="utf-8"))
    state = load_state()
    redactions = [key, secret]

    if a.dry_run:
        sid = "<SECRET_ID>"
        mapping = {"BACKEND_URL": backend, "VOICE_TOOL_SECRET_ID": sid}
        print(f"# DRY RUN: no network calls. Would PUT secret '{SECRET_NAME}' (value redacted).")
        for t in tools:
            body = {"tool_config": sub(t, mapping)}
            print(f"\n## tool {t['name']}: POST /v1/convai/tools (or PATCH /v1/convai/tools/<id> if it exists)")
            print(redact(body, redactions))
        if not a.only_tools:
            cfg = build_agent(env, [f"<TOOL_ID:{t['name']}>" for t in tools], voices)
            cfg = copy.deepcopy(cfg)
            print("\n## agent: POST /v1/convai/agents/create (or PATCH /v1/convai/agents/<id>)")
            p = cfg["conversation_config"]["agent"]["prompt"]["prompt"]
            cfg["conversation_config"]["agent"]["prompt"]["prompt"] = f"<{len(p)} chars from system_prompt.md>"
            print(redact(cfg, redactions))
        print("\n# dry run OK")
        return

    c = Client(key)
    # 1. secret (reuse by name; refresh its value so it always matches VOICE_TOOL_SECRET)
    sec_id = None
    found = c.call("GET", "/v1/convai/secrets").get("secrets", [])
    for s in found:
        if s.get("name") == SECRET_NAME:
            sec_id = s["secret_id"]
    if sec_id:
        c.call("PATCH", f"/v1/convai/secrets/{sec_id}", {"type": "update", "name": SECRET_NAME, "value": secret})
        print(f"secret '{SECRET_NAME}': reused + value refreshed ({sec_id})")
    else:
        sec_id = c.call("POST", "/v1/convai/secrets", {"type": "new", "name": SECRET_NAME, "value": secret})["secret_id"]
        print(f"secret '{SECRET_NAME}': created ({sec_id})")
    state["secret_id"] = sec_id

    # 2. tools (match by name; list is cursor-paginated)
    existing, cursor = {}, None
    while True:
        q = {"page_size": 100}
        if cursor:
            q["cursor"] = cursor
        r = c.call("GET", "/v1/convai/tools?" + urllib.parse.urlencode(q))
        for t in r.get("tools", []):
            cfgt = t.get("tool_config", {})
            if cfgt.get("type") == "webhook":
                existing[cfgt.get("name")] = t["id"]
        cursor = r.get("next_cursor")
        if not (r.get("has_more") and cursor):
            break
    mapping = {"BACKEND_URL": backend, "VOICE_TOOL_SECRET_ID": sec_id}
    ids = dict(state.get("tool_ids", {}))
    for t in tools:
        body = {"tool_config": sub(t, mapping)}
        tid = existing.get(t["name"]) or ids.get(t["name"])
        if tid:
            c.call("PATCH", f"/v1/convai/tools/{tid}", body)
            print(f"tool {t['name']}: updated ({tid})")
        else:
            tid = c.call("POST", "/v1/convai/tools", body)["id"]
            print(f"tool {t['name']}: created ({tid})")
        ids[t["name"]] = tid
    state["tool_ids"] = ids
    save_state(state)
    if a.only_tools:
        print("tools applied. state saved to agent/.state.json")
        return

    # 3. agent
    cfg = build_agent(env, [ids[t["name"]] for t in tools], voices)
    agent_id = env.get("ELEVENLABS_AGENT_ID") or state.get("agent_id")
    if agent_id:
        c.call("PATCH", f"/v1/convai/agents/{agent_id}", cfg)
        print(f"agent: updated ({agent_id})")
    else:
        agent_id = c.call("POST", "/v1/convai/agents/create", cfg)["agent_id"]
        print(f"agent: created ({agent_id})")
    state["agent_id"] = agent_id
    save_state(state)
    print(f"\nset ELEVENLABS_AGENT_ID={agent_id}")


if __name__ == "__main__":
    main()
