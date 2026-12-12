import { createEffect, createMemo, For, onSettled, Show } from "solid-js";
import { Portal } from "@solidjs/web";
import { Icon, type IconName } from "../Icon";
import { buttonClass } from "./button";

export interface ToastEntry {
  id: number;
  title: string;
  description?: string;
  tone: "success" | "error" | "info";
  duration: number;
}

const tones: Record<ToastEntry["tone"], IconName> = {
  success: "check",
  error: "warning",
  info: "info",
};

function ToastCard(props: {
  item: ToastEntry;
  front: boolean;
  onDismiss: () => void;
}) {
  let remaining = props.item.duration;
  let startedAt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const start = () => {
    if (!Number.isFinite(remaining) || timer !== undefined) return;
    startedAt = Date.now();
    timer = setTimeout(props.onDismiss, remaining);
  };
  // Hovering or focusing a toast holds its countdown.
  const pause = () => {
    if (timer === undefined) return;
    clearTimeout(timer);
    timer = undefined;
    remaining -= Date.now() - startedAt;
  };
  onSettled(() => {
    start();
    return () => clearTimeout(timer);
  });
  return (
    <li
      data-slot="toast"
      data-type={props.item.tone}
      data-front={props.front ? "true" : "false"}
      class="toast-card pointer-events-auto flex items-start gap-3 rounded-2xl p-2.5 pr-1"
      onPointerEnter={pause}
      onPointerLeave={start}
      onFocusIn={pause}
      onFocusOut={start}
    >
      <span class="flex size-9 shrink-0 items-center justify-center rounded-xl bg-foreground text-background">
        <Icon name={tones[props.item.tone]} size={18} />
      </span>
      <div
        class="min-w-0 flex-1 py-1"
        role={props.item.tone === "error" ? "alert" : "status"}
      >
        <p class="text-sm font-medium">{props.item.title}</p>
        <Show when={props.item.description}>
          <p class="mt-0.5 text-xs leading-relaxed text-muted">
            {props.item.description}
          </p>
        </Show>
      </div>
      <button
        type="button"
        aria-label="Dismiss"
        class={[
          buttonClass("ghost"),
          "ui-btn-circle min-h-11 min-w-11 shrink-0",
        ]}
        onClick={props.onDismiss}
      >
        <Icon name="close" size={16} />
      </button>
    </li>
  );
}

/**
 * The newest three notifications, newest last and closest to the corner.
 * Uses `popover="manual"` so notifications stay in the top layer above open
 * Vercel UI SDK dialogs.
 */
export function Toaster(props: {
  items: readonly ToastEntry[];
  onDismiss: (id: number) => void;
}) {
  const visible = createMemo(() => props.items.slice(-3));
  let region: HTMLElement | undefined;

  createEffect(
    () => visible().length,
    (count) => {
      if (!region || typeof region.showPopover !== "function") return;
      try {
        if (count > 0) {
          if (region.matches(":popover-open")) region.hidePopover();
          region.showPopover();
        } else if (region.matches(":popover-open")) {
          region.hidePopover();
        }
      } catch {
        // Ignore browsers without top-layer popover support.
      }
    },
  );

  return (
    <Portal mount={document.body}>
      <section
        ref={region}
        popover="manual"
        aria-label="Notifications"
        class="toast-region"
      >
        <ol class="m-0 flex list-none flex-col gap-2 p-0">
          <For each={visible()}>
            {(item) => (
              <ToastCard
                item={item}
                front={props.items.at(-1) === item}
                onDismiss={() => props.onDismiss(item.id)}
              />
            )}
          </For>
        </ol>
      </section>
    </Portal>
  );
}
