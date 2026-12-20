// Zustand store for active-call UI state only (no server data). Owned by the Voice AI role.
import { create } from "zustand";
import type { CallMode, ComplianceCheck, Language, TranscriptLine, VoiceSession } from "./types";

export type CallPhase = "idle" | "starting" | "active" | "ending" | "ended" | "error";

interface CallState {
  mode: CallMode;
  dueId: string | null;
  phase: CallPhase;
  session: VoiceSession | null;
  startedAt: number | null;
  compliance: ComplianceCheck[];
  transcript: TranscriptLine[];
  language: Language;
  agentSpeaking: boolean;
  outcomeCode: string | null;
  error: string | null;

  setMode: (mode: CallMode) => void;
  setDue: (dueId: string | null) => void;
  setPhase: (phase: CallPhase) => void;
  startSession: (session: VoiceSession) => void;
  setCompliance: (checks: ComplianceCheck[]) => void;
  appendTranscript: (line: Omit<TranscriptLine, "at"> & { at?: string }) => void;
  setLanguage: (language: Language) => void;
  setAgentSpeaking: (speaking: boolean) => void;
  setOutcome: (code: string) => void;
  setError: (message: string | null) => void;
  reset: () => void;
}

const initial = {
  phase: "idle" as CallPhase,
  session: null,
  startedAt: null,
  compliance: [] as ComplianceCheck[],
  transcript: [] as TranscriptLine[],
  language: "en" as Language,
  agentSpeaking: false,
  outcomeCode: null,
  error: null,
};

export const useCallStore = create<CallState>((set) => ({
  mode: "mock",
  dueId: null,
  ...initial,

  setMode: (mode) => set({ mode }),
  setDue: (dueId) => set({ dueId }),
  setPhase: (phase) => set({ phase }),
  startSession: (session) =>
    set({
      session,
      phase: "active",
      startedAt: Date.now(),
      compliance: session.compliance ?? [],
      transcript: [],
      language: "en",
      outcomeCode: null,
      error: null,
    }),
  setCompliance: (compliance) => set({ compliance }),
  appendTranscript: (line) =>
    set((s) => ({
      transcript: [...s.transcript, { ...line, at: line.at ?? new Date().toISOString() }],
    })),
  setLanguage: (language) => set({ language }),
  setAgentSpeaking: (agentSpeaking) => set({ agentSpeaking }),
  setOutcome: (outcomeCode) => set({ outcomeCode }),
  setError: (error) => set({ error, phase: error ? "error" : "idle" }),
  reset: () => set({ ...initial }),
}));
