import { money } from "@/lib/format";
import { seed, day, ago, type MockState } from "./data";
import type {
  Benchmark,
  ChannelAction,
  Claim,
  ClaimInput,
  ClaimResult,
  DueRow,
  FeedItem,
  ImportResult,
  Metrics,
  Overview,
  Page,
  TimelineItem,
} from "@/types/api";

const STORAGE = "cadenzia-mock-v1";
const uuid = () => crypto.randomUUID();
export class MockError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
function load(): MockState {
  const raw = localStorage.getItem(STORAGE);
  if (raw) {
    try {
      return JSON.parse(raw) as MockState;
    } catch {
      localStorage.removeItem(STORAGE);
    }
  }
  const state = seed();
  save(state);
  return state;
}
function save(state: MockState) {
  localStorage.setItem(STORAGE, JSON.stringify(state));
}
function page<T>(items: T[], query: URLSearchParams): Page<T> {
  const current = Math.max(1, Number(query.get("page") || 1));
  const size = Math.min(100, Math.max(1, Number(query.get("page_size") || 20)));
  return {
    items: items.slice((current - 1) * size, current * size),
    total: items.length,
    page: current,
    page_size: size,
  };
}
function findDue(state: MockState, id: string) {
  const due = state.dues.find((d) => d.id === id);
  if (!due) throw new MockError("Fee due was not found.", 404);
  return due;
}
function log(
  state: MockState,
  due: DueRow,
  kind: TimelineItem["kind"],
  title: string,
  detail: string,
  feedKind?: FeedItem["kind"],
) {
  const created_at = new Date().toISOString();
  (state.timeline[due.id] ||= []).unshift({
    id: uuid(),
    kind,
    title,
    detail,
    actor_type: "user",
    created_at,
  });
  state.audit.unshift({
    id: uuid(),
    actor_type: "user",
    actor_id: null,
    action: kind,
    entity_type: "fee_due",
    entity_id: due.id,
    details: { title, detail },
    created_at,
  });
  if (feedKind)
    state.feed.unshift({
      id: uuid(),
      kind: feedKind,
      message: title + " · " + due.learner_name,
      due_id: due.id,
      created_at,
    });
}
function route(state: MockState, due: DueRow) {
  if (due.status === "paid" || due.status === "written_off") {
    due.recommended_action = "SUPPRESS_VERIFIED";
    due.rationale = "Verified or closed balance. Suppress outreach.";
    due.estimated_cost_paise = 0;
  } else if (
    due.flags.includes("open_complaint") &&
    state.policy.hold_on_open_high_priority_complaint
  ) {
    due.recommended_action = "HUMAN_ESCALATION";
    due.rationale = "High-priority complaint requires staff review.";
    due.estimated_cost_paise = state.policy.channel_costs_paise.human_review;
  } else if (due.reminders_paused) {
    due.recommended_action = "WAIT";
    due.rationale = "Reminders paused under policy.";
    due.estimated_cost_paise = 0;
  } else if (due.flags.includes("ptp_active")) {
    due.recommended_action = "SCHEDULED_CALLBACK";
    due.rationale = "Wait for scheduled payment promise.";
    due.estimated_cost_paise = 0;
  } else {
    due.recommended_action =
      due.days_overdue > 14 ? "AI_VOICE_CALL" : "LOW_COST_REMINDER";
    due.rationale =
      due.days_overdue > 14
        ? "Overdue balance requires a conversation."
        : "Low-cost reminder is appropriate.";
    due.estimated_cost_paise =
      due.recommended_action === "AI_VOICE_CALL"
        ? state.policy.channel_costs_paise.voice_call
        : state.policy.channel_costs_paise.reminder;
  }
}
function reconcile(state: MockState, due: DueRow, amount: number) {
  due.paid_paise = Math.min(due.amount_paise, due.paid_paise + amount);
  due.status = due.paid_paise >= due.amount_paise ? "paid" : "partially_paid";
  due.flags = due.flags.filter((f) => f !== "claim_pending");
  due.reminders_paused = due.flags.includes("open_complaint");
  due.pause_reason = due.reminders_paused ? "complaint_hold" : null;
  due.pause_until = null;
  route(state, due);
  log(
    state,
    due,
    "payment",
    "Payment verified",
    money(amount) + " reconciled against the balance.",
    "verified",
  );
}
function overview(state: MockState): Overview {
  const recovered = state.dues.reduce((sum, due) => sum + due.paid_paise, 0);
  const verified = state.dues.filter((d) => d.status === "paid").length;
  const pending = state.claims.filter(
    (c) => c.status === "probable" || c.status === "not_found",
  ).length;
  return {
    verified_recovered_paise: recovered,
    claims_auto_verified: state.autoVerified,
    claims_pending_review: pending,
    incorrect_reminders_prevented: state.prevented,
    staff_hours_saved: (state.prevented * 6 + state.autoVerified * 15) / 60,
    staff_hours_assumptions: {
      minutes_per_manual_call: 6,
      minutes_per_manual_claim_check: 15,
    },
    cost_per_verified_resolution_paise: {
      routing: Math.round(
        state.dues.reduce((sum, d) => sum + d.estimated_cost_paise, 0) /
          Math.max(1, verified),
      ),
      fixed_calling: Math.round(
        (state.dues.length * state.policy.channel_costs_paise.voice_call) /
          Math.max(1, verified),
      ),
    },
    ptp: {
      due_this_week: state.dues.filter((d) => d.flags.includes("ptp_active"))
        .length,
      kept: 7,
      broken: 2,
    },
    is_seeded_data: true,
  };
}
function benchmark(state: MockState): Benchmark {
  const paid = state.dues.filter((d) => d.status === "paid").length;
  const metrics = (
    cost: number,
    reminders: number,
    human: number,
  ): Metrics => ({
    total_cost_paise: cost,
    verified_resolutions: paid,
    cost_per_verified_resolution_paise: Math.round(cost / Math.max(1, paid)),
    reminders_to_already_paid: reminders,
    human_tasks: human,
  });
  return {
    fixed_calling: metrics(
      state.dues.length * state.policy.channel_costs_paise.voice_call,
      paid,
      state.escalations.length,
    ),
    routing: metrics(
      state.dues.reduce((sum, d) => sum + d.estimated_cost_paise, 0),
      0,
      state.escalations.filter((e) => e.status !== "resolved").length,
    ),
    is_simulated: true,
  };
}
function csvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"' && quoted && text[i + 1] === '"') {
      value += '"';
      i++;
    } else if (char === '"') quoted = !quoted;
    else if (char === "," && !quoted) {
      row.push(value.trim());
      value = "";
    } else if (char === "\n" && !quoted) {
      row.push(value.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      value = "";
    } else value += char;
  }
  row.push(value.trim());
  if (row.some(Boolean)) rows.push(row);
  if (quoted) throw new MockError("CSV includes an unclosed quotation mark.");
  return rows;
}
async function importFile(
  state: MockState,
  resource: string,
  form: FormData,
  dryRun: boolean,
): Promise<ImportResult> {
  const start = performance.now();
  const file = form.get("file");
  if (!(file instanceof File)) throw new MockError("Choose a CSV file.");
  const [headers = [], ...rows] = csvRows(
    (await file.text()).replace(/^\uFEFF/, ""),
  );
  const required =
    resource === "dues"
      ? ["learner_name", "guardian_name", "amount_paise", "due_date"]
      : ["reference_id", "amount_paise", "txn_date", "payer_name"];
  const errors: ImportResult["errors"] = [];
  if (!required.every((h) => headers.includes(h)))
    throw new MockError("Required columns: " + required.join(", "));
  const valid = rows.flatMap((cells, index) => {
    const record = Object.fromEntries(
      headers.map((h, i) => [h, cells[i] ?? ""]),
    );
    if (
      !required.every((h) => record[h]) ||
      !Number.isSafeInteger(Number(record.amount_paise)) ||
      Number(record.amount_paise) <= 0 ||
      !Number.isFinite(Date.parse(record.due_date || record.txn_date))
    ) {
      errors.push({
        row: index + 2,
        message: "Missing or invalid required value.",
      });
      return [];
    }
    return [record];
  });
  if (!dryRun && errors.length === 0)
    for (const record of valid) {
      if (resource === "dues")
        state.dues.push({
          ...state.dues[0],
          id: uuid(),
          learner_name: record.learner_name,
          guardian_name: record.guardian_name,
          program_name: record.program_name || "Imported",
          amount_paise: Number(record.amount_paise),
          paid_paise: 0,
          due_date: record.due_date,
          days_overdue: Math.max(
            0,
            Math.floor((Date.now() - Date.parse(record.due_date)) / 86400000),
          ),
          status: "open",
          flags: [],
          reminders_paused: false,
          pause_reason: null,
          pause_until: null,
          last_contacted_at: null,
        });
      else
        state.transactions.push({
          transaction_id: uuid(),
          reference_id: record.reference_id,
          amount_paise: Number(record.amount_paise),
          txn_date: record.txn_date,
          payer_name: record.payer_name,
          source: "Imported bank feed",
          score: 100,
          breakdown: { reference: 50, amount: 25, date: 15, phone: 5, name: 5 },
        });
    }
  return {
    rows_total: rows.length,
    rows_valid: valid.length,
    errors,
    onboarding_ms: Math.round(performance.now() - start),
  };
}
export async function mockRequest(
  path: string,
  init: RequestInit,
  key: string,
): Promise<unknown> {
  if (!key.trim()) throw new MockError("Enter a demo access key.", 401);
  const state = load();
  const url = new URL(path, "http://mock");
  const query = url.searchParams;
  const parts = url.pathname.split("/").filter(Boolean);
  const method = init.method || "GET";
  const body =
    typeof init.body === "string"
      ? (JSON.parse(init.body) as Record<string, unknown>)
      : {};
  const [resource, id, action] = parts;
  if (method === "GET") {
    if (resource === "orgs") return state.org;
    if (resource === "analytics") {
      if (id === "overview") return overview(state);
      if (id === "feed")
        return { items: state.feed.slice(0, Number(query.get("limit") || 20)) };
      if (id === "trend") {
        const count = Number(query.get("days") || 30);
        const total = overview(state).verified_recovered_paise;
        const weights = Array.from({ length: count }, (_, i) =>
          i % 7 === 0 ? 0.25 : 0.5 + ((i * 13) % 11) / 6,
        );
        const weightTotal = weights.reduce((sum, weight) => sum + weight, 0);
        let cumulative = 0;
        return {
          points: weights.map((weight, i) => {
            cumulative += weight;
            return {
              date: day(i - count + 1),
              verified_paise: Math.round((total * cumulative) / weightTotal),
              claims_verified: Math.floor(
                (state.autoVerified * cumulative) / weightTotal,
              ),
            };
          }),
        };
      }
      if (id === "breakdown") {
        const outcomes = state.dues.map((d) =>
          d.status === "paid"
            ? "verified_paid"
            : d.flags.includes("open_complaint")
              ? "escalated"
              : d.flags.includes("claim_pending")
                ? "in_review"
                : d.flags.includes("ptp_active")
                  ? "plan_agreed"
                  : "open",
        );
        return {
          slices: [
            "verified_paid",
            "plan_agreed",
            "in_review",
            "escalated",
            "open",
          ].map((outcome) => ({
            outcome,
            count: outcomes.filter((o) => o === outcome).length,
          })),
        };
      }
    }
    if (resource === "dues") {
      if (id) {
        const due = findDue(state, id);
        return {
          due,
          learner_records: due.flags.includes("open_complaint")
            ? [
                {
                  record_type: "complaint",
                  summary: "Batch cancelled",
                  priority: "high",
                  status: "open",
                },
              ]
            : [],
          timeline: state.timeline[id] || [
            {
              id: uuid(),
              kind: "decision",
              title: "Channel routing decision",
              detail: due.rationale,
              actor_type: "system",
              created_at: due.last_contacted_at || ago(120),
            },
          ],
        };
      }
      const search = (query.get("search") || "").toLowerCase();
      const list = state.dues.filter(
        (d) =>
          (!query.get("status") || d.status === query.get("status")) &&
          (!query.get("action") ||
            d.recommended_action === query.get("action")) &&
          (!query.get("paused") ||
            String(d.reminders_paused) === query.get("paused")) &&
          (d.learner_name + " " + d.guardian_name)
            .toLowerCase()
            .includes(search),
      );
      const sort = query.get("sort") as keyof DueRow | null;
      if (sort)
        list.sort((a, b) => {
          const first = a[sort];
          const second = b[sort];
          return (
            (typeof first === "number" && typeof second === "number"
              ? first - second
              : String(first).localeCompare(String(second))) *
            (query.get("order") === "desc" ? -1 : 1)
          );
        });
      return page(list, query);
    }
    if (resource === "claims")
      return page(
        state.claims.filter(
          (c) =>
            !query.get("status") ||
            query.get("status")!.split(",").includes(c.status),
        ),
        query,
      );
    if (resource === "escalations")
      return page(
        state.escalations.filter(
          (e) =>
            !query.get("status") ||
            query.get("status")!.split(",").includes(e.status),
        ),
        query,
      );
    if (resource === "policies") return state.policy;
    if (resource === "benchmark") {
      if (!state.benchmark) return benchmark(state);
      return state.benchmark;
    }
    if (resource === "audit")
      return page(
        state.audit.filter(
          (event) =>
            (!query.get("actor_type") ||
              event.actor_type === query.get("actor_type")) &&
            (!query.get("entity_type") ||
              event.entity_type
                .toLowerCase()
                .includes(query.get("entity_type")!.toLowerCase())) &&
            (!query.get("action") ||
              event.action
                .toLowerCase()
                .includes(query.get("action")!.toLowerCase())) &&
            (!query.get("date") ||
              new Date(event.created_at).toLocaleDateString("en-CA", {
                timeZone: "Asia/Kolkata",
              }) === query.get("date")),
        ),
        query,
      );
    if (resource === "jobs") return page([], query);
    if (resource === "exports") {
      if (query.get("format") === "json") return state.dues;
      const columns = [
        "id",
        "learner_name",
        "guardian_name",
        "amount_paise",
        "paid_paise",
        "status",
      ] as const;
      return [
        columns.join(","),
        ...state.dues.map((d) =>
          columns
            .map((c) => '"' + String(d[c]).replaceAll('"', '""') + '"')
            .join(","),
        ),
      ].join("\n");
    }
  }
  let result: unknown;
  if (resource === "router") {
    const by_action: Record<ChannelAction, number> = {
      SUPPRESS_VERIFIED: 0,
      LOW_COST_REMINDER: 0,
      AI_VOICE_CALL: 0,
      SCHEDULED_CALLBACK: 0,
      HUMAN_ESCALATION: 0,
      WAIT: 0,
    };
    state.dues.forEach((d) => {
      route(state, d);
      by_action[d.recommended_action]++;
    });
    state.prevented = Math.max(state.prevented, by_action.SUPPRESS_VERIFIED);
    result = {
      decisions: state.dues.length,
      by_action,
      messages_simulated: by_action.LOW_COST_REMINDER,
    };
    state.audit.unshift({
      id: uuid(),
      actor_type: "user",
      actor_id: null,
      action: "router.run",
      entity_type: "organization",
      entity_id: state.org.id,
      details: { by_action },
      created_at: ago(0),
    });
  } else if (resource === "dues" && action === "claims") {
    const due = findDue(state, id);
    const input = body as unknown as ClaimInput;
    if (input.claimed_amount_paise <= 0 || !input.payment_date || !input.method)
      throw new MockError("Enter valid payment details.");
    const candidate = state.transactions.find(
      (t) =>
        t.reference_id.toLowerCase() ===
          input.reference_hint?.trim().toLowerCase() &&
        t.amount_paise === input.claimed_amount_paise &&
        !state.claims.some(
          (c) =>
            c.status === "verified" &&
            c.candidates.some((x) => x.transaction_id === t.transaction_id),
        ),
    );
    const exact =
      candidate &&
      state.policy.auto_reconcile_exact_match &&
      candidate.payer_name === due.guardian_name;
    const status = exact ? "verified" : candidate ? "probable" : "not_found";
    const claim: Claim = {
      id: uuid(),
      due_id: id,
      guardian_name: due.guardian_name,
      learner_name: due.learner_name,
      claimed_amount_paise: input.claimed_amount_paise,
      claimed_reference: input.reference_hint || null,
      claimed_date: input.payment_date,
      claimed_method: input.method,
      status,
      confidence_score: exact ? 100 : candidate ? 78 : 0,
      created_at: ago(0),
      candidates: candidate ? [candidate] : [],
    };
    state.claims.unshift(claim);
    if (exact) {
      reconcile(state, due, claim.claimed_amount_paise);
      state.autoVerified++;
    } else {
      due.reminders_paused = true;
      due.pause_reason = "claim_pending";
      due.pause_until = new Date(Date.now() + 172800000).toISOString();
      if (!due.flags.includes("claim_pending")) due.flags.push("claim_pending");
      route(state, due);
      log(
        state,
        due,
        "claim",
        "Claim awaiting review",
        "Reminders paused for 48 hours.",
        "paused",
      );
    }
    result = {
      ok: true,
      say_category: exact
        ? "CLAIM_VERIFIED"
        : candidate
          ? "CLAIM_PROBABLE_REVIEW"
          : "CLAIM_NOT_FOUND_REVIEW",
      result: {
        claim_id: claim.id,
        status,
        confidence_score: claim.confidence_score,
        pause_until: due.pause_until || undefined,
      },
      error: null,
    } satisfies ClaimResult;
  } else if (resource === "dues" && action === "payment-link") {
    const due = findDue(state, id);
    const amount = Number(body.amount_paise);
    if (
      !Number.isSafeInteger(amount) ||
      amount <= 0 ||
      amount > due.amount_paise - due.paid_paise
    )
      throw new MockError("Amount must be within the outstanding balance.");
    const payment_id = uuid();
    state.payments[payment_id] = {
      due_id: id,
      amount_paise: amount,
      verified: false,
    };
    result = {
      payment_id,
      provider: "mock",
      url: location.origin + "/pay/mock/" + payment_id,
      is_simulated: true,
    };
    log(
      state,
      due,
      "message",
      "Payment link generated",
      "Simulated payment link created.",
    );
  } else if (resource === "payments" && id === "mock") {
    const payment = state.payments[action];
    if (!payment) throw new MockError("Payment link not found.", 404);
    const due = findDue(state, payment.due_id);
    if (!payment.verified) {
      reconcile(state, due, payment.amount_paise);
      payment.verified = true;
    }
    result = { status: "verified", due };
  } else if (resource === "claims") {
    const claim = state.claims.find((c) => c.id === id);
    if (!claim || !["probable", "not_found"].includes(claim.status))
      throw new MockError("Claim no longer awaiting review.", 409);
    const due = findDue(state, claim.due_id);
    if (action === "approve") {
      const candidate = claim.candidates.find(
        (c) => c.transaction_id === body.transaction_id,
      );
      if (
        !candidate ||
        state.claims.some(
          (c) =>
            c.status === "verified" &&
            c.candidates.some(
              (x) => x.transaction_id === candidate.transaction_id,
            ),
        )
      )
        throw new MockError("Choose an unused candidate transaction.");
      claim.status = "verified";
      claim.candidates = [candidate];
      reconcile(state, due, candidate.amount_paise);
      log(
        state,
        due,
        "claim",
        "Claim approved",
        String(body.notes || "Approved by staff."),
      );
    } else {
      claim.status = "rejected";
      due.flags = due.flags.filter((f) => f !== "claim_pending");
      due.reminders_paused = due.flags.includes("open_complaint");
      due.pause_reason = due.reminders_paused ? "complaint_hold" : null;
      due.pause_until = null;
      route(state, due);
      log(
        state,
        due,
        "claim",
        "Claim rejected",
        String(body.notes || "Review completed."),
      );
    }
    result = { claim, due };
  } else if (resource === "escalations") {
    const escalation = state.escalations.find((e) => e.id === id);
    if (!escalation) throw new MockError("Escalation not found.", 404);
    escalation.status = "resolved";
    const due = findDue(state, escalation.due_id);
    if (body.resume_reminders) {
      due.flags = due.flags.filter(
        (f) => f !== "open_complaint" && f !== "refund_pending",
      );
      due.reminders_paused = due.flags.includes("claim_pending");
      due.pause_reason = due.reminders_paused ? "claim_pending" : null;
      due.pause_until = null;
      route(state, due);
    }
    log(
      state,
      due,
      "escalation",
      "Escalation resolved",
      String(body.notes || "Resolved by staff."),
    );
    result = escalation;
  } else if (resource === "orgs") {
    state.org.demo_override_active = Boolean(body.active);
    result = state.org;
    state.audit.unshift({
      id: uuid(),
      actor_type: "user",
      actor_id: null,
      action: "demo_override",
      entity_type: "organization",
      entity_id: state.org.id,
      details: { active: state.org.demo_override_active },
      created_at: ago(0),
    });
  } else if (resource === "policies") {
    state.policy = body as unknown as MockState["policy"];
    result = state.policy;
    state.audit.unshift({
      id: uuid(),
      actor_type: "user",
      actor_id: null,
      action: "policy.update",
      entity_type: "organization_policy",
      entity_id: state.org.id,
      details: { policy: state.policy },
      created_at: ago(0),
    });
  } else if (resource === "benchmark") {
    state.benchmark = benchmark(state);
    result = state.benchmark;
  } else if (resource === "imports" && init.body instanceof FormData)
    result = await importFile(
      state,
      id,
      init.body,
      query.get("dry_run") === "true",
    );
  else throw new MockError("Endpoint unavailable in frontend preview.", 404);
  save(state);
  return result;
}
