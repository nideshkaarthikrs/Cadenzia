"use client";
import { useState, type FormEvent } from "react";
import {
  ShieldCheck,
  Eye,
  EyeOff,
} from "lucide-react";
import { APP_NAME, API_CONFIGURATION_ERROR, DEMO_KEY_STORAGE } from "@/lib/config";
import { api } from "@/lib/api";
import { InteractiveHoverButton } from "@/components/ui/interactive-hover-button";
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
        <div className="wordmark">
          {APP_NAME.toLowerCase()}
          <span className="text-primary">.</span>
        </div>
        <div className="max-w-xl my-auto py-6 md:py-12">
          <p className="text-sm mb-6 text-[var(--sidebar-active)]">Fee collection for education</p>
          <h1 className="access-copy">
            No more chasing
            <br />
            paid fees.
          </h1>
          <p className="access-description mt-5 text-base leading-relaxed">
            Resolve outstanding fees with verified evidence, policy-aware
            routing and a clear audit trail.
          </p>
          <div className="access-process">
            <span>Verify payments</span>
            <span>Route outreach</span>
            <span>Resolve exceptions</span>
          </div>
        </div>
      </section>
      <main className="access-main">
        <form className="access-form" onSubmit={submit}>
          <h2>
            Welcome to {APP_NAME}
          </h2>
          <p className="muted mt-2 text-sm">
            Enter your workspace access key to continue.
          </p>
          <label className="label mt-7">
            Access key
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
          {API_CONFIGURATION_ERROR && (
            <p role="status" className="mt-3 text-warning text-sm">
              {API_CONFIGURATION_ERROR}
            </p>
          )}
          {error && (
            <p role="alert" className="mt-3 text-destructive text-sm">
              {error}
            </p>
          )}
          <InteractiveHoverButton
            type="submit"
            className="w-full mt-6 !min-h-12"
            disabled={pending || !key.trim() || Boolean(API_CONFIGURATION_ERROR)}
            text={pending ? "Verifying…" : "Access dashboard"}
          />
          <p className="text-xs muted mt-5 flex items-center gap-2">
            <ShieldCheck size={15} /> Access is verified by the workspace backend.
          </p>
        </form>
      </main>
    </div>
  );
}
