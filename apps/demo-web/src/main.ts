import "./styles.css";
import { demoApi } from "./api";
import { avatar, createScene } from "./scene";
import {
  formatUsd,
  RARITY_COLORS,
  type CardState,
  type PlayerAction,
  type PlayerState,
  type SimEvent,
  type TickBroadcast,
  type WorldSnapshot,
} from "./types";

const icons = {
  play: "M6 4l13 8-13 8z",
  pause: "M8 5v14M16 5v14",
  step: "M5 5l10 7-10 7zM19 5v14",
  settings:
    "M3 6h4m4 0h10M3 18h10m4 0h4M3 12h11m4 0h3 M7 4h4v4H7zM14 10h4v4h-4zM13 16h4v4h-4z",
  game: "M8 6h8q4 0 5 7l1 5q0 4-4 1l-3-3H9l-3 3q-4 3-4-1l1-5q1-7 5-7zM6 11h4m-2-2v4m7-1h.1m2.8-2h.1",
  collapse: "M4 4h16v16H4zM14 4v16M8 10l2 2-2 2",
  expand: "M4 4h16v16H4zM14 4v16M10 10l-2 2 2 2",
  activity: "M2 12h5l3-8 4 16 3-8h5",
  cards: "M9 5l10 3-4 14-10-3zM5 5L2 17M12 2l10 3-3 13",
  market:
    "M4 11v9h16v-9M3 10l2-6h14l2 6q-2 4-6 0-3 4-6 0-4 4-6 0zM10 20v-6h4v6",
  chain: "M9 15l6-6M7 11l-2 2a4 4 0 0 0 6 6l3-3M17 13l2-2a4 4 0 0 0-6-6l-3 3",
  wallet: "M20 8H5a2 2 0 0 1 0-4h13v4M3 6v12a2 2 0 0 0 2 2h15V8m0 4h-5v4h5",
  players:
    "M15 20v-2a6 5 0 0 0-12 0v2M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M17 4q6 4 0 7m1 3q4 1 4 6",
  reset: "M4 4v6h6M4 10a8 8 0 1 1 1 7",
  view: "M8 3H3v5m13-5h5v5M3 16v5h5m8 0h5v-5M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  down: "M6 9l6 6 6-6",
  close: "M6 6l12 12M6 18L18 6",
  lock: "M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3",
  cube: "M12 2l9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10",
  mouse: "M5 9a7 7 0 0 1 14 0v6a7 7 0 0 1-14 0zM12 6v4",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2",
  gem: "M3 9l5-5h8l5 5-9 12zM3 9h18M8 9l4 12 4-12-4-5z",
};
type Icon = keyof typeof icons;
function icon(id: Icon) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${id === "pause" ? 3 : 1.75}" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[id]}"/></svg>`;
}
const esc = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
const get = <E extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as E;
const button = (
  action: string,
  text: string,
  css = "",
  id: string | number = "",
  disabled = false,
) =>
  `<button data-action="${action}" data-id="${esc(String(id))}" class="${css}" ${disabled ? "disabled" : ""}>${text}</button>`;
const iconButton = (action: string, title: string, id: Icon) =>
  `<button class="icon" data-action="${action}" title="${title}" aria-label="${title}">${icon(id)}</button>`;
const section = (id: Icon, title: string, count?: number) =>
  `<h2>${icon(id)}${title}${count === undefined ? "" : `<small>${count}</small>`}</h2>`;
const metric = (name: string, id: string) =>
  `<div class="metric"><span>${name}</span><b id="${id}">—</b></div>`;
const app = get("app");
app.innerHTML = `
<canvas id="world" aria-label="Interactive WikiGems arena. Select a phone to inspect its player."></canvas>
<div id="frame"></div>
<header>
  <div class="brand"><svg viewBox="0 0 40 40" aria-hidden="true">
    <path d="M20 2 38 14 20 38 2 14Z" fill="#8060ee"/>
    <path d="M2 14 20 2 12 14Z" fill="#c6baff"/><path d="M20 2 38 14 28 14Z" fill="#987bff"/>
    <path d="M12 14 20 2 28 14Z" fill="#f3edff"/><path d="M12 14H28L20 38Z" fill="#ae98ff"/>
    <path d="M2 14H12L20 38Z" fill="#684be9"/>
  </svg><h1>WikiGems <em>3D</em></h1></div>
  <div class="timeline"><span id="seed">Seed —</span>${metric("Tick", "tick")}${metric("Solana slot", "slot")}<strong id="chain" class="pill">Connecting</strong></div>
  <div class="metrics">${metric("Market cap", "cap")}${metric("Trading volume", "volume")}${metric("Treasury USDC", "treasury")}${metric("Sponsor SOL", "sponsor")}</div>
  <div class="actions">
    <span id="socket" role="status" title="Connecting to WebSocket" aria-label="Connecting to WebSocket"></span>
    <button id="run" data-action="run" disabled>${icon("pause")}Pause</button>
    ${button("step", icon("step") + "Step +1")}
    <select id="speed" aria-label="Simulation speed">${[0.5, 1, 2, 4].map((v) => `<option value="${v}" ${v === 1 ? "selected" : ""}>${v}×</option>`).join("")}</select>
  </div>
</header>
<aside id="inspector" class="glass" aria-label="Inspector">
  <nav><button data-action="player" aria-pressed="true">${icon("game")}Play / Player</button>
  <button data-action="settings" aria-pressed="false">${icon("settings")}Settings &amp; Chain</button>
  ${iconButton("collapse", "Collapse inspector", "collapse")}</nav>
  <div id="content"><p>Connecting to the simulation…</p></div>
</aside>
<div id="reopen" class="glass">${iconButton("expand", "Open inspector", "expand")}</div>
<section id="activity" class="glass">
  <div class="feed-title">${section("activity", "Live activity")}<svg id="spark" viewBox="0 0 110 30" aria-label="Market cap history"></svg>${iconButton("feed", "Toggle activity feed", "down")}</div>
  <ol id="events"></ol>
</section>
<div id="camera"><span>${icon("mouse")}Drag to orbit · Scroll to zoom</span>
<div class="glass">${iconButton("out", "Zoom out", "minus")}${iconButton("in", "Zoom in", "plus")}${iconButton("resetView", "Reset camera", "view")}</div></div>
<div id="toasts" aria-live="polite"></div>`;

function toast(message: string) {
  const item = document.createElement("div");
  item.textContent = message;
  get("toasts").append(item);
  window.setTimeout(() => item.remove(), 4800);
}
const compactLayout = window.matchMedia(
  "(max-width: 920px), (max-height: 640px)",
);
let feedOverride = false;
function sizeFeed() {
  if (!feedOverride)
    get("activity").classList.toggle(
      "compact",
      compactLayout.matches || (state?.players.length ?? 0) > 6,
    );
}
let state: WorldSnapshot | undefined;
let selected = "",
  tab: "player" | "settings" = "player";
compactLayout.addEventListener("change", sizeFeed);
sizeFeed();
let connected = false;
let requestPending = false;
let swapId: number | undefined;
const drafts = new Map<string, string>();
let scene: ReturnType<typeof createScene> | undefined;
try {
  scene = createScene(get("world"), (id) => {
    selected = id;
    tab = "player";
    app.classList.remove("collapsed");
    renderInspector(true);
  });
} catch (error) {
  console.error(error);
  toast("WebGL 2 is unavailable. The player controls are still accessible.");
}

const badges: Record<string, [string, string]> = {
  mint: ["Mint", "mint"],
  sale: ["Sale", "gold"],
  reclaim: ["Reclaim", "gold"],
  trade: ["Trade", "purple"],
  trade_offer: ["Offer", "purple"],
  bid: ["Bid", "blue"],
  bid_accepted: ["Sale", "gold"],
  tx_queued: ["Queued", "gold"],
  tx_failed: ["Failed", "red"],
  notice_posted: ["Dormancy", "gold"],
  notice_cancelled: ["Wake", "mint"],
  chain_halted: ["Halt", "red"],
  chain_resumed: ["Resume", "mint"],
  player_joined: ["Joined", "blue"],
  pack_open: ["Pack", "purple"],
  sim_reset: ["Reset", "blue"],
  player_takeover: ["Play", "mint"],
};
function eventRow(ev: SimEvent) {
  const [name, color] = badges[ev.kind] ?? [
    ev.kind.replaceAll("_", " "),
    "neutral",
  ];
  const sig = ev.txSignature;
  return `<li title="${esc(ev.summary)}"><span class="tag ${color}">${esc(name)}</span>
    <div>${esc(ev.summary)}${sig ? ` <code title="${esc(sig)}">${esc(sig.slice(0, 6))}…${esc(sig.slice(-4))}</code>` : ""}</div><time>#${ev.tick}</time></li>`;
}

function renderHud(s: WorldSnapshot) {
  const m = s.metrics;
  const fields: Record<string, string> = {
    seed: "Seed " + s.seed,
    tick: String(s.tick),
    slot: m.slot.toLocaleString("en-US"),
    cap: formatUsd(m.totalMarketCapMinor),
    volume: formatUsd(m.totalVolumeMinor),
    treasury: formatUsd(m.treasuryUsdcMinor),
    sponsor: (m.sponsorSolLamports / 1e9).toFixed(3),
    chain: m.chainHalted ? "HALTED" : "LIVE",
  };
  for (const [id, value] of Object.entries(fields)) get(id).textContent = value;
  get("chain").className = "pill " + (m.chainHalted ? "red" : "mint");
  get("run").innerHTML = s.paused
    ? icon("play") + "Play"
    : icon("pause") + "Pause";
  get<HTMLButtonElement>("run").disabled = false;
  get<HTMLSelectElement>("speed").value = String(s.speed);
  const recent = s.recentEvents.slice(-10).reverse();
  get("events").innerHTML =
    recent.map(eventRow).join("") || "<p>Waiting for activity</p>";
  const values = m.valueHistory.map((pt) => pt.marketCapMinor);
  if (values.length < 2)
    values.push(m.totalMarketCapMinor, m.totalMarketCapMinor);
  const min = Math.min(...values),
    range = Math.max(...values) - min;
  const points = values
    .map(
      (v, i) =>
        `${(i * 106) / (values.length - 1) + 2},${26 - 22 * (range ? (v - min) / range : 0.5)}`,
    )
    .join(" ");
  get("spark").innerHTML =
    `<defs><linearGradient id="fade" x2="0" y2="1"><stop stop-color="#68e5c4" stop-opacity=".4"/><stop offset="1" stop-color="#68e5c4" stop-opacity="0"/></linearGradient></defs>
    <polygon points="2,30 ${points} 108,30" fill="url(#fade)"/><polyline fill="none" stroke="#61e2c3" stroke-width="1.8" points="${points}"/>`;
}

function identicon(p: PlayerState) {
  const color = /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : "#bbb";
  return `<div class="avatar" style="--player:${color}"><svg viewBox="0 0 7 7" fill="currentColor" shape-rendering="crispEdges">${avatar(
    p.handle,
  )
    .map(([x, y]) => `<rect x="${x}" y="${y}" width="1" height="1"/>`)
    .join("")}</svg></div>`;
}
function counts(cards: CardState[]) {
  return `${cards.length} cards · ${cards.filter((c) => c.status === "minted").length} minted`;
}
function amountInput(action: "list" | "bid", c: CardState) {
  const key = action + "-" + c.gemId;
  const suggested = Math.max(
    100000,
    c.estimatedValueMinor,
    (c.bestBid?.amountMinor ?? 0) + 10000,
  );
  const value =
    drafts.get(key) ?? (Math.ceil(suggested / 10000) / 100).toFixed(2);
  return `<label class="price">$<input id="${key}" aria-label="${action === "bid" ? "Bid" : "Listing"} price for ${esc(c.title)}" type="number" step=".01" min=".10" value="${esc(value)}"></label>`;
}
function cardRow(
  c: CardState,
  own: boolean,
  play: boolean,
  swap: boolean,
  owner?: PlayerState,
) {
  const minted = c.status === "minted";
  const listed = c.listedPriceMinor !== null;
  const color = RARITY_COLORS[c.rarity];
  const bid = c.bestBid;
  const act = (action: string, text: string, css = "") =>
    button(action, text, css, c.gemId, c.locked);
  let actions = "";
  if (play) {
    if (own) {
      if (c.status === "offchain")
        actions +=
          act("mint", "Mint", "tinted") +
          act("toggle_trade", "Toggle Trade", c.forTrade ? "good" : "");
      if (minted && bid) actions += act("accept_bid", "Accept Bid", "good");
      actions += listed
        ? act("unlist", "Unlist " + formatUsd(c.listedPriceMinor!))
        : amountInput("list", c) + act("list", "List");
    } else {
      if (listed)
        actions += act("buy", "Buy " + formatUsd(c.listedPriceMinor!), "good");
      if (minted)
        actions += amountInput("bid", c) + act("bid", "Place Bid", "tinted");
      if (c.forTrade && !minted)
        actions += button("swap", "Swap", "tinted", c.gemId, !swap || c.locked);
    }
  }
  return `<article style="--rarity:${color}">
    <div class="card-line"><div class="art">${icon("gem")}</div><div class="grow">
      <div class="row"><b>${esc(c.title)}</b><strong>${formatUsd(c.estimatedValueMinor)}</strong></div>
      <div class="labels"><span class="rarity">${c.rarity}</span>
      <span class="state ${minted ? "mint" : ""}">${minted ? icon("chain") + "On-Chain" : c.status === "minting" ? "Minting" : "Off-Chain"}</span>
      ${owner ? `<span>@${esc(owner.handle)}</span>` : ""}
      ${c.locked ? `<span class="gold">${icon("lock")}Locked</span>` : ""}
      ${c.noticeActive ? '<span class="gold">Dormancy Notice</span>' : ""}
      ${bid ? `<span class="blue">Best Bid ${formatUsd(bid.amountMinor)}</span>` : ""}
      ${c.forTrade && !minted ? '<span class="purple">For trade</span>' : ""}
      ${listed && !play ? `<span class="gold">Listed ${formatUsd(c.listedPriceMinor!)}</span>` : ""}
      </div></div></div>
      ${actions ? `<div class="inline">${actions}</div>` : ""}</article>`;
}
function playerView(s: WorldSnapshot, p: PlayerState) {
  const own = s.cards.filter((c) => c.ownerId === p.id);
  const playable = p.controlledByHuman;
  const offers = s.tradeOffers.filter((o) => o.counterpartyId === p.id);
  const other = s.cards.filter(
    (c) =>
      c.ownerId !== p.id &&
      (c.listedPriceMinor !== null ||
        c.status === "minted" ||
        (c.forTrade && c.status === "offchain")),
  );
  const options = own.filter((c) => c.status === "offchain" && !c.locked);
  if (!options.some((c) => c.gemId === swapId)) swapId = options[0]?.gemId;
  const cardName = (id: number) =>
    esc(s.cards.find((c) => c.gemId === id)?.title ?? "#" + id);
  const player = (id: string) => s.players.find((other) => other.id === id);
  return `<div class="profile">${identicon(p)}<div class="grow"><div class="row">
      <select id="player-select" aria-label="Selected player">${s.players.map((other) => `<option value="${esc(other.id)}" ${p.id === other.id ? "selected" : ""}>@${esc(other.handle)}</option>`).join("")}</select>
      <span class="tag ${p.sleeping ? "blue" : "mint"}">${p.sleeping ? "Sleeping" : playable ? "You" : "Active"}</span></div>
      <p>${counts(own)}</p></div></div>
    <div class="balance">${icon("wallet")}USDC balance<b>${formatUsd(p.usdcMinor)}</b></div>
    ${button("take", icon("game") + (playable ? "Release to Autopilot" : "Take Over & Play"), playable ? "wide" : "wide primary", p.id)}
    ${playable ? `<div class="paired">${button("open_pack", icon("cards") + "Open Pack", "primary")}${button("top_up_usdc", "+ Sim USDC")}</div>` : ""}
    ${
      playable && offers.length
        ? section("activity", "Incoming trade offers", offers.length) +
          offers
            .map(
              (o) => `<article>
    @${esc(player(o.proposerId)?.handle ?? "unknown")} offers <b>${cardName(o.offeredGemId)}</b> for <b>${cardName(o.requestedGemId)}</b>
    <div class="inline">${button("accept_trade", "Accept", "good", o.id)}${button("decline_trade", "Decline", "", o.id)}</div></article>`,
            )
            .join("")
        : ""
    }
    ${section("cards", "Owned Cards", own.length)}
    ${own.map((c) => cardRow(c, true, playable, false)).join("") || "<p>No cards yet.</p>"}
    ${section("market", "Marketplace (Buy & Bid)", other.length)}
    ${playable && other.some((c) => c.forTrade && c.status === "offchain") ? `<label class="field">Your card to swap<select id="swap">${options.map((c) => `<option value="${c.gemId}" ${c.gemId === swapId ? "selected" : ""}>${esc(c.title)}</option>`).join("") || "<option>No available off-chain cards</option>"}</select></label>` : ""}
    ${other.map((c) => cardRow(c, false, playable, swapId !== undefined, player(c.ownerId))).join("") || "<p>Nothing available right now.</p>"}`;
}
function settingsView(s: WorldSnapshot) {
  const halted = s.metrics.chainHalted;
  return `${button("halt", icon("chain") + (halted ? "Resume Solana Chain" : "Halt Solana Chain"), halted ? "wide good" : "wide danger")}
    <p>During a halt, off-chain packs and trades continue. On-chain mints and USDC sales queue and lock the affected cards until the chain resumes.</p>
    ${section("clock", "Pending Mempool Queue", s.pendingTxs.length)}
    ${s.pendingTxs.map((tx) => `<article><div class="row"><span class="tag gold">${esc(tx.kind)}</span><time>Tick ${tx.queuedTick} · #${tx.id}</time></div><p>${esc(tx.summary)}</p></article>`).join("") || "<p>No pending transactions.</p>"}
    ${section("players", "Players", s.players.length)}
    <form id="add"><input id="handle" aria-label="New player handle" placeholder="@handle" maxlength="17" value="${esc(drafts.get("handle") ?? "")}"><button ${s.players.length >= 12 ? "disabled" : ""}>+ Add Player</button></form>
    ${s.players
      .map(
        (p) => `<article><div class="profile">${identicon(p)}<div class="grow">
    <div class="row"><b>@${esc(p.handle)}</b><strong>${formatUsd(p.usdcMinor)}</strong></div>
    <p>${counts(s.cards.filter((c) => c.ownerId === p.id))}</p></div></div>
    <div class="paired">${button("sleep", p.sleeping ? "Wake" : "Sleep", "", p.id)}${button("take", p.controlledByHuman ? "Release" : "Take Over", "tinted", p.id)}</div></article>`,
      )
      .join("")}
    ${section("reset", "Deterministic Replay")}
    <form id="reset"><input id="new-seed" type="number" min="0" max="${Number.MAX_SAFE_INTEGER}" step="1" required aria-label="Replay seed" value="${esc(drafts.get("new-seed") ?? String(s.seed))}"><button>Reset with Seed</button></form>`;
}

// Preserve input focus, open native selects and scroll position during broadcasts.
function reconcile(parent: Element, next: Element) {
  const elements = Array.from(next.childNodes);
  for (const [index, fresh] of elements.entries()) {
    const current = parent.childNodes[index];
    if (!current) {
      parent.append(fresh);
      continue;
    }
    if (current.isEqualNode(fresh)) continue;
    if (
      current instanceof HTMLElement &&
      fresh instanceof HTMLElement &&
      current.tagName === fresh.tagName &&
      current.id === fresh.id
    ) {
      for (const attr of current.getAttributeNames())
        if (!fresh.hasAttribute(attr)) current.removeAttribute(attr);
      for (const attr of fresh.getAttributeNames()) {
        const value = fresh.getAttribute(attr)!;
        if (value !== current.getAttribute(attr))
          current.setAttribute(attr, value);
      }
      if (
        current instanceof HTMLInputElement &&
        fresh instanceof HTMLInputElement &&
        current !== document.activeElement
      )
        current.value = fresh.value;
      reconcile(current, fresh);
    } else current.replaceWith(fresh);
  }
  while (parent.childNodes.length > elements.length) parent.lastChild?.remove();
}
function renderInspector(reset = false) {
  for (const b of document.querySelectorAll<HTMLButtonElement>(
    "nav [aria-pressed]",
  ))
    b.setAttribute("aria-pressed", String(tab === b.dataset.action));
  const content = get("content");
  if (!state) return;
  const p = state.players.find((p) => p.id === selected) ?? state.players[0];
  selected = p?.id ?? "";
  scene?.select(selected);
  const next = document.createElement("div");
  next.innerHTML =
    tab === "settings"
      ? settingsView(state)
      : p
        ? playerView(state, p)
        : "<p>Add a player in Settings & Chain.</p>";
  if (reset) {
    content.replaceChildren(...next.childNodes);
    content.scrollTop = 0;
  } else reconcile(content, next);
  if (tab === "player" && p) {
    get<HTMLSelectElement>("player-select").value = p.id;
    const swap = document.querySelector<HTMLSelectElement>("#swap");
    if (swap && swapId !== undefined) swap.value = String(swapId);
  }
}

let revision = 0;
let latestEvent = 0;
function receive({ snapshot, newEvents }: TickBroadcast, initial = false) {
  revision++;
  const reset =
    newEvents.some((ev) => ev.kind === "sim_reset") ||
    (state && (snapshot.seed !== state.seed || snapshot.tick < state.tick));
  if (reset) {
    latestEvent = 0;
    drafts.clear();
    selected = "";
    swapId = undefined;
    scene?.resetView();
  }
  state = snapshot;
  const events = newEvents.filter((e) => e.id > latestEvent);
  latestEvent = Math.max(
    latestEvent,
    ...newEvents.map((e) => e.id),
    ...snapshot.recentEvents.map((e) => e.id),
  );
  sizeFeed();
  scene?.update(snapshot, initial ? [] : events, Boolean(reset));
  renderHud(snapshot);
  renderInspector(Boolean(reset));
}
async function request(send: () => Promise<TickBroadcast>, after?: () => void) {
  if (requestPending) {
    toast("Waiting for the previous action to finish.");
    return;
  }
  requestPending = true;
  const start = revision;
  try {
    const update = await send();
    // The server also publishes action responses on the socket. Prefer a newer broadcast.
    if (revision === start || !connected) receive(update);
    after?.();
  } catch (error) {
    toast(error instanceof Error ? error.message : "Simulation request failed");
  } finally {
    requestPending = false;
  }
}
function act(action: PlayerAction) {
  void request(() => demoApi.playerAction(selected, action));
}
function price(kind: "bid" | "list", id: number) {
  const input = get<HTMLInputElement>(kind + "-" + id);
  const value = Math.round(input.valueAsNumber * 1e6);
  if (
    !input.value ||
    value < 100000 ||
    value % 10000 !== 0 ||
    !Number.isSafeInteger(value)
  ) {
    toast("Enter a valid USDC price of at least $0.10.");
    return;
  }
  act(
    kind === "list"
      ? { kind, gem_id: id, price_minor: value }
      : { kind, gem_id: id, amount_minor: value },
  );
}
app.addEventListener("click", (event) => {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest<HTMLButtonElement>("button[data-action]");
  if (!button) return;
  const { action, id = "" } = button.dataset;
  switch (action) {
    case "in":
      scene?.zoom(0.8);
      return;
    case "out":
      scene?.zoom(1.25);
      return;
    case "resetView":
      scene?.resetView();
      return;
    case "feed":
      feedOverride = true;
      get("activity").classList.toggle("compact");
      return;
    case "collapse":
      app.classList.add("collapsed");
      return;
    case "expand":
      app.classList.remove("collapsed");
      return;
    case "player":
    case "settings":
      tab = action;
      renderInspector(true);
      return;
  }
  const s = state;
  if (!s) {
    toast("Waiting for the demo server.");
    return;
  }
  const player = s.players.find((p) => p.id === id);
  const gem_id = Number(id);
  switch (action) {
    case "run":
      void request(() =>
        demoApi.control({ action: s.paused ? "resume" : "pause" }),
      );
      break;
    case "step":
      void request(() => demoApi.control({ action: "step" }));
      break;
    case "halt":
      void request(() => demoApi.setChainHalted(!s.metrics.chainHalted));
      break;
    case "sleep":
      if (player) void request(() => demoApi.setSleep(id, !player.sleeping));
      break;
    case "take":
      if (player)
        void request(
          () => demoApi.setTakeover(id, !player.controlledByHuman),
          () => {
            selected = id;
            tab = "player";
            scene?.select(id, true);
            renderInspector(true);
          },
        );
      break;
    case "open_pack":
    case "top_up_usdc":
      act({ kind: action });
      break;
    case "accept_trade":
    case "decline_trade":
      act({ kind: action, offer_id: Number(id) });
      break;
    case "accept_bid":
    case "buy":
    case "mint":
      act({ kind: action, gem_id });
      break;
    case "list":
    case "bid":
      price(action, gem_id);
      break;
    case "unlist":
      act({ kind: "list", gem_id, price_minor: null });
      break;
    case "toggle_trade":
      act({
        kind: action,
        gem_id,
        for_trade: !s.cards.find((c) => c.gemId === gem_id)?.forTrade,
      });
      break;
    case "swap":
      if (swapId !== undefined)
        act({
          kind: "trade",
          offered_gem_id: swapId,
          requested_gem_id: gem_id,
        });
      break;
  }
});
app.addEventListener("input", (e) => {
  if (e.target instanceof HTMLInputElement)
    drafts.set(e.target.id, e.target.value);
});
app.addEventListener("change", (e) => {
  const input = e.target;
  if (!(input instanceof HTMLSelectElement)) return;
  if (input.id === "speed")
    void request(() =>
      demoApi.control({ action: "speed", speed: Number(input.value) }),
    );
  if (input.id === "swap") swapId = Number(input.value);
  if (input.id === "player-select") {
    selected = input.value;
    scene?.select(selected, true);
    renderInspector(true);
  }
});
app.addEventListener("submit", (e) => {
  e.preventDefault();
  if (!(e.target instanceof HTMLFormElement)) return;
  if (e.target.id === "add")
    void request(
      () => demoApi.addPlayer(get<HTMLInputElement>("handle").value.trim()),
      () => {
        drafts.delete("handle");
        const handle = document.querySelector<HTMLInputElement>("#handle");
        if (handle) handle.value = "";
      },
    );
  if (e.target.id === "reset")
    void request(() =>
      demoApi.control({
        action: "reset",
        seed: get<HTMLInputElement>("new-seed").valueAsNumber,
      }),
    );
});

let fetching = false;
async function sync() {
  if (fetching || (connected && state)) return;
  fetching = true;
  const start = revision;
  try {
    const snapshot = await demoApi.fetchState();
    if (start === revision) {
      const replayed =
        state && (snapshot.seed !== state.seed || snapshot.tick < state.tick);
      const fresh =
        state && !replayed
          ? snapshot.recentEvents.filter((e) => e.id > latestEvent)
          : [];
      receive({ snapshot, newEvents: fresh }, !state);
    }
  } catch {
    if (!state)
      get("content").innerHTML =
        "<p>Waiting for the WikiGems demo server. Reconnecting…</p>";
  } finally {
    fetching = false;
  }
}
const disconnect = demoApi.connectStream(
  (update) => receive(update),
  (online) => {
    connected = online;
    const dot = get("socket");
    dot.classList.toggle("online", online);
    dot.title = online
      ? "WebSocket connected"
      : "WebSocket disconnected · reconnecting";
    dot.setAttribute("aria-label", dot.title);
  },
);
void sync();
const retry = window.setInterval(sync, 2500);
function dispose() {
  compactLayout.removeEventListener("change", sizeFeed);
  window.clearInterval(retry);
  disconnect();
  scene?.dispose();
}
window.addEventListener("pagehide", (e) => {
  if (!e.persisted) dispose();
});
if (import.meta.hot) import.meta.hot.dispose(dispose);
