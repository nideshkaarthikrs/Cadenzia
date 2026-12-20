"use client";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useAction } from "@/hooks/use-action";
import { Button } from "@/components/ui/button";
import { InteractiveHoverButton } from "@/components/ui/interactive-hover-button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
export function ImportDialog({
  kind,
  close,
}: {
  kind: "dues" | "transactions";
  close: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const preview = useMutation({
    mutationFn: (f: File) => api.importCsv(kind, f, true),
    onSuccess: () => toast.success("CSV preview ready"),
    onError: (error) => toast.error(error.message),
  });
  const upload = useAction(
    (f: File) => api.importCsv(kind, f, false),
    (r) => "Onboarded in " + (r.onboarding_ms / 1000).toFixed(2) + " seconds",
  );
  const result = upload.data || preview.data;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !preview.isPending && !upload.isPending) close();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {kind === "dues" ? "Import fee dues CSV" : "Import bank feed CSV"}
          </DialogTitle>
          <DialogDescription>
            Validate your CSV before importing records.
          </DialogDescription>
        </DialogHeader>
        <label className="label">
          Choose CSV file
          <Input
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => {
              setFile(e.target.files?.[0] || null);
              preview.reset();
              upload.reset();
            }}
            disabled={preview.isPending || upload.isPending}
          />
        </label>
        <p className="text-xs muted mt-3">
          Required preview columns:{" "}
          {kind === "dues"
            ? "learner_name, guardian_name, amount_paise, due_date"
            : "reference_id, amount_paise, txn_date, payer_name"}
          .
        </p>
        {result && (
          <div className="mt-4 rounded-lg border p-4">
            <p className="font-semibold">
              {result.rows_valid} of {result.rows_total} rows valid
            </p>
            {result.errors.map((e) => (
              <p className="text-sm text-destructive mt-1" key={e.row}>
                Row {e.row}: {e.message}
              </p>
            ))}
            {upload.isSuccess && (
              <p className="text-success flex items-center gap-2 mt-3">
                <CheckCircle2 size={16} /> Onboarded in{" "}
                {(result.onboarding_ms / 1000).toFixed(2)} seconds
              </p>
            )}
          </div>
        )}
        {(preview.error || upload.error) && (
          <p role="alert" className="text-sm text-destructive mt-3">
            {(preview.error || upload.error)?.message}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={close}>
            {upload.isSuccess ? "Close" : "Cancel"}
          </Button>
          {!upload.isSuccess && (
            <>
              <Button
                variant="outline"
                disabled={!file || preview.isPending || upload.isPending}
                onClick={() => file && preview.mutate(file)}
              >
                {preview.isPending ? "Validating…" : "Preview"}
              </Button>
              <InteractiveHoverButton
                disabled={
                  !file ||
                  !preview.data ||
                  preview.data.errors.length > 0 ||
                  preview.data.rows_valid === 0 ||
                  upload.isPending
                }
                onClick={() => file && upload.mutate(file)}
                text={upload.isPending ? "Importing…" : "Confirm import"}
              />
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
export function ExportDialog({ close }: { close: () => void }) {
  const [format, setFormat] = useState<"csv" | "json">("csv");
  const action = useAction(async (f: "csv" | "json") => {
    const result = await api.exportLedger(f);
    const text =
      typeof result === "string" ? result : JSON.stringify(result, null, 2);
    const url = URL.createObjectURL(
      new Blob([text], { type: f === "csv" ? "text/csv" : "application/json" }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "cadenzia-ledger." + f;
    anchor.click();
    URL.revokeObjectURL(url);
  }, "Ledger exported");
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !action.isPending) close();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Export reconciled ledger</DialogTitle>
          <DialogDescription>
            Download current outcomes for reconciliation with your fee system.
          </DialogDescription>
        </DialogHeader>
        <label className="label">
          File format
          <select
            value={format}
            onChange={(e) => setFormat(e.target.value as "csv" | "json")}
          >
            <option value="csv">CSV (.csv)</option>
            <option value="json">JSON (.json)</option>
          </select>
        </label>
        <DialogFooter>
          <Button variant="outline" onClick={close}>
            Close
          </Button>
          <InteractiveHoverButton
            disabled={action.isPending}
            onClick={() => action.mutate(format)}
            text={action.isPending ? "Exporting…" : "Download ledger"}
          />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
