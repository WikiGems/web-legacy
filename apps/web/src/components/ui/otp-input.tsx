import { createMemo, For, omit } from "solid-js";
import type { JSX } from "@solidjs/web";
import {
  OTPInput as UiOtpInput,
  OTPInputGroup,
  OTPInputSlot,
} from "@ui-sdk/solid/otp-input";

const PATTERNS = {
  numbers: "digits",
  letters: "letters",
  both: "alphanumeric",
} as const;

export type OtpStatus = "idle" | "error";

/**
 * A one-time-code field powered by Vercel UI SDK OTPInput: one native input
 * drives the visual slots with full paste, SMS/email autofill, undo and
 * keyboard selection support.
 */
export function OtpInput(
  props: Omit<JSX.HTMLAttributes<HTMLDivElement>, "onChange" | "style"> & {
    length?: number;
    type?: keyof typeof PATTERNS;
    status?: OtpStatus;
    disabled?: boolean;
    autoFocus?: boolean;
    slotClass?: string;
    onChange?: (value: string) => void;
    onComplete?: (value: string) => void;
  },
) {
  const rest = omit(
    props,
    "length",
    "type",
    "status",
    "disabled",
    "autoFocus",
    "slotClass",
    "onChange",
    "onComplete",
    "class",
    "role",
    "aria-label",
    "aria-describedby",
  );
  const length = () => props.length ?? 6;
  const type = () => props.type ?? "numbers";
  const indices = createMemo(() =>
    Array.from({ length: length() }, (_, index) => index),
  );

  return (
    <div
      {...rest}
      role={props.role ?? "group"}
      aria-label={props["aria-label"]}
      data-slot="otp-input-wrapper"
      data-status={props.status ?? "idle"}
      class={["flex items-center justify-center", props.class]}
    >
      <UiOtpInput
        maxLength={length()}
        pattern={PATTERNS[type()]}
        inputMode={type() === "numbers" ? "numeric" : "text"}
        autoComplete="one-time-code"
        autofocus={props.autoFocus}
        disabled={props.disabled}
        aria-label={props["aria-label"] ?? "One-time code"}
        aria-describedby={props["aria-describedby"]}
        aria-invalid={props.status === "error" ? "true" : undefined}
        data-status={props.status ?? "idle"}
        class="ui-otp-root"
        onValueChange={(value) => props.onChange?.(value)}
        onValueCommit={(value) => props.onComplete?.(value)}
      >
        <OTPInputGroup class="ui-otp-group">
          <For each={indices()}>
            {(index) => (
              <OTPInputSlot
                index={index}
                class={["ui-otp-slot", props.slotClass]}
              >
                {(slot) => (
                  <span
                    data-slot="otp-input-char"
                    aria-hidden="true"
                    class="leading-none"
                  >
                    {slot.char ?? ""}
                  </span>
                )}
              </OTPInputSlot>
            )}
          </For>
        </OTPInputGroup>
      </UiOtpInput>
    </div>
  );
}
