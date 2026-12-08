import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

import { cn } from "@/utils/cn";

const variants = {
  primary: "bg-button-primary text-button-primary-fg hover:bg-button-primary/90",
  secondary: "bg-button-secondary text-button-secondary-fg inset-ring inset-ring-line-faint hover:bg-hover",
  outline: "bg-transparent text-fg inset-ring inset-ring-line-strong hover:bg-hover",
  ghost: "text-fg-muted hover:bg-hover hover:text-fg",
  raised: "bg-active text-fg-secondary hover:bg-raised hover:text-fg",
  danger: "bg-danger-surface text-danger hover:bg-danger/15",
};

const hintVariants = {
  primary: "bg-button-primary-fg/10 text-button-primary-fg/60",
  secondary: "bg-surface-subtle text-fg-muted",
  outline: "bg-surface-subtle text-fg-muted",
  ghost: "bg-surface-subtle text-fg-muted",
  raised: "bg-surface-subtle text-fg-muted",
  danger: "bg-danger/15 text-danger/70",
};

const sizes = {
  sm: "h-7 px-3",
  md: "h-8 px-4",
  lg: "h-10 px-5",
};

const iconSizes = {
  sm: "size-7",
  md: "size-8",
  lg: "size-10",
};

export type ButtonVariant = keyof typeof variants;
type Size = keyof typeof sizes;

type StyleOptions = {
  variant?: ButtonVariant;
  size?: Size;
  className?: string;
};

export function buttonStyles({ variant = "secondary", size = "md", className }: StyleOptions) {
  return cn(
    "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full text-sm font-medium whitespace-nowrap",
    "transition-colors duration-150 ease-out disabled:pointer-events-none disabled:opacity-50",
    "[&_svg]:size-4 [&_svg]:shrink-0",
    variants[variant],
    sizes[size],
    className,
  );
}

type ButtonProps = ComponentProps<"button"> & {
  variant?: ButtonVariant;
  size?: Size;
  hint?: string;
};

export function Button({ variant, size, hint, className, children, type = "button", ...props }: ButtonProps) {
  return (
    <button type={type} className={buttonStyles({ variant, size, className })} {...props}>
      <ButtonContent variant={variant} hint={hint}>
        {children}
      </ButtonContent>
    </button>
  );
}

type ButtonLinkProps = ComponentProps<typeof Link> & {
  variant?: ButtonVariant;
  size?: Size;
  hint?: string;
};

export function ButtonLink({ variant, size, hint, className, children, ...props }: ButtonLinkProps) {
  return (
    <Link className={buttonStyles({ variant, size, className })} {...props}>
      <ButtonContent variant={variant} hint={hint}>
        {children}
      </ButtonContent>
    </Link>
  );
}

type IconButtonProps = ComponentProps<"button"> & {
  label: string;
  variant?: ButtonVariant;
  size?: Size;
};

export function IconButton({
  label,
  variant = "ghost",
  size = "md",
  className,
  type = "button",
  ...props
}: IconButtonProps) {
  const iconSizeClass = cn(iconSizes[size], "px-0");
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={buttonStyles({ variant, size, className: cn(iconSizeClass, className) })}
      {...props}
    />
  );
}

function ButtonContent({
  variant = "secondary",
  hint,
  children,
}: {
  variant?: ButtonVariant;
  hint?: string;
  children: ReactNode;
}) {
  if (!hint) {
    return children;
  }
  return (
    <>
      {children}
      <kbd
        aria-hidden="true"
        className={cn(
          "-mr-1 inline-flex size-4 items-center justify-center rounded-chip text-2xs",
          hintVariants[variant],
        )}
      >
        {hint}
      </kbd>
    </>
  );
}
