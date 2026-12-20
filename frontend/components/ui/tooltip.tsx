"use client";
import { Tooltip as Primitive } from "radix-ui";
import type { ReactNode } from "react";
export const TooltipProvider = Primitive.Provider;
export function Tooltip({
  children,
  content,
}: {
  children: ReactNode;
  content: ReactNode;
}) {
  return (
    <Primitive.Provider delayDuration={250}>
      <Primitive.Root>
        <Primitive.Trigger asChild>{children}</Primitive.Trigger>
        <Primitive.Portal>
          <Primitive.Content sideOffset={6} className="tooltip-content">
            {content}
            <Primitive.Arrow className="fill-neutral-900" />
          </Primitive.Content>
        </Primitive.Portal>
      </Primitive.Root>
    </Primitive.Provider>
  );
}
