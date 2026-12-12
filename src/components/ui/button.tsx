import { omit, Show, type ParentProps } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Button as UiButton } from "@ui-sdk/solid/button";
import { haptic, type HapticFeedback } from "../../lib/haptics";
import { Spinner } from "./feedback";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "tertiary"
  | "ghost"
  | "danger-soft"
  | "success-soft";
export type ButtonSize = "sm" | "md" | "lg";

const variants: Record<ButtonVariant, string> = {
  primary: "ui-btn-primary",
  secondary: "ui-btn-secondary",
  tertiary: "ui-btn-tertiary",
  ghost: "ui-btn-ghost",
  "danger-soft": "ui-btn-danger-soft",
  "success-soft": "ui-btn-success-soft",
};
const sizes: Record<ButtonSize, string> = {
  sm: "ui-btn-sm",
  md: "",
  lg: "ui-btn-lg",
};

/** Button classes, for links and anchors that should look like buttons. */
export const buttonClass = (
  variant: ButtonVariant = "primary",
  size: ButtonSize = "md",
) => `ui-btn ${variants[variant]} ${sizes[size]}`.trim();

type ButtonProps = ParentProps<
  Omit<
    JSX.ButtonHTMLAttributes<HTMLButtonElement>,
    "children" | "type" | "style"
  > & {
    type?: "button" | "submit" | "reset";
    style?: string | JSX.CSSProperties;
    variant?: ButtonVariant;
    size?: ButtonSize;
    /** Haptic pattern played on press; `false` keeps the button silent. */
    feedback?: HapticFeedback | false;
    iconOnly?: boolean;
    pending?: boolean;
  }
>;

/** A Vercel UI SDK button that taps back. Disabled and pending buttons stay silent. */
export function Button(props: ButtonProps) {
  const rest = omit(
    props,
    "variant",
    "size",
    "feedback",
    "iconOnly",
    "pending",
    "class",
    "onClick",
    "disabled",
    "type",
    "children",
  );
  return (
    <UiButton
      type={props.type ?? "button"}
      {...rest}
      class={[
        buttonClass(props.variant, props.size),
        { "ui-btn-square": props.iconOnly },
        props.class,
      ]}
      disabled={props.disabled || props.pending}
      aria-busy={props.pending ? "true" : undefined}
      onClick={(event) => {
        if (props.disabled || props.pending) return;
        const feedback = props.feedback ?? "selection";
        if (feedback) haptic(feedback);
        const handler = props.onClick;
        if (typeof handler === "function")
          handler(
            event as Parameters<
              JSX.EventHandler<HTMLButtonElement, MouseEvent>
            >[0],
          );
      }}
    >
      <Show when={props.pending}>
        <Spinner size="xs" />
      </Show>
      {props.children}
    </UiButton>
  );
}
