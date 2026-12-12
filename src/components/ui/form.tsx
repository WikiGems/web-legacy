import {
  createEffect,
  createUniqueId,
  For,
  omit,
  Show,
  type ParentProps,
} from "solid-js";
import type { JSX } from "@solidjs/web";
import { Field, FieldDescription, FieldLabel } from "@ui-sdk/solid/field";
import { Input } from "@ui-sdk/solid/input";
import {
  Slider as UiSlider,
  SliderControl,
  SliderIndicator,
  SliderThumb,
  SliderTrack,
  SliderValue,
} from "@ui-sdk/solid/slider";
import { Switch as UiSwitch, SwitchThumb } from "@ui-sdk/solid/switch";

type InputProps = Omit<
  JSX.InputHTMLAttributes<HTMLInputElement>,
  "onChange" | "onInput" | "value" | "defaultValue" | "children" | "style"
>;

/**
 * A labelled text input built on Vercel UI SDK Field + Input.
 * `onChange` receives the new text on every keystroke.
 */
export function TextField(
  props: InputProps & {
    label: string;
    value: string;
    onChange: (value: string) => void;
    inputClass?: string;
  },
) {
  const rest = omit(
    props,
    "label",
    "value",
    "onChange",
    "class",
    "inputClass",
    "disabled",
  );
  return (
    <Field
      class={["flex min-w-0 flex-col gap-1.5", props.class]}
      disabled={Boolean(props.disabled)}
    >
      <FieldLabel class="text-sm font-medium">{props.label}</FieldLabel>
      <Input
        {...rest}
        class={["ui-input w-full", props.inputClass]}
        value={props.value}
        onValueChange={(value) => props.onChange(value)}
      />
    </Field>
  );
}

export interface SelectOption<Value extends string = string> {
  value: Value;
  label: string;
}

/** A labelled native select field matching the Liquid Glass input surface. */
export function SelectField<Value extends string>(props: {
  id?: string;
  label: string;
  value: Value;
  options: readonly SelectOption<Value>[];
  onChange: (value: Value) => void;
  disabled?: boolean;
  class?: string;
}) {
  const fallbackId = createUniqueId();
  const id = () => props.id ?? fallbackId;
  return (
    <div class={["flex min-w-0 flex-col gap-1.5", props.class]}>
      <label for={id()} class="text-sm font-medium">
        {props.label}
      </label>
      <select
        id={id()}
        class="ui-select w-full"
        value={props.value}
        disabled={props.disabled}
        onChange={(event) => props.onChange(event.currentTarget.value as Value)}
      >
        <For each={props.options}>
          {(option) => <option value={option.value}>{option.label}</option>}
        </For>
      </select>
    </div>
  );
}

/** A Vercel UI SDK switch with a liquid glass pill track and connected description. */
export function Switch(
  props: ParentProps<{
    checked: boolean;
    onChange: (checked: boolean) => void;
    label: string;
    description?: string;
    "data-testid"?: string;
  }>,
) {
  return (
    <Field class="space-y-1">
      <div class="flex min-h-11 items-center gap-3">
        <UiSwitch
          class="ui-switch"
          checked={props.checked}
          onCheckedChange={(checked) => props.onChange(checked)}
        >
          <SwitchThumb class="ui-switch-thumb" />
        </UiSwitch>
        <FieldLabel
          class="flex min-h-11 flex-1 cursor-pointer items-center text-sm font-medium"
          data-testid={props["data-testid"]}
        >
          {props.label}
        </FieldLabel>
      </div>
      <Show when={props.description}>
        <FieldDescription class="text-sm text-muted">
          {props.description}
        </FieldDescription>
      </Show>
    </Field>
  );
}

/** A Vercel UI SDK range slider whose value is announced with its unit. */
export function Slider(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit: string;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  let thumb: HTMLDivElement | undefined;
  // Keep the hidden range input's `value` attribute in step with the live value,
  // so markup inspection and serialization see what the user sees.
  createEffect(
    () => props.value,
    (value) => {
      thumb?.querySelector("input")?.setAttribute("value", String(value));
    },
  );
  return (
    <Field class="space-y-2" disabled={props.disabled}>
      <UiSlider
        class="ui-slider"
        value={props.value}
        min={props.min}
        max={props.max}
        step={props.step ?? 1}
        disabled={props.disabled}
        format={(value) => `${value}${props.unit}`}
        onValueChange={(value) => {
          if (typeof value === "number") props.onChange(value);
        }}
      >
        <div class="flex items-center justify-between text-sm">
          <FieldLabel class="font-medium">{props.label}</FieldLabel>
          <SliderValue class="text-muted tabular-nums" />
        </div>
        <SliderControl class="ui-slider-control">
          <SliderTrack class="ui-slider-track">
            <SliderIndicator class="ui-slider-indicator" />
            <SliderThumb
              ref={thumb}
              class="ui-slider-thumb"
              aria-label={props.label}
            />
          </SliderTrack>
        </SliderControl>
      </UiSlider>
    </Field>
  );
}
