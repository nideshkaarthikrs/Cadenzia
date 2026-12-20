import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export type Tone = "green" | "amber" | "red" | "neutral";

/** Colour family for a say_category: verified/confirmed = green, review/hold/escalate = amber, denied/failed/blocked = red. */
export function categoryTone(category: string | null | undefined): Tone {
  if (!category) return "neutral";
  if (/(DENIED|FAILED|BLOCKED|INVALID)/.test(category)) return "red";
  if (/(REVIEW|HOLD|ESCALAT)/.test(category)) return "amber";
  if (/(VERIFIED|CONFIRMED|_OK$)/.test(category)) return "green";
  return "neutral";
}

const TONE_CLASS: Record<Tone, string> = {
  green: "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300",
  amber: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
  red: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300",
  neutral: "",
};

export function CategoryBadge({ category }: { category: string | null | undefined }) {
  if (!category) return null;
  const tone = categoryTone(category);
  return (
    <Badge variant={tone === "neutral" ? "secondary" : "outline"} className={cn("border-transparent", TONE_CLASS[tone])}>
      {category}
    </Badge>
  );
}

export function PassFailBadge({ passed, children }: { passed: boolean; children: ReactNode }) {
  return (
    <Badge variant="outline" className={cn("border-transparent", TONE_CLASS[passed ? "green" : "red"])}>
      {children}
    </Badge>
  );
}
