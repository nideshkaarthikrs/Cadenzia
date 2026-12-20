"use client";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogClose,
  DialogTrigger,
} from "./dialog";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";
export const Sheet = Dialog;
export const SheetTitle = DialogTitle;
export const SheetDescription = DialogDescription;
export const SheetClose = DialogClose;
export const SheetTrigger = DialogTrigger;
export function SheetContent({
  className,
  ...props
}: ComponentProps<typeof DialogContent>) {
  return (
    <DialogContent className={cn("sheet-content", className)} {...props} />
  );
}
