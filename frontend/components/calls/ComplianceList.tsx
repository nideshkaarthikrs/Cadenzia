import { Check, X } from "lucide-react";
import type { ComplianceCheck } from "./types";
import { cn } from "@/lib/utils";

export function ComplianceList({ checks, className }: { checks: ComplianceCheck[]; className?: string }) {
  return (
    <ul className={cn("space-y-1", className)}>
      {checks.map((c, i) => (
        <li key={`${c.check}-${i}`} className="flex items-start gap-2 text-xs">
          {c.passed ? (
            <Check aria-label="Passed" className="mt-0.5 size-3.5 shrink-0 text-green-600 dark:text-green-400" />
          ) : (
            <X aria-label="Failed" className="mt-0.5 size-3.5 shrink-0 text-red-600 dark:text-red-400" />
          )}
          <span>
            <span className={cn("font-medium", c.passed ? "text-foreground" : "text-red-700 dark:text-red-400")}>
              {c.check.replace(/_/g, " ")}
            </span>
            {c.detail ? <span className="text-muted-foreground"> — {c.detail}</span> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}
