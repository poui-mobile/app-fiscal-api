import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Cliente, ClienteInput } from "../types.js";

const DATA_FILE = process.env.VERCEL
  ? path.join("/tmp", "gestao-fiscal-data", "clientes.json")
  : path.join(process.cwd(), "data", "clientes.json");

type ClienteRow = {
  cnpj: string;
  nome: string;
  cep?: string | null;
  logradouro?: string | null;
  numero?: string | null;
  bairro?: string | null;
  municipio?: string | null;
  created_at: string;
  updated_at: string;
};

function addressFromInput(input: ClienteInput) {
  return {
    cep: (input.cep ?? "").replace(/\D/g, "") || null,
    logradouro: input.logradouro?.trim() || null,
    numero: input.numero?.trim() || null,
    bairro: input.bairro?.trim() || null,
    municipio: (input.municipio ?? "").replace(/\D/g, "") || null,
  };
}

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

function rowToCliente(row: ClienteRow): Cliente {
  return {
    cnpj: row.cnpj,
    nome: row.nome,
    cep: row.cep ?? null,
    logradouro: row.logradouro ?? null,
    numero: row.numero ?? null,
    bairro: row.bairro ?? null,
    municipio: row.municipio ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

let pending: Promise<unknown> = Promise.resolve();

function withWriteLock<T>(task: () => Promise<T>): Promise<T> {
  const run = pending.then(task, task);
  pending = run.catch(() => undefined);
  return run;
}

async function readLocalAll(): Promise<Cliente[]> {
  try {
    const raw = await fs.readFile(DATA_FILE, "utf8");
    return JSON.parse(raw) as Cliente[];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

async function writeLocalAll(clientes: Cliente[]) {
  await fs.mkdir(path.dirname(DATA_FILE), { recursive: true });
  const tmpFile = `${DATA_FILE}.${randomUUID()}.tmp`;
  await fs.writeFile(tmpFile, JSON.stringify(clientes, null, 2));
  await fs.rename(tmpFile, DATA_FILE);
}

export async function listClientes(search?: string): Promise<Cliente[]> {
  const supabase = getSupabaseClient();
  let clientes: Cliente[];

  if (supabase) {
    const { data, error } = await supabase
      .from("clientes")
      .select("*")
      .order("nome", { ascending: true });
    if (error) throw new Error(`Erro Supabase: ${error.message}`);
    clientes = (data as ClienteRow[]).map(rowToCliente);
  } else {
    clientes = (await readLocalAll())
      .map((cliente) => ({
        ...cliente,
        cep: cliente.cep ?? null,
        logradouro: cliente.logradouro ?? null,
        numero: cliente.numero ?? null,
        bairro: cliente.bairro ?? null,
        municipio: cliente.municipio ?? null,
      }))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  }

  if (search?.trim()) {
    const q = search.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, "");
    clientes = clientes.filter(
      (c) =>
        c.nome.toLowerCase().includes(q) ||
        (qDigits.length > 0 && c.cnpj.includes(qDigits)),
    );
  }

  return clientes;
}

export async function findClienteByCnpj(cnpj: string): Promise<Cliente | null> {
  const clean = cnpj.replace(/\D/g, "");
  const supabase = getSupabaseClient();

  if (supabase) {
    const { data, error } = await supabase
      .from("clientes")
      .select("*")
      .eq("cnpj", clean)
      .maybeSingle();
    if (error) throw new Error(`Erro Supabase: ${error.message}`);
    return data ? rowToCliente(data as ClienteRow) : null;
  }

  const clientes = await readLocalAll();
  const cliente = clientes.find((c) => c.cnpj === clean);
  if (!cliente) return null;
  return {
    ...cliente,
    cep: cliente.cep ?? null,
    logradouro: cliente.logradouro ?? null,
    numero: cliente.numero ?? null,
    bairro: cliente.bairro ?? null,
    municipio: cliente.municipio ?? null,
  };
}

export async function createCliente(input: ClienteInput): Promise<Cliente> {
  const cnpj = input.cnpj.replace(/\D/g, "");
  const nome = input.nome.trim();
  const address = addressFromInput(input);
  const now = new Date().toISOString();
  const supabase = getSupabaseClient();

  if (supabase) {
    const { data, error } = await supabase
      .from("clientes")
      .insert({ cnpj, nome, ...address, created_at: now, updated_at: now })
      .select("*")
      .single();
    if (error) throw new Error(`Erro Supabase: ${error.message}`);
    return rowToCliente(data as ClienteRow);
  }

  return withWriteLock(async () => {
    const clientes = await readLocalAll();
    if (clientes.some((c) => c.cnpj === cnpj)) {
      throw new Error("Já existe um cliente cadastrado com este CNPJ.");
    }
    const cliente: Cliente = { cnpj, nome, ...address, createdAt: now, updatedAt: now };
    await writeLocalAll([...clientes, cliente]);
    return cliente;
  });
}

export async function upsertCliente(input: ClienteInput): Promise<Cliente> {
  const cnpj = input.cnpj.replace(/\D/g, "");
  const nome = input.nome.trim();
  const address = addressFromInput(input);
  const now = new Date().toISOString();
  const supabase = getSupabaseClient();

  if (supabase) {
    const { data, error } = await supabase
      .from("clientes")
      .upsert(
        { cnpj, nome, ...address, updated_at: now },
        { onConflict: "cnpj", ignoreDuplicates: false },
      )
      .select("*")
      .single();
    if (error) throw new Error(`Erro Supabase: ${error.message}`);
    return rowToCliente(data as ClienteRow);
  }

  return withWriteLock(async () => {
    const clientes = await readLocalAll();
    const idx = clientes.findIndex((c) => c.cnpj === cnpj);
    if (idx >= 0) {
      clientes[idx] = { ...clientes[idx], nome, ...address, updatedAt: now };
      await writeLocalAll(clientes);
      return clientes[idx];
    }
    const cliente: Cliente = { cnpj, nome, ...address, createdAt: now, updatedAt: now };
    await writeLocalAll([...clientes, cliente]);
    return cliente;
  });
}

export async function updateCliente(
  cnpj: string,
  input: Omit<ClienteInput, "cnpj">,
): Promise<Cliente | null> {
  const clean = cnpj.replace(/\D/g, "");
  const trimmedName = input.nome.trim();
  const address = addressFromInput({ ...input, cnpj: clean });
  const now = new Date().toISOString();
  const supabase = getSupabaseClient();

  if (supabase) {
    const { data, error } = await supabase
      .from("clientes")
      .update({ nome: trimmedName, ...address, updated_at: now })
      .eq("cnpj", clean)
      .select("*")
      .maybeSingle();
    if (error) throw new Error(`Erro Supabase: ${error.message}`);
    return data ? rowToCliente(data as ClienteRow) : null;
  }

  return withWriteLock(async () => {
    const clientes = await readLocalAll();
    const idx = clientes.findIndex((c) => c.cnpj === clean);
    if (idx === -1) return null;
    clientes[idx] = { ...clientes[idx], nome: trimmedName, ...address, updatedAt: now };
    await writeLocalAll(clientes);
    return clientes[idx];
  });
}

export async function deleteCliente(cnpj: string): Promise<boolean> {
  const clean = cnpj.replace(/\D/g, "");
  const supabase = getSupabaseClient();

  if (supabase) {
    const { error } = await supabase.from("clientes").delete().eq("cnpj", clean);
    if (error) throw new Error(`Erro Supabase: ${error.message}`);
    return true;
  }

  return withWriteLock(async () => {
    const clientes = await readLocalAll();
    const next = clientes.filter((c) => c.cnpj !== clean);
    if (next.length === clientes.length) return false;
    await writeLocalAll(next);
    return true;
  });
}
