"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { CallPanel } from "./CallPanel";
import { DuePicker, useSelectedDue } from "./DuePicker";
import { OutcomeCard } from "./OutcomeCard";
import { ToolInspector } from "./ToolInspector";
import { useCallStore } from "./store";
import { useCallController } from "./useCallController";

export function ConsoleBody() {
  const params = useSearchParams();
  const preselect = params.get("due_id");
  const setDue = useCallStore((s) => s.setDue);
  const controller = useCallController();
  const selected = useSelectedDue();

  useEffect(() => {
    if (preselect && !useCallStore.getState().dueId) setDue(preselect);
  }, [preselect, setDue]);

  const learnerHint = selected.data?.due.learner_name;

  return (
    <div className="mx-auto w-full max-w-7xl space-y-4 p-4">
      <DuePicker />
      <div className="grid gap-4 lg:grid-cols-2">
        <CallPanel controller={controller} learnerHint={learnerHint} />
        <ToolInspector />
      </div>
      <OutcomeCard />
    </div>
  );
}
