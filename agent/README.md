# agent/ — ElevenLabs voice agent config

| File | What |
|---|---|
| `fixed_lines.json` | Exact fixed sentences per language (en/ta/hi). First messages are built from `opening` at apply time. |
| `system_prompt.md` | Full agent prompt (has the fixed lines embedded; keep in sync if you edit `fixed_lines.json`). |
| `tools.json` | 9 webhook tool configs (`tool_config` bodies). `{BACKEND_URL}` / `{VOICE_TOOL_SECRET_ID}` are substituted on apply. |
| `agent_config.json` | Agent settings (LLM, TTS, language presets, auth). Prompt and tool ids are injected on apply. `{VOICE_ID_*}` are substituted. |
| `scripts/apply_agent.py` | Idempotent apply script (stdlib only). Writes `agent/.state.json` (non-secret ids). |
| `NOTES.md` | Verified ElevenLabs API facts. |

## Apply
Set in repo-root `.env` (or the shell): `ELEVENLABS_API_KEY`, `VOICE_TOOL_SECRET` (same value as the backend), `BACKEND_URL` (public HTTPS, no `/api/v1`; trailing `/api/v1` is stripped). Optional: `ELEVENLABS_AGENT_ID`, `VOICE_ID_EN/TA/HI`, `FRONTEND_HOST` (added to the auth allowlist).

```
python3 agent/scripts/apply_agent.py --dry-run     # no network, secrets redacted
python3 agent/scripts/apply_agent.py               # secret + tools + agent
python3 agent/scripts/apply_agent.py --only-tools  # re-point tool URLs (e.g. new tunnel URL)
```
Then set `ELEVENLABS_AGENT_ID=<printed id>` in `.env`. Re-running updates in place.
Without `VOICE_ID_*` the schema default voice is used with a warning; choose real voices for Tamil/Hindi quality.
