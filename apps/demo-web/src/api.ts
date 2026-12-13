import type {
  PlayerAction,
  TickBroadcast,
  WorldSnapshot,
  SimControlBody,
  ChainToggleBody,
  SleepBody,
  TakeoverBody,
  AddPlayerBody,
} from "./contract.generated";

const origin = import.meta.env.VITE_DEMO_API_ORIGIN || window.location.origin;

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(new URL(url, origin), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = (await res.json().catch(() => null)) as
    | (T & { error?: string })
    | null;
  if (!res.ok) {
    throw new Error(payload?.error ?? `Request failed (${res.status})`);
  }
  return payload as T;
}

export const demoApi = {
  async fetchState(): Promise<WorldSnapshot> {
    const res = await fetch(new URL("/api/state", origin));
    if (!res.ok) throw new Error(`Failed to fetch state (${res.status})`);
    return (await res.json()) as WorldSnapshot;
  },

  control(body: SimControlBody): Promise<TickBroadcast> {
    return postJson("/api/sim/control", body);
  },

  setChainHalted(halted: boolean): Promise<TickBroadcast> {
    return postJson("/api/sim/chain", { halted } satisfies ChainToggleBody);
  },

  addPlayer(handle?: string): Promise<TickBroadcast> {
    return postJson("/api/sim/players", {
      handle: handle || undefined,
    } satisfies AddPlayerBody);
  },

  setSleep(playerId: string, sleeping: boolean): Promise<TickBroadcast> {
    return postJson(`/api/sim/players/${encodeURIComponent(playerId)}/sleep`, {
      sleeping,
    } satisfies SleepBody);
  },

  setTakeover(playerId: string, active: boolean): Promise<TickBroadcast> {
    return postJson(
      `/api/sim/players/${encodeURIComponent(playerId)}/takeover`,
      { active } satisfies TakeoverBody,
    );
  },

  playerAction(playerId: string, action: PlayerAction): Promise<TickBroadcast> {
    return postJson(
      `/api/sim/players/${encodeURIComponent(playerId)}/action`,
      action,
    );
  },

  connectStream(
    onUpdate: (update: TickBroadcast) => void,
    onStatus?: (connected: boolean) => void,
  ): () => void {
    let closed = false;
    let socket: WebSocket | null = null;
    let retryTimer: number | undefined;

    const connect = () => {
      if (closed) return;
      const url = new URL("/ws", origin);
      url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
      socket = new WebSocket(url);

      socket.onopen = () => onStatus?.(true);
      socket.onmessage = (event) => {
        try {
          const parsed = JSON.parse(String(event.data)) as TickBroadcast;
          onUpdate(parsed);
        } catch {
          // ignore malformed frames
        }
      };
      socket.onclose = () => {
        onStatus?.(false);
        if (!closed) {
          retryTimer = window.setTimeout(connect, 1200);
        }
      };
      socket.onerror = () => {
        socket?.close();
      };
    };

    connect();
    return () => {
      closed = true;
      if (retryTimer !== undefined) window.clearTimeout(retryTimer);
      socket?.close();
    };
  },
};
