import { gunzipSync } from "node:zlib";
import forge from "node-forge";

import { getActiveCertificado } from "../store/certificado-store.js";
import { extractPfxCredentials } from "./xml-signer.js";
import { buildNfseUrl, type NfseEnvironment } from "./environments.js";
import { requestWithMtls } from "./client.js";

const MAX_LOTES = 20;

export type NotaRecebida = {
  nsu: number;
  chaveAcesso: string;
  numero: string;
  dataEmissao: string;
  prestadorNome: string;
  prestadorDocumento: string;
  valor: number;
  status: "recebida" | "cancelada";
  xml: string;
};

export type ConsultaRecebidas = {
  documentoCertificado: string;
  ambiente: string;
  ultimoNsu: number;
  truncado: boolean;
  items: NotaRecebida[];
  diagnostico?: Record<string, unknown>;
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
      const codigo = campo(erro, "Codigo", "codigo");
      const descricao = campo(erro, "Descricao", "descricao");
      return [codigo, descricao].filter(Boolean).join(" - ");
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

function parseNota(xml: string, documentoCertificado: string): Omit<NotaRecebida, "nsu" | "status"> | null {
  if (!xml.includes("<NFSe") && !xml.includes("<infNFSe")) return null;
  const toma = documentoNoBloco(bloco(xml, "toma"));
  const prestadorBloco = bloco(xml, "prest") || bloco(xml, "emit");
  const prestadorDocumento = documentoNoBloco(prestadorBloco) || documentoNoBloco(bloco(xml, "emit"));
  if (!toma || toma !== documentoCertificado) return null;
  if (prestadorDocumento && prestadorDocumento === documentoCertificado) return null;

  const emit = bloco(xml, "emit");
  const chave =
    xml.match(/Id="NFS(\d{50})"/)?.[1] ||
    textoXml(xml, "chNFSe") ||
    "";
  const valorTexto =
    textoXml(bloco(xml, "valores"), "vLiq") ||
    textoXml(xml, "vServ") ||
    textoXml(xml, "vLiq");
  const valor = Number(valorTexto.replace(",", "."));

  return {
    chaveAcesso: chave,
    numero: textoXml(xml, "nNFSe") || textoXml(xml, "nDPS"),
    dataEmissao: (textoXml(xml, "dhProc") || textoXml(xml, "dhEmi")).slice(0, 10),
    prestadorNome: textoXml(emit, "xNome") || textoXml(prestadorBloco, "xNome"),
    prestadorDocumento,
    valor: Number.isFinite(valor) ? valor : 0,
    xml,
  };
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

export async function consultarNotasRecebidas(
  environment: NfseEnvironment,
): Promise<ConsultaRecebidas> {
  const cert = await getActiveCertificado();
  if (!cert) {
    throw new Error("Configure o certificado digital ativo para consultar as notas recebidas.");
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

  const recebidas = new Map<string, NotaRecebida>();
  const canceladas = new Set<string>();
  let ultimoNsu = 0;
  let truncado = false;
  let usarDocumentoDoCertificado = true;
  let diagnostico: Record<string, unknown> | undefined;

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
      if (!rejeitada(semParametro.status, semParametro.data) || semDocumentos(semParametro.status, semParametro.data)) {
        response = semParametro;
        usarDocumentoDoCertificado = false;
      }
    }

    if (!diagnostico) {
      const corpo = response.data && typeof response.data === "object"
        ? (response.data as Record<string, unknown>)
        : {};
      diagnostico = {
        status: response.status,
        processamento: processamentoDe(response.data),
        chaves: Object.keys(corpo).slice(0, 12),
        erros: errosDaResposta(response.data),
        tipoCorpo: typeof response.data,
        trecho: typeof response.data === "string" ? response.data.slice(0, 180) : undefined,
      };
    }

    if (semDocumentos(response.status, response.data)) break;

    if (rejeitada(response.status, response.data) || response.status < 200 || response.status >= 300) {
      const detalhe = errosDaResposta(response.data) || JSON.stringify(response.data);
      throw new Error(`Consulta de notas recebidas retornou HTTP ${response.status}: ${detalhe}`);
    }

    const data = (response.data ?? {}) as Record<string, unknown>;
    const documentos = campo(data, "LoteDFe", "loteDFe");
    if (!Array.isArray(documentos) || documentos.length === 0) break;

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

      const nota = parseNota(xml, documentoCertificado);
      if (!nota) continue;
      const chaveNota = nota.chaveAcesso || chave;
      if (!chaveNota) continue;
      recebidas.set(chaveNota, {
        ...nota,
        chaveAcesso: chaveNota,
        nsu: Number.isFinite(nsu) ? nsu : 0,
        status: "recebida",
      });
    }

    if (maiorNsu <= ultimoNsu) break;
    ultimoNsu = maiorNsu;
    if (lote === MAX_LOTES - 1) truncado = true;
  }

  const items = [...recebidas.values()]
    .map((nota) => ({
      ...nota,
      status: canceladas.has(nota.chaveAcesso) ? ("cancelada" as const) : nota.status,
    }))
    .sort((a, b) => b.nsu - a.nsu);

  return {
    documentoCertificado,
    ambiente: environment.name,
    ultimoNsu,
    truncado,
    items,
    diagnostico,
  };
}
