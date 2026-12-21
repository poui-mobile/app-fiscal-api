import { enderecoVazio, pessoaVazia, type Endereco, type Nfse, type Pessoa } from "../domain/nfse.js";
import { numero, numeroOpcional, registro, texto } from "./xml-entrada.js";

export function mapearNfse(documento: unknown): Nfse {
  const raiz = registro(documento);
  if (!raiz) throw new Error("XML inválido.");

  const chaves = Object.keys(raiz).filter((chave) => !chave.startsWith("?"));
  if (chaves.length !== 1 || chaves[0] !== "NFSe") {
    throw new Error(`Elemento raiz do XML é "${chaves[0] ?? ""}"; esperado NFSe.`);
  }

  const nfse = registro(raiz.NFSe);
  if (!nfse) throw new Error("XML inválido.");

  const inf = registro(nfse.infNFSe);
  if (!inf) throw new Error("infNFSe não informado.");

  const id = texto(inf, "@_Id");
  if (id === "") throw new Error("Id de infNFSe não informado.");

  const dps = registro(registro(inf.DPS)?.infDPS);
  const serv = registro(dps?.serv);
  const cServ = registro(serv?.cServ);
  const locPrest = registro(serv?.locPrest);
  const infoCompl = registro(serv?.infoCompl);
  const valoresDps = registro(dps?.valores);
  const trib = registro(valoresDps?.trib);
  const tribMun = registro(trib?.tribMun);
  const tribFed = registro(trib?.tribFed);
  const pisCofins = registro(tribFed?.piscofins);
  const totTrib = registro(trib?.totTrib);
  const vTot = registro(totTrib?.vTotTrib);
  const pTot = registro(totTrib?.pTotTrib);
  const prest = registro(registro(dps?.prest)?.regTrib);
  const ibsDps = registro(dps?.IBSCBS);
  const gIbs = registro(registro(registro(ibsDps?.valores)?.trib)?.gIBSCBS);
  const valores = registro(inf.valores);
  const ibs = registro(inf.IBSCBS);
  const ibsValores = registro(ibs?.valores);
  const tot = registro(ibs?.totCIBS);
  const gIbsTot = registro(tot?.gIBS);

  return {
    versao: texto(nfse, "@_versao"),
    marcaDagua: "",
    exibicaoDescServ: "",
    exibicaoCompl: "",
    textoDescServOriginal: "",
    textoComplOriginal: "",
    exclusoesReducoesBc: 0,
    infNFSe: {
      id,
      qrcode: "",
      dhProc: texto(inf, "dhProc"),
      nNfse: texto(inf, "nNFSe"),
      ambGer: texto(inf, "ambGer"),
      cStat: texto(inf, "cStat"),
      cLocIncid: texto(inf, "cLocIncid"),
      xLocIncid: texto(inf, "xLocIncid"),
      xUfIncid: texto(inf, "xUFIncid"),
      xTribNac: texto(inf, "xTribNac"),
      xTribMun: texto(inf, "xTribMun"),
      xLocPrestacao: texto(inf, "xLocPrestacao"),
      emit: mapearEmitente(registro(inf.emit)),
      valores: {
        vLiq: numero(valores, "vLiq"),
        vBc: numero(valores, "vBC"),
        vIssqn: numero(valores, "vISSQN"),
        pAliqAplic: numeroOpcional(valores, "pAliqAplic"),
        vTotalRet: numero(valores, "vTotalRet"),
        vCalcReeRepRes: numero(ibsValores, "vCalcReeRepRes"),
      },
      ibscbs: ibs
        ? {
            cLocalidadeIncid: texto(ibs, "cLocalidadeIncid"),
            xLocalidadeIncid: texto(ibs, "xLocalidadeIncid"),
            uf: texto(ibs, "uf"),
            vBc: numero(ibsValores, "vBC"),
            vIbsTot: numero(gIbsTot, "vIBSTot"),
            vIbsMun: numeroOpcional(registro(gIbsTot?.gIBSMunTot), "vIBSMun"),
            vIbsUf: numeroOpcional(registro(gIbsTot?.gIBSUFTot), "vIBSUF"),
            vCbs: numero(registro(tot?.gCBS), "vCBS"),
            vTotNf: numero(tot, "vTotNF"),
            pIbsUf: numeroOpcional(registro(ibsValores?.uf), "pIBSUF"),
            pIbsMun: numeroOpcional(registro(ibsValores?.mun), "pIBSMun"),
            pCbs: numeroOpcional(registro(ibsValores?.fed), "pCBS"),
            pAliqEfetUf: numeroOpcional(registro(ibsValores?.uf), "pAliqEfetUF"),
            pAliqEfetMun: numeroOpcional(registro(ibsValores?.mun), "pAliqEfetMun"),
            pAliqEfetCbs: numeroOpcional(registro(ibsValores?.fed), "pAliqEfetCBS"),
            pRedAliqUf: numeroOpcional(registro(ibsValores?.uf), "pRedAliqUF"),
            pRedAliqMun: numeroOpcional(registro(ibsValores?.mun), "pRedAliqMun"),
            pRedAliqCbs: numeroOpcional(registro(ibsValores?.fed), "pRedAliqCBS"),
          }
        : undefined,
      dps: {
        nDps: texto(dps, "nDPS"),
        serie: texto(dps, "serie"),
        dhEmi: texto(dps, "dhEmi"),
        dCompet: texto(dps, "dCompet"),
        tpEmit: numero(dps, "tpEmit"),
        tpAmb: numero(dps, "tpAmb"),
        opSimpNac: numero(prest, "opSimpNac"),
        regApTribSn: numero(prest, "regApTribSN"),
        regEspTrib: numero(prest, "regEspTrib"),
        toma: mapearPessoaComEndereco(registro(dps?.toma)),
        interm: mapearPessoaComEndereco(registro(dps?.interm)),
        dest: mapearPessoaComEndereco(registro(ibsDps?.dest)),
        cTribNac: texto(cServ, "cTribNac"),
        cTribMun: texto(cServ, "cTribMun"),
        xDescServ: texto(cServ, "xDescServ"),
        cNbs: texto(cServ, "cNBS"),
        cLocPrestacao: texto(locPrest, "cLocPrestacao"),
        cPaisPrestacao: texto(locPrest, "cPaisPrestacao"),
        ufPrestacao: texto(locPrest, "UF"),
        tribIssqn: numero(tribMun, "tribISSQN"),
        tpRetIssqn: numero(tribMun, "tpRetISSQN"),
        temPisCofins: pisCofins !== undefined,
        tpRetPisCofins: numero(pisCofins, "tpRetPisCofins"),
        xInfComp: texto(infoCompl, "xInfComp"),
        chSubstda: texto(registro(dps?.subst), "chSubstda"),
        vServ: numero(registro(valoresDps?.vServPrest), "vServ"),
        vDescCond: numero(registro(valoresDps?.vDescCondIncond), "vDescCond"),
        vDescIncond: numero(registro(valoresDps?.vDescCondIncond), "vDescIncond"),
        vRetIrrf: numero(tribFed, "vRetIRRF"),
        vRetCsll: numero(tribFed, "vRetCSLL"),
        vRetCp: numero(tribFed, "vRetCP"),
        vPis: numero(pisCofins, "vPis"),
        vCofins: numero(pisCofins, "vCofins"),
        vTotTribFed: numero(vTot, "vTotTribFed"),
        vTotTribEst: numero(vTot, "vTotTribEst"),
        vTotTribMun: numero(vTot, "vTotTribMun"),
        pTotTribFed: numero(pTot, "pTotTribFed"),
        pTotTribEst: numero(pTot, "pTotTribEst"),
        pTotTribMun: numero(pTot, "pTotTribMun"),
        finNfse: numeroOpcional(ibsDps, "finNFSe"),
        cIndOp: texto(ibsDps, "cIndOp"),
        cst: texto(gIbs, "CST"),
        cClassTrib: texto(gIbs, "cClassTrib"),
      },
    },
  };
}

function mapearEmitente(emit: Record<string, unknown> | undefined): Pessoa {
  const pessoa = pessoaVazia();
  if (!emit) return pessoa;
  pessoa.cnpj = texto(emit, "CNPJ");
  pessoa.cpf = texto(emit, "CPF");
  pessoa.nif = texto(emit, "NIF");
  pessoa.inscricaoMunicipal = texto(emit, "IM");
  pessoa.nome = texto(emit, "xNome");
  pessoa.telefone = texto(emit, "fone");
  pessoa.email = texto(emit, "email");
  pessoa.endereco = mapearEndereco(registro(emit.enderNac));
  return pessoa;
}

function mapearPessoaComEndereco(origem: Record<string, unknown> | undefined): Pessoa | undefined {
  if (!origem) return undefined;
  const pessoa = pessoaVazia();
  pessoa.cnpj = texto(origem, "CNPJ");
  pessoa.cpf = texto(origem, "CPF");
  pessoa.nif = texto(origem, "NIF");
  pessoa.inscricaoMunicipal = texto(origem, "IM");
  pessoa.nome = texto(origem, "xNome");
  pessoa.telefone = texto(origem, "fone");
  pessoa.email = texto(origem, "email");
  const end = registro(origem.end);
  pessoa.endereco = mapearEndereco(registro(end?.endNac) ?? end);
  if (end) {
    pessoa.endereco.logradouro = texto(end, "xLgr") || pessoa.endereco.logradouro;
    pessoa.endereco.numero = texto(end, "nro") || pessoa.endereco.numero;
    pessoa.endereco.complemento = texto(end, "xCpl") || pessoa.endereco.complemento;
    pessoa.endereco.bairro = texto(end, "xBairro") || pessoa.endereco.bairro;
  }
  return pessoa;
}

function mapearEndereco(origem: Record<string, unknown> | undefined): Endereco {
  const endereco = enderecoVazio();
  if (!origem) return endereco;
  endereco.logradouro = texto(origem, "xLgr");
  endereco.numero = texto(origem, "nro");
  endereco.complemento = texto(origem, "xCpl");
  endereco.bairro = texto(origem, "xBairro");
  endereco.codigoMunicipio = texto(origem, "cMun");
  endereco.municipio = texto(origem, "xMun");
  endereco.uf = texto(origem, "UF");
  endereco.cep = texto(origem, "CEP");
  return endereco;
}
