import type { ReactNode } from "react";
import { Badge } from "./ConsoleBadge";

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
  green: "badge-green",
  amber: "badge-amber",
  red: "badge-rose",
  neutral: "",
};

export function CategoryBadge({ category }: { category: string | null | undefined }) {
  if (!category) return null;
  const tone = categoryTone(category);
  return (
    <Badge variant={tone === "neutral" ? "secondary" : "outline"} className={TONE_CLASS[tone]}>
      {category}
    </Badge>
  );
}

export function PassFailBadge({ passed, children }: { passed: boolean; children: ReactNode }) {
  return (
    <Badge variant="outline" className={TONE_CLASS[passed ? "green" : "red"]}>
      {children}
    </Badge>
  );
}
