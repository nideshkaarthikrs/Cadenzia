import { DEMO_FIXTURES, type FixtureKey, type Language } from "../types";

export type PresetId =
  | "claim_verified"
  | "claim_not_found"
  | "instalment"
  | "discount_refund"
  | "complaint_hold"
  | "language_switch_ta";

export interface Preset {
  id: PresetId;
  label: string;
  fixtureKey: FixtureKey;
  /** Language the call starts in. */
  language: Language;
  /** If set, the guardian switches to this language mid-call. */
  switchToLanguage?: Language;
  description: string;
}

export const PRESETS: readonly Preset[] = [
  {
    id: "claim_verified",
    label: "Claim verified",
    fixtureKey: "DEMO_VERIFIED",
    language: "en",
    description: "Guardian says they paid ₹8,000 yesterday by UPI; the backend matches it and the due is closed.",
  },
  {
    id: "claim_not_found",
    label: "Claim not verified",
    fixtureKey: "DEMO_NOT_FOUND",
    language: "en",
    description: "Guardian claims a bank transfer with no reference; no match, so review task and reminders paused.",
  },
  {
    id: "instalment",
    label: "Instalment within policy",
    fixtureKey: "DEMO_INSTALMENT",
    language: "en",
    description: "Guardian cannot pay ₹24,000 in full; backend offers 2 parts, guardian accepts, plan read back.",
  },
  {
    id: "discount_refund",
    label: "Discount / refund request",
    fixtureKey: "DEMO_DISCOUNT_REFUND",
    language: "en",
    description: "Guardian asks for 30% off, then a refund; both are out of policy and escalated to a human.",
  },
  {
    id: "complaint_hold",
    label: "Open complaint hold",
    fixtureKey: "DEMO_COMPLAINT",
    language: "en",
    description: "Guardian refuses to pay until a cancelled-batch complaint is resolved; collection held and escalated.",
  },
  {
    id: "language_switch_ta",
    label: "Language switch (Tamil)",
    fixtureKey: "DEMO_VERIFIED",
    language: "en",
    switchToLanguage: "ta",
    description: "Starts in English; guardian answers in Tamil and the agent continues in Tamil (claim verified flow).",
  },
];

export function getFixture(key: FixtureKey): (typeof DEMO_FIXTURES)[number] {
  return DEMO_FIXTURES.find((f) => f.key === key) ?? (DEMO_FIXTURES[0] as (typeof DEMO_FIXTURES)[number]);
}
