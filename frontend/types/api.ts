export type Language = "en" | "ta" | "hi";
export type DueStatus =
  "open" | "partially_paid" | "paid" | "disputed" | "written_off";
export type PauseReason =
  | "claim_pending"
  | "hardship"
  | "dispute"
  | "complaint_hold"
  | "opt_out"
  | "escalation";
export type ChannelAction =
  | "SUPPRESS_VERIFIED"
  | "LOW_COST_REMINDER"
  | "AI_VOICE_CALL"
  | "SCHEDULED_CALLBACK"
  | "HUMAN_ESCALATION"
  | "WAIT";
export type ClaimStatus = "verified" | "probable" | "not_found" | "rejected";
export type EscalationReason =
  | "refund"
  | "dispute"
  | "complaint_hold"
  | "hardship"
  | "policy_exception"
  | "human_requested";
export type ActorType =
  "user" | "ai_agent" | "system" | "webhook" | "scheduler";
export type DueFlag =
  | "scholarship"
  | "open_complaint"
  | "refund_pending"
  | "ptp_active"
  | "claim_pending";
export type RecordType =
  "scholarship" | "refund_request" | "deferral_request" | "complaint";
export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}
export interface ApiErrorBody {
  error: { code: string; message: string; details: Record<string, unknown> };
}
export interface Organisation {
  id: string;
  name: string;
  org_type: "coaching" | "school" | "sports_academy" | "arts_school";
  timezone: string;
  calling_window: { start: string; end: string };
  demo_override_active: boolean;
}
export interface Overview {
  verified_recovered_paise: number;
  claims_auto_verified: number;
  claims_pending_review: number;
  incorrect_reminders_prevented: number;
  staff_hours_saved: number;
  staff_hours_assumptions: {
    minutes_per_manual_call: number;
    minutes_per_manual_claim_check: number;
  };
  cost_per_verified_resolution_paise: {
    routing: number;
    fixed_calling: number;
  };
  ptp: { due_this_week: number; kept: number; broken: number };
  is_seeded_data: boolean;
}
export interface Trend {
  points: { date: string; verified_paise: number; claims_verified: number }[];
}
export type Outcome =
  "verified_paid" | "plan_agreed" | "in_review" | "escalated" | "open";
export interface Breakdown {
  slices: { outcome: Outcome; count: number }[];
}
export interface FeedItem {
  id: string;
  kind: "verified" | "paused" | "escalated" | "ptp" | "reminder_prevented";
  message: string;
  due_id: string;
  created_at: string;
}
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
  status: DueStatus;
  reminders_paused: boolean;
  pause_reason: PauseReason | null;
  pause_until: string | null;
  flags: DueFlag[];
  recommended_action: ChannelAction;
  rationale: string;
  estimated_cost_paise: number;
  priority_score: number;
  last_contacted_at: string | null;
}
export interface TimelineItem {
  id: string;
  kind:
    | "decision"
    | "message"
    | "call"
    | "claim"
    | "payment"
    | "ptp"
    | "escalation"
    | "pause"
    | "audit";
  title: string;
  detail: string;
  actor_type: ActorType;
  created_at: string;
}
export interface DueDetail {
  due: DueRow;
  learner_records: Record<string, unknown>[];
  timeline: TimelineItem[];
}
export interface RouterResult {
  decisions: number;
  by_action: Record<ChannelAction, number>;
  messages_simulated: number;
}
export interface ClaimInput {
  call_id?: string;
  claimed_amount_paise: number;
  reference_hint?: string;
  payment_date: string;
  method: string;
}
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
export interface ToolResult<T> {
  ok: boolean;
  say_category: SayCategory;
  result: T;
  error: { code: string; message: string } | null;
}
export type ClaimResult = ToolResult<{
  claim_id: string;
  status: ClaimStatus;
  confidence_score: number;
  pause_until?: string;
}>;
export interface PaymentLink {
  payment_id: string;
  provider: string;
  url: string;
  is_simulated: boolean;
}
export interface PaymentResult {
  status: "verified";
  due: DueRow;
}
export interface Candidate {
  transaction_id: string;
  reference_id: string;
  amount_paise: number;
  txn_date: string;
  payer_name: string;
  source: string;
  score: number;
  breakdown: {
    reference: number;
    amount: number;
    date: number;
    phone: number;
    name: number;
  };
}
export interface Claim {
  id: string;
  due_id: string;
  guardian_name: string;
  learner_name: string;
  claimed_amount_paise: number;
  claimed_reference: string | null;
  claimed_date: string;
  claimed_method: string;
  status: ClaimStatus;
  confidence_score: number;
  created_at: string;
  candidates: Candidate[];
}
export interface ClaimDecision {
  claim: Claim;
  due: DueRow;
}
export interface Escalation {
  id: string;
  due_id: string;
  guardian_name: string;
  learner_name: string;
  reason_code: EscalationReason;
  summary: string;
  priority: string | number;
  status: string;
  call_id: string | null;
  created_at: string;
}
export interface Policy {
  max_ptp_days: number;
  max_instalment_parts: number;
  min_amount_for_instalments_paise: number;
  allow_discount_by_ai: boolean;
  max_late_fee_waiver_paise: number;
  max_deferral_days: number;
  hold_on_open_high_priority_complaint: boolean;
  auto_reconcile_exact_match: boolean;
  auto_match_tolerance_paise: number;
  always_human_request_types: string[];
  frequency_caps: {
    calls_per_day: number;
    calls_per_week: number;
    messages_per_day: number;
  };
  channel_costs_paise: {
    reminder: number;
    voice_call: number;
    human_review: number;
  };
}
export interface Metrics {
  total_cost_paise: number;
  verified_resolutions: number;
  cost_per_verified_resolution_paise: number;
  reminders_to_already_paid: number;
  human_tasks: number;
}
export interface Benchmark {
  fixed_calling: Metrics;
  routing: Metrics;
  is_simulated: boolean;
}
export interface ImportResult {
  rows_total: number;
  rows_valid: number;
  errors: { row: number; message: string }[];
  onboarding_ms: number;
}
export interface AuditLog {
  id: string;
  actor_type: ActorType;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  details: Record<string, unknown>;
  created_at: string;
}
export type ScheduledJob = { id: string; status: string } & Record<
  string,
  unknown
>;
export interface VoiceSession {
  call_id: string;
  mode: "live" | "mock";
  agent_id: string | null;
  conversation_token: string | null;
  signed_url: string | null;
  dynamic_variables: {
    call_id: string;
    due_id: string;
    institute_name: string;
    guardian_first_name: string;
    preferred_language: Language;
    grievance_contact: string;
  };
}
export interface CallEvent {
  seq: number;
  tool: string;
  args: Record<string, unknown>;
  result: Record<string, unknown>;
  say_category: SayCategory;
  compliance: { check: string; passed: boolean; detail: string }[];
  db_changes: { entity_type: string; entity_id: string; change: string }[];
  created_at: string;
}
