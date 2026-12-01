import {
  type Accessor,
  type ParentProps,
  createEffect,
  createMemo,
  createSignal,
  For,
  onSettled,
} from "solid-js";
import type { JSX } from "@solidjs/web";
import { useLinkProps, useLocation } from "@tanstack/solid-router";
import { Popover, PopoverContent, PopoverTrigger } from "@ui-sdk/solid/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-sdk/solid/tooltip";
import { useSession } from "../lib/session";
import { haptic } from "../lib/haptics";
import { Avatar } from "./Avatar";
import { Icon, type IconName } from "./Icon";
import { LiquidGlass } from "./LiquidGlass";

const destinations = [
  {
    to: "/play",
    label: "Play",
    shortLabel: "Play",
    icon: "search",
    primary: true,
  },
  {
    to: "/collection",
    label: "My collection",
    shortLabel: "Cards",
    icon: "cards",
    primary: true,
  },
  {
    to: "/trade",
    label: "Trade",
    shortLabel: "Trade",
    icon: "swap",
    primary: true,
  },
  { to: "/buy", label: "Buy", shortLabel: "Buy", icon: "coin", primary: false },
  {
    to: "/sell",
    label: "Sell",
    shortLabel: "Sell",
    icon: "plus",
    primary: false,
  },
  {
    to: "/action",
    label: "Action",
    shortLabel: "Action",
    icon: "bolt",
    primary: false,
  },
  {
    to: "/wallet",
    label: "Wallet",
    shortLabel: "Wallet",
    icon: "wallet",
    primary: false,
  },
  {
    to: "/settings",
    label: "Settings",
    shortLabel: "Settings",
    icon: "settings",
    primary: false,
  },
] satisfies {
  to:
    | "/play"
    | "/collection"
    | "/trade"
    | "/buy"
    | "/sell"
    | "/action"
    | "/wallet"
    | "/settings";
  label: string;
  shortLabel: string;
  icon: IconName;
  primary: boolean;
}[];

function routeFeedback(to: string) {
  haptic(
    to === "/trade"
      ? "swap"
      : to === "/buy"
        ? "buy"
        : to === "/sell"
          ? "sell"
          : "selection",
  );
}

type SectionPath = (typeof destinations)[number]["to"] | "/account";

/**
 * A navigation link whose current state follows the app's section, so an
 * auction page keeps "Buy" highlighted. The router marks only exact matches,
 * and it always overwrites `aria-current`, hence the explicit override.
 */
type HandlerMap = Record<string, unknown>;

function chainEvent<E>(first: unknown, second: unknown) {
  if (typeof first !== "function")
    return second as ((event: E) => void) | undefined;
  if (typeof second !== "function")
    return first as ((event: E) => void) | undefined;
  return (event: E) => {
    (first as (event: E) => void)(event);
    (second as (event: E) => void)(event);
  };
}

function SectionLink(
  props: ParentProps<{
    to: SectionPath;
    section: Accessor<string>;
    class: string;
    label?: string;
    testid?: string;
    triggerProps?: HandlerMap;
    onClick: () => void;
  }>,
) {
  const link = useLinkProps({
    to: props.to,
    activeOptions: { exact: true },
    class: props.class,
    ref: (element: HTMLAnchorElement) => {
      const triggerRef = props.triggerProps?.ref;
      if (typeof triggerRef === "function") triggerRef(element);
    },
  }) as HandlerMap;
  return (
    <a
      {...(props.triggerProps as JSX.AnchorHTMLAttributes<HTMLAnchorElement>)}
      {...(link as JSX.AnchorHTMLAttributes<HTMLAnchorElement>)}
      aria-label={props.label}
      aria-current={props.section() === props.to ? "page" : undefined}
      data-testid={props.testid}
      onFocus={chainEvent(props.triggerProps?.onFocus, link.onFocus)}
      onBlur={chainEvent(props.triggerProps?.onBlur, link.onBlur)}
      onMouseEnter={chainEvent(
        props.triggerProps?.onMouseEnter,
        link.onMouseEnter,
      )}
      onMouseLeave={chainEvent(
        props.triggerProps?.onMouseLeave,
        link.onMouseLeave,
      )}
      onClick={(event) => {
        const triggerClick = props.triggerProps?.onClick as
          | ((event: MouseEvent) => void)
          | undefined;
        triggerClick?.(event);
        props.onClick();
        const handler = link.onClick as
          | ((event: MouseEvent) => void)
          | undefined;
        handler?.(event);
      }}
    >
      {props.children}
    </a>
  );
}

/** Glass layer behind the sidebar, bar or popup's controls. */
function NavigationGlass(props: { radius: number }) {
  return (
    <LiquidGlass class="nav-glass" radius={props.radius} aria-hidden="true" />
  );
}

/** Desktop tooltip wrapper powered by Vercel UI SDK Tooltip (top-layer glass). */
function SidebarTooltip(props: {
  label: string;
  class?: JSX.ClassValue;
  children: (triggerProps: Record<string, unknown>) => JSX.Element;
}) {
  return (
    <div class={["nav-tip flex", props.class]}>
      <Tooltip delay={200} type="description">
        <TooltipTrigger
          render={(triggerProps) =>
            props.children(triggerProps as Record<string, unknown>)
          }
        />
        <TooltipContent side="right" sideOffset={12} class="nav-tooltip">
          {props.label}
        </TooltipContent>
      </Tooltip>
    </div>
  );
}

export function Nav() {
  const session = useSession();
  const pathname = useLocation({ select: (location) => location.pathname });
  const section = createMemo(() =>
    pathname() === "/auctions/new"
      ? "/sell"
      : pathname().startsWith("/auctions/")
        ? "/buy"
        : pathname(),
  );
  const [moreOpen, setMoreOpen] = createSignal(false);
  const secondary = destinations.filter((destination) => !destination.primary);
  const selectedSecondary = createMemo(() =>
    secondary.find(({ to }) => to === section()),
  );

  // Close the overflow popover on route change or viewport resize.
  createEffect(pathname, () => {
    setMoreOpen(false);
  });
  onSettled(() => {
    const close = () => setMoreOpen(false);
    window.addEventListener("resize", close);
    return () => window.removeEventListener("resize", close);
  });

  return (
    <nav aria-label="Primary" class="app-navigation liquid-glass-panel">
      <NavigationGlass radius={999} />
      <div class="nav-pages">
        <For each={destinations}>
          {(destination) => (
            <SidebarTooltip
              label={destination.label}
              class={{ "nav-secondary": !destination.primary }}
            >
              {(triggerProps) => (
                <SectionLink
                  to={destination.to}
                  section={section}
                  label={destination.label}
                  class="nav-item"
                  triggerProps={triggerProps}
                  onClick={() => {
                    routeFeedback(destination.to);
                    setMoreOpen(false);
                  }}
                >
                  <span class="nav-icon">
                    <Icon name={destination.icon} size={23} />
                  </span>
                  <span class="nav-label" aria-hidden="true">
                    {destination.shortLabel}
                  </span>
                </SectionLink>
              )}
            </SidebarTooltip>
          )}
        </For>
        <div class="nav-more">
          <Popover open={moreOpen()} onOpenChange={setMoreOpen}>
            <PopoverTrigger
              class="nav-item"
              aria-label="More sections"
              data-active={selectedSecondary() ? "true" : "false"}
              aria-current={selectedSecondary() ? "page" : undefined}
              onClick={() => haptic("selection")}
            >
              <span class="nav-icon">
                <Icon name={selectedSecondary()?.icon ?? "more"} size={23} />
              </span>
              <span class="nav-label" aria-hidden="true">
                {selectedSecondary()?.shortLabel ?? "More"}
              </span>
            </PopoverTrigger>
            <PopoverContent
              side="top"
              align="end"
              sideOffset={12}
              collisionPadding={12}
              aria-label="More sections"
              class="nav-overflow-panel liquid-glass-panel w-60 max-w-[calc(100vw-2rem)]"
            >
              <NavigationGlass radius={24} />
              <div class="nav-overflow-content p-2">
                <p class="px-3 pb-2 pt-1 text-xs font-medium text-muted">
                  More sections
                </p>
                <For each={secondary}>
                  {(destination) => (
                    <SectionLink
                      to={destination.to}
                      section={section}
                      class="nav-overflow-link"
                      onClick={() => {
                        routeFeedback(destination.to);
                        setMoreOpen(false);
                      }}
                    >
                      <Icon name={destination.icon} size={20} />
                      {destination.label}
                    </SectionLink>
                  )}
                </For>
              </div>
            </PopoverContent>
          </Popover>
        </div>
        <SidebarTooltip label="Account">
          {(triggerProps) => (
            <SectionLink
              to="/account"
              section={section}
              label="Account menu"
              class="nav-item nav-account"
              testid="account-menu"
              triggerProps={triggerProps}
              onClick={() => {
                haptic("selection");
                setMoreOpen(false);
              }}
            >
              <span class="nav-icon">
                <Avatar
                  name={session().data?.user.name ?? "Collector"}
                  image={session().data?.user.image}
                />
              </span>
              <span class="nav-label" aria-hidden="true">
                Account
              </span>
            </SectionLink>
          )}
        </SidebarTooltip>
      </div>
    </nav>
  );
}
