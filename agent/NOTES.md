# ElevenLabs findings (checked 2026-12-20 against docs + api.elevenlabs.io/openapi.json)

## Free tier (the big constraint)
- ElevenAgents Free: **15 call minutes per month total**, 4 concurrent calls. Burst/overage is billed, so keep it OFF / never exceed.
- At ~3 min per call that is about **5 live calls for the whole hackathon**. Plan: build and rehearse everything in **mock mode**; spend live minutes only on (1) one smoke test per language, (2) Sync 2 live check of scenario 1, (3) the 60 s backup video, (4) the judged demo.
- Agent `conversation.max_duration_seconds = 180`.

## Private agent auth
- Set `platform_settings.auth.enable_auth = true` so only our backend can start calls.
- WebRTC token (preferred, used by React SDK voice): `GET https://api.elevenlabs.io/v1/convai/conversation/token?agent_id=...`, header `xi-api-key`. Response `{ "token", "conversation_id" }`.
- Signed URL (WebSocket fallback): `GET /v1/convai/conversation/get-signed-url?agent_id=...` → `{ "signed_url" }`.
- Allowed origins: `platform_settings.auth.allowlist = [{ "hostname": "localhost:3000" }, { "hostname": "<vercel host>" }]`. Hostname format must be checked in the dashboard once (with or without port).
- Our session endpoint fetches the token server-side; the API key never reaches the browser.

## Model, voices, languages
- TTS models allowed for agents: `eleven_flash_v2_5` (32 languages incl. ta, hi; ~100 ms), `eleven_turbo_v2_5`, `eleven_multilingual_v2`, `eleven_v3_conversational`, `eleven_v4_turbo` (default). Start with `eleven_flash_v2_5` (lowest latency, ta + hi confirmed); try `eleven_v4_turbo` / `eleven_v3_conversational` if Tamil sounds poor.
- Per-language voice and first message: `conversation_config.language_presets.{ta,hi}.overrides.tts.voice_id`, `.overrides.agent.first_message`, plus `first_message_translation`.
- Language switching: built-in system tool under `conversation_config.agent.prompt.built_in_tools.language_detection` = `{ "type": "system", "name": "language_detection", "description": "", "params": { "system_tool_type": "language_detection" } }`. Languages it can switch to = keys of `language_presets` (plus default `agent.language = "en"`).
- `end_call` system tool: `{ "type": "system", "name": "end_call", "description": "", "params": { "system_tool_type": "end_call" } }`.
- LLM: `conversation_config.agent.prompt.llm`. Enum includes `gemini-2.5-flash`, `gpt-4.1-mini`, `claude-haiku-4-5`, `claude-haiku-5-5`. Start with `gemini-2.5-flash` (fast, good tool calling, common default); switch if tool arguments are sloppy.

## Webhook (server) tools
- Create: `POST /v1/convai/tools` body `{ "tool_config": { "type": "webhook", "name", "description", "response_timeout_secs": 5, "api_schema": { "url", "method": "POST", "request_headers": {...}, "request_body_schema": {...} } } }`. Response has `id`. Update: `PATCH /v1/convai/tools/{id}`.
- Attach to agent via `conversation_config.agent.prompt.tool_ids` (do NOT also use the deprecated inline `prompt.tools`).
- **Secret header (verified in OpenAPI):** create the secret with `POST /v1/convai/secrets` body `{ "type": "new", "name": "voice_tool_secret", "value": "..." }` → `{ "secret_id" }`; then `"request_headers": { "X-Tool-Secret": { "secret_id": "<id>" } }`.
- **Binding `call_id` to a dynamic variable (verified):** body property `"call_id": { "type": "string", "dynamic_variable": "call_id" }` (mutually exclusive with `description`). The LLM never chooses it. Same for `due_id` (bound to `due_id`) so the LLM cannot target another learner's due.
- Timeout: `response_timeout_secs` allowed 5–300 → use 5 (backend answers < 3 s).
- Blocking: `execution_mode: "immediate"` (default) waits for the response before the agent continues; do not use `async`. `pre_tool_speech: "auto"` lets the agent say "one moment" while waiting. Set `interruption_mode: "disable_during_tool"` so a guardian talking over doesn't cancel a money-changing call.
- Dynamic variables are supplied by the client at session start (`startSession({ conversationToken, dynamicVariables: {...} })`). Placeholders for testing in the dashboard: `conversation_config.agent.dynamic_variables.dynamic_variable_placeholders`.

## Security note for the pitch
- Tool calls go ElevenLabs → our FastAPI over HTTPS with `X-Tool-Secret`. The browser never sees or forwards a tool result.
- The browser does choose the dynamic variables (call_id, due_id) at session start. The backend therefore resolves org/due from the `call_id` it created, rejects a body `due_id` that doesn't match that call, and only accepts live-call tools with the secret.

## Contract notes / proposed additive changes (need team OK)
- `POST /voice/sessions` response gets an extra optional field `compliance: [ { check, passed, detail } ]` so the console can show the pre-check. If the pre-check fails the endpoint returns HTTP 409 `{ error: { code: "BLOCKED_BY_COMPLIANCE", details: { compliance: [...] } } }`. Additive, no existing field changes.
- `X-Demo-Key` is read by my console from `sessionStorage["demo_access_key"]` — Frontend must store it under that key (or tell me theirs).

## Fallback: client tools (only if webhook tools fail on the day)
1. In each tool's ElevenLabs config change type to `client`, `expects_response: true`, `response_timeout_secs: 10`, same names/params (exact casing).
2. In the console register handlers with `useConversationClientTool(name, handler)` (or the `clientTools` option) that POST to `/voice/tools/{name}` with mock-style headers; log `onUnhandledClientToolCall`.
3. Backend must then accept browser tool calls for that live call (temporary relaxation of the mock-only rule) — agree with Backend first.
