export const SITUACAO_VALIDA = "valida";
export const SITUACAO_SUBSTITUIDA = "substituida";
export const SITUACAO_CANCELADA = "cancelada";

export type SituacaoNota =
  | typeof SITUACAO_VALIDA
  | typeof SITUACAO_SUBSTITUIDA
  | typeof SITUACAO_CANCELADA;

export function situacaoPorStc(stc: number): SituacaoNota {
  if (stc === 0) return SITUACAO_VALIDA;
  if (stc === 1) return SITUACAO_SUBSTITUIDA;
  if (stc === 2) return SITUACAO_CANCELADA;
  throw new Error("parâmetro stc inválido: deve ser 0, 1 ou 2");
}

export function resolverSituacao(valor: SituacaoNota | 0 | 1 | 2 | undefined): SituacaoNota {
  if (valor === undefined) return SITUACAO_VALIDA;
  if (typeof valor === "number") return situacaoPorStc(valor);
  if (valor === SITUACAO_VALIDA || valor === SITUACAO_SUBSTITUIDA || valor === SITUACAO_CANCELADA) {
    return valor;
  }
  throw new Error("parâmetro stc inválido: deve ser 0, 1 ou 2");
}

export function marcaDagua(situacao: SituacaoNota): string {
  if (situacao === SITUACAO_CANCELADA) return "CANCELADA";
  if (situacao === SITUACAO_SUBSTITUIDA) return "SUBSTITUÍDA";
  return "";
}
