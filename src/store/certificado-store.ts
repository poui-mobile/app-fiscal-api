import { promises as fs } from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { NFSE_ENV_VARS } from "../nfse/environments.js";

const CONFIG_KEY = "certificado_digital";
const DATA_FILE = process.env.VERCEL
  ? path.join("/tmp", "gestao-fiscal-data", "certificado.json")
  : path.join(process.cwd(), "data", "certificado.json");

export type StoredCertificado = {
  pfxBase64: string;
  senha: string;
  nomeArquivo: string | null;
  atualizadoEm: string;
};

export type CertificadoStatus = {
  configurado: boolean;
  origem: "env" | "banco" | "nenhum";
  nomeArquivo: string | null;
  atualizadoEm: string | null;
};

function getSupabaseClient(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL?.trim();
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.SUPABASE_ANON_KEY?.trim();

  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function readLocal(): Promise<StoredCertificado | null> {
  try {
    const raw = await fs.readFile(DATA_FILE, "utf8");
    return JSON.parse(raw) as StoredCertificado;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export async function getStoredCertificado(): Promise<StoredCertificado | null> {
  const supabase = getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase
      .from("configuracoes")
      .select("valor, updated_at")
      .eq("chave", CONFIG_KEY)
      .maybeSingle();
    if (error) {
      return readLocal();
    }
    if (!data?.valor) return null;
    const val = data.valor as Partial<StoredCertificado>;
    if (!val.pfxBase64 || !val.senha) return null;
    return {
      pfxBase64: val.pfxBase64,
      senha: val.senha,
      nomeArquivo: val.nomeArquivo ?? null,
      atualizadoEm: val.atualizadoEm ?? (data.updated_at as string),
    };
  }

  return readLocal();
}

export async function getActiveCertificado(): Promise<{
  pfxBase64: string;
  senha: string;
} | null> {
  const stored = await getStoredCertificado();
  if (stored?.pfxBase64 && stored?.senha) {
    return { pfxBase64: stored.pfxBase64, senha: stored.senha };
  }

  const envPfx = process.env[NFSE_ENV_VARS.certPfxBase64]?.trim();
  const envPass = process.env[NFSE_ENV_VARS.certPassword]?.trim();
  if (envPfx && envPass) {
    return { pfxBase64: envPfx, senha: envPass };
  }

  return null;
}

export async function getCertificadoStatus(): Promise<CertificadoStatus> {
  const stored = await getStoredCertificado();
  if (stored?.pfxBase64 && stored?.senha) {
    return {
      configurado: true,
      origem: "banco",
      nomeArquivo: stored.nomeArquivo,
      atualizadoEm: stored.atualizadoEm,
    };
  }

  const envPfx = process.env[NFSE_ENV_VARS.certPfxBase64]?.trim();
  const envPass = process.env[NFSE_ENV_VARS.certPassword]?.trim();
  if (envPfx && envPass) {
    return {
      configurado: true,
      origem: "env",
      nomeArquivo: "Variável de ambiente (NFSE_CERT_PFX_BASE64)",
      atualizadoEm: null,
    };
  }

  return {
    configurado: false,
    origem: "nenhum",
    nomeArquivo: null,
    atualizadoEm: null,
  };
}

export async function saveCertificado(input: {
  pfxBase64: string;
  senha: string;
  nomeArquivo?: string;
}): Promise<CertificadoStatus> {
  const now = new Date().toISOString();
  const payload: StoredCertificado = {
    pfxBase64: input.pfxBase64.trim(),
    senha: input.senha,
    nomeArquivo: input.nomeArquivo?.trim() || "certificado.pfx",
    atualizadoEm: now,
  };

  const supabase = getSupabaseClient();
  if (supabase) {
    const { error } = await supabase
      .from("configuracoes")
      .upsert(
        { chave: CONFIG_KEY, valor: payload, updated_at: now },
        { onConflict: "chave" },
      );
    if (error) throw new Error(`Erro Supabase: ${error.message}`);
  } else {
    await fs.mkdir(path.dirname(DATA_FILE), { recursive: true });
    await fs.writeFile(DATA_FILE, JSON.stringify(payload, null, 2), "utf8");
  }

  return {
    configurado: true,
    origem: "banco",
    nomeArquivo: payload.nomeArquivo,
    atualizadoEm: now,
  };
}

export async function deleteCertificado(): Promise<void> {
  const supabase = getSupabaseClient();
  if (supabase) {
    const { error } = await supabase
      .from("configuracoes")
      .delete()
      .eq("chave", CONFIG_KEY);
    if (error) throw new Error(`Erro Supabase: ${error.message}`);
    return;
  }

  await fs.rm(DATA_FILE, { force: true });
}
