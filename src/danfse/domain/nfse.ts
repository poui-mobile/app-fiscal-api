export interface Endereco {
  logradouro: string;
  numero: string;
  complemento: string;
  bairro: string;
  codigoMunicipio: string;
  municipio: string;
  uf: string;
  cep: string;
}

export interface Pessoa {
  cnpj: string;
  cpf: string;
  nif: string;
  inscricaoMunicipal: string;
  nome: string;
  telefone: string;
  email: string;
  endereco: Endereco;
}

export interface Nfse {
  versao: string;
  marcaDagua: string;
  exibicaoDescServ: string;
  exibicaoCompl: string;
  textoDescServOriginal: string;
  textoComplOriginal: string;
  exclusoesReducoesBc: number;
  infNFSe: {
    id: string;
    qrcode: string;
    dhProc: string;
    nNfse: string;
    ambGer: string;
    cStat: string;
    cLocIncid: string;
    xLocIncid: string;
    xUfIncid: string;
    xTribNac: string;
    xTribMun: string;
    xLocPrestacao: string;
    emit: Pessoa;
    valores: {
      vLiq: number;
      vBc: number;
      vIssqn: number;
      pAliqAplic?: number;
      vTotalRet: number;
      vCalcReeRepRes: number;
    };
    ibscbs?: {
      cLocalidadeIncid: string;
      xLocalidadeIncid: string;
      uf: string;
      vBc: number;
      vIbsTot: number;
      vIbsMun?: number;
      vIbsUf?: number;
      vCbs: number;
      vTotNf: number;
      pIbsUf?: number;
      pIbsMun?: number;
      pCbs?: number;
      pAliqEfetUf?: number;
      pAliqEfetMun?: number;
      pAliqEfetCbs?: number;
      pRedAliqUf?: number;
      pRedAliqMun?: number;
      pRedAliqCbs?: number;
    };
    dps: {
      nDps: string;
      serie: string;
      dhEmi: string;
      dCompet: string;
      tpEmit: number;
      tpAmb: number;
      opSimpNac: number;
      regApTribSn: number;
      regEspTrib: number;
      toma?: Pessoa;
      interm?: Pessoa;
      dest?: Pessoa;
      cTribNac: string;
      cTribMun: string;
      xDescServ: string;
      cNbs: string;
      cLocPrestacao: string;
      cPaisPrestacao: string;
      ufPrestacao: string;
      tribIssqn: number;
      tpRetIssqn: number;
      temPisCofins: boolean;
      tpRetPisCofins: number;
      xInfComp: string;
      chSubstda: string;
      vServ: number;
      vDescCond: number;
      vDescIncond: number;
      vRetIrrf: number;
      vRetCsll: number;
      vRetCp: number;
      vPis: number;
      vCofins: number;
      vTotTribFed: number;
      vTotTribEst: number;
      vTotTribMun: number;
      pTotTribFed: number;
      pTotTribEst: number;
      pTotTribMun: number;
      finNfse?: number;
      cIndOp: string;
      cst: string;
      cClassTrib: string;
    };
  };
}

export function enderecoVazio(): Endereco {
  return {
    logradouro: "",
    numero: "",
    complemento: "",
    bairro: "",
    codigoMunicipio: "",
    municipio: "",
    uf: "",
    cep: "",
  };
}

export function pessoaVazia(): Pessoa {
  return {
    cnpj: "",
    cpf: "",
    nif: "",
    inscricaoMunicipal: "",
    nome: "",
    telefone: "",
    email: "",
    endereco: enderecoVazio(),
  };
}
