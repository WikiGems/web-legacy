import type { Rarity } from "./contract.generated";
export type * from "./contract.generated";

export const RARITY_COLORS: Record<Rarity, string> = {
  common: "#94a3b8",
  uncommon: "#34d399",
  rare: "#38bdf8",
  epic: "#a78bfa",
  legendary: "#fbbf24",
  mythic: "#f43f5e",
};

export function formatUsd(minor: number): string {
  return `$${(minor / 1_000_000).toFixed(2)}`;
}
