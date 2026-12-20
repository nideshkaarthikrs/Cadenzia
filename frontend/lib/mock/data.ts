import type {
  AuditLog,
  Benchmark,
  Candidate,
  Claim,
  DueRow,
  Escalation,
  FeedItem,
  Organisation,
  Policy,
  TimelineItem,
} from "@/types/api";

export const mockId = (n: number) =>
  "10000000-0000-4000-8000-" + String(n).padStart(12, "0");
export const day = (offset = 0) =>
  new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
export const ago = (minutes: number) =>
  new Date(Date.now() - minutes * 60000).toISOString();
export const defaultOrg: Organisation = {
  id: mockId(1),
  name: "Apex Learning Academy, Chennai",
  org_type: "coaching",
  timezone: "Asia/Kolkata",
  calling_window: { start: "08:00", end: "19:00" },
  demo_override_active: false,
};
export const defaultPolicy: Policy = {
  max_ptp_days: 15,
  max_instalment_parts: 2,
  min_amount_for_instalments_paise: 1000000,
  allow_discount_by_ai: false,
  max_late_fee_waiver_paise: 50000,
  max_deferral_days: 15,
  hold_on_open_high_priority_complaint: true,
  auto_reconcile_exact_match: true,
  auto_match_tolerance_paise: 0,
  always_human_request_types: [
    "refund",
    "cancellation",
    "scholarship_change",
    "dispute",
  ],
  frequency_caps: { calls_per_day: 1, calls_per_week: 3, messages_per_day: 1 },
  channel_costs_paise: { reminder: 12, voice_call: 900, human_review: 4000 },
};
const firstNames = [
  "Arjun",
  "Ananya",
  "Karthik",
  "Meera",
  "Ayaan",
  "Diya",
  "Ishaan",
  "Nila",
  "Vihaan",
  "Sahana",
  "Riya",
  "Aditya",
];
const surnames = [
  "Kumar",
  "Sharma",
  "N",
  "Iyer",
  "Khan",
  "Rao",
  "Menon",
  "Patel",
  "Singh",
  "Das",
];
const guardians = [
  "Ramesh Kumar",
  "Priya Sharma",
  "Lakshmi Narayanan",
  "Suresh Iyer",
  "Fatima Begum",
];
const amounts = [8000, 12000, 24000, 18000, 15000];
const programs = [
  "JEE Advanced",
  "NEET Foundation",
  "Class XII CBSE",
  "Class X Foundation",
];
export function initialDues(): DueRow[] {
  return Array.from({ length: 120 }, (_, i): DueRow => {
    const paid = i >= 8 && i % 3 === 0;
    const partial = i > 6 && i % 7 === 0 && !paid;
    const amount = (amounts[i % 5] + (i > 4 ? (i % 4) * 1000 : 0)) * 100;
    const paused = i === 1 || i === 4 || i === 5;
    return {
      id: mockId(100 + i),
      learner_name:
        firstNames[i % 12] + " " + surnames[Math.floor(i / 12) % 10],
      program_name: programs[i % 4],
      guardian_name:
        guardians[i] ||
        ["Vikram", "Sunita", "Rajesh", "Kavitha", "Naveen", "Asha"][i % 6] +
          " " +
          surnames[Math.floor(i / 6) % 10],
      guardian_phone_masked: "98XXXXXX" + String(21 + (i % 78)),
      preferred_language: (["en", "hi", "ta"] as const)[i % 3],
      instalment_label: "Term " + ((i % 3) + 1),
      amount_paise: amount,
      paid_paise: paid ? amount : partial ? Math.floor(amount / 2) : 0,
      due_date: day(-3 - (i % 25)),
      days_overdue: 3 + (i % 25),
      status: paid ? "paid" : partial ? "partially_paid" : "open",
      reminders_paused: paused,
      pause_reason:
        i === 4 ? "complaint_hold" : paused ? "claim_pending" : null,
      pause_until:
        paused && i !== 4
          ? new Date(Date.now() + 172800000).toISOString()
          : null,
      flags:
        i === 4
          ? ["open_complaint"]
          : paused
            ? ["claim_pending"]
            : i === 3
              ? ["refund_pending"]
              : i > 7 && i % 11 === 0
                ? ["scholarship"]
                : i > 8 && !paid && i % 5 === 0
                  ? ["ptp_active"]
                  : [],
      recommended_action: paid
        ? "SUPPRESS_VERIFIED"
        : i === 4
          ? "HUMAN_ESCALATION"
          : paused
            ? "WAIT"
            : i % 3 === 0
              ? "AI_VOICE_CALL"
              : "LOW_COST_REMINDER",
      rationale: paid
        ? "Verified payment recorded. Suppress outreach."
        : i === 4
          ? "High-priority open complaint requires staff review."
          : paused
            ? "Payment claim awaiting verification."
            : i % 3 === 0
              ? "Overdue balance requires a conversation."
              : "Low-cost reminder is appropriate under policy.",
      estimated_cost_paise:
        paid || paused ? (i === 4 ? 4000 : 0) : i % 3 === 0 ? 900 : 12,
      priority_score: paid ? 0 : 40 + (i % 60),
      last_contacted_at: i % 4 === 0 ? null : ago(i * 35 + 20),
    };
  }).map((due, i) =>
    i < 5
      ? {
          ...due,
          learner_name: [
            "Arjun Kumar",
            "Ananya Sharma",
            "Karthik N",
            "Meera Iyer",
            "Ayaan Khan",
          ][i],
        }
      : due,
  );
}
export const nearCandidate: Candidate = {
  transaction_id: mockId(501),
  reference_id: "UPI412345678902",
  amount_paise: 800000,
  txn_date: day(-1),
  payer_name: "Diya Rao",
  source: "Bank feed",
  score: 78,
  breakdown: { reference: 28, amount: 25, date: 15, phone: 5, name: 5 },
};
export interface MockState {
  org: Organisation;
  policy: Policy;
  dues: DueRow[];
  claims: Claim[];
  escalations: Escalation[];
  feed: FeedItem[];
  timeline: Record<string, TimelineItem[]>;
  audit: AuditLog[];
  payments: Record<
    string,
    { due_id: string; amount_paise: number; verified: boolean }
  >;
  benchmark: Benchmark | null;
  transactions: Candidate[];
  prevented: number;
  autoVerified: number;
}
export function seed(): MockState {
  const dues = initialDues();
  const claims: Claim[] = [1, 5].map((i) => ({
    id: mockId(700 + i),
    due_id: dues[i].id,
    learner_name: dues[i].learner_name,
    guardian_name: dues[i].guardian_name,
    claimed_amount_paise: dues[i].amount_paise,
    claimed_reference: i === 5 ? "UPI412345678902" : null,
    claimed_date: day(-1),
    claimed_method: "upi",
    status: i === 5 ? "probable" : "not_found",
    confidence_score: i === 5 ? 78 : 0,
    created_at: ago(18 + i * 10),
    candidates: i === 5 ? [nearCandidate] : [],
  }));
  const escalations: Escalation[] = [3, 4].map((i) => ({
    id: mockId(800 + i),
    due_id: dues[i].id,
    guardian_name: dues[i].guardian_name,
    learner_name: dues[i].learner_name,
    reason_code: i === 4 ? "complaint_hold" : "refund",
    summary:
      i === 4
        ? "Guardian reports a cancelled batch. Collection on hold until complaint is resolved."
        : "Guardian requested a refund. Staff approval required.",
    priority: i === 4 ? "high" : "medium",
    status: "open",
    call_id: null,
    created_at: ago(i * 18),
  }));
  const feed: FeedItem[] = [
    {
      id: mockId(901),
      kind: "paused",
      message: "Payment claim awaiting review · Ananya Sharma",
      due_id: dues[1].id,
      created_at: ago(8),
    },
    {
      id: mockId(902),
      kind: "verified",
      message: "Bank payment reconciled · " + dues[9].learner_name,
      due_id: dues[9].id,
      created_at: ago(22),
    },
    {
      id: mockId(903),
      kind: "escalated",
      message: "Complaint hold applied · Ayaan Khan",
      due_id: dues[4].id,
      created_at: ago(36),
    },
    {
      id: mockId(904),
      kind: "reminder_prevented",
      message: "Unnecessary reminder suppressed · " + dues[12].learner_name,
      due_id: dues[12].id,
      created_at: ago(49),
    },
    {
      id: mockId(905),
      kind: "ptp",
      message: "Payment promise scheduled · " + dues[10].learner_name,
      due_id: dues[10].id,
      created_at: ago(72),
    },
  ];
  return {
    org: defaultOrg,
    policy: defaultPolicy,
    dues,
    claims,
    escalations,
    feed,
    timeline: {},
    audit: [],
    payments: {},
    benchmark: null,
    transactions: [
      {
        ...nearCandidate,
        transaction_id: mockId(500),
        reference_id: "UPI412345678901",
        payer_name: "Ramesh Kumar",
        score: 100,
      },
      nearCandidate,
    ],
    prevented: 24,
    autoVerified: 14,
  };
}
