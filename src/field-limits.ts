/** Tamanhos máximos do leiaute NFS-e Nacional (XSD 1.01). */
export const FIELD_LIMITS = {
  cpfCnpj: 14,
  cpfCnpjFormatado: 18,
  nome: 300,
  cep: 8,
  logradouro: 255,
  numero: 60,
  bairro: 60,
  municipio: 7,
  serie: 5,
  codigoServico: 6,
  descricaoServico: 2000,
  descricaoItem: 2000,
  motivoCancelamento: 255,
  chaveAcesso: 50,
} as const;

export function exceedsLimit(value: string | undefined | null, max: number): boolean {
  return (value ?? "").trim().length > max;
}
