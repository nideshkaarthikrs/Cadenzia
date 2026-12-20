"use client";
import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  LockKeyhole,
  ShieldCheck,
  CheckCircle2,
  Eye,
  EyeOff,
} from "lucide-react";
import { APP_NAME, DEMO_KEY_STORAGE, USE_MOCK_API } from "@/lib/config";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
export default function AccessPage() {
  const [key, setKey] = useState("");
  const [visible, setVisible] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      await api.org(key);
      sessionStorage.setItem(DEMO_KEY_STORAGE, key);
      const target = new URLSearchParams(location.search).get("next");
      location.replace(
        target?.startsWith("/") &&
          !target.startsWith("//") &&
          !target.startsWith("/access") &&
          !target.includes("\\")
          ? target
          : "/",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Access failed.");
      setPending(false);
    }
  }
  return (
    <div className="access-bg">
      <section className="access-side">
        <div className="wordmark !text-white">
          {APP_NAME.toLowerCase()}
          <span className="text-emerald-300">.</span>
        </div>
        <div className="max-w-lg">
          <div className="flex items-center gap-2 text-emerald-200 text-sm mb-4">
            <ShieldCheck size={19} /> Verification-first fee collection
          </div>
          <h1 className="access-copy text-5xl font-semibold tracking-[-.04em] leading-[1.08]">
            Every payment.
            <br />
            Accounted for.
          </h1>
          <p className="text-emerald-100/80 mt-5 text-base leading-relaxed">
            Resolve outstanding fees with verified evidence, policy-aware
            routing and a clear audit trail.
          </p>
          <div className="mt-9 flex flex-wrap gap-4 text-sm text-emerald-100">
            <span className="flex items-center gap-2">
              <CheckCircle2 size={16} /> Verify
            </span>
            <span className="flex items-center gap-2">
              <CheckCircle2 size={16} /> Route
            </span>
            <span className="flex items-center gap-2">
              <CheckCircle2 size={16} /> Resolve
            </span>
          </div>
        </div>
        <p className="text-emerald-100/60 text-xs">
          Demo environment · Synthetic data only
        </p>
      </section>
      <main className="access-main">
        <form className="access-form" onSubmit={submit}>
          <div className="icon-tile !w-12 !h-12 mb-6">
            <LockKeyhole size={23} />
          </div>
          <h2 className="text-[29px] font-semibold tracking-tight">
            Welcome to {APP_NAME}
          </h2>
          <p className="muted mt-2 text-sm">
            Enter your demo access key to open the workspace.
          </p>
          <label className="label mt-7">
            Demo access key
            <div className="relative">
              <Input
                autoComplete="current-password"
                type={visible ? "text" : "password"}
                value={key}
                onChange={(e) => setKey(e.target.value)}
                required
                placeholder="Enter access key"
                className="!h-12 !pr-12"
              />
              <button
                type="button"
                className="absolute right-3 top-3 muted"
                aria-label={visible ? "Hide key" : "Show key"}
                onClick={() => setVisible((v) => !v)}
              >
                {visible ? <EyeOff size={19} /> : <Eye size={19} />}
              </button>
            </div>
          </label>
          {error && (
            <p role="alert" className="mt-3 text-destructive text-sm">
              {error}
            </p>
          )}
          <Button
            type="submit"
            size="lg"
            className="w-full mt-5"
            disabled={pending || !key.trim()}
          >
            {pending ? "Verifying…" : "Access dashboard"}
            <ArrowRight />
          </Button>
          <p className="text-xs muted mt-5 flex items-center gap-2">
            <ShieldCheck size={15} /> Demo with synthetic data
          </p>
          {USE_MOCK_API && (
            <p className="text-xs muted mt-2">
              Local frontend preview accepts any non-empty key.
            </p>
          )}
        </form>
      </main>
    </div>
  );
}
