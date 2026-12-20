"use client";

import { useCallback, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { callsApi } from "./api";
import { formatDateIST, formatINR } from "./format";
import { useCallStore } from "./store";
import { DEMO_FIXTURES, type DueRow } from "./types";

/** Search by learner name and select the first match (preferring an exact name match). Returns the due id or null. */
export function usePickDueByLearner() {
  const queryClient = useQueryClient();
  const setDue = useCallStore((s) => s.setDue);
  return useCallback(
    async (learner: string): Promise<string | null> => {
      const res = await queryClient.fetchQuery({
        queryKey: ["dues-search", learner],
        queryFn: () => callsApi.searchDues(learner),
        staleTime: 30_000,
      });
      const hit = res.items.find((d) => d.learner_name === learner) ?? res.items[0];
      if (!hit) return null;
      setDue(hit.id);
      return hit.id;
    },
    [queryClient, setDue],
  );
}

export function useSelectedDue() {
  const dueId = useCallStore((s) => s.dueId);
  return useQuery({
    queryKey: ["due", dueId],
    queryFn: () => callsApi.getDue(dueId as string),
    enabled: !!dueId,
  });
}

export function dueBalance(d: DueRow): string {
  return formatINR(Math.max(0, d.amount_paise - d.paid_paise));
}

function DueSummary({ due }: { due: DueRow }) {
  return (
    <div className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
      <div>
        <span className="font-medium">{due.learner_name}</span>
        <span className="text-muted-foreground"> · {due.program_name}</span>
      </div>
      <div className="text-muted-foreground">
        Guardian: <span className="text-foreground">{due.guardian_name}</span> · {due.guardian_phone_masked}
      </div>
      <div>
        <span className="font-medium tabular-nums">{dueBalance(due)}</span>
        <span className="text-muted-foreground">
          {" "}
          outstanding · {due.instalment_label} · due {formatDateIST(due.due_date)}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant="secondary">{due.status.replace("_", " ")}</Badge>
        {due.flags.map((f) => (
          <Badge key={f} variant="outline">
            {f.replace(/_/g, " ")}
          </Badge>
        ))}
      </div>
    </div>
  );
}

export function DuePicker() {
  const dueId = useCallStore((s) => s.dueId);
  const mode = useCallStore((s) => s.mode);
  const phase = useCallStore((s) => s.phase);
  const setMode = useCallStore((s) => s.setMode);
  const pickByLearner = usePickDueByLearner();
  const setDue = useCallStore((s) => s.setDue);
  const [input, setInput] = useState("");
  const [term, setTerm] = useState("");
  const [chipError, setChipError] = useState<string | null>(null);
  const locked = phase === "starting" || phase === "active" || phase === "ending";

  useEffect(() => {
    const t = setTimeout(() => setTerm(input.trim()), 300);
    return () => clearTimeout(t);
  }, [input]);

  const search = useQuery({
    queryKey: ["dues-search", term, "list"],
    queryFn: () => callsApi.searchDues(term),
    enabled: term.length >= 2,
  });

  const selected = useSelectedDue();

  const onChip = async (learner: string) => {
    setChipError(null);
    try {
      const id = await pickByLearner(learner);
      if (!id) setChipError(`No due found for ${learner}. Is the demo data seeded?`);
    } catch (e) {
      setChipError(e instanceof Error ? e.message : "Search failed.");
    }
  };

  const isLive = mode === "live";

  return (
    <Card>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg font-semibold">Live Resolution Console</h1>
            <Badge variant="outline">Synthetic data</Badge>
            {!isLive && <Badge variant="secondary">Simulated</Badge>}
          </div>
          <div className="flex items-center gap-2 text-sm">
            <span className={isLive ? "text-muted-foreground" : "font-medium"}>Mock Mode</span>
            <Switch
              checked={isLive}
              disabled={locked}
              onCheckedChange={(v) => setMode(v ? "live" : "mock")}
              aria-label="Toggle between Mock Mode and Live Voice"
            />
            <span className={isLive ? "font-medium" : "text-muted-foreground"}>Live Voice</span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2" role="group" aria-label="Demo scenarios">
          {DEMO_FIXTURES.map((f) => (
            <Button key={f.key} variant="outline" size="sm" disabled={locked} onClick={() => void onChip(f.learner)}>
              {f.learner}
              <span className="text-muted-foreground">· {f.label}</span>
            </Button>
          ))}
        </div>
        {chipError && (
          <p role="alert" className="text-sm text-destructive">
            {chipError}
          </p>
        )}

        <div className="relative">
          <Search aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={locked}
            placeholder="Search learner or guardian…"
            aria-label="Search dues by learner or guardian"
            className="!pl-8"
          />
        </div>
        {term.length >= 2 && (
          <div className="max-h-56 overflow-y-auto rounded-lg border">
            {search.isPending && <p className="p-3 text-sm text-muted-foreground">Searching…</p>}
            {search.isError && (
              <p role="alert" className="p-3 text-sm text-destructive">
                {search.error.message}
              </p>
            )}
            {search.data && search.data.items.length === 0 && <p className="p-3 text-sm text-muted-foreground">No matching dues.</p>}
            <ul className="divide-y">
              {search.data?.items.map((d) => (
                <li key={d.id}>
                  <button
                    type="button"
                    disabled={locked}
                    onClick={() => {
                      setDue(d.id);
                      setInput("");
                    }}
                    className="flex w-full flex-wrap items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-muted focus-visible:bg-muted focus-visible:outline-none disabled:opacity-50"
                  >
                    <span>
                      <span className="font-medium">{d.learner_name}</span>
                      <span className="text-muted-foreground">
                        {" "}
                        · {d.guardian_name} · {d.guardian_phone_masked}
                      </span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="tabular-nums">{dueBalance(d)}</span>
                      <Badge variant="secondary">{d.status.replace("_", " ")}</Badge>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="rounded-lg bg-muted/50 p-3" aria-live="polite">
          {!dueId && <p className="text-sm text-muted-foreground">Pick a demo scenario or search to select a due.</p>}
          {dueId && selected.isPending && <p className="text-sm text-muted-foreground">Loading due…</p>}
          {dueId && selected.isError && (
            <p role="alert" className="text-sm text-destructive">
              {selected.error.message}
            </p>
          )}
          {selected.data && <DueSummary due={selected.data.due} />}
        </div>
      </CardContent>
    </Card>
  );
}
