import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

import { cn } from "@/utils/cn";

const variants = {
  primary: "rounded-full bg-button-primary text-button-primary-fg hover:bg-button-primary/90",
  solid: "bg-button-primary text-button-primary-fg hover:bg-button-primary/90",
  secondary: "bg-surface text-fg hairline border-line inset-shadow-lit hover:bg-hover",
  outline: "bg-transparent text-fg hairline border-line-strong hover:bg-hover",
  ghost: "text-fg-muted hover:bg-hover hover:text-fg",
  raised: "bg-hover text-fg-secondary inset-shadow-lit hover:bg-active hover:text-fg",
  tray: "rounded-bar bg-surface text-fg-secondary hairline border-line hover:bg-hover hover:text-fg",
  pill: "rounded-full bg-surface text-fg-secondary hairline border-line backdrop-blur-md hover:bg-hover hover:text-fg",
  danger: "bg-danger-surface text-danger hover:bg-raised",
  selected: "bg-active text-fg hover:bg-raised",
  link: "rounded-none font-normal underline underline-offset-2 hover:text-fg",
};

const hintVariants = {
  primary: "bg-button-primary-fg/10 text-button-primary-fg/60",
  solid: "bg-button-primary-fg/10 text-button-primary-fg/60",
  secondary: "bg-surface-subtle text-fg-muted",
  outline: "bg-surface-subtle text-fg-muted",
  ghost: "bg-surface-subtle text-fg-muted",
  raised: "bg-surface-subtle text-fg-muted",
  tray: "bg-surface-subtle text-fg-muted",
  pill: "bg-surface-subtle text-fg-muted",
  danger: "bg-danger/15 text-danger/70",
  selected: "bg-surface-subtle text-fg-muted",
  link: "bg-surface-subtle text-fg-muted",
};

const sizes = {
  sm: "h-7 px-3",
  md: "h-8 px-4",
  lg: "h-10 px-5",
  xl: "h-11 px-6 text-base",
  inline: "h-auto px-0",
};

const iconSizes = {
  sm: "size-7",
  md: "size-8",
  lg: "size-10",
  xl: "size-11",
  inline: "size-4",
};

export type ButtonVariant = keyof typeof variants;
export type ButtonSize = keyof typeof sizes;
type Size = ButtonSize;

type StyleOptions = {
  variant?: ButtonVariant;
  size?: Size;
  isMono?: boolean;
  className?: string;
};

export function buttonStyles({ variant = "secondary", size, isMono = false, className }: StyleOptions) {
  let resolvedSize: Size = "md";
  if (size) {
    resolvedSize = size;
  } else if (variant === "link") {
    resolvedSize = "inline";
  }
  return cn(
    "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-control text-sm font-medium whitespace-nowrap",
    "transition-colors duration-150 ease-out disabled:pointer-events-none disabled:opacity-50",
    "[&_svg]:size-4 [&_svg]:shrink-0",
    isMono && "font-mono font-normal",
    variants[variant],
    sizes[resolvedSize],
    className,
  );
}

type ButtonProps = ComponentProps<"button"> & {
  variant?: ButtonVariant;
  size?: Size;
  isMono?: boolean;
  hint?: string;
};

export function Button({ variant, size, isMono, hint, className, children, type = "button", ...props }: ButtonProps) {
  return (
    <button type={type} className={buttonStyles({ variant, size, isMono, className })} {...props}>
      <ButtonContent variant={variant} hint={hint}>
        {children}
      </ButtonContent>
    </button>
  );
}

type ButtonLinkProps = ComponentProps<typeof Link> & {
  variant?: ButtonVariant;
  size?: Size;
  isMono?: boolean;
  hint?: string;
};

export function ButtonLink({ variant, size, isMono, hint, className, children, ...props }: ButtonLinkProps) {
  return (
    <Link className={buttonStyles({ variant, size, isMono, className })} {...props}>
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

type IconButtonLinkProps = ComponentProps<typeof Link> & {
  label: string;
  variant?: ButtonVariant;
  size?: Size;
};

export function IconButtonLink({ label, variant = "ghost", size = "md", className, ...props }: IconButtonLinkProps) {
  const iconSizeClass = cn(iconSizes[size], "px-0");
  return (
    <Link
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
