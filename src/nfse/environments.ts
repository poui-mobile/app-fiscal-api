export const NFSE_ENVIRONMENT_NAMES = ["homologacao", "producao"] as const;

export type NfseEnvironmentName = (typeof NFSE_ENVIRONMENT_NAMES)[number];

export type NfseEnvironment = {
  name: NfseEnvironmentName;
  label: string;
  isProduction: boolean;
  sefinBaseUrl: string;
  adnBaseUrl: string;
};

export const NFSE_ENVIRONMENTS: Record<NfseEnvironmentName, NfseEnvironment> = {
  homologacao: {
    name: "homologacao",
    label: "Homologação (Produção Restrita)",
    isProduction: false,
    sefinBaseUrl: "https://sefin.producaorestrita.nfse.gov.br/SefinNacional",
    adnBaseUrl: "https://adn.producaorestrita.nfse.gov.br/contribuintes",
  },
  producao: {
    name: "producao",
    label: "Produção",
    isProduction: true,
    sefinBaseUrl: "https://sefin.nfse.gov.br/SefinNacional",
    adnBaseUrl: "https://adn.nfse.gov.br/contribuintes",
  },
};

export const NFSE_ENV_VARS = {
  environment: "NFSE_AMBIENTE",
  productionConfirmation: "NFSE_CONFIRMAR_PRODUCAO",
  certPfxBase64: "NFSE_CERT_PFX_BASE64",
  certPassword: "NFSE_CERT_PASSWORD",
} as const;

export const DEFAULT_NFSE_ENVIRONMENT: NfseEnvironmentName = "homologacao";

function isProductionConfirmed(env: Record<string, string | undefined>) {
  return (
    env[NFSE_ENV_VARS.productionConfirmation]?.trim().toLowerCase() === "true"
  );
}

export function parseNfseEnvironment(
  value: string | undefined,
  env: Record<string, string | undefined> = process.env,
): NfseEnvironment {
  const normalized = value?.trim().toLowerCase();

  if (!normalized) {
    return NFSE_ENVIRONMENTS[DEFAULT_NFSE_ENVIRONMENT];
  }

  if (!(NFSE_ENVIRONMENT_NAMES as readonly string[]).includes(normalized)) {
    throw new Error(
      `${NFSE_ENV_VARS.environment} inválido: "${value}". Use "homologacao" ou "producao".`,
    );
  }

  const environment = NFSE_ENVIRONMENTS[normalized as NfseEnvironmentName];

  if (environment.isProduction && !isProductionConfirmed(env)) {
    throw new Error(
      `Produção exige ${NFSE_ENV_VARS.productionConfirmation}=true. Sem essa confirmação o sistema permanece em homologação.`,
    );
  }

  return environment;
}

export function loadNfseEnvironment(
  env: Record<string, string | undefined> = process.env,
): NfseEnvironment {
  return parseNfseEnvironment(env[NFSE_ENV_VARS.environment], env);
}

export function buildNfseUrl(
  environment: NfseEnvironment,
  api: "sefin" | "adn",
  path: string,
) {
  const base =
    api === "sefin" ? environment.sefinBaseUrl : environment.adnBaseUrl;
  return `${base}/${path.replace(/^\/+/, "")}`;
}

export function hasCertificateConfigured(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return Boolean(
    env[NFSE_ENV_VARS.certPfxBase64]?.trim() &&
      env[NFSE_ENV_VARS.certPassword]?.trim(),
  );
}
