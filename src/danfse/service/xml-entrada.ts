import { XMLParser } from "fast-xml-parser";

/** Limite padrão da entrada XML: 5 MiB. */
export const TAMANHO_MAXIMO_XML = 5 * 1024 * 1024;

/** Teto configurável: 32 MiB. Acima disso a proteção seria praticamente desligada. */
export const TETO_TAMANHO_XML = 32 * 1024 * 1024;

const ENTIDADE_XML = /^&(?:amp|lt|gt|quot|apos|#[0-9]+|#x[0-9a-fA-F]+);/;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  removeNSPrefix: true,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  processEntities: true,
  htmlEntities: false,
  ignoreDeclaration: true,
});

export function resolverLimite(tamanhoMaximoXml: number | undefined): number {
  if (tamanhoMaximoXml === undefined) return TAMANHO_MAXIMO_XML;
  if (!Number.isInteger(tamanhoMaximoXml) || tamanhoMaximoXml <= 0 || tamanhoMaximoXml > TETO_TAMANHO_XML) {
    throw new Error(`limite de XML inválido: ${tamanhoMaximoXml} bytes`);
  }
  return tamanhoMaximoXml;
}

/** Converte "&" solto em "&amp;", preservando entidades XML já válidas. */
export function sanitizarAmpersand(xml: string): string {
  if (!xml.includes("&")) return xml;
  let saida = "";
  for (let i = 0; i < xml.length; i++) {
    if (xml[i] === "&" && !ENTIDADE_XML.test(xml.slice(i))) {
      saida += "&amp;";
      continue;
    }
    saida += xml[i];
  }
  return saida;
}

export function rejeitarDtd(xml: string): void {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) {
    throw new Error("XML contém declaração DTD ou entidade.");
  }
}

export function parsearXml(xml: string): unknown {
  try {
    return parser.parse(xml);
  } catch {
    throw new Error("XML inválido.");
  }
}

export function registro(valor: unknown): Record<string, unknown> | undefined {
  if (valor && typeof valor === "object" && !Array.isArray(valor)) {
    return valor as Record<string, unknown>;
  }
  return undefined;
}

export function texto(origem: Record<string, unknown> | undefined, chave: string): string {
  if (!origem) return "";
  const valor = origem[chave];
  if (valor === undefined || valor === null || typeof valor === "object") return "";
  return String(valor).trim();
}

export function numero(origem: Record<string, unknown> | undefined, chave: string): number {
  const valor = texto(origem, chave);
  if (valor === "") return 0;
  const convertido = Number(valor.replace(",", "."));
  return Number.isFinite(convertido) ? convertido : 0;
}

export function numeroOpcional(origem: Record<string, unknown> | undefined, chave: string): number | undefined {
  if (!origem || origem[chave] === undefined || origem[chave] === null || origem[chave] === "") return undefined;
  const convertido = Number(String(origem[chave]).replace(",", "."));
  return Number.isFinite(convertido) ? convertido : undefined;
}
