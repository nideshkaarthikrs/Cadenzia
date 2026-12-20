"use client";
import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  Download,
  FileUp,
  History,
  MoreHorizontal,
  Search,
  Mic,
  FileCheck2,
  Link2,
} from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { api } from "@/lib/api";
import { VOICE_CONSOLE_ENABLED, VOICE_CONSOLE_PATH } from "@/lib/config";
import { keys } from "@/lib/query-keys";
import { compactNumber, date, label, money, number } from "@/lib/format";
import { useAction } from "@/hooks/use-action";
import type { DueRow } from "@/types/api";
import { Button } from "@/components/ui/button";
import { InteractiveHoverButton } from "@/components/ui/interactive-hover-button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  ActionBadge,
  EmptyState,
  ErrorState,
  LanguageBadge,
  LoadingState,
  PageHeader,
  PauseBadge,
  StatusBadge,
  Time,
} from "@/components/dashboard/primitives";
import { DueDrawer } from "@/components/dashboard/due-drawer";
import {
  ClaimDialog,
  PaymentDialog,
} from "@/components/overlay/payment-actions";
import { ImportDialog, ExportDialog } from "@/components/overlay/import-export";
import { Pagination } from "@/components/tables/pagination";
const statuses = ["open", "partially_paid", "paid", "disputed", "written_off"];
const actions = [
  "SUPPRESS_VERIFIED",
  "LOW_COST_REMINDER",
  "AI_VOICE_CALL",
  "SCHEDULED_CALLBACK",
  "HUMAN_ESCALATION",
  "WAIT",
];
type Overlay =
  | { kind: "claim" | "payment"; due: DueRow }
  | { kind: "dues" | "transactions" | "export" }
  | null;
const emptyDues: DueRow[] = [];
function DueQuerySync({ onDue }: { onDue: (id: string) => void }) {
  const searchParams = useSearchParams();
  const dueId = searchParams.get("due_id");
  useEffect(() => {
    if (dueId) onDue(dueId);
  }, [dueId, onDue]);
  return null;
}
export default function ReceivablesPage() {
  "use no memo";
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);
  const [status, setStatus] = useState("");
  const [action, setAction] = useState("");
  const [paused, setPaused] = useState("");
  const [page, setPage] = useState(1);
  const [sorting, setSorting] = useState<SortingState>([]);
  const [id, setId] = useState<string | null>(null);
  const [overlay, setOverlay] = useState<Overlay>(null);
  const filters = {
    search: debouncedSearch,
    status,
    action,
    paused,
    page,
    page_size: 20,
    sort: sorting[0]?.id,
    order: sorting[0] ? (sorting[0].desc ? "desc" : "asc") : undefined,
  };
  const query = useQuery({
    queryKey: keys.dues(filters),
    queryFn: ({ signal }) => api.dues(filters, signal),
    placeholderData: keepPreviousData,
    staleTime: 15000,
    refetchOnWindowFocus: false,
  });
  const router = useAction(
    () => api.router(),
    (r) =>
      r.decisions +
      " decisions made · " +
      r.messages_simulated +
      " reminders simulated",
  );
  const maxPriority = useMemo(() => {
    const items = query.data?.items || emptyDues;
    return Math.max(100, ...items.map((d) => d.priority_score));
  }, [query.data?.items]);
  const columns = useMemo<ColumnDef<DueRow>[]>(
    () => [
      {
        accessorKey: "learner_name",
        header: "Learner / program",
        cell: ({ row }) => (
          <button
            className="text-left min-w-[145px]"
            onClick={() => setId(row.original.id)}
          >
            <strong className="text-primary hover:underline">
              {row.original.learner_name}
            </strong>
            <p className="muted mt-1">{row.original.program_name}</p>
          </button>
        ),
      },
      {
        accessorKey: "guardian_name",
        header: "Guardian",
        cell: ({ row: { original: d } }) => (
          <div className="min-w-[130px]">
            <strong className="font-medium">{d.guardian_name}</strong>
            <div className="flex gap-1 items-center muted mt-1">
              {d.guardian_phone_masked}
              <LanguageBadge language={d.preferred_language} />
            </div>
          </div>
        ),
      },
      {
        accessorKey: "instalment_label",
        header: "Instalment",
        cell: ({ row: { original: d } }) => (
          <div className="whitespace-nowrap">
            {d.instalment_label}
            <p className="muted mt-1">{date(d.due_date)}</p>
          </div>
        ),
      },
      {
        accessorKey: "amount_paise",
        header: "Due / paid",
        cell: ({ row: { original: d } }) => (
          <div className="whitespace-nowrap">
            <strong>{money(d.amount_paise)}</strong>
            <p className="text-success mt-1">{money(d.paid_paise)} paid</p>
          </div>
        ),
      },
      {
        accessorKey: "days_overdue",
        header: "Overdue",
        cell: ({ row: { original: d } }) => (
          <span
            className={
              d.days_overdue > 14 && d.status !== "paid"
                ? "text-critical font-medium"
                : "muted"
            }
          >
            {d.days_overdue}d
          </span>
        ),
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
      },
      {
        accessorKey: "flags",
        header: "Flags",
        enableSorting: false,
        cell: ({ row: { original: d } }) => (
          <div className="min-w-[100px] flex flex-col gap-1 items-start">
            {d.flags.length ? (
              d.flags.map((f) => (
                <Badge
                  className={
                    f === "open_complaint"
                      ? "badge-rose"
                      : f === "claim_pending"
                        ? "badge-amber"
                        : ""
                  }
                  key={f}
                >
                  {label(f)}
                </Badge>
              ))
            ) : (
              <span className="muted">—</span>
            )}
          </div>
        ),
      },
      {
        accessorKey: "recommended_action",
        header: "Next action",
        cell: ({ row: { original: d } }) => (
          <div className="min-w-[133px]">
            <ActionBadge
              action={d.recommended_action}
              rationale={d.rationale}
            />
            <p className="muted mt-1">Est. {money(d.estimated_cost_paise)}</p>
          </div>
        ),
      },
      {
        accessorKey: "reminders_paused",
        header: "Reminders",
        cell: ({ row: { original: d } }) => (
          <PauseBadge
            paused={d.reminders_paused}
            reason={d.pause_reason}
            until={d.pause_until}
          />
        ),
      },
      {
        accessorKey: "priority_score",
        header: "Priority",
        cell: ({ row }) => {
          const score = row.original.priority_score;
          const pct = Math.min(
            100,
            Math.max(0, Math.round((score / maxPriority) * 100)),
          );
          return (
            <div className="flex items-center gap-2 whitespace-nowrap" title={number(score)}>
              <span className="w-10 h-1.5 bg-muted rounded-full overflow-hidden shrink-0">
                <span
                  className="block bg-primary h-full rounded-full"
                  style={{ width: pct + "%" }}
                />
              </span>
              {compactNumber(score)}
            </div>
          );
        },
      },
      {
        accessorKey: "last_contacted_at",
        header: "Last contact",
        cell: ({ row }) => (
          <span className="whitespace-nowrap muted">
            <Time value={row.original.last_contacted_at} />
          </span>
        ),
      },
      {
        id: "actions",
        header: "Actions",
        enableSorting: false,
        cell: ({ row: { original: d } }) => (
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label={"Actions for " + d.learner_name}
              >
                <MoreHorizontal />
              </Button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                className="action-menu"
                align="end"
                sideOffset={5}
              >
                <DropdownMenu.Item asChild>
                  <Link
                    prefetch={false}
                    className="menu-item"
                    href={VOICE_CONSOLE_PATH + "?due_id=" + encodeURIComponent(d.id)}
                  >
                    <Mic size={15} />
                    {VOICE_CONSOLE_ENABLED ? "Launch voice call" : "Open voice console"}
                  </Link>
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  className="menu-item"
                  onSelect={() => setOverlay({ kind: "claim", due: d })}
                >
                  <FileCheck2 size={15} />
                  Log payment claim
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  disabled={d.paid_paise >= d.amount_paise}
                  className="menu-item"
                  onSelect={() => setOverlay({ kind: "payment", due: d })}
                >
                  <Link2 size={15} />
                  Generate payment link
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  className="menu-item"
                  onSelect={() => setId(d.id)}
                >
                  <History size={15} />
                  View history
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        ),
      },
    ],
    [maxPriority],
  );
  const table = useReactTable({
    data: query.data?.items || emptyDues,
    columns,
    state: { sorting },
    manualSorting: true,
    manualFiltering: true,
    manualPagination: true,
    getCoreRowModel: getCoreRowModel(),
    onSortingChange: (change) => {
      setSorting(change);
      setPage(1);
    },
  });
  function reset() {
    setSearch("");
    setDebouncedSearch("");
    setStatus("");
    setAction("");
    setPaused("");
    setPage(1);
  }
  return (
    <>
      <PageHeader
        title="Receivables"
        description="Review fee dues, verify claims and route the next collection action."
        actions={
          <>
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <Button variant="outline">
                  <FileUp /> Import CSV <ChevronDown />
                </Button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content
                  className="action-menu"
                  align="end"
                  sideOffset={5}
                >
                  <DropdownMenu.Item
                    className="menu-item"
                    onSelect={() => setOverlay({ kind: "dues" })}
                  >
                    <FileUp size={15} /> Import fee dues CSV
                  </DropdownMenu.Item>
                  <DropdownMenu.Item
                    className="menu-item"
                    onSelect={() => setOverlay({ kind: "transactions" })}
                  >
                    <FileUp size={15} /> Import bank feed CSV
                  </DropdownMenu.Item>
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
            <Button
              variant="outline"
              onClick={() => setOverlay({ kind: "export" })}
            >
              <Download /> Export ledger
            </Button>
            <InteractiveHoverButton
              disabled={router.isPending}
              onClick={() => router.mutate()}
              text={router.isPending ? "Routing…" : "Run channel router"}
            />
          </>
        }
      />
      <section className="ledger-panel">
        <div className="panel-head">
          <div>
            <h2>
              Fee dues{" "}
              {query.data && (
                <span className="text-muted-foreground font-normal">
                  ({query.data.total})
                </span>
              )}
            </h2>
            <p>Track balances and recommended actions.</p>
          </div>
          {query.isFetching && !query.isPending && <Badge>Updating</Badge>}
        </div>
        <div className="filters">
          <div className="search relative">
            <Search size={16} className="absolute left-3 top-3 muted" />
            <Input
              aria-label="Search guardian or learner"
              placeholder="Search guardian or learner"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="!pl-9"
            />
          </div>
          <select
            aria-label="Filter status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            {statuses.map((s) => (
              <option value={s} key={s}>
                {label(s)}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter action"
            value={action}
            onChange={(e) => {
              setAction(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All actions</option>
            {actions.map((s) => (
              <option value={s} key={s}>
                {label(s)}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter reminders"
            value={paused}
            onChange={(e) => {
              setPaused(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All reminders</option>
            <option value="true">Paused</option>
            <option value="false">Active</option>
          </select>
          {(search || status || action || paused) && (
            <Button variant="ghost" size="sm" onClick={reset}>
              Clear filters
            </Button>
          )}
        </div>
        {query.isPending ? (
          <LoadingState rows={8} />
        ) : query.isError ? (
          <ErrorState error={query.error} retry={() => query.refetch()} />
        ) : (
          <>
            {query.data.items.length > 0 && (
              <div className="mobile-ledger">
                <div className="mobile-ledger-sort">
                  <select
                    aria-label="Sort fee dues"
                    value={sorting[0]?.id ?? ""}
                    onChange={(event) => {
                      setSorting(event.target.value ? [{ id: event.target.value, desc: false }] : []);
                      setPage(1);
                    }}
                  >
                    <option value="">Default order</option>
                    {table.getAllLeafColumns().filter((column) => column.getCanSort()).map((column) => (
                      <option key={column.id} value={column.id}>
                        {String(column.columnDef.header)}
                      </option>
                    ))}
                  </select>
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label={sorting[0]?.desc ? "Sort ascending" : "Sort descending"}
                    disabled={!sorting[0]}
                    onClick={() => {
                      setSorting((current) => current.map((sort) => ({ ...sort, desc: !sort.desc })));
                      setPage(1);
                    }}
                  >
                    {sorting[0]?.desc ? <ArrowDown /> : <ArrowUp />}
                  </Button>
                </div>
                <ul className="divide-y">
                  {table.getRowModel().rows.map((row) => {
                    const d = row.original;
                    const actionCell = row.getVisibleCells().find((cell) => cell.column.id === "actions");
                    return (
                      <li key={d.id} className="mobile-due-row">
                        <div className="flex justify-between items-start gap-2">
                          <div className="min-w-0">
                            <button className="font-semibold text-primary text-left" onClick={() => setId(d.id)}>
                              {d.learner_name}
                            </button>
                            <p className="muted text-xs mt-1">{d.guardian_name} · {d.program_name}</p>
                          </div>
                          {actionCell && flexRender(actionCell.column.columnDef.cell, actionCell.getContext())}
                        </div>
                        <div className="flex justify-between items-end gap-3">
                          <div>
                            <p className="muted text-[11px]">Outstanding</p>
                            <strong className="text-[19px] tracking-tight">{money(Math.max(0, d.amount_paise - d.paid_paise))}</strong>
                          </div>
                          <div className="text-right">
                            <StatusBadge status={d.status} />
                            <p className={d.days_overdue > 14 && d.status !== "paid" ? "text-xs text-critical mt-1" : "text-xs muted mt-1"}>{d.days_overdue}d overdue</p>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-start gap-2">
                          <ActionBadge action={d.recommended_action} rationale={d.rationale} />
                          <PauseBadge paused={d.reminders_paused} reason={d.pause_reason} until={d.pause_until} />
                        </div>
                        <details className="mobile-due-details">
                          <summary className="text-xs font-medium text-primary">Account details</summary>
                          <dl className="grid grid-cols-2 gap-3 text-xs mt-3">
                            <div><dt className="muted">Total due</dt><dd>{money(d.amount_paise)}</dd></div>
                            <div><dt className="muted">Verified paid</dt><dd>{money(d.paid_paise)}</dd></div>
                            <div><dt className="muted">Instalment</dt><dd>{d.instalment_label} · {date(d.due_date)}</dd></div>
                            <div><dt className="muted">Guardian phone</dt><dd>{d.guardian_phone_masked} <LanguageBadge language={d.preferred_language} /></dd></div>
                            <div><dt className="muted">Estimated cost</dt><dd>{money(d.estimated_cost_paise)}</dd></div>
                            <div><dt className="muted">Priority</dt><dd title={number(d.priority_score)}>{compactNumber(d.priority_score)}</dd></div>
                            <div><dt className="muted">Last contact</dt><dd><Time value={d.last_contacted_at} /></dd></div>
                            <div><dt className="muted">Flags</dt><dd>{d.flags.length ? d.flags.map(label).join(", ") : "None"}</dd></div>
                          </dl>
                        </details>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            <div className="table-wrap desktop-ledger">
              <table className="data-table receivables-table">
                <thead>
                  {table.getHeaderGroups().map((group) => (
                    <tr key={group.id}>
                      {group.headers.map((header) => (
                        <th
                          key={header.id}
                          aria-sort={
                            header.column.getIsSorted() === "asc"
                              ? "ascending"
                              : header.column.getIsSorted() === "desc"
                                ? "descending"
                                : undefined
                          }
                        >
                          {header.column.getCanSort() ? (
                            <button
                              className="flex items-center gap-1"
                              onClick={header.column.getToggleSortingHandler()}
                            >
                              {flexRender(
                                header.column.columnDef.header,
                                header.getContext(),
                              )}
                              {header.column.getIsSorted() === "asc" ? (
                                <ArrowUp size={12} />
                              ) : header.column.getIsSorted() === "desc" ? (
                                <ArrowDown size={12} />
                              ) : (
                                <ArrowUpDown size={12} />
                              )}
                            </button>
                          ) : (
                            flexRender(
                              header.column.columnDef.header,
                              header.getContext(),
                            )
                          )}
                        </th>
                      ))}
                    </tr>
                  ))}
                </thead>
                <tbody>
                  {table.getRowModel().rows.map((row) => (
                    <tr key={row.original.id}>
                      {row.getVisibleCells().map((cell) => (
                        <td key={cell.id}>
                          {flexRender(
                            cell.column.columnDef.cell,
                            cell.getContext(),
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!query.data.items.length && (
              query.data.total > 0 || search || status || action || paused ? (
                <EmptyState
                  title="No matching fee dues"
                  description="Try another search or clear the filters."
                  action={
                    <Button variant="outline" onClick={reset}>
                      Clear filters
                    </Button>
                  }
                />
              ) : (
                <EmptyState
                  title="No fee dues yet"
                  description="Import your fee records to start the collection workflow."
                  action={
                    <InteractiveHoverButton
                      text="Import fee dues"
                      onClick={() => setOverlay({ kind: "dues" })}
                    />
                  }
                />
              )
            )}
            {query.data.total > 0 && (
              <Pagination
                page={page}
                size={20}
                total={query.data.total}
                onPage={setPage}
              />
            )}
          </>
        )}
      </section>
      <Suspense fallback={null}>
        <DueQuerySync onDue={setId} />
      </Suspense>
      <DueDrawer id={id} onClose={() => setId(null)} />
      {overlay?.kind === "claim" && (
        <ClaimDialog due={overlay.due} close={() => setOverlay(null)} />
      )}{" "}
      {overlay?.kind === "payment" && (
        <PaymentDialog due={overlay.due} close={() => setOverlay(null)} />
      )}{" "}
      {(overlay?.kind === "dues" || overlay?.kind === "transactions") && (
        <ImportDialog kind={overlay.kind} close={() => setOverlay(null)} />
      )}{" "}
      {overlay?.kind === "export" && (
        <ExportDialog close={() => setOverlay(null)} />
      )}
    </>
  );
}
