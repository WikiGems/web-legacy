import { createEffect, createMemo, type ParentProps } from "solid-js";
import { useLiquidUiEnabled, useLiquidUiPreferences } from "../lib/liquid-ui";
import { LiquidGlassProvider, type LiquidGlassOptics } from "./ui/liquid-glass";

/**
 * Mirrors Settings → Liquid UI onto <html> for CSS glass surfaces and supplies
 * live optics to descendant `LiquidGlass` surfaces via context.
 */
export function LiquidTheme(props: ParentProps) {
  const enabled = useLiquidUiEnabled();
  const preferences = useLiquidUiPreferences();
  const optics = createMemo<LiquidGlassOptics>(() => ({
    enabled: enabled(),
    refraction: preferences().refraction,
    blur: preferences().blur,
    opacity: preferences().opacity,
  }));
  createEffect(optics, ({ enabled, blur, opacity }) => {
    const root = document.documentElement;
    root.dataset.liquid = enabled ? "on" : "off";
    root.style.setProperty("--glass-blur", `${blur}px`);
    root.style.setProperty("--glass-opacity", `${opacity}%`);
  });
  return (
    <LiquidGlassProvider value={optics}>{props.children}</LiquidGlassProvider>
  );
}
