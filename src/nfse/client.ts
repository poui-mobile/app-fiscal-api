import https from "node:https";
import { gunzipSync, gzipSync, inflateSync } from "node:zlib";
import { randomBytes } from "node:crypto";

import type { FiscalDocument } from "../types.js";
import { getActiveCertificado } from "../store/certificado-store.js";
import { extractPfxCredentials, signInfElement } from "./xml-signer.js";
import {
  buildNfseUrl,
  hasCertificateConfigured,
  NFSE_ENV_VARS,
  type NfseEnvironment,
} from "./environments.js";

export type NfseEmissionResponse = {
  chaveAcesso: string;
  protocolo: string;
  modoSimulado: boolean;
  endpointUtilizado: string;
  xmlTransmissao: string;
  xmlRetorno: string | null;
  rawResponse?: unknown;
};

export function decodeNfseXmlGZipB64(value: string): string {
  return gunzipSync(Buffer.from(value, "base64")).toString("utf8");
}

export function extractXmlRetorno(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  const encoded = (data as Record<string, unknown>).nfseXmlGZipB64;
  if (typeof encoded !== "string" || !encoded.trim()) return null;
  try {
    const xml = decodeNfseXmlGZipB64(encoded).trim();
    return xml.includes("<NFSe") ? xml : null;
  } catch {
    return null;
  }
}

export class NfseTransmissionError extends Error {
  readonly xmlTransmissao: string;

  constructor(message: string, xmlTransmissao: string) {
    super(message);
    this.name = "NfseTransmissionError";
    this.xmlTransmissao = xmlTransmissao;
  }
}

export type NfseCancelResponse = {
  protocolo: string;
  modoSimulado: boolean;
  endpointUtilizado: string;
  rawResponse?: unknown;
};

export type MunicipalParamsResponse = {
  codigoMunicipio: string;
  convenioAtivo: boolean;
  ambiente: string;
  modoSimulado: boolean;
  endpointUtilizado: string;
  dados: unknown;
};

function formatDhEmi(now = new Date()): string {
  // Um minuto de margem evita E0008 quando o relógio do servidor está adiantado
  // em relação ao processamento da Sefin Nacional.
  const instant = new Date(now.getTime() - 60_000);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
    timeZoneName: "shortOffset",
  }).formatToParts(instant);
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  const offsetRaw = value("timeZoneName").replace("GMT", "") || "-3";
  const sign = offsetRaw.startsWith("-") ? "-" : "+";
  const [hours, minutes = "0"] = offsetRaw.replace(/^[+-]/, "").split(":");
  const offset = `${sign}${hours.padStart(2, "0")}:${minutes.padStart(2, "0")}`;
  return `${value("year")}-${value("month")}-${value("day")}T${value("hour")}:${value("minute")}:${value("second")}${offset}`;
}

const XML_DECLARATION = `<?xml version="1.0" encoding="UTF-8"?>`;
const EVENTO_CANCELAMENTO = "101101";

function escapeXml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export function withUtf8XmlDeclaration(xml: string): string {
  const withoutBom = xml.replace(/^\uFEFF/, "");
  const withoutDeclaration = withoutBom.replace(/^\s*<\?xml[^?]*\?>\s*/i, "");
  return `${XML_DECLARATION}\n${withoutDeclaration}`;
}

export function encodeXmlUtf8(xml: string): Buffer {
  return Buffer.from(withUtf8XmlDeclaration(xml), "utf8");
}

function resolveAutorEvento(documentoAutor?: string | null): {
  tag: "CNPJAutor" | "CPFAutor";
  value: string;
} {
  const digits = (documentoAutor || process.env.NFSE_PRESTADOR_CNPJ || "").replace(
    /\D/g,
    "",
  );
  if (digits.length === 11) return { tag: "CPFAutor", value: digits };
  if (digits.length === 14) return { tag: "CNPJAutor", value: digits };
  throw new Error(
    "Não foi possível identificar o CNPJ ou CPF do autor do cancelamento.",
  );
}

export function buildPedRegEventoCancelamentoXml(input: {
  chaveAcesso: string;
  justificativa: string;
  environment: NfseEnvironment;
  documentoAutor?: string | null;
  dhEvento?: string;
}): string {
  const chave = input.chaveAcesso.replace(/\D/g, "");
  if (!/^\d{50}$/.test(chave)) {
    throw new Error(
      "A nota não possui chave de acesso de 50 dígitos para cancelamento.",
    );
  }

  const motivo = input.justificativa.trim();
  if (motivo.length < 15 || motivo.length > 255) {
    throw new Error(
      "A justificativa do cancelamento deve ter entre 15 e 255 caracteres.",
    );
  }

  const autor = resolveAutorEvento(input.documentoAutor);
  const tpAmb = input.environment.isProduction ? "1" : "2";
  const idPedReg = `PRE${chave}${EVENTO_CANCELAMENTO}`;
  const dhEvento = input.dhEvento ?? formatDhEmi();

  return withUtf8XmlDeclaration(
    [
      `<pedRegEvento xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.01">`,
      `  <infPedReg Id="${idPedReg}">`,
      `    <tpAmb>${tpAmb}</tpAmb>`,
      `    <verAplic>gestao-fiscal-1.0</verAplic>`,
      `    <dhEvento>${dhEvento}</dhEvento>`,
      `    <${autor.tag}>${autor.value}</${autor.tag}>`,
      `    <chNFSe>${chave}</chNFSe>`,
      `    <e101101>`,
      `      <xDesc>Cancelamento de NFS-e</xDesc>`,
      `      <cMotivo>1</cMotivo>`,
      `      <xMotivo>${escapeXml(motivo)}</xMotivo>`,
      `    </e101101>`,
      `  </infPedReg>`,
      `</pedRegEvento>`,
    ].join("\n"),
  );
}

export function buildDpsXml(
  doc: FiscalDocument,
  environment: NfseEnvironment,
  prestadorCnpjOverride?: string | null,
): string {
  const tpAmb = environment.isProduction ? "1" : "2";
  const cLocEmi = (doc.municipalityCode || "3547809").replace(/\D/g, "").padStart(7, "0").slice(0, 7);
  const prestadorDoc = (
    prestadorCnpjOverride ||
    process.env.NFSE_PRESTADOR_CNPJ ||
    "00000000000191"
  ).replace(/\D/g, "");
  const tpInsc = prestadorDoc.length === 11 ? "1" : "2";
  const nInsc = prestadorDoc.padStart(14, "0").slice(0, 14);
  const prestTag = tpInsc === "1" ? "CPF" : "CNPJ";
  const serieNum = (doc.serie || "1").replace(/\D/g, "").slice(0, 5) || "1";
  const seriePad = serieNum.padStart(5, "0");
  const nDpsPad = String(doc.number).padStart(15, "0");
  const idDps = `DPS${cLocEmi}${tpInsc}${nInsc}${seriePad}${nDpsPad}`;

  const tomaDoc = (doc.customerTaxId || "").replace(/\D/g, "");
  const docTag = tomaDoc.length === 14 ? "CNPJ" : "CPF";
  const discriminacao =
    doc.serviceDescription?.trim() ||
    doc.items.map((item) => item.description.trim()).filter(Boolean).join("; ");
  const tomaCep = (doc.customerPostalCode ?? "").replace(/\D/g, "");
  const tomaMun = (doc.customerMunicipalityCode ?? cLocEmi).replace(/\D/g, "").padStart(7, "0").slice(0, 7);
  const dhEmi = formatDhEmi();

  const versao =
    process.env.NFSE_DPS_VERSAO?.trim() ||
    (environment.isProduction ? "1.01" : "1.02");

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<DPS xmlns="http://www.sped.fazenda.gov.br/nfse" versao="${versao}">`,
    `  <infDPS Id="${idDps}">`,
    `    <tpAmb>${tpAmb}</tpAmb>`,
    `    <dhEmi>${dhEmi}</dhEmi>`,
    `    <verAplic>gestao-fiscal-1.0</verAplic>`,
    `    <serie>${seriePad}</serie>`,
    `    <nDPS>${doc.number}</nDPS>`,
    `    <dCompet>${doc.issueDate}</dCompet>`,
    `    <tpEmit>1</tpEmit>`,
    ...(versao === "1.02" ? [`    <finNFSe>0</finNFSe>`] : []),
    `    <cLocEmi>${cLocEmi}</cLocEmi>`,
    `    <prest>`,
    `      <${prestTag}>${prestadorDoc}</${prestTag}>`,
    `      <regTrib>`,
    `        <opSimpNac>3</opSimpNac>`,
    `        <regApTribSN>1</regApTribSN>`,
    `        <regEspTrib>0</regEspTrib>`,
    `      </regTrib>`,
    `    </prest>`,
    `    <toma>`,
    `      <${docTag}>${tomaDoc}</${docTag}>`,
    `      <xNome>${escapeXml(doc.customerName)}</xNome>`,
    `      <end>`,
    `        <endNac>`,
    `          <cMun>${tomaMun}</cMun>`,
    `          <CEP>${tomaCep}</CEP>`,
    `        </endNac>`,
    `        <xLgr>${escapeXml(doc.customerStreet ?? "")}</xLgr>`,
    `        <nro>${escapeXml(doc.customerNumber ?? "")}</nro>`,
    `        <xBairro>${escapeXml(doc.customerDistrict ?? "")}</xBairro>`,
    `      </end>`,
    `    </toma>`,
    ...(versao === "1.02" ? [`    <indDest>0</indDest>`] : []),
    `    <serv>`,
    `      <locPrest><cLocPrestacao>${cLocEmi}</cLocPrestacao></locPrest>`,
    `      <cServ><cTribNac>${doc.serviceCode}</cTribNac><xDescServ>${escapeXml(discriminacao)}</xDescServ></cServ>`,
    `    </serv>`,
    `    <valores>`,
    `      <vServPrest><vServ>${(doc.subtotalCents / 100).toFixed(2)}</vServ></vServPrest>`,
    `      <trib>`,
    `        <tribMun>`,
    `          <tribISSQN>1</tribISSQN>`,
    `          <tpRetISSQN>1</tpRetISSQN>`,
    `        </tribMun>`,
    `        <totTrib><pTotTribSN>0.00</pTotTribSN></totTrib>`,
    `      </trib>`,
    `    </valores>`,
    `  </infDPS>`,
    `</DPS>`,
  ].join("\n");
}

function generateSimulatedAccessKey(doc: FiscalDocument, environment: NfseEnvironment): string {
  const prefix = environment.isProduction ? "1" : "2";
  const numPart = String(doc.number).padStart(9, "0");
  const randPart = BigInt("0x" + randomBytes(16).toString("hex"))
    .toString()
    .slice(0, 33)
    .padStart(33, "0");
  return `${doc.municipalityCode}${prefix}${numPart}${randPart}`.slice(0, 50);
}

export function isSimulationEnabled(): boolean {
  return process.env.NFSE_MODO_SIMULADO === "true";
}

export async function requestWithMtls(
  url: string,
  method: "GET" | "POST",
  body?: unknown,
): Promise<{ status: number; data: unknown }> {
  const cert = await getActiveCertificado();
  const pfx = cert?.pfxBase64 ? Buffer.from(cert.pfxBase64, "base64") : undefined;
  const passphrase = cert?.senha;
  const payload = body ? JSON.stringify(body) : undefined;

  return new Promise((resolve, reject) => {
    const req = https.request(
      url,
      {
        method,
        ...(pfx && passphrase ? { pfx, passphrase } : {}),
        headers: {
          Accept: "application/json",
          ...(payload
            ? {
                "Content-Type": "application/json",
                "Content-Length": Buffer.byteLength(payload),
              }
            : {}),
        },
        timeout: 20_000,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          let raw = Buffer.concat(chunks);
          const encoding = String(res.headers["content-encoding"] ?? "").toLowerCase();
          try {
            if (encoding.includes("gzip") || (raw.length > 2 && raw[0] === 0x1f && raw[1] === 0x8b)) {
              raw = gunzipSync(raw);
            } else if (encoding.includes("deflate")) {
              raw = inflateSync(raw);
            }
          } catch {
            // keep the original bytes when the body is not compressed
          }
          const text = raw.toString("utf8");
          let data: unknown = text;
          try {
            data = JSON.parse(text);
          } catch {
            // keep raw text when response is not JSON
          }
          resolve({ status: res.statusCode ?? 0, data });
        });
      },
    );

    req.on("error", reject);
    req.on("timeout", () => {
      req.destroy(new Error("Timeout na comunicação com a API NFS-e Nacional."));
    });
    if (payload) req.write(payload);
    req.end();
  });
}

export async function emitirNfseNacional(
  doc: FiscalDocument,
  environment: NfseEnvironment,
): Promise<NfseEmissionResponse> {
  const endpoint = buildNfseUrl(environment, "sefin", "/nfse");
  const cert = await getActiveCertificado();
  const credentials = cert
    ? extractPfxCredentials(cert.pfxBase64, cert.senha)
    : null;

  const unsignedXml = buildDpsXml(doc, environment, credentials?.cnpjFromCert);
  const dpsXml = credentials
    ? signInfElement(unsignedXml, "infDPS", credentials)
    : unsignedXml;
  const dpsXmlGZipB64 = gzipSync(encodeXmlUtf8(dpsXml)).toString("base64");

  if (isSimulationEnabled()) {
    return {
      chaveAcesso: generateSimulatedAccessKey(doc, environment),
      protocolo: `SIM-${environment.name.toUpperCase()}-${Date.now()}`,
      modoSimulado: true,
      endpointUtilizado: endpoint,
      xmlTransmissao: dpsXml,
      xmlRetorno: null,
    };
  }

  try {
    const response = await requestWithMtls(endpoint, "POST", { dpsXmlGZipB64 });
    if (response.status < 200 || response.status >= 300) {
      throw new NfseTransmissionError(
        `API NFS-e Nacional retornou HTTP ${response.status}: ${JSON.stringify(response.data)}`,
        dpsXml,
      );
    }

    const data = response.data as Record<string, unknown>;
    return {
      chaveAcesso:
        typeof data?.chaveAcesso === "string"
          ? data.chaveAcesso
          : generateSimulatedAccessKey(doc, environment),
      protocolo:
        typeof data?.idDps === "string" ? data.idDps : `SEFIN-${Date.now()}`,
      modoSimulado: false,
      endpointUtilizado: endpoint,
      xmlTransmissao: dpsXml,
      xmlRetorno: extractXmlRetorno(data),
      rawResponse: data,
    };
  } catch (error) {
    if (error instanceof NfseTransmissionError) throw error;
    throw new NfseTransmissionError((error as Error).message, dpsXml);
  }
}

export async function consultarXmlRetornoNfse(
  chaveAcesso: string,
  environment: NfseEnvironment,
): Promise<string> {
  const chave = chaveAcesso.replace(/\D/g, "");
  if (!/^\d{50}$/.test(chave)) {
    throw new Error("A nota não possui chave de acesso de 50 dígitos para consultar o XML de retorno.");
  }

  const endpoint = buildNfseUrl(environment, "sefin", `/nfse/${chave}`);
  const response = await requestWithMtls(endpoint, "GET");
  if (response.status < 200 || response.status >= 300) {
    throw new Error(
      `Consulta da NFS-e retornou HTTP ${response.status}: ${JSON.stringify(response.data)}`,
    );
  }

  const xml = extractXmlRetorno(response.data);
  if (!xml) {
    throw new Error("A consulta da NFS-e não retornou o XML autorizado.");
  }
  return xml;
}

export async function cancelarNfseNacional(
  doc: FiscalDocument,
  environment: NfseEnvironment,
  justificativa: string,
): Promise<NfseCancelResponse> {
  const chave = (doc.chaveAcesso ?? "").replace(/\D/g, "");
  const endpoint = buildNfseUrl(
    environment,
    "sefin",
    `/nfse/${chave || generateSimulatedAccessKey(doc, environment)}/eventos`,
  );

  if (isSimulationEnabled()) {
    return {
      protocolo: `SIM-CANC-${Date.now()}`,
      modoSimulado: true,
      endpointUtilizado: endpoint,
    };
  }

  const cert = await getActiveCertificado();
  const credentials = cert
    ? extractPfxCredentials(cert.pfxBase64, cert.senha)
    : null;
  const unsignedXml = buildPedRegEventoCancelamentoXml({
    chaveAcesso: chave,
    justificativa,
    environment,
    documentoAutor: credentials?.cnpjFromCert,
  });
  const pedidoXml = credentials
    ? withUtf8XmlDeclaration(signInfElement(unsignedXml, "infPedReg", credentials))
    : unsignedXml;
  const pedidoRegistroEventoXmlGZipB64 = gzipSync(encodeXmlUtf8(pedidoXml)).toString(
    "base64",
  );

  const response = await requestWithMtls(endpoint, "POST", {
    pedidoRegistroEventoXmlGZipB64,
  });

  if (response.status < 200 || response.status >= 300) {
    throw new Error(
      `Cancelamento NFS-e retornou HTTP ${response.status}: ${JSON.stringify(response.data)}`,
    );
  }

  return {
    protocolo: `EVT-${Date.now()}`,
    modoSimulado: false,
    endpointUtilizado: endpoint,
    rawResponse: response.data,
  };
}

export async function consultarParametrosMunicipais(
  codigoMunicipio: string,
  environment: NfseEnvironment,
): Promise<MunicipalParamsResponse> {
  const cleanCode = codigoMunicipio.replace(/\D/g, "");
  const endpoint = buildNfseUrl(
    environment,
    "sefin",
    `/parametros_municipais/${cleanCode}/convenio`,
  );

  if (!hasCertificateConfigured()) {
    return {
      codigoMunicipio: cleanCode,
      convenioAtivo: true,
      ambiente: environment.name,
      modoSimulado: true,
      endpointUtilizado: endpoint,
      dados: {
        mensagem:
          "Resposta simulada (sem certificado e-CNPJ configurado). Configure NFSE_CERT_PFX_BASE64 e NFSE_CERT_PASSWORD para consulta real via mTLS.",
      },
    };
  }

  const response = await requestWithMtls(endpoint, "GET");
  return {
    codigoMunicipio: cleanCode,
    convenioAtivo: response.status >= 200 && response.status < 300,
    ambiente: environment.name,
    modoSimulado: false,
    endpointUtilizado: endpoint,
    dados: response.data,
  };
}
