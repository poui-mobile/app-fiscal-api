import { criarServicoPdf } from "./app/criar-servico-pdf.js";
import { resolverSituacao, type SituacaoNota } from "./domain/situacao.js";

export interface OpcoesGeracaoPdf {
  /** Situação da nota: 0 válida, 1 substituída, 2 cancelada. Padrão: válida. */
  situacao?: SituacaoNota | 0 | 1 | 2;
  /** Exibe o canhoto. Padrão: true. */
  canhoto?: boolean;
  /** Limite do XML em bytes. Padrão: 5 MiB. */
  tamanhoMaximoXml?: number;
}

/**
 * Procedimento principal: gera o PDF do DANFSe a partir do XML da NFS-e.
 * O XML pode ser o texto ou os bytes do arquivo.
 */
export async function gerarPdfDeXml(
  xml: string | Uint8Array,
  opcoes: OpcoesGeracaoPdf = {},
): Promise<Uint8Array> {
  const bytes = typeof xml === "string" ? new TextEncoder().encode(xml) : xml;
  const servico = criarServicoPdf({
    preparacao: { tamanhoMaximoXml: opcoes.tamanhoMaximoXml },
  });
  return servico.executar(bytes, resolverSituacao(opcoes.situacao), opcoes.canhoto ?? true);
}
