import { For } from "solid-js";
import type { JSX } from "@solidjs/web";
import {
  Tabs as UiTabs,
  TabsIndicator,
  TabsList,
  TabsTab,
} from "@ui-sdk/solid/tabs";

export interface TabDefinition<Id extends string> {
  id: Id;
  label: string;
}

/**
 * Tab buttons powered by Vercel UI SDK Tabs with a sliding Liquid Glass
 * indicator and roving keyboard focus. The caller renders the panel using
 * `tabPanelProps` so each tab names its panel.
 */
export function Tabs<Id extends string>(props: {
  label: string;
  tabs: readonly TabDefinition<Id>[];
  selected: Id;
  onSelect: (id: Id) => void;
  class?: string;
}) {
  return (
    <UiTabs
      value={props.selected}
      onValueChange={(value) => {
        if (value) props.onSelect(value as Id);
      }}
    >
      <TabsList aria-label={props.label} class={["ui-tabs-list", props.class]}>
        <For each={props.tabs}>
          {(tab) => (
            <TabsTab
              value={tab.id}
              id={`tab-${tab.id}`}
              aria-controls={`panel-${tab.id}`}
              class="ui-tabs-tab"
            >
              {tab.label}
            </TabsTab>
          )}
        </For>
        <TabsIndicator class="ui-tabs-indicator" />
      </TabsList>
    </UiTabs>
  );
}

export const tabPanelProps = (id: string) =>
  ({
    role: "tabpanel",
    id: `panel-${id}`,
    "aria-labelledby": `tab-${id}`,
  }) satisfies JSX.HTMLAttributes<HTMLDivElement>;
