import { buscarMunicipio, type Localidade } from "../domain/localidade.js";
import type { Endereco, Nfse } from "../domain/nfse.js";
import { marcaDagua, type SituacaoNota } from "../domain/situacao.js";
import { formatarMoeda, truncar } from "../domain/formatacao.js";
import { mapearNfse } from "./mapear-nfse.js";
import { parsearXml, rejeitarDtd, resolverLimite, sanitizarAmpersand } from "./xml-entrada.js";

const MAX_DESCRICAO = 1300;
const MAX_COMPLEMENTO = 2000;
const CONSULTA_PUBLICA = "https://www.nfse.gov.br";

export interface OpcoesPreparacao {
  tamanhoMaximoXml?: number;
  buscarMunicipio?: (codigo: number) => Localidade | undefined;
}

export function prepararNfse(xml: Uint8Array, situacao: SituacaoNota, opcoes: OpcoesPreparacao = {}): Nfse {
  const limite = resolverLimite(opcoes.tamanhoMaximoXml);
  if (xml.byteLength > limite) {
    throw new Error(`XML excede o tamanho máximo de ${limite} bytes.`);
  }

  let conteudo = new TextDecoder().decode(xml);
  if (conteudo.trim() === "") throw new Error("XML não informado.");

  conteudo = sanitizarAmpersand(conteudo);
  if (Buffer.byteLength(conteudo, "utf8") > limite) {
    throw new Error(`XML sanitizado excede o tamanho máximo de ${limite} bytes.`);
  }

  rejeitarDtd(conteudo);
  const nota = mapearNfse(parsearXml(conteudo));
  nota.marcaDagua = marcaDagua(situacao);

  const chave = nota.infNFSe.id.replaceAll("NFS", "");
  nota.infNFSe.qrcode = `${CONSULTA_PUBLICA}/ConsultaPublica/?tpc=1&chave=${encodeURIComponent(chave)}`;

  enriquecerMunicipios(nota, opcoes.buscarMunicipio ?? buscarMunicipio);
  calcularExclusoes(nota);
  calcularTextos(nota);
  return nota;
}

function enriquecerMunicipios(nota: Nfse, resolver: (codigo: number) => Localidade | undefined): void {
  aplicar(nota.infNFSe.cLocIncid, resolver, (local) => {
    nota.infNFSe.xLocIncid = local.nome;
    nota.infNFSe.xUfIncid = local.uf;
  });
  aplicarEndereco(nota.infNFSe.emit.endereco, resolver);
  if (nota.infNFSe.dps.toma) aplicarEndereco(nota.infNFSe.dps.toma.endereco, resolver);
  if (nota.infNFSe.dps.dest) aplicarEndereco(nota.infNFSe.dps.dest.endereco, resolver);
  if (nota.infNFSe.dps.interm) aplicarEndereco(nota.infNFSe.dps.interm.endereco, resolver);
  if (nota.infNFSe.ibscbs) {
    aplicar(nota.infNFSe.ibscbs.cLocalidadeIncid, resolver, (local) => {
      nota.infNFSe.ibscbs!.xLocalidadeIncid = local.nome;
      nota.infNFSe.ibscbs!.uf = local.uf;
    });
  }
  aplicar(nota.infNFSe.dps.cLocPrestacao, resolver, (local) => {
    nota.infNFSe.dps.ufPrestacao = local.uf;
  });
}

function aplicar(
  codigo: string,
  resolver: (codigo: number) => Localidade | undefined,
  atribuir: (local: Localidade) => void,
): void {
  if (codigo.trim() === "") return;
  const numerico = Number(codigo);
  if (!Number.isInteger(numerico)) return;
  const local = resolver(numerico);
  if (local) atribuir(local);
}

function aplicarEndereco(endereco: Endereco, resolver: (codigo: number) => Localidade | undefined): void {
  aplicar(endereco.codigoMunicipio, resolver, (local) => {
    endereco.municipio = local.nome;
    endereco.uf = local.uf;
  });
}

function calcularExclusoes(nota: Nfse): void {
  let total = nota.infNFSe.dps.vDescIncond + nota.infNFSe.valores.vIssqn + nota.infNFSe.valores.vCalcReeRepRes;
  total += nota.infNFSe.dps.vPis + nota.infNFSe.dps.vCofins;
  nota.exclusoesReducoesBc = total;
}

function calcularTextos(nota: Nfse): void {
  const descricao = nota.infNFSe.dps.xDescServ.trim();
  const base = montarTextoComplementar(nota);
  const linhaTributos = montarLinhaTotaisTributos(nota);
  const complementar = base === "" ? linhaTributos : `${base} | ${linhaTributos}`;

  nota.textoDescServOriginal = descricao;
  nota.textoComplOriginal = complementar;
  nota.exibicaoDescServ = truncar(descricao, MAX_DESCRICAO);
  nota.exibicaoCompl = truncarComplemento(base, linhaTributos, MAX_COMPLEMENTO);
}

function truncarComplemento(base: string, linhaTributos: string, limite: number): string {
  if (base === "") return linhaTributos;
  if ([...base].length <= limite - 3) {
    return linhaTributos === "" ? base : `${base} | ${linhaTributos}`;
  }
  const descricao = truncar(base, limite);
  return linhaTributos === "" ? descricao : `${descricao} | ${linhaTributos}`;
}

function montarTextoComplementar(nota: Nfse): string {
  const partes: string[] = [];
  const complementar = nota.infNFSe.dps.xInfComp.trim();
  const substituida = nota.infNFSe.dps.chSubstda.trim();
  if (complementar) partes.push(`Inf. Cont.: ${complementar}`);
  if (substituida) partes.push(`NFS-e Subst.: ${substituida}`);
  return partes.join(" | ");
}

function montarLinhaTotaisTributos(nota: Nfse): string {
  const dps = nota.infNFSe.dps;
  const prefixo = "Totais aproximados dos Tributos cfe. Lei nº 12.741/2012";
  if (dps.vTotTribFed > 0 || dps.vTotTribEst > 0 || dps.vTotTribMun > 0) {
    return `${prefixo}: Federais: ${formatarMoeda(dps.vTotTribFed)}; Estaduais: ${formatarMoeda(dps.vTotTribEst)}; Municipais: ${formatarMoeda(dps.vTotTribMun)};`;
  }
  if (dps.pTotTribFed > 0 || dps.pTotTribEst > 0 || dps.pTotTribMun > 0) {
    const pct = (valor: number) => `${valor.toFixed(2).replace(".", ",")} %`;
    return `${prefixo}: Federais: ${pct(dps.pTotTribFed)}; Estaduais: ${pct(dps.pTotTribEst)}; Municipais: ${pct(dps.pTotTribMun)};`;
  }
  return `${prefixo}: Federais: R$ 0,00; Estaduais: R$ 0,00; Municipais: R$ 0,00;`;
}
