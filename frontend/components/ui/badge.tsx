import type { ComponentProps } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

export const badgeVariants = cva("badge", {
  variants: {
    variant: {
      default: "",
      secondary: "bg-secondary text-secondary-foreground border-transparent",
      destructive: "badge-rose",
      outline: "bg-transparent text-foreground border-border",
    },
  },
  defaultVariants: {
    variant: "default",
  },
});

export function Badge({
  className,
  variant,
  ...props
}: ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}
