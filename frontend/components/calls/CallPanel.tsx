"use client";

import { useEffect, useRef } from "react";
import { Mic, PhoneOff, Phone } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { ComplianceList } from "./ComplianceList";
import { MockControls } from "./MockControls";
import { VoiceIndicator } from "./VoiceIndicator";
import { useCallStore } from "./store";
import type { CallController } from "./useCallController";
import type { Language } from "./types";

const LANG_LABEL: Record<Language, string> = { en: "EN", ta: "தமிழ்", hi: "हिंदी" };

const ROLE_LABEL = { agent: "Agent", user: "Guardian" } as const;

interface Props {
  controller: CallController;
  learnerHint?: string;
}

export function CallPanel({ controller, learnerHint }: Props) {
  const mode = useCallStore((s) => s.mode);
  const phase = useCallStore((s) => s.phase);
  const dueId = useCallStore((s) => s.dueId);
  const compliance = useCallStore((s) => s.compliance);
  const transcript = useCallStore((s) => s.transcript);
  const language = useCallStore((s) => s.language);
  const agentSpeaking = useCallStore((s) => s.agentSpeaking);
  const error = useCallStore((s) => s.error);
  const scrollRef = useRef<HTMLDivElement>(null);
  const speakingRef = useRef(agentSpeaking);
  useEffect(() => {
    speakingRef.current = agentSpeaking;
  }, [agentSpeaking]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [transcript.length]);

  const live = mode === "live";
  const active = phase === "active";
  const busy = phase === "starting" || phase === "ending";
  const canStart = !!dueId && !busy && !active;
  const blocked = compliance.some((c) => !c.passed);

  const agentLevel = live
    ? controller.getOutputLevel
    : () => (speakingRef.current ? 0.55 + 0.45 * Math.abs(Math.sin(performance.now() / 180)) : 0);

  return (
    <Card className="h-full">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>Call</CardTitle>
          <div className="flex items-center gap-2">
            <Badge variant="outline" aria-label={`Detected language: ${LANG_LABEL[language]}`}>
              {LANG_LABEL[language]}
            </Badge>
            <Badge variant={active ? "default" : "secondary"}>{phase}</Badge>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => void controller.startCall(learnerHint)} disabled={!canStart} aria-label="Start call">
            {live ? <Mic /> : <Phone />}
            {phase === "starting" ? "Starting…" : live ? "Start live call" : "Start mock call"}
          </Button>
          <Button
            variant="destructive"
            onClick={() => void controller.endCall()}
            disabled={!active}
            aria-label="End call"
          >
            <PhoneOff />
            End call
          </Button>
        </div>

        {error && (
          <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
            {error}
          </p>
        )}

        <section aria-label="Compliance pre-check" className="space-y-1.5">
          <h2 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Compliance pre-check</h2>
          {compliance.length === 0 ? (
            <p className="text-sm text-muted-foreground">Runs when the call starts (calling window, opt-out, reminders paused, frequency caps).</p>
          ) : (
            <ComplianceList checks={compliance} />
          )}
          {blocked && phase === "error" && <p className="text-xs text-destructive">Call was not started.</p>}
        </section>

        <div className="space-y-1 rounded-lg bg-muted/50 p-3">
          <VoiceIndicator label="Agent" getLevel={agentLevel} active={active && (live || agentSpeaking)} />
          <VoiceIndicator label="You" getLevel={controller.getInputLevel} active={active && live} />
          <p className="text-xs text-muted-foreground" aria-live="off">
            {active ? (live ? (controller.liveSpeaking ? "Agent speaking" : "Listening") : agentSpeaking ? "Agent speaking" : "Waiting") : "Idle"}
          </p>
        </div>

        {!live && <MockControls controller={controller} learnerHint={learnerHint} />}

        <section aria-label="Live transcript" className="space-y-1.5">
          <h2 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Transcript</h2>
          <div
            ref={scrollRef}
            role="log"
            aria-live="polite"
            tabIndex={0}
            className="h-72 space-y-2 overflow-y-auto rounded-lg border p-3 text-sm focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            {transcript.length === 0 && <p className="text-muted-foreground">The conversation will appear here.</p>}
            {transcript.map((l, i) => (
              <div key={i} className={cn("flex flex-col", l.role === "user" && "items-end")}>
                <span className="text-xs text-muted-foreground">{ROLE_LABEL[l.role]}</span>
                <p className={cn("max-w-[85%] rounded-lg px-3 py-1.5", l.role === "agent" ? "bg-muted" : "bg-primary text-primary-foreground")}>{l.text}</p>
              </div>
            ))}
          </div>
        </section>
      </CardContent>
    </Card>
  );
}
