/**
 * Credit test USDC to any wallet on the local LiteSVM RPC started by `bun run dev:local`.
 *
 * Usage:
 *   bun run dev:faucet <wallet-address> [dollars]
 *   bun run dev:faucet 7xKX... 25
 */
import { isAddress } from "@solana/kit";
import { formatDollars, parseDollars } from "@wikigems/domain/amounts";
import { DEFAULT_LOCAL_RPC_PORT } from "./local-chain";

const [walletArg, dollarsArg = "25"] = process.argv.slice(2);
if (!walletArg || !isAddress(walletArg)) {
  console.error("Usage: bun run dev:faucet <solana-wallet-address> [dollars]");
  process.exit(1);
}

const amount = parseDollars(dollarsArg);
if (amount === null) {
  console.error(`Invalid dollar amount: "${dollarsArg}"`);
  process.exit(1);
}

const port = Number(process.env.LOCAL_RPC_PORT ?? DEFAULT_LOCAL_RPC_PORT);
const url = `http://127.0.0.1:${port}/faucet/usdc`;

let response: Response;
try {
  response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      wallet: walletArg,
      amountUsdcMinor: amount,
    }),
  });
} catch {
  console.error(
    `Could not reach local Solana RPC at ${url}. Start \`bun run dev:local\` first.`,
  );
  process.exit(1);
}

const body = (await response.json().catch(() => null)) as {
  ok?: boolean;
  error?: string;
  wallet?: string;
  ata?: string;
  addedUsdcMinor?: string;
  balanceUsdcMinor?: string;
} | null;

if (!response.ok || !body?.ok) {
  console.error(body?.error ?? `Faucet request failed (${response.status}).`);
  process.exit(1);
}

console.log(
  `Credited ${formatDollars(body.addedUsdcMinor ?? "0")} test USDC to ${body.wallet}`,
);
console.log(`ATA:     ${body.ata}`);
console.log(`Balance: ${formatDollars(body.balanceUsdcMinor ?? "0")}`);
