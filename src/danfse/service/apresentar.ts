import { parteVazia, type DocumentoDanfse, type SecaoParte } from "../domain/documento.js";
import {
  codigoPaisOuBr,
  codigoTributacao,
  combinarComBarra,
  exibirPisCofins,
  formatarCep,
  formatarData,
  formatarDataHora,
  formatarDocumento,
  formatarMoeda,
  formatarMoedaOuTraco,
  formatarNbs,
  formatarNumeroPercentualOuTraco,
  formatarPercentualOuTraco,
  formatarTelefone,
  mapearAmbienteGerador,
  mapearCstat,
  mapearFinalidade,
  mapearRegimeApuracaoSn,
  mapearRegimeEspecial,
  mapearRetencaoIssqn,
  mapearRetencaoPisCofins,
  mapearSimplesNacional,
  mapearTipoAmbiente,
  mapearTipoEmitente,
  mapearTributacaoIssqn,
  montarEndereco,
  primeiroNaoVazio,
  traco,
} from "../domain/formatacao.js";
import type { Nfse, Pessoa } from "../domain/nfse.js";

const MENSAGEM_TOMADOR = "TOMADOR/ADQUIRENTE DA OPERAÇÃO NÃO IDENTIFICADO NA NFS-e";
const MENSAGEM_DESTINATARIO = "DESTINATÁRIO DA OPERAÇÃO NÃO IDENTIFICADO NA NFS-e";
const MENSAGEM_INTERMEDIARIO = "INTERMEDIÁRIO DA OPERAÇÃO NÃO IDENTIFICADO NA NFS-e";

export function apresentarNfse(nota: Nfse): DocumentoDanfse {
  const inf = nota.infNFSe;
  const dps = inf.dps;
  const emit = inf.emit;
  const ibs = inf.ibscbs;
  const chave = inf.id.replaceAll("NFS", "");
  const federal = valoresFederais(dps);

  return {
    marcaDagua: nota.marcaDagua,
    municipio: traco(emit.endereco.municipio),
    uf: traco(emit.endereco.uf),
    ambienteGerador: mapearAmbienteGerador(inf.ambGer),
    tipoAmbiente: mapearTipoAmbiente(dps.tpAmb),
    chaveAcesso: traco(chave),
    qrcode: inf.qrcode,
    numeroNfse: traco(inf.nNfse),
    competencia: formatarData(dps.dCompet),
    emissaoNfse: formatarDataHora(inf.dhProc),
    numeroDps: traco(dps.nDps),
    serieDps: traco(dps.serie),
    emissaoDps: formatarDataHora(dps.dhEmi),
    tipoEmitente: mapearTipoEmitente(dps.tpEmit),
    situacao: mapearCstat(inf.cStat),
    finalidade: mapearFinalidade(dps.finNfse),
    emitente: montarEmitente(nota),
    tomador: montarPessoa(dps.toma, MENSAGEM_TOMADOR),
    destinatario: montarPessoa(dps.dest, MENSAGEM_DESTINATARIO),
    intermediario: montarPessoa(dps.interm, MENSAGEM_INTERMEDIARIO),
    codigoTributacao: traco(codigoTributacao(dps.cTribNac, dps.cTribMun)),
    codigoNbs: traco(formatarNbs(dps.cNbs)),
    localPrestacao: combinarComBarra(inf.xLocPrestacao, dps.ufPrestacao, codigoPaisOuBr(dps.cPaisPrestacao)),
    descricaoTributo: traco(primeiroNaoVazio(inf.xTribMun, inf.xTribNac)),
    descricaoServico: nota.exibicaoDescServ || nota.textoDescServOriginal,
    municipalVisivel: true,
    mensagemMunicipal: "",
    tribIssqn: mapearTributacaoIssqn(dps.tribIssqn),
    municipioIncidencia: combinarComBarra(inf.xLocIncid, inf.xUfIncid, "BR"),
    regimeEspecialIssqn: mapearRegimeEspecial(dps.regEspTrib),
    imunidadeIssqn: "-",
    suspensaoIssqn: "-",
    processoSuspensao: "-",
    beneficioMunicipal: "-",
    calculoBm: "-",
    totalDeducoes: "-",
    descontoIncondMunicipal: "-",
    bcIssqn: formatarMoedaOuTraco(inf.valores.vBc),
    aliquotaIssqn: formatarNumeroPercentualOuTraco(inf.valores.pAliqAplic),
    retencaoIssqn: mapearRetencaoIssqn(dps.tpRetIssqn),
    issqnApurado: formatarMoedaOuTraco(inf.valores.vIssqn),
    irrf: formatarMoedaOuTraco(dps.vRetIrrf),
    contribuicaoPrevidenciaria: formatarMoedaOuTraco(dps.vRetCp),
    contribuicoesSociais: federal.contribuicoesSociais,
    pis: federal.pis,
    cofins: federal.cofins,
    descricaoContribuicoes: dps.temPisCofins ? mapearRetencaoPisCofins(dps.tpRetPisCofins) : "-",
    exibirPisCofins: exibirPisCofins(dps.dCompet),
    cstClassTrib: ibs ? combinarComBarra(dps.cst, dps.cClassTrib) : "-",
    indicadorOperacao: ibs
      ? combinarComBarra(dps.cIndOp, ibs.cLocalidadeIncid, ibs.xLocalidadeIncid, ibs.uf)
      : "-",
    exclusoesBc: formatarMoedaOuTraco(nota.exclusoesReducoesBc),
    bcPosExclusoes: formatarMoedaOuTraco(ibs?.vBc ?? 0),
    reducaoAliquotas: combinarComBarra(
      formatarPercentualOuTraco(ibs?.pRedAliqUf),
      formatarPercentualOuTraco(ibs?.pRedAliqMun),
      formatarPercentualOuTraco(ibs?.pRedAliqCbs),
    ),
    aliquotaIbs: combinarComBarra(formatarPercentualOuTraco(ibs?.pIbsUf), formatarPercentualOuTraco(ibs?.pIbsMun)),
    aliquotaEfetivaMunicipalIbs: formatarPercentualOuTraco(ibs?.pAliqEfetMun),
    valorMunicipalIbs: formatarMoedaOuTraco(ibs?.vIbsMun ?? 0),
    aliquotaEfetivaEstadualIbs: formatarPercentualOuTraco(ibs?.pAliqEfetUf),
    valorEstadualIbs: formatarMoedaOuTraco(ibs?.vIbsUf ?? 0),
    valorTotalIbs: formatarMoedaOuTraco(ibs?.vIbsTot ?? 0),
    aliquotaCbs: formatarPercentualOuTraco(ibs?.pCbs),
    aliquotaEfetivaCbs: formatarPercentualOuTraco(ibs?.pAliqEfetCbs),
    valorTotalCbs: formatarMoedaOuTraco(ibs?.vCbs ?? 0),
    valorServico: formatarMoeda(dps.vServ),
    descontoIncond: formatarMoedaOuTraco(dps.vDescIncond),
    descontoCond: formatarMoedaOuTraco(dps.vDescCond),
    totalRetencoes: formatarMoedaOuTraco(inf.valores.vTotalRet),
    valorLiquido: formatarMoeda(inf.valores.vLiq),
    totalIbsCbs: totalIbsCbs(ibs?.vIbsTot ?? 0, ibs?.vCbs ?? 0, ibs !== undefined),
    valorLiquidoIbsCbs: ibs && ibs.vTotNf !== 0 ? formatarMoeda(ibs.vTotNf) : "-",
    informacoesComplementares: nota.exibicaoCompl,
    canhotoVisivel: true,
  };
}

function montarEmitente(nota: Nfse): SecaoParte {
  const secao = montarPessoa(nota.infNFSe.emit, "");
  secao.visivel = true;
  secao.mensagem = "";
  secao.simplesNacional = mapearSimplesNacional(nota.infNFSe.dps.opSimpNac);
  secao.regimeApuracaoSn = mapearRegimeApuracaoSn(nota.infNFSe.dps.regApTribSn);
  return secao;
}

function montarPessoa(pessoa: Pessoa | undefined, mensagemAusente: string): SecaoParte {
  if (!pessoa) return parteVazia(mensagemAusente);
  const secao = parteVazia("");
  secao.visivel = true;
  secao.cnpjCpfNif = traco(formatarDocumento(primeiroNaoVazio(pessoa.cnpj, pessoa.cpf, pessoa.nif)));
  secao.inscricaoMunicipal = traco(pessoa.inscricaoMunicipal);
  secao.telefone = traco(formatarTelefone(pessoa.telefone));
  secao.nome = traco(pessoa.nome);
  secao.municipioUf = combinarComBarra(pessoa.endereco.municipio, pessoa.endereco.uf);
  secao.codigoIbgeCep = codigoIbgeCep(pessoa.endereco.codigoMunicipio, pessoa.endereco.cep);
  secao.endereco = traco(montarEndereco(pessoa.endereco));
  secao.email = traco(pessoa.email);
  return secao;
}

function valoresFederais(dps: Nfse["infNFSe"]["dps"]): { pis: string; cofins: string; contribuicoesSociais: string } {
  if (!dps.temPisCofins) {
    return { pis: "-", cofins: "-", contribuicoesSociais: formatarMoedaOuTraco(dps.vRetCsll) };
  }
  if (dps.tpRetPisCofins === 1) {
    return {
      pis: formatarMoeda(0),
      cofins: formatarMoeda(0),
      contribuicoesSociais: formatarMoeda(dps.vRetCsll + dps.vPis + dps.vCofins),
    };
  }
  return {
    pis: formatarMoedaOuTraco(dps.vPis),
    cofins: formatarMoedaOuTraco(dps.vCofins),
    contribuicoesSociais: formatarMoedaOuTraco(dps.vRetCsll),
  };
}

function codigoIbgeCep(ibge: string, cep: string): string {
  const codigo = ibge.trim();
  const postal = formatarCep(cep).trim();
  if (codigo === "" && postal === "") return "-";
  if (codigo !== "" && postal !== "") return `${codigo} / ${postal}`;
  return codigo || postal;
}

function totalIbsCbs(ibs: number, cbs: number, existe: boolean): string {
  if (!existe) return "-";
  const soma = ibs + cbs;
  if (soma === 0) return "-";
  return formatarMoeda(soma);
}
