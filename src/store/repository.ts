import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { NfseEnvironmentName } from "../nfse/environments.js";
import { findClienteByCnpj, upsertCliente } from "./clientes-repository.js";
import {
  calculateTotals,
  toCents,
  type DocumentInput,
  type DocumentStatus,
  type FiscalDocument,
} from "../types.js";

const DATA_FILE = process.env.VERCEL
  ? path.join("/tmp", "gestao-fiscal-data", "documents.json")
  : path.join(process.cwd(), "data", "documents.json");

type SupabaseRow = {
  id: string;
  numero: number;
  serie?: string | null;
  ambiente: NfseEnvironmentName;
  cliente_nome: string;
  cliente_documento: string;
  cliente_cnpj: string | null;
  codigo_municipio: string;
  codigo_servico: string;
  descricao_servico?: string | null;
  tomador_cep?: string | null;
  tomador_logradouro?: string | null;
  tomador_numero?: string | null;
  tomador_bairro?: string | null;
  tomador_municipio?: string | null;
  data_emissao: string;
  itens: FiscalDocument["items"];
  aliquota_percent: number;
  subtotal_cents: number;
  imposto_cents: number;
  total_cents: number;
  status: DocumentStatus;
  chave_acesso: string | null;
  protocolo: string | null;
  modo_simulado: boolean;
  motivo_cancelamento: string | null;
  xml_transmissao: string | null;
  xml_retorno?: string | null;
  erro_transmissao?: string | null;
  created_at: string;
  updated_at: string;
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

export function getStorageMode(): "supabase" | "local" {
  return getSupabaseClient() ? "supabase" : "local";
}

function rowToDoc(row: SupabaseRow): FiscalDocument {
  return {
    id: row.id,
    number: row.numero,
    serie: row.serie ?? "1",
    environment: row.ambiente,
    customerName: row.cliente_nome,
    customerTaxId: row.cliente_documento,
    clienteCnpj: row.cliente_cnpj ?? null,
    municipalityCode: row.codigo_municipio,
    serviceCode: row.codigo_servico,
    serviceDescription: row.descricao_servico ?? null,
    customerPostalCode: row.tomador_cep ?? null,
    customerStreet: row.tomador_logradouro ?? null,
    customerNumber: row.tomador_numero ?? null,
    customerDistrict: row.tomador_bairro ?? null,
    customerMunicipalityCode: row.tomador_municipio ?? null,
    issueDate: row.data_emissao,
    items: row.itens ?? [],
    taxRatePercent: Number(row.aliquota_percent),
    subtotalCents: row.subtotal_cents,
    taxCents: row.imposto_cents,
    totalCents: row.total_cents,
    status: row.status,
    chaveAcesso: row.chave_acesso,
    protocolo: row.protocolo,
    modoSimulado: row.modo_simulado,
    motivoCancelamento: row.motivo_cancelamento,
    xmlTransmissao: row.xml_transmissao ?? null,
    xmlRetorno: row.xml_retorno ?? null,
    erroTransmissao: row.erro_transmissao ?? null,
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

async function readLocalAll(): Promise<FiscalDocument[]> {
  try {
    const raw = await fs.readFile(DATA_FILE, "utf8");
    return JSON.parse(raw) as FiscalDocument[];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

async function writeLocalAll(documents: FiscalDocument[]) {
  await fs.mkdir(path.dirname(DATA_FILE), { recursive: true });
  const tmpFile = `${DATA_FILE}.${randomUUID()}.tmp`;
  await fs.writeFile(tmpFile, JSON.stringify(documents, null, 2));
  await fs.rename(tmpFile, DATA_FILE);
}

export type OrdenacaoNotas = "emissao_numero" | "numero";

function numeroNota(value: number | string): number {
  const digits = String(value ?? "").replace(/\D/g, "");
  const parsed = Number(digits);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function ordenarNotas<T extends { issueDate?: string; dataEmissao?: string; number?: number; numero?: string | number }>(
  items: T[],
  ordenacao: OrdenacaoNotas,
): T[] {
  return [...items].sort((a, b) => {
    const numeroA = numeroNota(a.number ?? a.numero ?? 0);
    const numeroB = numeroNota(b.number ?? b.numero ?? 0);
    if (ordenacao === "emissao_numero") {
      const dataA = a.issueDate ?? a.dataEmissao ?? "";
      const dataB = b.issueDate ?? b.dataEmissao ?? "";
      if (dataA !== dataB) return dataB.localeCompare(dataA);
    }
    return numeroB - numeroA;
  });
}

export async function listDocuments(filters?: {
  status?: string;
  search?: string;
  dataInicial?: string;
  dataFinal?: string;
  ordenacao?: OrdenacaoNotas;
  environment?: string;
}): Promise<FiscalDocument[]> {
  const supabase = getSupabaseClient();
  let docs: FiscalDocument[];

  if (supabase) {
    const { data, error } = await supabase
      .from("notas_fiscais")
      .select("*")
      .order("numero", { ascending: false });
    if (error) throw new Error(`Erro Supabase: ${error.message}`);
    docs = (data as SupabaseRow[]).map(rowToDoc);
  } else {
    docs = (await readLocalAll()).sort((a, b) => b.number - a.number);
  }

  if (filters?.environment) {
    docs = docs.filter((d) => d.environment === filters.environment);
  }

  if (filters?.status && filters.status !== "todas") {
    docs = docs.filter((d) => d.status === filters.status);
  }

  if (filters?.search?.trim()) {
    const q = filters.search.trim().toLowerCase();
    docs = docs.filter(
      (d) =>
        d.customerName.toLowerCase().includes(q) ||
        d.customerTaxId.includes(q.replace(/\D/g, "")) ||
        String(d.number).includes(q) ||
        (d.chaveAcesso ?? "").includes(q),
    );
  }

  if (filters?.dataInicial) {
    docs = docs.filter((d) => d.issueDate >= filters.dataInicial!);
  }
  if (filters?.dataFinal) {
    docs = docs.filter((d) => d.issueDate <= filters.dataFinal!);
  }

  return ordenarNotas(docs, filters?.ordenacao ?? "numero");
}

export async function findDocumentById(id: string): Promise<FiscalDocument | null> {
  const supabase = getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase
      .from("notas_fiscais")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error) throw new Error(`Erro Supabase: ${error.message}`);
    return data ? rowToDoc(data as SupabaseRow) : null;
  }

  const docs = await readLocalAll();
  return docs.find((d) => d.id === id) ?? null;
}

export async function createDocument(
  input: DocumentInput,
  environment: NfseEnvironmentName,
): Promise<FiscalDocument> {
  const items = input.items.map((item) => ({
    description: item.description.trim(),
    quantity: item.quantity,
    unitPriceCents: toCents(item.unitPrice),
  }));
  const totals = calculateTotals(items, input.taxRatePercent);
  const now = new Date().toISOString();
  const cleanTaxId = input.customerTaxId.replace(/\D/g, "");
  const clienteCnpj =
    cleanTaxId.length === 11 || cleanTaxId.length === 14 ? cleanTaxId : null;

  if (clienteCnpj) {
    await upsertCliente({
      cnpj: clienteCnpj,
      nome: input.customerName.trim(),
      cep: input.customerPostalCode,
      logradouro: input.customerStreet,
      numero: input.customerNumber,
      bairro: input.customerDistrict,
      municipio: input.customerMunicipalityCode,
    });
  }

  const supabase = getSupabaseClient();
  if (supabase) {
    const { data: latest } = await supabase
      .from("notas_fiscais")
      .select("numero")
      .order("numero", { ascending: false })
      .limit(1)
      .maybeSingle();
    const autoNumber = ((latest as { numero?: number } | null)?.numero ?? 0) + 1;
    const nextNumber =
      typeof input.number === "number" && Number.isInteger(input.number) && input.number > 0
        ? input.number
        : autoNumber;
    const serie = (input.serie ?? "1").replace(/\D/g, "").slice(0, 5) || "1";

    const { data, error } = await supabase
      .from("notas_fiscais")
      .insert({
        numero: nextNumber,
        serie,
        ambiente: environment,
        cliente_nome: input.customerName.trim(),
        cliente_documento: cleanTaxId,
        cliente_cnpj: clienteCnpj,
        codigo_municipio: (input.municipalityCode ?? "3547809").replace(/\D/g, ""),
        codigo_servico: (input.serviceCode ?? "").replace(/\D/g, "").padStart(6, "0"),
        descricao_servico: input.serviceDescription?.trim() || null,
        tomador_cep: (input.customerPostalCode ?? "").replace(/\D/g, "") || null,
        tomador_logradouro: input.customerStreet?.trim() || null,
        tomador_numero: input.customerNumber?.trim() || null,
        tomador_bairro: input.customerDistrict?.trim() || null,
        tomador_municipio: (input.customerMunicipalityCode ?? "").replace(/\D/g, "") || null,
        data_emissao: input.issueDate,
        itens: items,
        aliquota_percent: input.taxRatePercent,
        subtotal_cents: totals.subtotalCents,
        imposto_cents: totals.taxCents,
        total_cents: totals.totalCents,
        status: "rascunho",
        modo_simulado: false,
        created_at: now,
        updated_at: now,
      })
      .select("*")
      .single();

    if (error) throw new Error(`Erro Supabase: ${error.message}`);
    return rowToDoc(data as SupabaseRow);
  }

  return withWriteLock(async () => {
    const docs = await readLocalAll();
    const autoNumber = docs.reduce((max, d) => Math.max(max, d.number), 0) + 1;
    const nextNumber =
      typeof input.number === "number" && Number.isInteger(input.number) && input.number > 0
        ? input.number
        : autoNumber;
    const serie = (input.serie ?? "1").replace(/\D/g, "").slice(0, 5) || "1";
    const doc: FiscalDocument = {
      id: randomUUID(),
      number: nextNumber,
      serie,
      environment,
      customerName: input.customerName.trim(),
      customerTaxId: cleanTaxId,
      clienteCnpj,
      municipalityCode: (input.municipalityCode ?? "3547809").replace(/\D/g, ""),
      serviceCode: (input.serviceCode ?? "").replace(/\D/g, "").padStart(6, "0"),
      serviceDescription: input.serviceDescription?.trim() || null,
      customerPostalCode: (input.customerPostalCode ?? "").replace(/\D/g, "") || null,
      customerStreet: input.customerStreet?.trim() || null,
      customerNumber: input.customerNumber?.trim() || null,
      customerDistrict: input.customerDistrict?.trim() || null,
      customerMunicipalityCode: (input.customerMunicipalityCode ?? "").replace(/\D/g, "") || null,
      issueDate: input.issueDate,
      items,
      taxRatePercent: input.taxRatePercent,
      ...totals,
      status: "rascunho",
      chaveAcesso: null,
      protocolo: null,
      modoSimulado: false,
      motivoCancelamento: null,
      xmlTransmissao: null,
      xmlRetorno: null,
      erroTransmissao: null,
      createdAt: now,
      updatedAt: now,
    };
    await writeLocalAll([...docs, doc]);
    return doc;
  });
}

export async function updateDocument(
  id: string,
  patch: Partial<
    Pick<
      FiscalDocument,
      | "status"
      | "environment"
      | "chaveAcesso"
      | "protocolo"
      | "modoSimulado"
      | "motivoCancelamento"
      | "xmlTransmissao"
      | "xmlRetorno"
      | "erroTransmissao"
    >
  >,
): Promise<FiscalDocument | null> {
  const now = new Date().toISOString();
  const supabase = getSupabaseClient();

  if (supabase) {
    const dbPatch: Record<string, unknown> = { updated_at: now };
    if (patch.status !== undefined) dbPatch.status = patch.status;
    if (patch.environment !== undefined) dbPatch.ambiente = patch.environment;
    if (patch.chaveAcesso !== undefined) dbPatch.chave_acesso = patch.chaveAcesso;
    if (patch.protocolo !== undefined) dbPatch.protocolo = patch.protocolo;
    if (patch.modoSimulado !== undefined) dbPatch.modo_simulado = patch.modoSimulado;
    if (patch.motivoCancelamento !== undefined) {
      dbPatch.motivo_cancelamento = patch.motivoCancelamento;
    }
    if (patch.xmlTransmissao !== undefined) {
      dbPatch.xml_transmissao = patch.xmlTransmissao;
    }
    if (patch.xmlRetorno !== undefined) {
      dbPatch.xml_retorno = patch.xmlRetorno;
    }
    if (patch.erroTransmissao !== undefined) {
      dbPatch.erro_transmissao = patch.erroTransmissao;
    }

    const { data, error } = await supabase
      .from("notas_fiscais")
      .update(dbPatch)
      .eq("id", id)
      .select("*")
      .maybeSingle();

    if (error) throw new Error(`Erro Supabase: ${error.message}`);
    return data ? rowToDoc(data as SupabaseRow) : null;
  }

  return withWriteLock(async () => {
    const docs = await readLocalAll();
    const index = docs.findIndex((d) => d.id === id);
    if (index === -1) return null;
    docs[index] = { ...docs[index], ...patch, updatedAt: now };
    await writeLocalAll(docs);
    return docs[index];
  });
}

export async function insertImportedDocuments(
  notes: Array<Omit<FiscalDocument, "id" | "createdAt" | "updatedAt">>,
): Promise<{ inseridas: number; ignoradas: number }> {
  const existentes = new Set(
    (await listDocuments())
      .map((doc) => doc.chaveAcesso)
      .filter((chave): chave is string => Boolean(chave)),
  );
  const novas = notes.filter((note) => note.chaveAcesso && !existentes.has(note.chaveAcesso));
  const ignoradas = notes.length - novas.length;
  if (novas.length === 0) return { inseridas: 0, ignoradas };

  const now = new Date().toISOString();
  for (const note of novas) {
    if (!note.clienteCnpj) continue;
    const existente = await findClienteByCnpj(note.clienteCnpj);
    if (existente) continue;
    await upsertCliente({
      cnpj: note.clienteCnpj,
      nome: note.customerName,
      cep: note.customerPostalCode ?? undefined,
      logradouro: note.customerStreet ?? undefined,
      numero: note.customerNumber ?? undefined,
      bairro: note.customerDistrict ?? undefined,
      municipio: note.customerMunicipalityCode ?? undefined,
    });
  }

  const supabase = getSupabaseClient();
  if (supabase) {
    const rows = novas.map((note) => ({
      numero: note.number,
      serie: note.serie,
      ambiente: note.environment,
      cliente_nome: note.customerName,
      cliente_documento: note.customerTaxId,
      cliente_cnpj: note.clienteCnpj,
      codigo_municipio: note.municipalityCode,
      codigo_servico: note.serviceCode,
      descricao_servico: note.serviceDescription,
      tomador_cep: note.customerPostalCode,
      tomador_logradouro: note.customerStreet,
      tomador_numero: note.customerNumber,
      tomador_bairro: note.customerDistrict,
      tomador_municipio: note.customerMunicipalityCode,
      data_emissao: note.issueDate,
      itens: note.items,
      aliquota_percent: note.taxRatePercent,
      subtotal_cents: note.subtotalCents,
      imposto_cents: note.taxCents,
      total_cents: note.totalCents,
      status: note.status,
      chave_acesso: note.chaveAcesso,
      protocolo: note.protocolo,
      modo_simulado: false,
      motivo_cancelamento: note.motivoCancelamento,
      xml_transmissao: note.xmlTransmissao,
      xml_retorno: note.xmlRetorno,
      erro_transmissao: null,
      created_at: now,
      updated_at: now,
    }));
    const { error } = await supabase.from("notas_fiscais").insert(rows);
    if (error) throw new Error(`Erro Supabase: ${error.message}`);
    return { inseridas: novas.length, ignoradas };
  }

  return withWriteLock(async () => {
    const docs = await readLocalAll();
    const atuais = new Set(docs.map((doc) => doc.chaveAcesso).filter(Boolean));
    const inserir = novas.filter((note) => note.chaveAcesso && !atuais.has(note.chaveAcesso));
    const gravadas: FiscalDocument[] = inserir.map((note) => ({
      ...note,
      id: randomUUID(),
      createdAt: now,
      updatedAt: now,
    }));
    await writeLocalAll([...docs, ...gravadas]);
    return { inseridas: gravadas.length, ignoradas: notes.length - gravadas.length };
  });
}

export async function deleteDocument(id: string): Promise<boolean> {
  const supabase = getSupabaseClient();
  if (supabase) {
    const { error } = await supabase.from("notas_fiscais").delete().eq("id", id);
    if (error) throw new Error(`Erro Supabase: ${error.message}`);
    return true;
  }

  return withWriteLock(async () => {
    const docs = await readLocalAll();
    const next = docs.filter((d) => d.id !== id);
    if (next.length === docs.length) return false;
    await writeLocalAll(next);
    return true;
  });
}
