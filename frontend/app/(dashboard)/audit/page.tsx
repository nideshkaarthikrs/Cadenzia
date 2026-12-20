"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ClipboardList, Clock3 } from "lucide-react";
import { api } from "@/lib/api";
import { keys } from "@/lib/query-keys";
import { label, exactTime } from "@/lib/format";
import {
  EmptyState,
  ErrorState,
  JsonViewer,
  LoadingState,
  PageHeader,
} from "@/components/dashboard/primitives";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Pagination } from "@/components/tables/pagination";
export default function AuditPage() {
  const [tab, setTab] = useState<"audit" | "jobs">("audit");
  const [actor, setActor] = useState("");
  const [entity, setEntity] = useState("");
  const [action, setAction] = useState("");
  const [from, setFrom] = useState("");
  const [jobStatus, setJobStatus] = useState("");
  const [page, setPage] = useState(1);
  const filters = {
    page,
    page_size: 20,
    actor_type: actor,
    entity_type: entity,
    action,
    date: from,
  };
  const audit = useQuery({
    queryKey: keys.audit(filters),
    queryFn: () => api.audit(filters),
    enabled: tab === "audit",
  });
  const jobs = useQuery({
    queryKey: keys.jobs({ page, jobStatus }),
    queryFn: () => api.jobs({ page, page_size: 20, status: jobStatus }),
    enabled: tab === "jobs",
  });
  const query = tab === "audit" ? audit : jobs;
  return (
    <>
      <PageHeader
        title="Audit log"
        description="Trace policy updates, fee resolutions and scheduled processing."
      />
      <div className="tabs" role="tablist" aria-label="Audit views">
        <button
          role="tab"
          aria-selected={tab === "audit"}
          className={"tab " + (tab === "audit" ? "active" : "")}
          onClick={() => {
            setTab("audit");
            setPage(1);
          }}
        >
          <ClipboardList size={16} />
          Audit events
        </button>
        <button
          role="tab"
          aria-selected={tab === "jobs"}
          className={"tab " + (tab === "jobs" ? "active" : "")}
          onClick={() => {
            setTab("jobs");
            setPage(1);
          }}
        >
          <Clock3 size={16} />
          Jobs
        </button>
      </div>
      <section className="ledger-panel">
        <div className="filters">
          {tab === "audit" ? (
            <>
              <select
                aria-label="Actor type"
                value={actor}
                onChange={(e) => {
                  setActor(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All actors</option>
                {["user", "ai_agent", "system", "webhook", "scheduler"].map(
                  (a) => (
                    <option key={a} value={a}>
                      {label(a)}
                    </option>
                  ),
                )}
              </select>
              <Input
                aria-label="Entity type"
                placeholder="Entity type"
                value={entity}
                onChange={(e) => {
                  setEntity(e.target.value);
                  setPage(1);
                }}
                className="!w-auto"
              />
              <Input
                aria-label="Action"
                placeholder="Action"
                value={action}
                onChange={(e) => {
                  setAction(e.target.value);
                  setPage(1);
                }}
                className="!w-auto"
              />
              <Input
                aria-label="Date"
                type="date"
                value={from}
                onChange={(e) => {
                  setFrom(e.target.value);
                  setPage(1);
                }}
                className="!w-auto"
              />
              <Button
                variant="ghost"
                onClick={() => {
                  setActor("");
                  setEntity("");
                  setAction("");
                  setFrom("");
                  setPage(1);
                }}
              >
                Clear filters
              </Button>
            </>
          ) : (
            <select
              aria-label="Job status"
              value={jobStatus}
              onChange={(e) => {
                setJobStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All job statuses</option>
              {["pending", "running", "completed", "failed", "cancelled"].map(
                (s) => (
                  <option key={s} value={s}>
                    {label(s)}
                  </option>
                ),
              )}
            </select>
          )}
        </div>
        {query.isPending ? (
          <LoadingState />
        ) : query.isError ? (
          <ErrorState error={query.error} retry={() => query.refetch()} />
        ) : tab === "audit" && audit.data ? (
          <>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    {["Time (IST)", "Actor", "Action", "Entity", "Details"].map(
                      (h) => (
                        <th key={h}>{h}</th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {audit.data.items.map((a) => (
                    <tr key={a.id}>
                      <td
                        className="whitespace-nowrap"
                        title={exactTime(a.created_at)}
                      >
                        {exactTime(a.created_at)}
                      </td>
                      <td>
                        <Badge>{label(a.actor_type)}</Badge>
                      </td>
                      <td>{label(a.action)}</td>
                      <td>
                        {label(a.entity_type)}
                        <p className="muted text-[10px]">{a.entity_id}</p>
                      </td>
                      <td className="min-w-[180px]">
                        <JsonViewer value={a.details} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!audit.data.items.length && (
              <EmptyState
                title="No audit events"
                description="Run the router or complete a review to create an audit event."
              />
            )}
            <Pagination
              page={page}
              size={20}
              total={audit.data.total}
              onPage={setPage}
            />
          </>
        ) : (
          jobs.data && (
            <>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Job ID</th>
                      <th>Status</th>
                      <th>Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {jobs.data.items.map((j) => (
                      <tr key={j.id}>
                        <td>{j.id}</td>
                        <td>
                          <Badge>{label(j.status)}</Badge>
                        </td>
                        <td>
                          <JsonViewer value={j} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!jobs.data.items.length && (
                <EmptyState
                  title="No scheduled jobs"
                  description="Jobs will appear as your scheduler creates them."
                />
              )}
              <Pagination
                page={page}
                size={20}
                total={jobs.data.total}
                onPage={setPage}
              />
            </>
          )
        )}
      </section>
    </>
  );
}
