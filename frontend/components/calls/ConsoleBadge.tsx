import type { ComponentProps } from "react";
import { Badge as ShellBadge } from "@/components/ui/badge";

/** Shell badge accepting the console's legacy `variant` prop (ignored; tone comes from className). */
export function Badge({ variant: _variant, ...props }: ComponentProps<"span"> & { variant?: string }) {
  return <ShellBadge {...props} />;
}
