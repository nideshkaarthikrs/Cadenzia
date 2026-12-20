import {
  API_BASE_URL,
  API_CONFIGURATION_ERROR,
  DEMO_KEY_STORAGE,
  DEMO_ORG_ID,
  DEMO_USER_ID,
} from "./config";
import type {
  ApiErrorBody,
  AuditLog,
  Benchmark,
  Breakdown,
  Claim,
  ClaimDecision,
  ClaimInput,
  ClaimResult,
  DueDetail,
  DueRow,
  Escalation,
  FeedItem,
  ImportResult,
  Organisation,
  Overview,
  Page,
  PaymentLink,
  PaymentResult,
  Policy,
  RouterResult,
  ScheduledJob,
  Trend,
} from "@/types/api";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
export const demoKey = () =>
  typeof window === "undefined"
    ? ""
    : sessionStorage.getItem(DEMO_KEY_STORAGE) || "";
export function clearAccess() {
  sessionStorage.removeItem(DEMO_KEY_STORAGE);
  window.location.replace("/access");
}
export async function request<T>(
  path: string,
  init: RequestInit = {},
  key = demoKey(),
): Promise<T> {
  try {
    if (API_CONFIGURATION_ERROR) {
      throw new ApiError(503, "API_NOT_CONFIGURED", API_CONFIGURATION_ERROR);
    }
    const headers = new Headers(init.headers);
    headers.set("X-Org-Id", DEMO_ORG_ID);
    headers.set("X-User-Id", DEMO_USER_ID);
    headers.set("X-Demo-Key", key);
    if (typeof init.body === "string")
      headers.set("Content-Type", "application/json");
    let response: Response;
    try {
      response = await fetch(API_BASE_URL + path, {
        ...init,
        headers,
        cache: "no-store",
      });
    } catch (error) {
      if (error instanceof TypeError) {
        throw new ApiError(
          503,
          "BACKEND_UNREACHABLE",
          "Unable to connect to the workspace backend. Check the connection and try again.",
        );
      }
      throw error;
    }
    if (!response.ok) {
      const payload = (await response
        .json()
        .catch(() => null)) as ApiErrorBody | null;
      throw new ApiError(
        response.status,
        payload?.error?.code || "REQUEST_FAILED",
        payload?.error?.message || "Request failed (" + response.status + ").",
      );
    }
    return (
      response.headers.get("content-type")?.includes("json")
        ? await response.json()
        : await response.text()
    ) as T;
  } catch (error) {
    if (
      error instanceof Error &&
      "status" in error &&
      error.status === 401 &&
      typeof window !== "undefined" &&
      window.location.pathname !== "/access"
    )
      clearAccess();
    throw error;
  }
}
const post = <T>(path: string, body?: unknown) =>
  request<T>(path, {
    method: "POST",
    body: body === undefined ? undefined : JSON.stringify(body),
  });
export const params = (
  values: Record<string, string | number | boolean | undefined>,
) => {
  const qs = new URLSearchParams();
  Object.entries(values).forEach(([k, v]) => {
    if (v !== undefined && v !== "") qs.set(k, String(v));
  });
  return qs.size ? "?" + qs.toString() : "";
};
export const api = {
  org: async (key?: string) => {
    const org = await request<Organisation>("/orgs/current", {}, key);
    if (
      !org ||
      typeof org.id !== "string" ||
      typeof org.name !== "string" ||
      typeof org.calling_window?.start !== "string" ||
      typeof org.calling_window?.end !== "string"
    ) {
      throw new ApiError(
        502,
        "INVALID_ORGANISATION_RESPONSE",
        "The workspace backend returned an invalid organisation response.",
      );
    }
    return org;
  },
  override: (active: boolean) =>
    post<Organisation>("/orgs/current/demo-override", { active }),
  overview: () => request<Overview>("/analytics/overview"),
  trend: () => request<Trend>("/analytics/trend?days=30"),
  breakdown: () => request<Breakdown>("/analytics/breakdown"),
  feed: () => request<{ items: FeedItem[] }>("/analytics/feed?limit=20"),
  dues: (
    filters: Record<string, string | number | boolean | undefined>,
    signal?: AbortSignal,
  ) => request<Page<DueRow>>("/dues" + params(filters), { signal }),
  due: (id: string, signal?: AbortSignal) =>
    request<DueDetail>("/dues/" + id, { signal }),
  router: () => post<RouterResult>("/router/run"),
  logClaim: (id: string, body: ClaimInput) =>
    post<ClaimResult>("/dues/" + id + "/claims", body),
  paymentLink: (id: string, amount_paise: number) =>
    post<PaymentLink>("/dues/" + id + "/payment-link", { amount_paise }),
  simulate: (id: string) =>
    post<PaymentResult>("/payments/mock/" + id + "/simulate"),
  claims: (page = 1) =>
    request<Page<Claim>>(
      "/claims" + params({ status: "probable,not_found", page, page_size: 20 }),
    ),
  approve: (id: string, transaction_id: string, notes: string) =>
    post<ClaimDecision>("/claims/" + id + "/approve", {
      transaction_id,
      notes,
    }),
  reject: (id: string, notes: string) =>
    post<ClaimDecision>("/claims/" + id + "/reject", { notes }),
  escalations: (page = 1) =>
    request<Page<Escalation>>(
      "/escalations" +
        params({ status: "open,in_review", page, page_size: 20 }),
    ),
  resolve: (id: string, notes: string, resume_reminders: boolean) =>
    post<Escalation>("/escalations/" + id + "/resolve", {
      notes,
      resume_reminders,
    }),
  policies: () => request<Policy>("/policies"),
  savePolicy: (policy: Policy) =>
    request<Policy>("/policies", {
      method: "PUT",
      body: JSON.stringify(policy),
    }),
  benchmark: async () => {
    try {
      return await request<Benchmark>("/benchmark/latest");
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    }
  },
  runBenchmark: () => post<Benchmark>("/benchmark/run"),
  importCsv: (kind: "dues" | "transactions", file: File, dryRun: boolean) => {
    const form = new FormData();
    form.append("file", file);
    return request<ImportResult>(
      "/imports/" + kind + params({ dry_run: dryRun }),
      { method: "POST", body: form },
    );
  },
  exportLedger: (format: "csv" | "json") =>
    request<unknown>("/exports/ledger?format=" + format),
  audit: (filters: Record<string, string | number | undefined>) =>
    request<Page<AuditLog>>("/audit" + params(filters)),
  jobs: (filters: Record<string, string | number | undefined>) =>
    request<Page<ScheduledJob>>("/jobs" + params(filters)),
};

export async function getOutstandingFees(signal?: AbortSignal): Promise<number> {
  const first = await api.dues({ page: 1, page_size: 100 }, signal);
  const remainingPages = Math.max(
    0,
    Math.ceil(first.total / first.page_size) - 1,
  );
  const remaining = await Promise.all(
    Array.from({ length: remainingPages }, (_, index) =>
      api.dues({ page: index + 2, page_size: first.page_size }, signal),
    ),
  );
  const dues = [first, ...remaining].flatMap((page) => page.items);
  return dues.reduce((total, due) => {
    if (due.status === "paid" || due.status === "written_off") return total;
    return total + Math.max(0, due.amount_paise - due.paid_paise);
  }, 0);
}
