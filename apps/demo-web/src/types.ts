export type Rarity =
  | "common"
  | "uncommon"
  | "rare"
  | "epic"
  | "legendary"
  | "mythic";

export type CardStatus = "offchain" | "minting" | "minted";

export interface PlayerStats {
  packsOpened: number;
  trades: number;
  buys: number;
  sales: number;
  mints: number;
}

export interface PlayerState {
  id: string;
  handle: string;
  color: string;
  walletPubkey: string;
  usdcMinor: number;
  sleeping: boolean;
  sleepTicks: number;
  controlledByHuman: boolean;
  freeClaimsRemaining: number;
  stats: PlayerStats;
}

export interface BidInfo {
  bidderId: string;
  bidderHandle: string;
  amountMinor: number;
}

export interface CardState {
  gemId: number;
  articleId: string;
  title: string;
  category: string;
  rarity: Rarity;
  attack: number;
  defense: number;
  estimatedValueMinor: number;
  ownerId: string;
  status: CardStatus;
  mintAddress: string | null;
  listedPriceMinor: number | null;
  forTrade: boolean;
  locked: boolean;
  bestBid: BidInfo | null;
  noticeActive: boolean;
  noticeTicks: number;
}

export interface TradeOffer {
  id: number;
  proposerId: string;
  counterpartyId: string;
  offeredGemId: number;
  requestedGemId: number;
  createdTick: number;
}

export interface PendingTxView {
  id: number;
  kind: string;
  actorId: string;
  targetId: string | null;
  gemId: number;
  amountMinor: number | null;
  queuedTick: number;
  summary: string;
}

export interface SimEvent {
  id: number;
  tick: number;
  kind: string;
  status: string;
  fromPlayerId: string | null;
  toPlayerId: string | null;
  gemIds: number[];
  amountMinor: number | null;
  txSignature: string | null;
  viaServer: boolean;
  viaChain: boolean;
  summary: string;
}

export interface ValuePoint {
  tick: number;
  marketCapMinor: number;
  volumeMinor: number;
  avgCardMinor: number;
}

export interface MarketMetrics {
  totalMarketCapMinor: number;
  totalVolumeMinor: number;
  treasuryUsdcMinor: number;
  sponsorSolLamports: number;
  mintedCount: number;
  offchainCount: number;
  activeListingsCount: number;
  activeBidsCount: number;
  pendingTxCount: number;
  completedTradesCount: number;
  slot: number;
  txCount: number;
  chainHalted: boolean;
  programId: string;
  usdcMint: string;
  valueHistory: ValuePoint[];
}

export interface WorldSnapshot {
  seed: number;
  tick: number;
  paused: boolean;
  speed: number;
  players: PlayerState[];
  cards: CardState[];
  tradeOffers: TradeOffer[];
  pendingTxs: PendingTxView[];
  recentEvents: SimEvent[];
  metrics: MarketMetrics;
}

export interface TickBroadcast {
  snapshot: WorldSnapshot;
  newEvents: SimEvent[];
}

export type PlayerAction =
  | { kind: "open_pack" }
  | { kind: "mint"; gem_id: number }
  | { kind: "list"; gem_id: number; price_minor: number | null }
  | { kind: "buy"; gem_id: number }
  | { kind: "trade"; offered_gem_id: number; requested_gem_id: number }
  | { kind: "accept_trade"; offer_id: number }
  | { kind: "decline_trade"; offer_id: number }
  | { kind: "bid"; gem_id: number; amount_minor: number }
  | { kind: "accept_bid"; gem_id: number }
  | { kind: "toggle_trade"; gem_id: number; for_trade: boolean }
  | { kind: "top_up_usdc" };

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
