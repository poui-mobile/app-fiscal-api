import { promises as fs } from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import {
  loadNfseEnvironment,
  NFSE_ENVIRONMENTS,
  type NfseEnvironment,
  type NfseEnvironmentName,
} from "../nfse/environments.js";
import { findMunicipio } from "../nfse/municipios.js";

const CONFIG_KEY = "ambiente_nfse";
const MUNICIPIO_KEY = "municipio_padrao";
export const DEFAULT_MUNICIPALITY_CODE = "3547809";
const DATA_FILE = process.env.VERCEL
  ? path.join("/tmp", "gestao-fiscal-data", "ambiente.json")
  : path.join(process.cwd(), "data", "ambiente.json");
const MUNICIPIO_FILE = process.env.VERCEL
  ? path.join("/tmp", "gestao-fiscal-data", "municipio.json")
  : path.join(process.cwd(), "data", "municipio.json");

type StoredAmbiente = {
  ambiente: NfseEnvironmentName;
  atualizadoEm: string;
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

async function readLocal(): Promise<StoredAmbiente | null> {
  try {
    const raw = await fs.readFile(DATA_FILE, "utf8");
    return JSON.parse(raw) as StoredAmbiente;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export async function getActiveEnvironment(): Promise<NfseEnvironment> {
  const supabase = getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase
      .from("configuracoes")
      .select("valor")
      .eq("chave", CONFIG_KEY)
      .maybeSingle();

    if (!error && data?.valor) {
      const val = data.valor as Partial<StoredAmbiente>;
      if (val.ambiente && val.ambiente in NFSE_ENVIRONMENTS) {
        return NFSE_ENVIRONMENTS[val.ambiente];
      }
    }
  } else {
    const local = await readLocal();
    if (local?.ambiente && local.ambiente in NFSE_ENVIRONMENTS) {
      return NFSE_ENVIRONMENTS[local.ambiente];
    }
  }

  return loadNfseEnvironment();
}

export async function saveActiveEnvironment(
  env: NfseEnvironment,
): Promise<NfseEnvironment> {
  const now = new Date().toISOString();
  const payload: StoredAmbiente = {
    ambiente: env.name,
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

  return env;
}

export async function getDefaultMunicipalityCode(): Promise<string> {
  const supabase = getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase
      .from("configuracoes")
      .select("valor")
      .eq("chave", MUNICIPIO_KEY)
      .maybeSingle();

    if (!error && data?.valor) {
      const code = (data.valor as { codigoMunicipio?: string }).codigoMunicipio;
      if (code && /^\d{7}$/.test(code)) return code;
    }
  } else {
    try {
      const raw = await fs.readFile(MUNICIPIO_FILE, "utf8");
      const parsed = JSON.parse(raw) as { codigoMunicipio?: string };
      if (parsed.codigoMunicipio && /^\d{7}$/.test(parsed.codigoMunicipio)) {
        return parsed.codigoMunicipio;
      }
    } catch {
      // fall back to default
    }
  }

  return DEFAULT_MUNICIPALITY_CODE;
}

export async function saveDefaultMunicipalityCode(
  codigoMunicipio: string,
): Promise<string> {
  const clean = codigoMunicipio.replace(/\D/g, "").slice(0, 7);
  if (!findMunicipio(clean)) {
    throw new Error("Selecione um município válido da tabela IBGE.");
  }

  const now = new Date().toISOString();
  const payload = { codigoMunicipio: clean, atualizadoEm: now };

  const supabase = getSupabaseClient();
  if (supabase) {
    const { error } = await supabase
      .from("configuracoes")
      .upsert(
        { chave: MUNICIPIO_KEY, valor: payload, updated_at: now },
        { onConflict: "chave" },
      );
    if (error) throw new Error(`Erro Supabase: ${error.message}`);
  } else {
    await fs.mkdir(path.dirname(MUNICIPIO_FILE), { recursive: true });
    await fs.writeFile(MUNICIPIO_FILE, JSON.stringify(payload, null, 2), "utf8");
  }

  return clean;
}
