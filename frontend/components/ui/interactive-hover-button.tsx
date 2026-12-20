import { forwardRef, type ButtonHTMLAttributes, type ComponentProps } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";

interface InteractiveHoverButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement> {
  text?: string;
}

function InteractiveLabel({ text }: { text: string }) {
  return (
    <>
      <span className="interactive-button-fill" aria-hidden="true" />
      <span className="interactive-button-label">{text}</span>
      <span className="interactive-button-reveal" aria-hidden="true">
        {text}
        <ArrowRight size={15} />
      </span>
    </>
  );
}

const InteractiveHoverButton = forwardRef<
  HTMLButtonElement,
  InteractiveHoverButtonProps
>(({ text = "Button", className, type = "button", ...props }, ref) => (
  <button
    {...props}
    ref={ref}
    type={type}
    className={cn("interactive-hover-button", className)}
  >
    <InteractiveLabel text={text} />
  </button>
));

InteractiveHoverButton.displayName = "InteractiveHoverButton";

function InteractiveHoverLink({
  text,
  className,
  ...props
}: Omit<ComponentProps<typeof Link>, "children"> & { text: string }) {
  return (
    <Link {...props} className={cn("interactive-hover-button", className)}>
      <InteractiveLabel text={text} />
    </Link>
  );
}

export { InteractiveHoverButton, InteractiveHoverLink };
