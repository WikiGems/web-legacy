/**
 * Persistent local Solana JSON-RPC server powered by LiteSVM.
 *
 * Loads the real compiled `wikigems_program.so` and pinned `mpl_core.so`,
 * initializes the program Config + Metaplex Core collection, funds a local
 * sponsor and treasury USDC ATA, persists state under `.data/local-chain/`,
 * and exposes a local USDC faucet at `POST /faucet/usdc`.
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import {
  address,
  appendTransactionMessageInstructions,
  compileTransaction,
  createNoopSigner,
  createTransactionMessage,
  generateKeyPair,
  getAddressEncoder,
  getAddressFromPublicKey,
  getBase58Decoder,
  getProgramDerivedAddress,
  getSignatureFromTransaction,
  getTransactionDecoder,
  isAddress,
  lamports,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransaction,
  type Address,
  type ReadonlyUint8Array,
} from "@solana/kit";
import {
  AccountState,
  TOKEN_PROGRAM_ADDRESS,
  getMintDecoder,
  getMintEncoder,
  getTokenDecoder,
  getTokenEncoder,
} from "@solana-program/token";
import { FailedTransactionMetadata, LiteSVM } from "litesvm";
import {
  WIKIGEMS_PROGRAM_PROGRAM_ADDRESS as PROGRAM_ADDRESS,
  getInitializeInstructionAsync,
} from "../worker/chain/generated";
import { fromBase64, toBase64 } from "../worker/chain/signing";
import {
  CORE_PROGRAM_ADDRESS,
  buildPayoutSetupTransaction,
  usdcAta,
} from "../worker/chain/transactions";

export const DEFAULT_LOCAL_RPC_PORT = 8899;
export const DEFAULT_DATA_DIR = ".data/local-chain";
const PROGRAM_SO = "target/deploy/wikigems_program.so";
const CORE_SO = "programs/wikigems/tests/fixtures/mpl_core.so";
const UPGRADEABLE_LOADER = address(
  "BPFLoaderUpgradeab1e11111111111111111111111",
);
const SPONSOR_AIRDROP_LAMPORTS = 10_000_000_000n;

interface StoredTx {
  wire: string;
  err: unknown;
  slot: number;
  blockTime: number;
}

export interface LocalChainMeta {
  version: 1;
  genesisHash: Address;
  slot: number;
  blockHeight: number;
  authSecret: string;
  programId: Address;
  usdcMint: Address;
  treasuryWallet: Address;
  collection: Address;
  sponsorAddress: Address;
  sponsorSecret: string;
  mintAuthorityAddress: Address;
  mintAuthoritySecret: string;
  txs: Record<string, StoredTx>;
}

async function generateExportableKey() {
  const keyPair = await generateKeyPair(true);
  const pub = await getAddressFromPublicKey(keyPair.publicKey);
  const pkcs8 = new Uint8Array(
    await crypto.subtle.exportKey("pkcs8", keyPair.privateKey),
  );
  const publicKeyBytes = getAddressEncoder().encode(pub);
  const secret = getBase58Decoder().decode(
    new Uint8Array([...pkcs8.slice(-32), ...publicKeyBytes]),
  );
  return { keyPair, address: pub, secret };
}

function writeJsonAtomic(path: string, value: unknown) {
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, JSON.stringify(value, null, 2));
  renameSync(tmp, path);
}

function setTokenAccount(
  svm: LiteSVM,
  accountAddress: Address,
  data: ReadonlyUint8Array,
) {
  svm.setAccount({
    address: accountAddress,
    data,
    executable: false,
    lamports: lamports(svm.minimumBalanceForRentExemption(BigInt(data.length))),
    programAddress: TOKEN_PROGRAM_ADDRESS,
    space: BigInt(data.length),
  });
}

async function createFreshChain(dataDir: string): Promise<{
  svm: LiteSVM;
  meta: LocalChainMeta;
}> {
  if (!existsSync(PROGRAM_SO)) {
    throw new Error(
      `Missing ${PROGRAM_SO}. Run \`bun run build:program\` first.`,
    );
  }
  if (!existsSync(CORE_SO)) {
    throw new Error(
      `Missing ${CORE_SO}. Run \`bun scripts/fetch-test-programs.ts\` first.`,
    );
  }

  const [sponsor, mintAuthority, deployer, treasury, usdcMint] =
    await Promise.all([
      generateExportableKey(),
      generateExportableKey(),
      generateExportableKey(),
      generateExportableKey(),
      generateExportableKey(),
    ]);

  const genesisBytes = crypto.getRandomValues(new Uint8Array(32));
  const genesisHash = address(getBase58Decoder().decode(genesisBytes));
  const authSecret = toBase64(crypto.getRandomValues(new Uint8Array(48)));

  const svm = new LiteSVM();
  svm.addProgramFromFile(PROGRAM_ADDRESS, PROGRAM_SO);
  svm.addProgramFromFile(address(CORE_PROGRAM_ADDRESS), CORE_SO);

  const funding = svm.airdrop(
    sponsor.address,
    lamports(SPONSOR_AIRDROP_LAMPORTS),
  );
  if (!funding || funding instanceof FailedTransactionMetadata) {
    throw new Error("Failed to fund local sponsor wallet in LiteSVM.");
  }

  const [programData] = await getProgramDerivedAddress({
    programAddress: UPGRADEABLE_LOADER,
    seeds: [getAddressEncoder().encode(PROGRAM_ADDRESS)],
  });
  const programDataAccount = svm.getAccount(programData);
  if (!programDataAccount.exists) {
    throw new Error("Local wikigems program data account was not loaded.");
  }
  const programBytes = Uint8Array.from(programDataAccount.data);
  programBytes[12] = 1;
  programBytes.set(getAddressEncoder().encode(deployer.address), 13);
  svm.setAccount({ ...programDataAccount, data: programBytes });

  setTokenAccount(
    svm,
    usdcMint.address,
    getMintEncoder().encode({
      mintAuthority: mintAuthority.address,
      supply: 0n,
      decimals: 6,
      isInitialized: true,
      freezeAuthority: null,
    }),
  );

  const lifetime = {
    blockhash: svm.latestBlockhash(),
    lastValidBlockHeight: 250n,
  };
  const treasuryAta = await usdcAta(treasury.address, usdcMint.address);

  const setupTreasury = buildPayoutSetupTransaction({
    id: "local-init-treasury",
    sponsor: sponsor.address,
    lifetime,
    owner: treasury.address,
    ata: treasuryAta,
    mint: usdcMint.address,
  });
  const treasuryResult = svm.sendTransaction(
    await signTransaction([sponsor.keyPair], setupTreasury),
  );
  if (treasuryResult instanceof FailedTransactionMetadata) {
    throw new Error(
      `Failed to create local treasury ATA: ${treasuryResult.meta().logs().join("\n")}`,
    );
  }

  const initializeIx = await getInitializeInstructionAsync({
    payer: createNoopSigner(sponsor.address),
    usdcMint: usdcMint.address,
    treasury: treasuryAta,
    deployer: createNoopSigner(deployer.address),
    program: PROGRAM_ADDRESS,
    programData,
    admin: deployer.address,
    mintAuthority: mintAuthority.address,
    collectionName: "WikiGems",
    collectionUri: "http://localhost:5173/collection.json",
    feeBps: 250,
  });
  const initTx = compileTransaction(
    appendTransactionMessageInstructions(
      [initializeIx],
      setTransactionMessageLifetimeUsingBlockhash(
        lifetime,
        setTransactionMessageFeePayer(
          sponsor.address,
          createTransactionMessage({ version: "legacy" }),
        ),
      ),
    ),
  );
  const initResult = svm.sendTransaction(
    await signTransaction([sponsor.keyPair, deployer.keyPair], initTx),
  );
  if (initResult instanceof FailedTransactionMetadata) {
    throw new Error(
      `Failed to initialize wikigems_program: ${initResult.meta().logs().join("\n")}`,
    );
  }

  const collection = initializeIx.accounts[2].address;
  const meta: LocalChainMeta = {
    version: 1,
    genesisHash,
    slot: 100,
    blockHeight: 100,
    authSecret,
    programId: PROGRAM_ADDRESS,
    usdcMint: usdcMint.address,
    treasuryWallet: treasury.address,
    collection,
    sponsorAddress: sponsor.address,
    sponsorSecret: sponsor.secret,
    mintAuthorityAddress: mintAuthority.address,
    mintAuthoritySecret: mintAuthority.secret,
    txs: {},
  };

  mkdirSync(dataDir, { recursive: true });
  svm.saveToFile(join(dataDir, "state.svm"));
  writeJsonAtomic(join(dataDir, "meta.json"), meta);
  return { svm, meta };
}

function encodeAccountValue(
  svm: LiteSVM,
  pubkey: string,
  options?: { dataSlice?: { offset?: number; length?: number } },
) {
  if (!isAddress(pubkey)) return null;
  const account = svm.getAccount(pubkey);
  if (!account.exists) return null;
  let bytes: Uint8Array = Uint8Array.from(account.data);
  if (options?.dataSlice) {
    const offset = Math.max(0, Number(options.dataSlice.offset ?? 0));
    const length = Math.max(
      0,
      Number(options.dataSlice.length ?? bytes.length),
    );
    bytes = bytes.slice(offset, offset + length);
  }
  return {
    data: [toBase64(bytes), "base64"],
    executable: account.executable,
    lamports: Number(account.lamports),
    owner: account.programAddress,
    rentEpoch: 0,
    space: account.data.length,
  };
}

export async function startLocalChain(options?: {
  port?: number;
  dataDir?: string;
  reset?: boolean;
}) {
  const port = options?.port ?? DEFAULT_LOCAL_RPC_PORT;
  const dataDir = options?.dataDir ?? DEFAULT_DATA_DIR;
  const metaPath = join(dataDir, "meta.json");
  const svmPath = join(dataDir, "state.svm");

  if (options?.reset) {
    rmSync(dataDir, { recursive: true, force: true });
  }

  let svm: LiteSVM;
  let meta: LocalChainMeta;

  if (existsSync(metaPath) && existsSync(svmPath)) {
    meta = JSON.parse(readFileSync(metaPath, "utf8")) as LocalChainMeta;
    svm = LiteSVM.loadFromFile(svmPath);
  } else {
    ({ svm, meta } = await createFreshChain(dataDir));
  }

  function persist() {
    mkdirSync(dataDir, { recursive: true });
    svm.saveToFile(svmPath);
    writeJsonAtomic(metaPath, meta);
  }

  async function creditUsdc(wallet: Address, amountUsdcMinor: bigint) {
    const ata = await usdcAta(wallet, meta.usdcMint);
    const existing = svm.getAccount(ata);
    const previous = existing.exists
      ? getTokenDecoder().decode(existing.data).amount
      : 0n;
    const nextBalance = previous + amountUsdcMinor;

    setTokenAccount(
      svm,
      ata,
      getTokenEncoder().encode({
        mint: meta.usdcMint,
        owner: wallet,
        amount: nextBalance,
        delegate: null,
        state: AccountState.Initialized,
        isNative: null,
        delegatedAmount: 0n,
        closeAuthority: null,
      }),
    );

    const mintAccount = svm.getAccount(meta.usdcMint);
    if (mintAccount.exists) {
      const decoded = getMintDecoder().decode(mintAccount.data);
      setTokenAccount(
        svm,
        meta.usdcMint,
        getMintEncoder().encode({
          ...decoded,
          supply: decoded.supply + amountUsdcMinor,
        }),
      );
    }

    persist();
    return {
      wallet,
      ata,
      addedUsdcMinor: amountUsdcMinor.toString(),
      balanceUsdcMinor: nextBalance.toString(),
    };
  }

  function handleRpcCall(body: {
    id?: unknown;
    method?: string;
    params?: unknown[];
  }) {
    const [first, second] = body.params ?? [];
    const context = { slot: meta.slot };
    const optionsObj =
      second && typeof second === "object"
        ? (second as { dataSlice?: { offset?: number; length?: number } })
        : undefined;

    switch (body.method) {
      case "getGenesisHash":
        return { jsonrpc: "2.0", id: body.id, result: meta.genesisHash };

      case "getLatestBlockhash":
        return {
          jsonrpc: "2.0",
          id: body.id,
          result: {
            context,
            value: {
              blockhash: svm.latestBlockhash(),
              lastValidBlockHeight: meta.blockHeight + 150,
            },
          },
        };

      case "getBlockHeight":
        return { jsonrpc: "2.0", id: body.id, result: meta.blockHeight };

      case "isBlockhashValid":
        return {
          jsonrpc: "2.0",
          id: body.id,
          result: {
            context,
            value: typeof first === "string" && first === svm.latestBlockhash(),
          },
        };

      case "getBalance": {
        const value =
          typeof first === "string" && isAddress(first)
            ? Number(svm.getBalance(first) ?? 0n)
            : 0;
        return { jsonrpc: "2.0", id: body.id, result: { context, value } };
      }

      case "getAccountInfo":
        return {
          jsonrpc: "2.0",
          id: body.id,
          result: {
            context,
            value:
              typeof first === "string"
                ? encodeAccountValue(svm, first, optionsObj)
                : null,
          },
        };

      case "getMultipleAccounts": {
        const list = Array.isArray(first) ? first : [];
        return {
          jsonrpc: "2.0",
          id: body.id,
          result: {
            context,
            value: list.map((item) =>
              typeof item === "string"
                ? encodeAccountValue(svm, item, optionsObj)
                : null,
            ),
          },
        };
      }

      case "sendTransaction": {
        if (typeof first !== "string") {
          return {
            jsonrpc: "2.0",
            id: body.id,
            error: { code: -32602, message: "Expected base64 transaction." },
          };
        }
        const tx = getTransactionDecoder().decode(fromBase64(first));
        const sig = getSignatureFromTransaction(tx);
        if (meta.txs[sig]) {
          return { jsonrpc: "2.0", id: body.id, result: sig };
        }
        const execution = svm.sendTransaction(tx);
        meta.slot += 1;
        meta.blockHeight += 1;
        const blockTime = Math.floor(Date.now() / 1000);
        if (execution instanceof FailedTransactionMetadata) {
          const logs = execution.meta().logs();
          console.error(`[local-chain] tx ${sig} failed:\n${logs.join("\n")}`);
          meta.txs[sig] = {
            wire: first,
            err: { InstructionError: String(execution.err()) },
            slot: meta.slot,
            blockTime,
          };
        } else {
          console.log(`[local-chain] tx ${sig} settled (slot ${meta.slot})`);
          meta.txs[sig] = {
            wire: first,
            err: null,
            slot: meta.slot,
            blockTime,
          };
        }
        persist();
        return { jsonrpc: "2.0", id: body.id, result: sig };
      }

      case "getSignatureStatuses": {
        const sigs = Array.isArray(first) ? first : [];
        return {
          jsonrpc: "2.0",
          id: body.id,
          result: {
            context,
            value: sigs.map((sig) => {
              const found = typeof sig === "string" ? meta.txs[sig] : undefined;
              return found
                ? {
                    slot: found.slot,
                    confirmations: null,
                    err: found.err,
                    confirmationStatus: "finalized",
                  }
                : null;
            }),
          },
        };
      }

      case "getTransaction": {
        const found = typeof first === "string" ? meta.txs[first] : undefined;
        return {
          jsonrpc: "2.0",
          id: body.id,
          result: found
            ? {
                slot: found.slot,
                blockTime: found.blockTime,
                meta: { err: found.err },
                transaction: [found.wire, "base64"],
                version: "legacy",
              }
            : null,
        };
      }

      default:
        return {
          jsonrpc: "2.0",
          id: body.id,
          error: {
            code: -32601,
            message: `Method not found: ${String(body.method)}`,
          },
        };
    }
  }

  const server = Bun.serve({
    port,
    hostname: "127.0.0.1",
    async fetch(request) {
      const url = new URL(request.url);
      if (request.method === "GET" && url.pathname === "/health") {
        return Response.json({
          ok: true,
          rpc: "litesvm",
          genesisHash: meta.genesisHash,
          programId: meta.programId,
          usdcMint: meta.usdcMint,
          treasuryWallet: meta.treasuryWallet,
          sponsorAddress: meta.sponsorAddress,
          collection: meta.collection,
          slot: meta.slot,
        });
      }

      if (request.method === "POST" && url.pathname === "/faucet/usdc") {
        let payload: unknown;
        try {
          payload = await request.json();
        } catch {
          return Response.json(
            { error: "Expected JSON body { wallet, amountUsdcMinor? }." },
            { status: 400 },
          );
        }
        const record =
          payload && typeof payload === "object"
            ? (payload as Record<string, unknown>)
            : {};
        const wallet = String(record.wallet ?? "").trim();
        if (!isAddress(wallet)) {
          return Response.json(
            { error: "Provide a valid Solana wallet address." },
            { status: 400 },
          );
        }
        const rawAmount = String(record.amountUsdcMinor ?? "25000000").trim();
        if (!/^[1-9][0-9]{0,15}$/.test(rawAmount)) {
          return Response.json(
            { error: "Provide a positive integer amountUsdcMinor." },
            { status: 400 },
          );
        }
        const credited = await creditUsdc(wallet, BigInt(rawAmount));
        console.log(
          `[local-chain] faucet credited ${credited.addedUsdcMinor} USDC minor to ${wallet} (balance: ${credited.balanceUsdcMinor})`,
        );
        return Response.json({ ok: true, ...credited });
      }

      if (request.method === "POST" && url.pathname === "/") {
        let payload: unknown;
        try {
          payload = await request.json();
        } catch {
          return Response.json(
            {
              jsonrpc: "2.0",
              id: null,
              error: { code: -32700, message: "Parse error" },
            },
            { status: 400 },
          );
        }
        if (Array.isArray(payload)) {
          return Response.json(
            payload.map((entry) =>
              handleRpcCall(
                entry as { id?: unknown; method?: string; params?: unknown[] },
              ),
            ),
          );
        }
        return Response.json(
          handleRpcCall(
            payload as { id?: unknown; method?: string; params?: unknown[] },
          ),
        );
      }

      return new Response("Not found", { status: 404 });
    },
  });

  return { server, meta, creditUsdc };
}

if (import.meta.main) {
  const port = Number(process.env.LOCAL_RPC_PORT ?? DEFAULT_LOCAL_RPC_PORT);
  const reset = process.argv.includes("--reset");
  const { server, meta } = await startLocalChain({ port, reset });
  console.log(`[local-chain] LiteSVM RPC listening at ${server.url.href}`);
  console.log(`[local-chain] program:  ${meta.programId}`);
  console.log(`[local-chain] usdcMint: ${meta.usdcMint}`);
  console.log(`[local-chain] treasury: ${meta.treasuryWallet}`);
  console.log(`[local-chain] sponsor:  ${meta.sponsorAddress}`);
}
