// Types for the Live Resolution Console. Mirrors docs/Shared Contract.md sections 2.4, 2.6, 2.7.
// Owned by the Voice AI role.

export type Language = "en" | "ta" | "hi";
export type CallMode = "live" | "mock";

export type SayCategory =
  | "IDENTITY_OK"
  | "IDENTITY_FAILED"
  | "ACCOUNT_SUMMARY"
  | "CLAIM_VERIFIED"
  | "CLAIM_PROBABLE_REVIEW"
  | "CLAIM_NOT_FOUND_REVIEW"
  | "POLICY_OFFER"
  | "POLICY_DENIED"
  | "POLICY_ESCALATE"
  | "COMPLAINT_HOLD"
  | "PTP_CONFIRMED"
  | "PTP_INVALID"
  | "LINK_SENT"
  | "ESCALATED"
  | "DISPOSITION_SAVED"
  | "BLOCKED_BY_COMPLIANCE";

export type ToolName =
  | "verify_guardian_identity"
  | "get_account_context"
  | "verify_payment_claim"
  | "evaluate_policy_action"
  | "accept_policy_option"
  | "record_promise_to_pay"
  | "create_payment_link"
  | "create_escalation"
  | "record_disposition";

export type EscalationReason =
  | "refund"
  | "dispute"
  | "complaint_hold"
  | "hardship"
  | "policy_exception"
  | "human_requested";

export type RequestedAction =
  | "instalment"
  | "deferral"
  | "discount"
  | "late_fee_waiver"
  | "refund"
  | "cancellation"
  | "scholarship_change";

export interface ComplianceCheck {
  check: string;
  passed: boolean;
  detail: string;
}

export interface DynamicVariables {
  call_id: string;
  due_id: string;
  institute_name: string;
  guardian_first_name: string;
  preferred_language: Language;
  grievance_contact: string;
}

export interface VoiceSession {
  call_id: string;
  mode: CallMode;
  agent_id: string | null;
  conversation_token: string | null;
  signed_url: string | null;
  dynamic_variables: DynamicVariables;
  /** Proposed additive field (see agent/NOTES.md). May be absent. */
  compliance?: ComplianceCheck[];
}

export interface TranscriptLine {
  role: "agent" | "user";
  text: string;
  at: string; // ISO 8601 UTC
  language?: Language;
}

export interface EndCallBody {
  duration_seconds: number;
  language_detected: Language;
  transcript: TranscriptLine[];
  outcome_code: string;
}

export interface ToolResponse<R = Record<string, unknown>> {
  ok: boolean;
  say_category: SayCategory;
  result: R;
  error: null | { code: string; message: string };
}

export interface DbChange {
  entity_type: string;
  entity_id: string;
  change: string;
}

export interface CallEvent {
  seq: number;
  tool: string;
  args: Record<string, unknown>;
  result: Record<string, unknown>;
  say_category: SayCategory | null;
  compliance: ComplianceCheck[];
  db_changes: DbChange[];
  created_at: string;
}

export interface CallEventsResponse {
  items: CallEvent[];
}

export type DueFlag =
  | "scholarship"
  | "open_complaint"
  | "refund_pending"
  | "ptp_active"
  | "claim_pending";

export interface DueRow {
  id: string;
  learner_name: string;
  program_name: string;
  guardian_name: string;
  guardian_phone_masked: string;
  preferred_language: Language;
  instalment_label: string;
  amount_paise: number;
  paid_paise: number;
  due_date: string;
  days_overdue: number;
  status: "open" | "partially_paid" | "paid" | "disputed" | "written_off";
  reminders_paused: boolean;
  pause_reason: string | null;
  pause_until: string | null;
  flags: DueFlag[];
  recommended_action: string | null;
  rationale: string | null;
  estimated_cost_paise: number | null;
  priority_score: number | null;
  last_contacted_at: string | null;
}

export interface ListResponse<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

export interface ApiErrorBody {
  error: { code: string; message: string; details: Record<string, unknown> };
}

/** The five demo fixtures from contract 2.8. Searched by learner name in the due picker. */
export const DEMO_FIXTURES = [
  { key: "DEMO_VERIFIED", learner: "Arjun Kumar", guardian: "Ramesh Kumar", dob: "2009-04-12", last4: "4821", label: "Claim verified" },
  { key: "DEMO_NOT_FOUND", learner: "Ananya Sharma", guardian: "Priya Sharma", dob: "2010-08-03", last4: "7712", label: "Claim not verified" },
  { key: "DEMO_INSTALMENT", learner: "Karthik N", guardian: "Lakshmi Narayanan", dob: "2008-11-21", last4: "3390", label: "Instalment within policy" },
  { key: "DEMO_DISCOUNT_REFUND", learner: "Meera Iyer", guardian: "Suresh Iyer", dob: "2009-01-30", last4: "5504", label: "Discount / refund request" },
  { key: "DEMO_COMPLAINT", learner: "Ayaan Khan", guardian: "Fatima Begum", dob: "2010-06-15", last4: "6617", label: "Open complaint hold" },
] as const;

export type FixtureKey = (typeof DEMO_FIXTURES)[number]["key"];
