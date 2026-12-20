"use client";

import { useState, type FormEvent } from "react";
import { Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PRESETS } from "@/components/calls/mock";
import { useCallStore } from "./store";
import { usePickDueByLearner } from "./DuePicker";
import type { CallController } from "./useCallController";

interface Props {
  controller: CallController;
  learnerHint?: string;
}

/** Mock-mode only: scripted scenario presets and a free-text "guardian says…" input. */
export function MockControls({ controller, learnerHint }: Props) {
  const phase = useCallStore((s) => s.phase);
  const pickDue = usePickDueByLearner();
  const [text, setText] = useState("");
  const busy = phase === "starting" || phase === "ending";
  const running = phase === "active";

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const t = text;
    setText("");
    void controller.sendText(t, learnerHint);
  };

  return (
    <div className="space-y-3 rounded-lg border border-dashed p-3">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Simulated scenarios</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {PRESETS.map((p) => (
          <button
            type="button"
            key={p.id}
            disabled={busy || running}
            onClick={() => void controller.runPreset(p.id, pickDue)}
            title={p.description}
            className="flex flex-col items-start gap-0.5 rounded-md border bg-card px-3 py-2 text-left text-sm font-medium transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span>{p.label}</span>
            <span className="text-xs font-normal text-muted-foreground">{p.description}</span>
          </button>
        ))}
      </div>
      <form onSubmit={submit} className="flex gap-2">
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={busy}
          placeholder={running ? "Type what the guardian says…" : "Type to start a mock call…"}
          aria-label="Free-text guardian message"
        />
        <Button type="submit" size="icon" disabled={busy || !text.trim()} aria-label="Send message">
          <Send />
        </Button>
      </form>
    </div>
  );
}
