import { omit, Show, type ParentProps } from "solid-js";
import type { JSX } from "@solidjs/web";
import {
  Progress,
  ProgressIndicator,
  ProgressTrack,
} from "@ui-sdk/solid/progress";
import { Separator as UiSeparator } from "@ui-sdk/solid/separator";
import { Icon, type IconName } from "../Icon";

/** A decorative spinner; announce loading with a `role="status"` neighbor. */
export function Spinner(props: { size?: "xs" | "sm" | "md"; class?: string }) {
  return (
    <span
      aria-hidden="true"
      class={["ui-spinner", `ui-spinner-${props.size ?? "sm"}`, props.class]}
    />
  );
}

type Tone = "default" | "accent" | "success" | "warning";
type ChipSize = "sm" | "md";

export function Chip(
  props: ParentProps<{ tone?: Tone; size?: ChipSize; class?: string }> &
    Omit<JSX.HTMLAttributes<HTMLSpanElement>, "children" | "class">,
) {
  const rest = omit(props, "tone", "size", "class", "children");
  return (
    <span
      {...rest}
      data-tone={props.tone ?? "default"}
      class={["ui-chip", `ui-chip-${props.size ?? "sm"}`, props.class]}
    >
      {props.children}
    </span>
  );
}

const alertIcon: Record<string, IconName> = {
  default: "info",
  warning: "warning",
  danger: "warning",
};
/** Pass `role="alert"` for an error and `role="status"` for passive news. */
export function Alert(
  props: ParentProps<{
    status?: "default" | "warning" | "danger";
    title?: string;
    indicator?: boolean;
    class?: string;
  }> &
    Omit<JSX.HTMLAttributes<HTMLDivElement>, "children" | "class">,
) {
  const rest = omit(props, "status", "title", "indicator", "class", "children");
  return (
    <div
      {...rest}
      data-status={props.status ?? "default"}
      class={["ui-alert", props.class]}
    >
      <Show when={props.indicator}>
        <Icon
          name={alertIcon[props.status ?? "default"]!}
          size={18}
          class="mt-0.5 shrink-0"
        />
      </Show>
      <div class="min-w-0 space-y-1">
        <Show when={props.title}>
          <p class="font-semibold">{props.title}</p>
        </Show>
        <div class="text-sm leading-relaxed">{props.children}</div>
      </div>
    </div>
  );
}

/** Progress bar powered by Vercel UI SDK Progress. */
export function ProgressBar(props: {
  value: number;
  max?: number;
  "aria-label": string;
  class?: string;
}) {
  return (
    <Progress
      value={props.value}
      max={props.max ?? 100}
      aria-label={props["aria-label"]}
      class={["w-full", props.class]}
    >
      <ProgressTrack class="ui-progress-track">
        <ProgressIndicator class="ui-progress-indicator" />
      </ProgressTrack>
    </Progress>
  );
}

/** Horizontal separator powered by Vercel UI SDK Separator. */
export function Separator(props: { class?: string }) {
  return (
    <UiSeparator class={["h-px w-full border-0 bg-border", props.class]} />
  );
}
