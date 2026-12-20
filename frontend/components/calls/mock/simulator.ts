// Scripted mock-call driver. Plays guardian + agent turns and calls the REAL tool endpoints
// (callsApi.callTool) in the same order a live call would. Every outcome comes from a tool response.

import { callsApi } from "../api";
import {
  DEMO_FIXTURES,
  type DynamicVariables,
  type EscalationReason,
  type Language,
  type RequestedAction,
  type SayCategory,
  type ToolName,
  type ToolResponse,
  type VoiceSession,
} from "../types";
import { analyse, type Intent } from "./intent";
import {
  AGENT_LINES,
  fixed,
  GUARDIAN_LINES,
  SAY_LINES,
  type GuardianCtx,
  type GuardianKey,
} from "./lines";
import { PRESETS, type PresetId } from "./presets";
import { asArr, asNum, asRec, asStr, istDateDaysAgo, type Rec } from "./util";

export type OutcomeCode =
  | "claim_verified"
  | "claim_in_review"
  | "plan_agreed"
  | "escalated"
  | "complaint_hold"
  | "identity_failed"
  | "disposition_saved"
  | "error";

export interface SimulatorContext {
  session: VoiceSession;
  fixture: (typeof DEMO_FIXTURES)[number];
  append(line: { role: "agent" | "user"; text: string; language: Language }): void;
  setLanguage(l: Language): void;
  setAgentSpeaking(b: boolean): void;
  onToolCall?(tool: ToolName, response: ToolResponse): void;
}

type Method = "upi" | "bank_transfer" | "cash" | "card";

/** Ends the current flow quietly (outcome already set, closing already said). */
class StopFlow extends Error {}
class AbortedFlow extends Error {}
class ToolFailure extends Error {
  constructor(
    public tool: ToolName,
    public response: ToolResponse,
  ) {
    super(`${tool} failed: ${response.error?.code ?? response.say_category}`);
  }
}

const TOOL_DELAY_MS = 300;
const DOMAIN_OUTCOMES: ReadonlySet<SayCategory> = new Set<SayCategory>([
  "CLAIM_PROBABLE_REVIEW",
  "CLAIM_NOT_FOUND_REVIEW",
  "POLICY_DENIED",
  "POLICY_ESCALATE",
  "COMPLAINT_HOLD",
  "PTP_INVALID",
]);

export class MockSimulator {
  private readonly ctx: SimulatorContext;
  private readonly controller = new AbortController();
  private queue: Promise<unknown> = Promise.resolve();
  private stepIndex = 0;
  private outcome: OutcomeCode | null = null;

  private language: Language = "en";
  private identityVerified_ = false;
  private identityAsked = false;
  private issuedOptionIds = new Set<string>();
  private pendingOptionId: string | null = null;
  private lastSay_: SayCategory | null = null;
  private account: Rec | null = null;

  constructor(ctx: SimulatorContext) {
    this.ctx = ctx;
    this.language = "en"; // the agent always opens in English
  }

  // ------------------------------------------------------------ public API

  get outcomeCode(): string {
    return this.outcome ?? "error";
  }
  get identityVerified(): boolean {
    return this.identityVerified_;
  }
  get currentLanguage(): Language {
    return this.language;
  }
  get lastSayCategory(): SayCategory | null {
    return this.lastSay_;
  }
  get issuedOptions(): string[] {
    return [...this.issuedOptionIds];
  }

  abort(): void {
    this.controller.abort();
  }

  runPreset(id: PresetId): Promise<{ outcome_code: string }> {
    return this.enqueue(async () => {
      await this.playPreset(id);
    }).then(() => ({ outcome_code: this.outcomeCode }));
  }

  sendText(text: string): Promise<void> {
    return this.enqueue(() => this.handleText(text));
  }

  // ------------------------------------------------------------ plumbing

  private get v(): DynamicVariables {
    return this.ctx.session.dynamic_variables;
  }
  private get dueId(): string {
    return this.v.due_id;
  }

  private enqueue(fn: () => Promise<void>): Promise<void> {
    const run = this.queue.then(() => this.guard(fn));
    this.queue = run;
    return run;
  }

  /** Runs a flow; converts failures into an apology + closing and an outcome code. Never rejects. */
  private async guard(fn: () => Promise<void>): Promise<void> {
    try {
      await fn();
    } catch (e) {
      if (e instanceof AbortedFlow || e instanceof StopFlow) return;
      try {
        await this.handleFailure(e);
      } catch {
        /* aborted while apologising */
      }
    }
  }

  private async handleFailure(e: unknown): Promise<void> {
    if (e instanceof ToolFailure && e.response.say_category === "IDENTITY_FAILED") {
      this.outcome = "identity_failed";
      await this.agent(fixed(this.language, "identity_failed", this.v));
      return;
    }
    this.outcome = "error";
    if (e instanceof ToolFailure && e.response.say_category === "BLOCKED_BY_COMPLIANCE") {
      await this.agent(SAY_LINES[this.language].BLOCKED_BY_COMPLIANCE({}, this.v));
    } else {
      await this.agent(AGENT_LINES[this.language].apology(this.v));
    }
    await this.agent(fixed(this.language, "closing", this.v));
  }

  private checkAbort(): void {
    if (this.controller.signal.aborted) throw new AbortedFlow();
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve, reject) => {
      const signal = this.controller.signal;
      if (signal.aborted) return reject(new AbortedFlow());
      const onAbort = (): void => {
        clearTimeout(t);
        reject(new AbortedFlow());
      };
      const t = setTimeout(() => {
        signal.removeEventListener("abort", onAbort);
        resolve();
      }, ms);
      signal.addEventListener("abort", onAbort, { once: true });
    });
  }

  /** Agent line: shown immediately, "speaking" for ~600-1200 ms scaled by length. */
  private async agent(text: string, lang: Language = this.language): Promise<void> {
    this.checkAbort();
    this.ctx.append({ role: "agent", text, language: lang });
    this.ctx.setAgentSpeaking(true);
    try {
      await this.sleep(Math.min(1200, 600 + text.length * 4));
    } finally {
      this.ctx.setAgentSpeaking(false);
    }
  }

  private async guardian(text: string, lang: Language = this.language): Promise<void> {
    await this.sleep(Math.min(1000, 500 + text.length * 4));
    this.ctx.append({ role: "user", text, language: lang });
  }

  private switchLanguage(l: Language): void {
    if (l === this.language) return;
    this.language = l;
    this.ctx.setLanguage(l);
  }

  private async call(
    tool: ToolName,
    args: Record<string, unknown>,
    allowFail = false,
  ): Promise<ToolResponse> {
    this.checkAbort();
    await this.sleep(TOOL_DELAY_MS);
    this.stepIndex += 1;
    const key = `${this.ctx.session.call_id}:${tool}:${this.stepIndex}`;
    const resp = await callsApi.callTool(tool, this.ctx.session.call_id, args, key);
    this.ctx.onToolCall?.(tool, resp);
    this.lastSay_ = resp.say_category;
    // Denials / review outcomes are normal conversation branches even if the backend sends ok:false.
    const domainOutcome = DOMAIN_OUTCOMES.has(resp.say_category);
    if (
      resp.say_category === "BLOCKED_BY_COMPLIANCE" ||
      (!allowFail && !resp.ok && !domainOutcome)
    ) {
      throw new ToolFailure(tool, resp);
    }
    return resp;
  }

  private sayFor(resp: ToolResponse): string {
    return SAY_LINES[this.language][resp.say_category](asRec(resp.result), this.v);
  }

  private gctx(extra: Partial<GuardianCtx> = {}): GuardianCtx {
    const f = this.ctx.fixture;
    return { learner: f.learner, dob: f.dob, last4: f.last4, ...extra };
  }

  private async guardianSays(key: GuardianKey, extra: Partial<GuardianCtx> = {}): Promise<void> {
    await this.guardian(GUARDIAN_LINES[this.language][key](this.gctx(extra)));
  }

  // ------------------------------------------------------------ shared steps

  private async verifyIdentity(): Promise<void> {
    const resp = await this.call(
      "verify_guardian_identity",
      {
        due_id: this.dueId,
        learner_name: this.ctx.fixture.learner,
        dob_or_phone_last4: this.ctx.fixture.dob,
      },
      true,
    );
    const verified = asRec(resp.result).verified === true && resp.ok;
    if (!verified) {
      this.outcome = "identity_failed";
      await this.agent(fixed(this.language, "identity_failed", this.v));
      throw new StopFlow();
    }
    this.identityVerified_ = true;
  }

  private async loadAccount(): Promise<Rec> {
    if (this.account) return this.account;
    const resp = await this.call("get_account_context", { due_id: this.dueId });
    this.account = asRec(resp.result);
    await this.agent(this.sayFor(resp));
    return this.account;
  }

  private pendingPaise(): number {
    const d = asRec(asArr(this.account?.dues)[0]);
    return Math.max(0, asNum(d.amount_paise) - asNum(d.paid_paise));
  }

  private hasFlag(flag: string): boolean {
    return asArr(this.account?.flags).some((f) => f === flag);
  }

  private async closing(): Promise<void> {
    await this.agent(fixed(this.language, "closing", this.v));
  }

  private async claim(
    amountPaise: number,
    method: Method,
    daysAgo: number,
    reference?: string,
  ): Promise<void> {
    const date = istDateDaysAgo(daysAgo);
    await this.agent(
      AGENT_LINES[this.language].readback_claim({ amountPaise, dateISO: date, method, reference }, this.v),
    );
    const args: Record<string, unknown> = {
      due_id: this.dueId,
      claimed_amount_paise: amountPaise,
      payment_date: date,
      method,
    };
    if (reference) args.reference_hint = reference;
    const resp = await this.call("verify_payment_claim", args);
    this.outcome = resp.say_category === "CLAIM_VERIFIED" ? "claim_verified" : "claim_in_review";
    await this.agent(this.sayFor(resp));
  }

  /** Evaluate a policy action and say the line. Remembers an issued option_id. */
  private async policy(
    action: RequestedAction,
    extra: Record<string, unknown> = {},
  ): Promise<ToolResponse> {
    await this.agent(AGENT_LINES[this.language].checking());
    const resp = await this.call("evaluate_policy_action", {
      due_id: this.dueId,
      requested_action: action,
      ...extra,
    });
    const terms = asRec(asRec(resp.result).approved_terms);
    const optionId = asStr(terms.option_id);
    if (resp.say_category === "POLICY_OFFER" && optionId) {
      this.issuedOptionIds.add(optionId);
      this.pendingOptionId = optionId;
    }
    await this.agent(this.sayFor(resp));
    return resp;
  }

  private async acceptPending(): Promise<void> {
    const optionId = this.pendingOptionId;
    if (!optionId || !this.issuedOptionIds.has(optionId)) {
      await this.agent(AGENT_LINES[this.language].retry());
      return;
    }
    await this.agent(AGENT_LINES[this.language].accept_ack());
    const resp = await this.call("accept_policy_option", { due_id: this.dueId, option_id: optionId });
    this.pendingOptionId = null;
    if (resp.say_category === "PTP_CONFIRMED") this.outcome = "plan_agreed";
    await this.agent(this.sayFor(resp));
  }

  private async escalate(
    reason: EscalationReason,
    summary: string,
    sayLine: boolean,
  ): Promise<void> {
    const resp = await this.call("create_escalation", {
      due_id: this.dueId,
      reason_code: reason,
      summary,
    });
    this.outcome = reason === "complaint_hold" ? "complaint_hold" : "escalated";
    if (sayLine) await this.agent(this.sayFor(resp));
  }

  /** True if the last policy response already told the guardian about the callback. */
  private alreadyToldEscalation(resp: ToolResponse): boolean {
    return resp.say_category === "POLICY_ESCALATE" || resp.say_category === "ESCALATED";
  }

  // ------------------------------------------------------------ presets

  private async playPreset(id: PresetId): Promise<void> {
    const preset = PRESETS.find((p) => p.id === id);
    if (!preset) throw new Error(`Unknown preset ${id}`);
    this.switchLanguage(preset.language);

    await this.agent(fixed(this.language, "opening", this.v));
    await this.guardianSays("greeting");
    await this.agent(fixed(this.language, "identity_question", this.v));
    this.identityAsked = true;
    if (preset.switchToLanguage) {
      // Guardian answers in the new language; the agent follows.
      this.switchLanguage(preset.switchToLanguage);
    }
    await this.guardianSays("identity_answer");
    await this.verifyIdentity();
    await this.loadAccount();

    const pending = this.pendingPaise();
    switch (id) {
      case "claim_verified":
      case "language_switch_ta":
        await this.guardianSays("claim_paid_upi", { amountPaise: 800000, reference: "UPI412345678901" });
        await this.claim(800000, "upi", 1, "UPI412345678901");
        break;
      case "claim_not_found":
        await this.guardianSays("claim_paid_bank", { amountPaise: 1200000 });
        await this.claim(1200000, "bank_transfer", 5);
        break;
      case "instalment": {
        await this.guardianSays("cant_pay_full", { amountPaise: pending });
        const resp = await this.policy("instalment", { requested_instalments: 2 });
        if (resp.say_category === "POLICY_OFFER" && this.pendingOptionId) {
          await this.guardianSays("accept_plan");
          await this.acceptPending();
        } else if (asRec(resp.result).requires_human_escalation === true || resp.say_category === "POLICY_ESCALATE") {
          await this.escalate("policy_exception", "Guardian requested an instalment plan; policy did not approve it.", !this.alreadyToldEscalation(resp));
        }
        break;
      }
      case "discount_refund": {
        await this.guardianSays("ask_discount");
        await this.policy("discount", { requested_amount_paise: Math.round(pending * 0.3) });
        await this.guardianSays("ask_refund");
        const resp = await this.policy("refund");
        await this.escalate(
          "refund",
          "Guardian asked for a 30% discount (denied) and then a refund; both need a human decision.",
          !this.alreadyToldEscalation(resp),
        );
        break;
      }
      case "complaint_hold":
        if (this.hasFlag("open_complaint")) await this.agent(SAY_LINES[this.language].COMPLAINT_HOLD({}, this.v));
        await this.guardianSays("complaint_refuse");
        await this.escalate(
          "complaint_hold",
          "Guardian refuses to pay until their complaint about the cancelled batch is resolved.",
          true,
        );
        break;
    }
    await this.closing();
  }

  // ------------------------------------------------------------ free text

  private async handleText(text: string): Promise<void> {
    this.checkAbort();
    const a = analyse(text);
    if (a.language) this.switchLanguage(a.language);
    this.ctx.append({ role: "user", text, language: this.language });

    if (!this.identityVerified_) {
      if (!this.identityAsked) {
        await this.agent(fixed(this.language, "identity_question", this.v));
        this.identityAsked = true;
      }
      await this.guardianSays("identity_answer");
      await this.verifyIdentity();
    }
    await this.loadAccount();

    const intent: Intent | null = a.intent;
    const pending = this.pendingPaise();
    switch (intent) {
      case "already_paid": {
        const lower = text.toLowerCase();
        const method: Method = /cash|பணமாக|नकद/.test(lower)
          ? "cash"
          : /card|கார்டு|कार्ड/.test(lower)
            ? "card"
            : /bank|neft|imps|transfer|வங்கி|बैंक|बैंक/.test(lower) && !a.reference
              ? "bank_transfer"
              : "upi";
        const daysAgo = /last week|கடந்த வாரம்|पिछले हफ़्ते|पिछले हफ्ते/.test(lower) ? 5 : 1;
        await this.claim(a.amountPaise ?? pending, method, daysAgo, a.reference ?? undefined);
        break;
      }
      case "instalment":
        await this.policyThenMaybeEscalate("instalment", { requested_instalments: 2 }, "policy_exception");
        break;
      case "more_time":
        await this.policyThenMaybeEscalate("deferral", { requested_days: 7 }, "policy_exception");
        break;
      case "discount":
        await this.policyThenMaybeEscalate(
          "discount",
          { requested_amount_paise: a.amountPaise ?? Math.round(pending * 0.3) },
          "policy_exception",
        );
        break;
      case "refund":
        await this.policyThenMaybeEscalate("refund", {}, "refund", true);
        break;
      case "complaint":
        if (this.hasFlag("open_complaint")) await this.agent(SAY_LINES[this.language].COMPLAINT_HOLD({}, this.v));
        await this.escalate("complaint_hold", `Guardian raised a complaint: "${text.slice(0, 200)}"`, true);
        break;
      case "wrong_number":
      case "stop_calling": {
        const resp = await this.call("record_disposition", {
          due_id: this.dueId,
          disposition: intent === "wrong_number" ? "wrong_number" : "opt_out",
        });
        this.outcome = "disposition_saved";
        await this.agent(this.sayFor(resp));
        await this.closing();
        break;
      }
      case "accept":
        await this.acceptPending();
        break;
      case null:
        await this.agent(AGENT_LINES[this.language].retry());
        break;
    }
  }

  private async policyThenMaybeEscalate(
    action: RequestedAction,
    extra: Record<string, unknown>,
    reason: EscalationReason,
    alwaysEscalate = false,
  ): Promise<void> {
    const resp = await this.policy(action, extra);
    if (resp.say_category === "POLICY_OFFER") return; // wait for the guardian to accept
    const needsHuman =
      alwaysEscalate ||
      asRec(resp.result).requires_human_escalation === true ||
      resp.say_category === "POLICY_ESCALATE";
    if (resp.say_category === "COMPLAINT_HOLD") {
      this.outcome = "complaint_hold";
    } else if (needsHuman) {
      await this.escalate(reason, `Guardian asked for ${action}; needs a human decision.`, !this.alreadyToldEscalation(resp));
    }
  }
}
