"use client";

import { useCallback, useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useConversationControls, useConversationMode } from "@elevenlabs/react";
import type { DisconnectionDetails, MessagePayload } from "@elevenlabs/client";
import { ApiError, callsApi } from "./api";
import { useCallStore } from "./store";
import { DEMO_FIXTURES, type ComplianceCheck, type Language, type VoiceSession } from "./types";
import { MockSimulator, PRESETS } from "@/components/calls/mock";

/** Detect language by Unicode script: Tamil U+0B80–U+0BFF, Devanagari U+0900–U+097F, otherwise Latin → English. */
export function detectLanguage(text: string): Language | null {
  if (/[\u0B80-\u0BFF]/.test(text)) return "ta";
  if (/[\u0900-\u097F]/.test(text)) return "hi";
  if (/[A-Za-z]{3,}/.test(text)) return "en";
  return null;
}

function errorText(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 401 || e.status === 403 || e.code === "DEMO_KEY_INVALID" || e.code === "UNAUTHORIZED") {
      return `${e.message} — enter the demo access key on the password screen, then try again.`;
    }
    return e.message;
  }
  if (e instanceof TypeError) return "Cannot reach the backend. Check that the API is running and NEXT_PUBLIC_API_BASE_URL is correct.";
  return e instanceof Error ? e.message : "Something went wrong.";
}

function isComplianceList(v: unknown): v is ComplianceCheck[] {
  return Array.isArray(v);
}

export interface CallController {
  startCall: (learnerHint?: string) => Promise<void>;
  endCall: () => Promise<void>;
  runPreset: (presetId: (typeof PRESETS)[number]["id"], pickDue: (learner: string) => Promise<string | null>) => Promise<void>;
  sendText: (text: string, learnerHint?: string) => Promise<void>;
  getOutputLevel: () => number;
  getInputLevel: () => number;
  liveSpeaking: boolean;
}

export function useCallController(): CallController {
  const controls = useConversationControls();
  const { isSpeaking } = useConversationMode();
  const queryClient = useQueryClient();
  const simRef = useRef<MockSimulator | null>(null);
  const endedCallRef = useRef<string | null>(null);
  const presetRunning = useRef(false);

  const finishCall = useCallback(
    async (outcome: string) => {
      const s = useCallStore.getState();
      const session = s.session;
      if (!session || endedCallRef.current === session.call_id) return;
      endedCallRef.current = session.call_id;
      s.setPhase("ending");
      s.setAgentSpeaking(false);
      const duration = s.startedAt ? Math.max(0, Math.round((Date.now() - s.startedAt) / 1000)) : 0;
      try {
        await callsApi.endCall(session.call_id, {
          duration_seconds: duration,
          language_detected: s.language,
          transcript: s.transcript,
          outcome_code: outcome,
        });
      } catch (e) {
        useCallStore.setState({ error: `Call ended, but saving it failed: ${errorText(e)}` });
      }
      useCallStore.getState().setOutcome(outcome);
      useCallStore.getState().setPhase("ended");
      simRef.current = null;
      void queryClient.invalidateQueries({ queryKey: ["due"] });
    },
    [queryClient],
  );

  const failStart = useCallback((e: unknown) => {
    const s = useCallStore.getState();
    if (e instanceof ApiError && e.code === "BLOCKED_BY_COMPLIANCE") {
      const checks = e.details.compliance;
      if (isComplianceList(checks)) s.setCompliance(checks);
      s.setError(`Call blocked by compliance: ${e.message}`);
      return;
    }
    s.setError(errorText(e));
  }, []);

  /** Creates a session for the selected due and moves the store into the active phase. */
  const openSession = useCallback(
    async (mode: "live" | "mock"): Promise<VoiceSession | null> => {
      const s = useCallStore.getState();
      if (!s.dueId) return null;
      s.reset();
      s.setPhase("starting");
      endedCallRef.current = null;
      try {
        const session = await callsApi.createSession(s.dueId, mode);
        useCallStore.getState().startSession(session);
        return session;
      } catch (e) {
        failStart(e);
        return null;
      }
    },
    [failStart],
  );

  const onMessage = useCallback((m: MessagePayload) => {
    const s = useCallStore.getState();
    const lang = detectLanguage(m.message);
    s.appendTranscript({ role: m.role, text: m.message, language: lang ?? undefined });
    if (lang) s.setLanguage(lang);
  }, []);

  const onDisconnect = useCallback(
    (details: DisconnectionDetails) => {
      if (details.reason === "error") {
        useCallStore.setState({ error: `Connection error: ${details.message}` });
        void finishCall("live_error");
      } else {
        void finishCall("live_completed");
      }
    },
    [finishCall],
  );

  const startLive = useCallback(async () => {
    const store = useCallStore.getState();
    if (!store.dueId) return;
    store.reset();
    store.setPhase("starting");
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser cannot access a microphone.");
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
    } catch (e) {
      const denied = e instanceof DOMException && (e.name === "NotAllowedError" || e.name === "SecurityError");
      useCallStore
        .getState()
        .setError(
          denied
            ? "Microphone access was denied. Allow the microphone for this site in your browser settings and try again, or switch to Mock Mode."
            : `Could not open the microphone: ${errorText(e)}`,
        );
      return;
    }
    const session = await openSession("live");
    if (!session) return;
    const vars = { ...session.dynamic_variables };
    try {
      if (session.conversation_token) {
        controls.startSession({
          conversationToken: session.conversation_token,
          connectionType: "webrtc",
          dynamicVariables: vars,
          onMessage,
          onDisconnect,
          onError: (message) => useCallStore.setState({ error: message }),
        });
      } else if (session.signed_url) {
        controls.startSession({
          signedUrl: session.signed_url,
          connectionType: "websocket",
          dynamicVariables: vars,
          onMessage,
          onDisconnect,
          onError: (message) => useCallStore.setState({ error: message }),
        });
      } else {
        useCallStore.setState({ error: "The backend returned no conversation token or signed URL. Is the ElevenLabs agent configured?" });
        await finishCall("live_error");
      }
    } catch (e) {
      useCallStore.setState({ error: errorText(e) });
      await finishCall("live_error");
    }
  }, [controls, finishCall, onDisconnect, onMessage, openSession]);

  const buildSimulator = useCallback((session: VoiceSession, learnerHint?: string): MockSimulator => {
    const fixture =
      DEMO_FIXTURES.find((f) => f.learner === learnerHint) ??
      DEMO_FIXTURES.find((f) => f.key === "DEMO_VERIFIED") ??
      DEMO_FIXTURES[0];
    return new MockSimulator({
      session,
      fixture,
      append: (line) => useCallStore.getState().appendTranscript(line),
      setLanguage: (l) => useCallStore.getState().setLanguage(l),
      setAgentSpeaking: (b) => useCallStore.getState().setAgentSpeaking(b),
    });
  }, []);

  const startMock = useCallback(
    async (learnerHint?: string): Promise<MockSimulator | null> => {
      const session = await openSession("mock");
      if (!session) return null;
      const sim = buildSimulator(session, learnerHint);
      simRef.current = sim;
      return sim;
    },
    [buildSimulator, openSession],
  );

  const startCall = useCallback(async (learnerHint?: string) => {
    if (useCallStore.getState().mode === "live") await startLive();
    else await startMock(learnerHint);
  }, [startLive, startMock]);

  const endCall = useCallback(async () => {
    const s = useCallStore.getState();
    if (s.mode === "live") {
      controls.endSession();
      await finishCall("live_completed");
    } else {
      const sim = simRef.current;
      const code = sim?.outcomeCode ?? "mock_aborted";
      sim?.abort();
      await finishCall(code);
    }
  }, [controls, finishCall]);

  const runPreset = useCallback<CallController["runPreset"]>(
    async (presetId, pickDue) => {
      if (presetRunning.current) return;
      const preset = PRESETS.find((p) => p.id === presetId);
      if (!preset) return;
      const fixture = DEMO_FIXTURES.find((f) => f.key === preset.fixtureKey);
      if (!fixture) return;
      presetRunning.current = true;
      useCallStore.getState().setMode("mock");
      try {
        const dueId = await pickDue(fixture.learner);
        if (!dueId) {
          useCallStore.getState().setError(`No due found for ${fixture.learner}. Is the demo data seeded?`);
          return;
        }
        const sim = await startMock(fixture.learner);
        if (!sim) return;
        try {
          const { outcome_code } = await sim.runPreset(presetId);
          await finishCall(outcome_code);
        } catch (e) {
          useCallStore.setState({ error: errorText(e) });
          await finishCall("mock_error");
        }
      } finally {
        presetRunning.current = false;
      }
    },
    [finishCall, startMock],
  );

  const sendText = useCallback(
    async (text: string, learnerHint?: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      let sim = simRef.current;
      if (!sim) sim = await startMock(learnerHint);
      if (!sim) return;
      try {
        await sim.sendText(trimmed);
      } catch (e) {
        useCallStore.setState({ error: errorText(e) });
      }
    },
    [startMock],
  );

  // Stop everything if the page unmounts mid-call.
  useEffect(
    () => () => {
      simRef.current?.abort();
    },
    [],
  );

  return {
    startCall,
    endCall,
    runPreset,
    sendText,
    getOutputLevel: () => controls.getOutputVolume(),
    getInputLevel: () => controls.getInputVolume(),
    liveSpeaking: isSpeaking,
  };
}
