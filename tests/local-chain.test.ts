import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  generateKeyPair,
  getAddressFromPublicKey,
  signBytes,
} from "@solana/kit";
import { expect, test } from "vitest";
import { startLocalChain } from "../scripts/local-chain";
import type { Env } from "../worker/env";
import { claimConfig, marketConfig } from "../worker/chain/config";
import { preparedOperation } from "../worker/chain/operations";
import {
  broadcast,
  chainOutcome,
  connectChain,
  coreOwners,
  latestBlockhash,
  readMintCollection,
  requirePayoutAccounts,
  requireSponsorBalance,
  storedWire,
  verifyMarketAccounts,
  verifyUsdcMint,
  walletUsdcBalance,
} from "../worker/chain/rpc";
import { signPreparedMessage, toBase64 } from "../worker/chain/signing";
import { buildClaimTransaction } from "../worker/chain/transactions";

const hasPrograms =
  existsSync("target/deploy/wikigems_program.so") &&
  existsSync("programs/wikigems/tests/fixtures/mpl_core.so");

test.skipIf(!hasPrograms)(
  "local LiteSVM RPC executes claims, funds USDC via faucet, and persists across restarts",
  async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "wikigems-local-chain-"));
    let running: Awaited<ReturnType<typeof startLocalChain>> | undefined;
    try {
      running = await startLocalChain({ port: 0, dataDir });
      const { meta } = running;
      const env = {
        TURSO_DATABASE_URL: "http://127.0.0.1:8080",
        BETTER_AUTH_SECRET: meta.authSecret,
        ASSETS: {
          fetch: async () => new Response(null, { status: 404 }),
          connect: (): never => {
            throw new Error("unused");
          },
        },
        AVATARS: {} as R2Bucket,
        SOLANA_RPC_URL: running.server.url.href,
        SOLANA_CLUSTER: "localnet",
        SPONSOR_SECRET_KEY: meta.sponsorSecret,
        MINT_AUTHORITY_SECRET_KEY: meta.mintAuthoritySecret,
        WIKIGEMS_PROGRAM_ID: meta.programId,
        USDC_MINT: meta.usdcMint,
        TREASURY_WALLET: meta.treasuryWallet,
        MARKET_FEE_BPS: "250",
        CLAIM_PRICE_USDC_MINOR: "250000",
        FREE_CLAIMS_PER_USER: "1",
        PUBLIC_ORIGIN: "http://localhost:5173",
      } satisfies Env;

      const chain = await connectChain(env);
      const market = await marketConfig(env);
      const claim = await claimConfig(env);
      await verifyMarketAccounts(chain, market);
      await verifyUsdcMint(chain, market.usdcMint);
      await requirePayoutAccounts(chain, market);
      await requireSponsorBalance(chain, env, market.sponsor.address);
      const collection = await readMintCollection(chain, claim);
      expect(collection).toBe(meta.collection);

      const playerKey = await generateKeyPair();
      const playerAddress = await getAddressFromPublicKey(playerKey.publicKey);
      expect(
        await walletUsdcBalance(chain, playerAddress, market.usdcMint),
      ).toBe(0n);

      const faucetResponse = await fetch(
        new URL("/faucet/usdc", running.server.url),
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            wallet: playerAddress,
            amountUsdcMinor: "1000000",
          }),
        },
      );
      expect(faucetResponse.status).toBe(200);
      expect(
        await walletUsdcBalance(chain, playerAddress, market.usdcMint),
      ).toBe(1_000_000n);

      const lifetime = await latestBlockhash(chain);
      const built = await buildClaimTransaction({
        id: "local-test-claim",
        lifetime,
        sponsor: claim.sponsor.address,
        mintAuthority: claim.mintAuthority.address,
        programAddress: claim.programAddress,
        collection,
        destination: playerAddress,
        gemId: 42,
        title: "Ada Lovelace",
        origin: claim.origin,
        payment: {
          buyer: playerAddress,
          treasury: claim.treasury,
          mint: claim.usdcMint,
          amount: 250_000n,
        },
      });
      const row = preparedOperation({
        id: "local-test-claim",
        cardId: "card-42",
        actorUserId: "player-1",
        priceUsdcMinor: "250000",
        sponsorAddress: claim.sponsor.address,
        signerAddress: playerAddress,
        genesisHash: chain.genesisHash,
        transaction: built.transaction,
        lifetime,
        now: Date.now(),
      });
      const playerSig = toBase64(
        await signBytes(playerKey.privateKey, built.transaction.messageBytes),
      );
      const signed = await signPreparedMessage(
        row,
        [claim.sponsor, claim.mintAuthority],
        playerSig,
        { now: Date.now(), blockHeight: 100n, blockhashValid: true },
      );
      await broadcast(chain, storedWire(signed));
      const outcome = await chainOutcome(chain, { ...row, ...signed });
      expect(outcome).toBe("settled");
      expect(
        await walletUsdcBalance(chain, playerAddress, market.usdcMint),
      ).toBe(750_000n);
      expect(
        await walletUsdcBalance(chain, market.treasury, market.usdcMint),
      ).toBe(250_000n);
      expect(await coreOwners(chain, [built.assetAddress])).toEqual([
        playerAddress,
      ]);

      // Restart from disk and verify balances, Core asset ownership, and tx history persist.
      await running.server.stop(true);
      running = await startLocalChain({ port: 0, dataDir });
      const restartedChain = await connectChain({
        ...env,
        SOLANA_RPC_URL: running.server.url.href,
      });
      expect(restartedChain.genesisHash).toBe(chain.genesisHash);
      expect(
        await walletUsdcBalance(restartedChain, playerAddress, market.usdcMint),
      ).toBe(750_000n);
      expect(await coreOwners(restartedChain, [built.assetAddress])).toEqual([
        playerAddress,
      ]);
      expect(await chainOutcome(restartedChain, { ...row, ...signed })).toBe(
        "settled",
      );
    } finally {
      await running?.server.stop(true);
      await rm(dataDir, { recursive: true, force: true });
    }
  },
);
