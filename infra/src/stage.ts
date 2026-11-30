import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";

export interface ProdStageConfig {
  readonly kind: "prod";
  readonly rawStage: string;
  readonly sanitizedStage: "prod";
  readonly workerName: "wikigems";
  readonly avatarsBucketName: "wikigems-avatars";
  readonly databaseName: "wikigems";
  readonly deleteProtection: true;
  readonly forceDestroyBucket: false;
  readonly tursoTokenExpiration: "30d";
  readonly crons: readonly ["*/15 * * * *"];
  readonly workersDev: {
    readonly enabled: true;
    readonly previewsEnabled: false;
  };
}

export interface EphemeralStageConfig {
  readonly kind: "preview" | "dev";
  readonly rawStage: string;
  readonly sanitizedStage: string;
  readonly workerName: string;
  readonly avatarsBucketName: string;
  readonly databaseName: string;
  readonly deleteProtection: false;
  readonly forceDestroyBucket: true;
  readonly tursoTokenExpiration: "7d";
  readonly crons: readonly [];
  readonly workersDev: {
    readonly enabled: true;
    readonly previewsEnabled: true;
  };
}

export type StageConfig = ProdStageConfig | EphemeralStageConfig;

interface BaseRuntimeConfig {
  readonly tursoGroup: string;
  readonly tursoLocation: string;
  readonly tursoManageGroup: boolean;
  readonly betterAuthSecret: Redacted.Redacted<string>;
  readonly resendApiKey: Option.Option<Redacted.Redacted<string>>;
  readonly sponsorSecretKey: Option.Option<Redacted.Redacted<string>>;
  readonly mintAuthoritySecretKey: Option.Option<Redacted.Redacted<string>>;
  readonly betterAuthUrl: string;
  readonly passkeyRpId: string;
  readonly passkeyOrigin: string;
  readonly trustedOrigins: string;
  readonly solanaRpcUrl: string;
  readonly solanaCluster: string;
  readonly wikigemsProgramId: string;
  readonly usdcMint: string;
  readonly treasuryWallet: string;
  readonly marketFeeBps: string;
  readonly claimPriceUsdcMinor: string;
  readonly freeClaimsPerUser: string;
  readonly publicOrigin: string;
  readonly emailFrom: string;
  readonly releaseTag: Option.Option<string>;
  readonly releaseMessage: Option.Option<string>;
}

export type ProdRuntimeConfig = BaseRuntimeConfig & {
  readonly kind: "prod";
  readonly customDomain: Option.Option<string>;
};

export type EphemeralRuntimeConfig = BaseRuntimeConfig & {
  readonly kind: "preview" | "dev";
};

export type RuntimeConfig = ProdRuntimeConfig | EphemeralRuntimeConfig;

const MAX_CLOUD_NAME_LENGTH = 63;

export const sanitizeStageName = (raw: string): string => {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned.length > 0 ? cleaned : "dev";
};

const boundedName = (prefix: string, suffix: string): string => {
  const full = `${prefix}-${suffix}`;
  return full.length <= MAX_CLOUD_NAME_LENGTH
    ? full
    : full.slice(0, MAX_CLOUD_NAME_LENGTH).replace(/-+$/g, "");
};

export const resolveStageConfig = (rawStage: string): StageConfig => {
  const sanitizedStage = sanitizeStageName(rawStage);

  if (sanitizedStage === "prod" || sanitizedStage === "production") {
    return {
      kind: "prod",
      rawStage,
      sanitizedStage: "prod",
      workerName: "wikigems",
      avatarsBucketName: "wikigems-avatars",
      databaseName: "wikigems",
      deleteProtection: true,
      forceDestroyBucket: false,
      tursoTokenExpiration: "30d",
      crons: ["*/15 * * * *"],
      workersDev: { enabled: true, previewsEnabled: false },
    };
  }

  const kind =
    sanitizedStage.startsWith("pr-") || sanitizedStage.startsWith("preview")
      ? "preview"
      : "dev";

  return {
    kind,
    rawStage,
    sanitizedStage,
    workerName: boundedName("wikigems", sanitizedStage),
    avatarsBucketName: boundedName("wikigems-avatars", sanitizedStage),
    databaseName: boundedName("wikigems", sanitizedStage),
    deleteProtection: false,
    forceDestroyBucket: true,
    tursoTokenExpiration: "7d",
    crons: [],
    workersDev: { enabled: true, previewsEnabled: true },
  };
};

const optionalString = (name: string) =>
  Config.option(Config.String(name)).pipe(
    Config.map((opt) => Option.filter(opt, (value) => value.trim().length > 0)),
  );

const optionalRedacted = (name: string) =>
  Config.option(Config.Redacted(name)).pipe(
    Config.map((opt) =>
      Option.filter(opt, (value) => Redacted.value(value).trim().length > 0),
    ),
  );

const stringWithDefault = (name: string, fallback: string) =>
  Config.String(name).pipe(Config.withDefault(fallback));

export const readRuntimeConfig = (
  stage: StageConfig,
): Effect.Effect<RuntimeConfig, Config.ConfigError> =>
  Effect.gen(function* () {
    const base: BaseRuntimeConfig = {
      tursoGroup: yield* stringWithDefault("TURSO_GROUP", "default"),
      tursoLocation: yield* stringWithDefault(
        "TURSO_LOCATION",
        "aws-eu-west-1",
      ),
      tursoManageGroup: yield* Config.Boolean("TURSO_MANAGE_GROUP").pipe(
        Config.withDefault(false),
      ),
      betterAuthSecret: yield* Config.Redacted("BETTER_AUTH_SECRET"),
      resendApiKey: yield* optionalRedacted("RESEND_API_KEY"),
      sponsorSecretKey: yield* optionalRedacted("SPONSOR_SECRET_KEY"),
      mintAuthoritySecretKey: yield* optionalRedacted(
        "MINT_AUTHORITY_SECRET_KEY",
      ),
      betterAuthUrl: yield* stringWithDefault("BETTER_AUTH_URL", ""),
      passkeyRpId: yield* stringWithDefault("PASSKEY_RP_ID", ""),
      passkeyOrigin: yield* stringWithDefault("PASSKEY_ORIGIN", ""),
      trustedOrigins: yield* stringWithDefault("TRUSTED_ORIGINS", ""),
      solanaRpcUrl: yield* stringWithDefault(
        "SOLANA_RPC_URL",
        "https://api.devnet.solana.com",
      ),
      solanaCluster: yield* stringWithDefault("SOLANA_CLUSTER", "devnet"),
      wikigemsProgramId: yield* stringWithDefault(
        "WIKIGEMS_PROGRAM_ID",
        "3KBQ1Y9YZbKmYKhnXM1u8fcEBHEtizgW3hcBZSYnuUjL",
      ),
      usdcMint: yield* stringWithDefault(
        "USDC_MINT",
        "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
      ),
      treasuryWallet: yield* stringWithDefault("TREASURY_WALLET", ""),
      marketFeeBps: yield* stringWithDefault("MARKET_FEE_BPS", "250"),
      claimPriceUsdcMinor: yield* stringWithDefault(
        "CLAIM_PRICE_USDC_MINOR",
        "250000",
      ),
      freeClaimsPerUser: yield* stringWithDefault("FREE_CLAIMS_PER_USER", "1"),
      publicOrigin: yield* stringWithDefault("PUBLIC_ORIGIN", ""),
      emailFrom: yield* stringWithDefault("EMAIL_FROM", ""),
      releaseTag: yield* optionalString("WIKIGEMS_RELEASE_TAG"),
      releaseMessage: yield* optionalString("WIKIGEMS_RELEASE_MESSAGE"),
    };

    if (stage.kind === "prod") {
      const customDomain = yield* optionalString("WIKIGEMS_CUSTOM_DOMAIN");
      return { ...base, kind: "prod", customDomain };
    }
    return { ...base, kind: stage.kind };
  });
