// API client for the Live Resolution Console and mock simulator. Owned by the Voice AI role.
// Self-contained on purpose so it does not depend on the Frontend role's API layer.
// Auth: X-Org-Id / X-User-Id from public env, X-Demo-Key from the shell's sessionStorage key (lib/config).

import type {
  ApiErrorBody,
  CallEventsResponse,
  CallMode,
  DueRow,
  EndCallBody,
  ListResponse,
  ToolName,
  ToolResponse,
  VoiceSession,
} from "./types";

export const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000/api/v1";
const ORG_ID = process.env.NEXT_PUBLIC_DEMO_ORG_ID ?? "";
const USER_ID = process.env.NEXT_PUBLIC_DEMO_USER_ID ?? "";
export { DEMO_KEY_STORAGE } from "@/lib/config";
import { DEMO_KEY_STORAGE } from "@/lib/config";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = "ApiError";
  }
}

function demoKey(): string {
  if (typeof window === "undefined") return "";
  return window.sessionStorage.getItem(DEMO_KEY_STORAGE) ?? "";
}

function headers(extra?: Record<string, string>): HeadersInit {
  return {
    "Content-Type": "application/json",
    "X-Org-Id": ORG_ID,
    "X-User-Id": USER_ID,
    "X-Demo-Key": demoKey(),
    ...extra,
  };
}

async function request<T>(
  path: string,
  init: RequestInit & { extraHeaders?: Record<string, string> } = {},
): Promise<T> {
  const { extraHeaders, ...rest } = init;
  const res = await fetch(`${API_BASE}${path}`, {
    ...rest,
    headers: headers(extraHeaders),
  });
  const text = await res.text();
  const body: unknown = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const err = (body as ApiErrorBody | null)?.error;
    throw new ApiError(
      res.status,
      err?.code ?? `HTTP_${res.status}`,
      err?.message ?? res.statusText,
      err?.details ?? {},
    );
  }
  return body as T;
}

export const callsApi = {
  searchDues(search: string, pageSize = 10) {
    const q = new URLSearchParams({ search, page_size: String(pageSize) });
    return request<ListResponse<DueRow>>(`/dues?${q.toString()}`);
  },

  getDue(dueId: string) {
    return request<{ due: DueRow; learner_records: unknown[]; timeline: unknown[] }>(
      `/dues/${dueId}`,
    );
  },

  createSession(dueId: string, mode: CallMode) {
    return request<VoiceSession>("/voice/sessions", {
      method: "POST",
      body: JSON.stringify({ due_id: dueId, mode }),
    });
  },

  endCall(callId: string, body: EndCallBody) {
    return request<{ ok: true }>(`/voice/calls/${callId}/end`, {
      method: "POST",
      body: JSON.stringify(body),
    });
  },

  getEvents(callId: string) {
    return request<CallEventsResponse>(`/voice/calls/${callId}/events`);
  },

  /** Mock mode only: the backend rejects this for live calls. */
  callTool<R = Record<string, unknown>>(
    tool: ToolName,
    callId: string,
    args: Record<string, unknown>,
    idempotencyKey?: string,
  ) {
    return request<ToolResponse<R>>(`/voice/tools/${tool}`, {
      method: "POST",
      body: JSON.stringify({ ...args, call_id: callId }),
      extraHeaders: idempotencyKey ? { "X-Idempotency-Key": idempotencyKey } : undefined,
    });
  },
};
