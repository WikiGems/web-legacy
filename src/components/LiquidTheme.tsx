import { createEffect } from "solid-js";
import { useLiquidUiEnabled, useLiquidUiPreferences } from "../lib/liquid-ui";

/** Mirrors Settings → Liquid UI onto <html> so CSS glass surfaces stay live. */
export function LiquidTheme() {
  const enabled = useLiquidUiEnabled();
  const preferences = useLiquidUiPreferences();
  createEffect(
    () => ({
      enabled: enabled(),
      blur: preferences().blur,
      opacity: preferences().opacity,
    }),
    ({ enabled, blur, opacity }) => {
      const root = document.documentElement;
      root.dataset.liquid = enabled ? "on" : "off";
      root.style.setProperty("--glass-blur", `${blur}px`);
      root.style.setProperty("--glass-opacity", `${opacity}%`);
    },
  );
  return null;
}
