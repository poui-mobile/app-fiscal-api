export interface SecaoParte {
  visivel: boolean;
  mensagem: string;
  cnpjCpfNif: string;
  inscricaoMunicipal: string;
  telefone: string;
  nome: string;
  municipioUf: string;
  codigoIbgeCep: string;
  endereco: string;
  email: string;
  simplesNacional: string;
  regimeApuracaoSn: string;
}

export interface DocumentoDanfse {
  marcaDagua: string;
  municipio: string;
  uf: string;
  ambienteGerador: string;
  tipoAmbiente: string;
  chaveAcesso: string;
  qrcode: string;
  numeroNfse: string;
  competencia: string;
  emissaoNfse: string;
  numeroDps: string;
  serieDps: string;
  emissaoDps: string;
  tipoEmitente: string;
  situacao: string;
  finalidade: string;
  emitente: SecaoParte;
  tomador: SecaoParte;
  destinatario: SecaoParte;
  intermediario: SecaoParte;
  codigoTributacao: string;
  codigoNbs: string;
  localPrestacao: string;
  descricaoTributo: string;
  descricaoServico: string;
  municipalVisivel: boolean;
  mensagemMunicipal: string;
  tribIssqn: string;
  municipioIncidencia: string;
  regimeEspecialIssqn: string;
  imunidadeIssqn: string;
  suspensaoIssqn: string;
  processoSuspensao: string;
  beneficioMunicipal: string;
  calculoBm: string;
  totalDeducoes: string;
  descontoIncondMunicipal: string;
  bcIssqn: string;
  aliquotaIssqn: string;
  retencaoIssqn: string;
  issqnApurado: string;
  irrf: string;
  contribuicaoPrevidenciaria: string;
  contribuicoesSociais: string;
  pis: string;
  cofins: string;
  descricaoContribuicoes: string;
  exibirPisCofins: boolean;
  cstClassTrib: string;
  indicadorOperacao: string;
  exclusoesBc: string;
  bcPosExclusoes: string;
  reducaoAliquotas: string;
  aliquotaIbs: string;
  aliquotaEfetivaMunicipalIbs: string;
  valorMunicipalIbs: string;
  aliquotaEfetivaEstadualIbs: string;
  valorEstadualIbs: string;
  valorTotalIbs: string;
  aliquotaCbs: string;
  aliquotaEfetivaCbs: string;
  valorTotalCbs: string;
  valorServico: string;
  descontoIncond: string;
  descontoCond: string;
  totalRetencoes: string;
  valorLiquido: string;
  totalIbsCbs: string;
  valorLiquidoIbsCbs: string;
  informacoesComplementares: string;
  canhotoVisivel: boolean;
}

export function parteVazia(mensagem: string): SecaoParte {
  return {
    visivel: false,
    mensagem,
    cnpjCpfNif: "-",
    inscricaoMunicipal: "-",
    telefone: "-",
    nome: "-",
    municipioUf: "-",
    codigoIbgeCep: "-",
    endereco: "-",
    email: "-",
    simplesNacional: "-",
    regimeApuracaoSn: "-",
  };
}
