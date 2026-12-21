import type { DocumentoDanfse } from "../domain/documento.js";
import type { Nfse } from "../domain/nfse.js";
import type { SituacaoNota } from "../domain/situacao.js";
import { apresentarNfse } from "../service/apresentar.js";
import { prepararNfse, type OpcoesPreparacao } from "../service/preparar.js";
import { renderizarPdf } from "../renderer/renderizar.js";

export interface DependenciasGeracaoPdf {
  preparar?: (xml: Uint8Array, situacao: SituacaoNota) => Nfse;
  apresentar?: (nota: Nfse) => DocumentoDanfse;
  renderizar?: (documento: DocumentoDanfse) => Promise<Uint8Array>;
  preparacao?: OpcoesPreparacao;
}

export interface ServicoGeracaoPdf {
  executar(xml: Uint8Array, situacao: SituacaoNota, canhoto: boolean): Promise<Uint8Array>;
}

/** Monta a cadeia preparar → apresentar → renderizar. */
export function criarServicoPdf(dependencias: DependenciasGeracaoPdf = {}): ServicoGeracaoPdf {
  const preparar = dependencias.preparar ?? ((xml, situacao) => prepararNfse(xml, situacao, dependencias.preparacao));
  const apresentar = dependencias.apresentar ?? apresentarNfse;
  const renderizar = dependencias.renderizar ?? renderizarPdf;

  return {
    async executar(xml, situacao, canhoto) {
      const nota = preparar(xml, situacao);
      const documento = apresentar(nota);
      documento.canhotoVisivel = canhoto;
      return renderizar(documento);
    },
  };
}
