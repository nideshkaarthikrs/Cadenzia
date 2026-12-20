"use client";

import { Suspense } from "react";
import { ConsoleBody } from "@/components/calls/ConsoleBody";
import { ConsoleProviders } from "@/components/calls/ConsoleProviders";

export default function VoiceConsolePage() {
  return (
    <Suspense fallback={<p className="p-4 text-sm text-muted-foreground">Loading console…</p>}>
      <ConsoleProviders>
        <ConsoleBody />
      </ConsoleProviders>
    </Suspense>
  );
}
