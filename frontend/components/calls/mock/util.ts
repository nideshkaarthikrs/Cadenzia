// Small narrowing helpers for untyped tool results. No `any`.

export type Rec = Record<string, unknown>;

export function asRec(v: unknown): Rec {
  return typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Rec) : {};
}
export function asArr(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}
export function asNum(v: unknown, fallback = 0): number {
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}
export function asStr(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback;
}

/** YYYY-MM-DD for "n days ago" in IST. */
export function istDateDaysAgo(n: number, now: number = Date.now()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(now - n * 86_400_000));
}
