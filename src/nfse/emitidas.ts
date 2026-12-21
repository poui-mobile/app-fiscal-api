import { gunzipSync } from "node:zlib";
import forge from "node-forge";

import { getActiveCertificado } from "../store/certificado-store.js";
import { extractPfxCredentials } from "./xml-signer.js";
import { buildNfseUrl, type NfseEnvironment } from "./environments.js";
import { requestWithMtls } from "./client.js";
import type { FiscalDocument } from "../types.js";

const MAX_LOTES = 40;

export type NotaEmitidaImportada = Omit<
  FiscalDocument,
  "id" | "createdAt" | "updatedAt"
> & { chaveAcesso: string };

export type ConsultaEmitidas = {
  documentoCertificado: string;
  ambiente: NfseEnvironment["name"];
  ultimoNsu: number;
  truncado: boolean;
  items: NotaEmitidaImportada[];
};

function campo(origem: Record<string, unknown>, ...nomes: string[]): unknown {
  for (const nome of nomes) {
    if (origem[nome] !== undefined && origem[nome] !== null) return origem[nome];
  }
  return undefined;
}

function textoXml(xml: string, tag: string): string {
  const match = xml.match(new RegExp(`<${tag}[^>]*>([^<]*)</${tag}>`, "i"));
  return match?.[1]?.trim() ?? "";
}

function bloco(xml: string, tag: string): string {
  const match = xml.match(new RegExp(`<${tag}[\\s>][\\s\\S]*?</${tag}>`, "i"));
  return match?.[0] ?? "";
}

function documentoNoBloco(xml: string): string {
  return (textoXml(xml, "CNPJ") || textoXml(xml, "CPF")).replace(/\D/g, "");
}

function decodeArquivoXml(value: string): string {
  const raw = Buffer.from(value, "base64");
  try {
    return gunzipSync(raw).toString("utf8");
  } catch {
    const plain = raw.toString("utf8");
    return plain.includes("<") ? plain : value;
  }
}

function documentoDoCertificado(certificatePem: string, fallback: string | null): string | null {
  if (fallback) return fallback;
  const cert = forge.pki.certificateFromPem(certificatePem);
  const cn = cert.subject.getField("CN");
  const cnValue = typeof cn?.value === "string" ? cn.value : "";
  const digits = cnValue.match(/(\d{14}|\d{11})/);
  return digits?.[1] ?? null;
}

function errosDaResposta(data: unknown): string {
  if (!data || typeof data !== "object") return "";
  const origem = data as Record<string, unknown>;
  const erros = campo(origem, "Erros", "erros");
  if (!Array.isArray(erros) || erros.length === 0) return "";
  return erros
    .map((item) => {
      if (!item || typeof item !== "object") return String(item);
      const erro = item as Record<string, unknown>;
      return [campo(erro, "Codigo", "codigo"), campo(erro, "Descricao", "descricao")]
        .filter(Boolean)
        .join(" - ");
    })
    .filter(Boolean)
    .join("; ");
}

function processamentoDe(data: unknown): string {
  if (!data || typeof data !== "object") return "";
  return String(
    campo(data as Record<string, unknown>, "StatusProcessamento", "statusProcessamento") ?? "",
  ).toUpperCase();
}

function semDocumentos(status: number, data: unknown): boolean {
  const processamento = processamentoDe(data);
  if (processamento.includes("NENHUM_DOCUMENTO")) return true;
  if (status !== 404) return false;
  const erros = errosDaResposta(data).toUpperCase();
  return !processamento || erros.includes("E2220") || erros.includes("E2230");
}

function rejeitada(status: number, data: unknown): boolean {
  return status === 400 || processamentoDe(data).includes("REJEICAO");
}

function eventoCancela(xml: string, tipoEvento: string): boolean {
  const tipo = tipoEvento.toUpperCase();
  return (
    tipo.includes("CANCEL") ||
    xml.includes("<e101101") ||
    xml.includes("<e105102") ||
    xml.includes("<e305101")
  );
}

function cents(value: string): number {
  const parsed = Number(value.replace(",", "."));
  return Number.isFinite(parsed) ? Math.round(parsed * 100) : 0;
}

function limitar(value: string, max: number): string {
  return value.trim().slice(0, max);
}

export function parseNotaEmitida(
  xml: string,
  documentoCertificado: string,
  environment: NfseEnvironment["name"],
): NotaEmitidaImportada | null {
  if (!xml.includes("<NFSe") && !xml.includes("<infNFSe")) return null;

  const emit = bloco(xml, "emit");
  const prest = bloco(xml, "prest");
  const prestadorDocumento = documentoNoBloco(emit) || documentoNoBloco(prest);
  if (!prestadorDocumento || prestadorDocumento !== documentoCertificado) return null;

  const toma = bloco(xml, "toma");
  const customerTaxId = documentoNoBloco(toma);
  const customerName = limitar(textoXml(toma, "xNome") || "Tomador não identificado", 300);
  if (!customerTaxId) return null;

  const dps = bloco(xml, "infDPS") || bloco(xml, "DPS");
  const numero = Number(textoXml(xml, "nNFSe") || textoXml(dps, "nDPS"));
  if (!Number.isInteger(numero) || numero <= 0 || numero > 2_147_483_647) return null;

  const chave =
    xml.match(/Id="NFS(\d{50})"/)?.[1] ||
    textoXml(xml, "chNFSe") ||
    "";
  if (!/^\d{50}$/.test(chave)) return null;

  const issueDate = (textoXml(dps, "dhEmi") || textoXml(xml, "dhProc")).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(issueDate)) return null;

  const end = bloco(toma, "end") || toma;
  const vServ = textoXml(bloco(dps, "vServPrest") || dps, "vServ") || textoXml(xml, "vLiq");
  const vLiq = textoXml(xml, "vLiq") || vServ;
  const vIss = textoXml(xml, "vISSQN");
  const aliquota = Number(
    (textoXml(bloco(dps, "tribMun") || dps, "pAliq") || textoXml(xml, "pAliqAplic") || "0").replace(",", "."),
  );
  const subtotalCents = cents(vServ || vLiq);
  const taxCents = vIss ? cents(vIss) : Math.round((subtotalCents * (Number.isFinite(aliquota) ? aliquota : 0)) / 100);
  const totalCents = cents(vLiq || vServ);
  const descricao = limitar(textoXml(dps, "xDescServ") || textoXml(xml, "xTribNac") || "Serviço prestado", 2000);
  const codigoServico = (textoXml(dps, "cTribNac") || "000000").replace(/\D/g, "").padStart(6, "0").slice(0, 6);
  const municipio =
    (textoXml(dps, "cLocPrestacao") || textoXml(dps, "cLocEmi") || textoXml(emit, "cMun")).replace(/\D/g, "") ||
    "3547809";

  return {
    number: numero,
    serie: (textoXml(dps, "serie") || "1").replace(/\D/g, "").slice(0, 5) || "1",
    environment,
    customerName,
    customerTaxId,
    clienteCnpj: customerTaxId.length === 11 || customerTaxId.length === 14 ? customerTaxId : null,
    municipalityCode: municipio.slice(0, 7),
    serviceCode: codigoServico,
    serviceDescription: descricao,
    customerPostalCode: textoXml(end, "CEP").replace(/\D/g, "").slice(0, 8) || null,
    customerStreet: limitar(textoXml(end, "xLgr"), 255) || null,
    customerNumber: limitar(textoXml(end, "nro"), 60) || null,
    customerDistrict: limitar(textoXml(end, "xBairro"), 60) || null,
    customerMunicipalityCode: textoXml(end, "cMun").replace(/\D/g, "").slice(0, 7) || null,
    issueDate,
    items: [
      {
        description: descricao,
        quantity: 1,
        unitPriceCents: subtotalCents,
      },
    ],
    taxRatePercent: Number.isFinite(aliquota) ? aliquota : 0,
    subtotalCents,
    taxCents,
    totalCents,
    status: "emitida",
    chaveAcesso: chave,
    protocolo: textoXml(xml, "nDFSe") || null,
    modoSimulado: false,
    motivoCancelamento: null,
    xmlTransmissao: null,
    xmlRetorno: xml,
    erroTransmissao: null,
  };
}

export async function consultarNotasEmitidas(
  environment: NfseEnvironment,
): Promise<ConsultaEmitidas> {
  const cert = await getActiveCertificado();
  if (!cert) {
    throw new Error("Configure o certificado digital ativo para carregar as notas emitidas.");
  }

  const credentials = extractPfxCredentials(cert.pfxBase64, cert.senha);
  const documentoCertificado = documentoDoCertificado(
    credentials.certificatePem,
    credentials.cnpjFromCert,
  );
  if (!documentoCertificado) {
    throw new Error("Não foi possível identificar o CNPJ ou CPF do certificado ativo.");
  }

  const consultaDocumento =
    documentoCertificado.length === 11
      ? `cpfConsulta=${documentoCertificado}`
      : `cnpjConsulta=${documentoCertificado}`;

  const emitidas = new Map<string, NotaEmitidaImportada>();
  const canceladas = new Set<string>();
  let ultimoNsu = 0;
  let truncado = false;
  let usarDocumentoDoCertificado = true;

  for (let lote = 0; lote < MAX_LOTES; lote += 1) {
    const base = `${buildNfseUrl(environment, "adn", `/DFe/${ultimoNsu}`)}?lote=true`;
    let response = await requestWithMtls(
      usarDocumentoDoCertificado ? `${base}&${consultaDocumento}` : base,
      "GET",
    );

    if (
      usarDocumentoDoCertificado &&
      rejeitada(response.status, response.data) &&
      !semDocumentos(response.status, response.data)
    ) {
      const semParametro = await requestWithMtls(base, "GET");
      if (
        !rejeitada(semParametro.status, semParametro.data) ||
        semDocumentos(semParametro.status, semParametro.data)
      ) {
        response = semParametro;
        usarDocumentoDoCertificado = false;
      }
    }

    if (semDocumentos(response.status, response.data)) break;

    if (!response.data || typeof response.data !== "object") {
      throw new Error(`Consulta de notas emitidas retornou HTTP ${response.status} sem um JSON do ADN.`);
    }

    if (rejeitada(response.status, response.data) || response.status < 200 || response.status >= 300) {
      const detalhe = errosDaResposta(response.data) || JSON.stringify(response.data);
      throw new Error(`Consulta de notas emitidas retornou HTTP ${response.status}: ${detalhe}`);
    }

    const data = response.data as Record<string, unknown>;
    const documentos = campo(data, "LoteDFe", "loteDFe");
    if (!Array.isArray(documentos)) {
      throw new Error(`Resposta do ADN sem lote de documentos (${processamentoDe(data) || "sem status"}).`);
    }
    if (documentos.length === 0) break;

    let maiorNsu = ultimoNsu;
    const ultimoInformado = Number(campo(data, "UltimoNSU", "ultimoNSU", "ultNSU") ?? 0);
    if (Number.isFinite(ultimoInformado) && ultimoInformado > maiorNsu) {
      maiorNsu = ultimoInformado;
    }

    for (const item of documentos) {
      if (!item || typeof item !== "object") continue;
      const registro = item as Record<string, unknown>;
      const nsu = Number(campo(registro, "NSU", "nsu") ?? 0);
      if (Number.isFinite(nsu) && nsu > maiorNsu) maiorNsu = nsu;

      const arquivo = campo(registro, "ArquivoXml", "arquivoXml");
      if (typeof arquivo !== "string" || !arquivo.trim()) continue;
      const xml = decodeArquivoXml(arquivo);
      const tipo = String(campo(registro, "TipoDocumento", "tipoDocumento") ?? "").toUpperCase();
      const chave = String(campo(registro, "ChaveAcesso", "chaveAcesso") ?? "").replace(/\D/g, "");

      if (tipo === "EVENTO" || xml.includes("<evento") || xml.includes("<pedRegEvento")) {
        const tipoEvento = String(campo(registro, "TipoEvento", "tipoEvento") ?? "");
        if (chave && eventoCancela(xml, tipoEvento)) canceladas.add(chave);
        continue;
      }

      const nota = parseNotaEmitida(xml, documentoCertificado, environment.name);
      if (!nota) continue;
      emitidas.set(nota.chaveAcesso || chave, nota);
    }

    if (maiorNsu <= ultimoNsu) break;
    ultimoNsu = maiorNsu;
    if (lote === MAX_LOTES - 1) truncado = true;
  }

  const items = [...emitidas.values()].map((nota) => ({
    ...nota,
    status: canceladas.has(nota.chaveAcesso) ? ("cancelada" as const) : nota.status,
  }));

  return {
    documentoCertificado,
    ambiente: environment.name,
    ultimoNsu,
    truncado,
    items,
  };
}
