import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PDFDocument, StandardFonts, degrees, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { toBuffer } from "qrcode";
import type { DocumentoDanfse, SecaoParte } from "../domain/documento.js";

const CM = 72 / 2.54;
const PAGINA_LARGURA = 595.28;
const PAGINA_ALTURA = 841.89;
const cm = (valor: number) => valor * CM;
const yDoTopo = (topoCm: number) => PAGINA_ALTURA - topoCm * CM;

const ESQUERDA = 0.3;
const COL2 = 5.41;
const COL3 = 10.51;
const COL4 = 15.62;
const DIREITA = 20.7;
const LIMITES = [ESQUERDA, COL2, COL3, COL4, DIREITA];
const PRETO = rgb(0, 0, 0);
const CINZA = rgb(0.9490196078, 0.9490196078, 0.9490196078);
const VERMELHO = rgb(1, 0, 0);
// Folio soma 0,19×tamanho ao ascent. O ascent do pdf-lib fica ~0,207×tamanho acima do Folio.
const AJUSTE_BASE = 0.19 - 0.207;

const ALTURA_PARTE = 1.94;
const ALTURA_PARTE_OCULTA = 0.4;
const ALTURA_MUNICIPAL = 2.59;
const ALTURA_MUNICIPAL_OCULTA = 0.32;
const TOPO_TOMADOR = 6.92;
const TOPO_SERVICO_BASE = 12.74;
const TOPO_MUNICIPAL_BASE = 14.43;
const TOPO_FEDERAL_BASE = 17.02;
const TOPO_IBS_BASE = 18.32;
const TOPO_TOTAIS_BASE = 20.9;
const TOPO_COMPLEMENTO_BASE = 22.27;
const PASSO_LINHA = (7 * 1.2) / CM;
const PASSO_COMPLEMENTO = (6.5 * 1.2) / CM;

interface Layout {
  tomador: number;
  destinatario: number;
  intermediario: number;
  servico: number;
  municipal: number;
  federal: number;
  ibs: number;
  totais: number;
  complemento: number;
}

interface Ctx {
  pdf: PDFDocument;
  pagina: PDFPage;
  regular: PDFFont;
  negrito: PDFFont;
}

export async function renderizarPdf(documento: DocumentoDanfse): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const pagina = pdf.addPage([PAGINA_LARGURA, PAGINA_ALTURA]);
  const ctx: Ctx = {
    pdf,
    pagina,
    regular: await pdf.embedFont(StandardFonts.Helvetica),
    negrito: await pdf.embedFont(StandardFonts.HelveticaBold),
  };
  const layout = montarLayout(documento);
  const descricao = documento.descricaoServico || "-";
  const complemento = documento.informacoesComplementares || "-";
  const linhasDescricao = Math.max(1, contarLinhas(ctx.regular, descricao, larguraCorpo() - 3, 7));
  const linhasComplemento = Math.max(1, contarLinhas(ctx.regular, complemento, larguraCorpo() - 3, 6.5));
  const alocacao = alocarTexto(layout, documento.canhotoVisivel, linhasDescricao, linhasComplemento);

  await desenharCabecalho(ctx, documento);
  await desenharAcesso(ctx, documento);
  desenharPartes(ctx, documento, layout);
  desenharServico(ctx, documento, layout, descricao, alocacao.linhasDescricao);
  desenharTributos(ctx, documento, layout, alocacao.deslocamento);
  desenharTotais(ctx, documento, layout, alocacao.deslocamento);
  desenharComplemento(ctx, complemento, layout, alocacao.deslocamento, alocacao.linhasComplemento);
  desenharCanhoto(ctx, documento);
  desenharMoldura(ctx);
  desenharMarcaDagua(ctx, documento.marcaDagua);

  return pdf.save();
}

function montarLayout(documento: DocumentoDanfse): Layout {
  const altura = (visivel: boolean) => (visivel ? ALTURA_PARTE : ALTURA_PARTE_OCULTA);
  const tomador = TOPO_TOMADOR;
  const destinatario = tomador + altura(documento.tomador.visivel);
  const intermediario = destinatario + altura(documento.destinatario.visivel);
  const servico = intermediario + altura(documento.intermediario.visivel);
  const municipal = servico + (TOPO_MUNICIPAL_BASE - TOPO_SERVICO_BASE);
  const federal = municipal + (documento.municipalVisivel ? ALTURA_MUNICIPAL : ALTURA_MUNICIPAL_OCULTA);
  const ibs = federal + (TOPO_IBS_BASE - TOPO_FEDERAL_BASE);
  const totais = ibs + (TOPO_TOTAIS_BASE - TOPO_IBS_BASE);
  const complemento = totais + (TOPO_COMPLEMENTO_BASE - TOPO_TOTAIS_BASE);
  return { tomador, destinatario, intermediario, servico, municipal, federal, ibs, totais, complemento };
}

function alocarTexto(layout: Layout, canhoto: boolean, descricao: number, complemento: number): {
  linhasDescricao: number;
  linhasComplemento: number;
  deslocamento: number;
} {
  const reserva = Math.min(Math.max(complemento, 1), 12);
  const limite = canhoto ? 28.1 : 28.77;
  const disponivel = Math.max(0, limite - (layout.complemento + 0.41) - 0.1);
  let linhasDescricao = Math.max(descricao, 1);
  const extra = (linhasDescricao - 1) * PASSO_LINHA;
  if (extra + reserva * PASSO_COMPLEMENTO > disponivel) {
    const maximoExtra = Math.max(0, disponivel - reserva * PASSO_COMPLEMENTO);
    linhasDescricao = Math.min(linhasDescricao, 1 + Math.floor(maximoExtra / PASSO_LINHA + 1e-9));
  }
  const deslocamento = (linhasDescricao - 1) * PASSO_LINHA;
  const topoConteudo = layout.complemento + 0.41 + deslocamento;
  const linhas = Math.floor((limite - topoConteudo - 0.1) / PASSO_COMPLEMENTO + 1e-9);
  return { linhasDescricao, linhasComplemento: Math.max(1, linhas), deslocamento };
}

async function desenharCabecalho(ctx: Ctx, documento: DocumentoDanfse): Promise<void> {
  retangulo(ctx, cm(ESQUERDA), yDoTopo(0.3 + 1.16), cm(20.4), cm(1.16), CINZA, true);
  const logo = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "assets", "logo-nfse.png"));
  const imagem = await ctx.pdf.embedPng(logo);
  ctx.pagina.drawImage(imagem, { x: cm(0.49), y: yDoTopo(0.44 + 0.85), width: cm(4), height: cm(0.85) });
  centralizar(ctx, "DANFSe v2.0", cm(5.41), 0.35, cm(10.19), 9, ctx.negrito);
  centralizar(ctx, "Documento Auxiliar da NFS-e", cm(5.41), 0.65, cm(10.19), 9, ctx.negrito);
  if (documento.tipoAmbiente === "Homologação") {
    centralizar(ctx, "NFS-e SEM VALIDADE JURÍDICA", cm(5.41), 0.95, cm(10.19), 9, ctx.negrito, VERMELHO);
  }
  texto(ctx, `Município: ${documento.municipio} - ${documento.uf}`, cm(COL4), 0.45, 8, ctx.regular);
  texto(ctx, `Ambiente Gerador: ${documento.ambienteGerador}`, cm(COL4), 0.97, 6, ctx.regular);
  texto(ctx, `Tipo de Ambiente: ${documento.tipoAmbiente}`, cm(COL4), 1.22, 6, ctx.regular);
  linhaH(ctx, 1.48);
}

async function desenharAcesso(ctx: Ctx, documento: DocumentoDanfse): Promise<void> {
  celula(ctx, cm(ESQUERDA), 1.48, 15.3, "CHAVE DE ACESSO DA NFS-E", documento.chaveAcesso, 7, 7, 0, 0.3);
  if (documento.qrcode) {
    try {
      const png = await toBuffer(documento.qrcode, { type: "png", margin: 0, width: 180 });
      const imagem = await ctx.pdf.embedPng(png);
      ctx.pagina.drawImage(imagem, { x: cm(17.39), y: yDoTopo(1.58 + 1.9), width: cm(1.9), height: cm(1.9) });
    } catch {
      // A nota continua válida quando o QR não pode ser desenhado.
    }
  }
  const frases = [
    "A autenticidade desta NFS-e pode ser verificada",
    "pela leitura deste código QR ou pela consulta da",
    "chave de acesso no portal nacional da NFS-e",
  ];
  const qrTextoX = 17.39 + (1.9 - 4.72) / 2;
  frases.forEach((frase, indice) => texto(ctx, frase, cm(qrTextoX), 3.53 + indice * 0.21, 6, ctx.regular));
  celula(ctx, coluna(0), 2.27, largura(0, 1), "NÚMERO DA NFS-E", documento.numeroNfse, 7, 7, 0, 0.3);
  celula(ctx, coluna(1), 2.27, largura(1, 1), "COMPETÊNCIA DA NFS-E", documento.competencia, 7, 7, 0, 0.3);
  celula(ctx, coluna(2), 2.27, largura(2, 1), "DATA E HORA DA EMISSÃO DA NFS-E", documento.emissaoNfse, 7, 7, 0, 0.3);
  celula(ctx, coluna(0), 2.96, largura(0, 1), "NÚMERO DA DPS", documento.numeroDps, 7, 7, 0, 0.3);
  celula(ctx, coluna(1), 2.96, largura(1, 1), "SÉRIE DA DPS", documento.serieDps, 7, 7, 0, 0.3);
  celula(ctx, coluna(2), 2.96, largura(2, 1), "DATA E HORA DA EMISSÃO DA DPS", documento.emissaoDps, 7, 7, 0, 0.3);
}

function desenharPartes(ctx: Ctx, documento: DocumentoDanfse, layout: Layout): void {
  celula(ctx, cm(ESQUERDA), 3.65, COL2 - ESQUERDA, "EMITENTE DA NFS-e", documento.tipoEmitente, 7, 7, 0.06, 0.36, true, 0.015, 0.675);
  celula(ctx, cm(COL2), 3.65, COL3 - COL2, "SITUAÇÃO DA NFS-e", documento.situacao, 7, 7, 0.06, 0.36);
  celula(ctx, cm(COL3), 3.65, COL4 - COL3, "FINALIDADE", documento.finalidade, 7, 7, 0.06, 0.36);
  desenharParte(ctx, 4.34, "PRESTADOR / FORNECEDOR", documento.emitente, "prestador");
  desenharParteOuAviso(ctx, layout.tomador, "TOMADOR / ADQUIRENTE", documento.tomador, "tomador");
  desenharParteOuAviso(ctx, layout.destinatario, "DESTINATÁRIO DA OPERAÇÃO", documento.destinatario, "destinatario");
  desenharParteOuAviso(ctx, layout.intermediario, "INTERMEDIÁRIO DA OPERAÇÃO", documento.intermediario, "intermediario");
}

function desenharParteOuAviso(ctx: Ctx, topo: number, titulo: string, parte: SecaoParte, variante: "tomador" | "destinatario" | "intermediario"): void {
  if (!parte.visivel) {
    aviso(ctx, topo, parte.mensagem, ALTURA_PARTE_OCULTA);
    return;
  }
  desenharParte(ctx, topo, titulo, parte, variante);
}

function desenharParte(ctx: Ctx, topo: number, titulo: string, parte: SecaoParte, variante: string): void {
  secao(ctx, topo, titulo, 0.63);
  const colunasDocumento = variante === "destinatario" ? 2 : 1;
  campo(ctx, coluna(1), topo, largura(1, colunasDocumento), "CNPJ / CPF / NIF", parte.cnpjCpfNif);
  if (variante !== "destinatario") campo(ctx, coluna(2), topo, largura(2, 1), "Indicador Municipal (Inscrição)", parte.inscricaoMunicipal);
  campo(ctx, coluna(3), topo, largura(3, 1), "Telefone", parte.telefone);
  campo(ctx, coluna(0), topo + 0.64, largura(0, 2), "Nome / Nome Empresarial", parte.nome);
  campo(ctx, coluna(2), topo + 0.64, largura(2, 1), "Município / Sigla UF", parte.municipioUf);
  campo(ctx, coluna(3), topo + 0.64, largura(3, 1), "Código IBGE / CEP", parte.codigoIbgeCep);
  campo(ctx, coluna(0), topo + 1.28, largura(0, 2), "Endereço", parte.endereco);
  campo(ctx, coluna(2), topo + 1.28, largura(2, 2), "E-mail", parte.email);
  if (variante === "prestador") {
    campo(ctx, coluna(0), topo + 1.92, largura(0, 2), "Simples Nacional na Data de Competência", parte.simplesNacional);
    campo(ctx, coluna(2), topo + 1.92, largura(2, 2), "Regime de Apuração Tributária pelo SN", parte.regimeApuracaoSn);
  }
}

function desenharServico(ctx: Ctx, documento: DocumentoDanfse, layout: Layout, descricao: string, linhas: number): void {
  const topo = layout.servico;
  secao(ctx, topo, "SERVIÇO PRESTADO", 0.63);
  campo(ctx, coluna(1), topo, largura(1, 1), "Código de Tributação Nacional / Municipal", documento.codigoTributacao);
  campo(ctx, coluna(2), topo, largura(2, 1), "Código da NBS", documento.codigoNbs);
  campo(ctx, coluna(3), topo, largura(3, 1), "Local da Prestação / Sigla UF / País", documento.localPrestacao);
  texto(ctx, ajustar(ctx.regular, documento.descricaoTributo, 7, larguraCorpo() - cm(0.15)), cm(ESQUERDA) + cm(0.08), topo + 0.65, 7, ctx.regular);
  variasLinhas(ctx, cm(ESQUERDA), topo + 1.05, larguraCorpo(), "Descrição do Serviço", descricao, 7, linhas);
}

function desenharTributos(ctx: Ctx, documento: DocumentoDanfse, layout: Layout, deslocamento: number): void {
  const municipal = layout.municipal + deslocamento;
  if (!documento.municipalVisivel) aviso(ctx, municipal, documento.mensagemMunicipal, ALTURA_MUNICIPAL_OCULTA);
  else {
    secao(ctx, municipal, "TRIBUTAÇÃO MUNICIPAL (ISSQN)", 0.63);
    campo(ctx, coluna(1), municipal, largura(1, 1), "Tipo de Tributação do ISSQN", documento.tribIssqn);
    campo(ctx, coluna(2), municipal, largura(2, 2), "Município / Sigla UF / País de Incidência do ISSQN", documento.municipioIncidencia);
    campo(ctx, coluna(0), municipal + 0.65, largura(0, 1), "Regime Especial de Tributação do ISSQN", documento.regimeEspecialIssqn);
    campo(ctx, coluna(1), municipal + 0.65, largura(1, 1), "Tipo de Imunidade do ISSQN", documento.imunidadeIssqn);
    campo(ctx, coluna(2), municipal + 0.65, largura(2, 1), "Suspensão da Exigibilidade do ISSQN", documento.suspensaoIssqn);
    campo(ctx, coluna(3), municipal + 0.65, largura(3, 1), "Número Processo Suspensão", documento.processoSuspensao);
    campo(ctx, coluna(0), municipal + 1.3, largura(0, 1), "Benefício Municipal", documento.beneficioMunicipal);
    campo(ctx, coluna(1), municipal + 1.3, largura(1, 1), "Cálculo do BM", documento.calculoBm);
    campo(ctx, coluna(2), municipal + 1.3, largura(2, 1), "Total Deduções/Reduções", documento.totalDeducoes);
    campo(ctx, coluna(3), municipal + 1.3, largura(3, 1), "Desconto Incondicionado", documento.descontoIncondMunicipal);
    campo(ctx, coluna(0), municipal + 1.95, largura(0, 1), "BC ISSQN", documento.bcIssqn);
    campo(ctx, coluna(1), municipal + 1.95, largura(1, 1), "Alíquota Aplicada", documento.aliquotaIssqn);
    campo(ctx, coluna(2), municipal + 1.95, largura(2, 1), "Retenção do ISSQN", documento.retencaoIssqn);
    campo(ctx, coluna(3), municipal + 1.95, largura(3, 1), "ISSQN Apurado", documento.issqnApurado);
  }

  const federal = layout.federal + deslocamento;
  secao(ctx, federal, "TRIBUTAÇÃO FEDERAL (EXCETO CBS)", 0.63);
  campo(ctx, coluna(1), federal, largura(1, 1), "IRRF", documento.irrf);
  campo(ctx, coluna(2), federal, largura(2, 1), "Contribuição Previdenciária - Retida", documento.contribuicaoPrevidenciaria);
  campo(ctx, coluna(3), federal, largura(3, 1), "Contribuições Sociais - Retidas", documento.contribuicoesSociais);
  if (documento.exibirPisCofins) {
    campo(ctx, coluna(0), federal + 0.65, largura(0, 1), "PIS - Débito Apuração Própria", documento.pis);
    campo(ctx, coluna(1), federal + 0.65, largura(1, 1), "COFINS - Débito Apuração Própria", documento.cofins);
    campo(ctx, coluna(2), federal + 0.65, largura(2, 2), "Descrição Contrib. Sociais - Retidas", documento.descricaoContribuicoes);
  }

  const ibs = layout.ibs + deslocamento;
  secao(ctx, ibs, "TRIBUTAÇÃO IBS / CBS", 0.63);
  campo(ctx, coluna(1), ibs, largura(1, 1), "CST / cClassTrib", documento.cstClassTrib);
  campo(ctx, coluna(2), ibs, largura(2, 2), "Indicador de Operação / Código IBGE Incidência / Município Incidência / Sigla UF", documento.indicadorOperacao);
  campo(ctx, coluna(0), ibs + 0.64, largura(0, 1), "Exclusões e Reduções da Base de Cálculo", documento.exclusoesBc);
  campo(ctx, coluna(1), ibs + 0.64, largura(1, 1), "Base de Cálculo Após Exclusões e Reduções", documento.bcPosExclusoes);
  campo(ctx, coluna(2), ibs + 0.64, largura(2, 1), "Red. Alíquota IBS / Red. Alíquota CBS", documento.reducaoAliquotas);
  campo(ctx, coluna(3), ibs + 0.64, largura(3, 1), "Alíquota IBS UF / IBS Mun", documento.aliquotaIbs);
  campo(ctx, coluna(0), ibs + 1.29, largura(0, 1), "Alíq. Efetiva Municipal - IBS", documento.aliquotaEfetivaMunicipalIbs);
  campo(ctx, coluna(1), ibs + 1.29, largura(1, 1), "Valor Apurado Municipal - IBS", documento.valorMunicipalIbs);
  campo(ctx, coluna(2), ibs + 1.29, largura(2, 1), "Alíq. Efetiva Estadual - IBS", documento.aliquotaEfetivaEstadualIbs);
  campo(ctx, coluna(3), ibs + 1.29, largura(3, 1), "Valor Apurado Estadual - IBS", documento.valorEstadualIbs);
  campo(ctx, coluna(0), ibs + 1.94, largura(0, 1), "Valor Total Apurado - IBS", documento.valorTotalIbs);
  campo(ctx, coluna(1), ibs + 1.94, largura(1, 1), "Alíquota - CBS", documento.aliquotaCbs);
  campo(ctx, coluna(2), ibs + 1.94, largura(2, 1), "Alíquota Efetiva - CBS", documento.aliquotaEfetivaCbs);
  campo(ctx, coluna(3), ibs + 1.94, largura(3, 1), "Valor Total Apurado - CBS", documento.valorTotalCbs);
}

function desenharTotais(ctx: Ctx, documento: DocumentoDanfse, layout: Layout, deslocamento: number): void {
  const topo = layout.totais + deslocamento;
  secao(ctx, topo, "VALOR TOTAL DA NFS-E", 0.67);
  campo(ctx, coluna(1), topo, largura(1, 1), "VALOR DA OPERAÇÃO / SERVIÇO", documento.valorServico);
  campo(ctx, coluna(2), topo, largura(2, 1), "Desconto Incondicionado", documento.descontoIncond);
  campo(ctx, coluna(3), topo, largura(3, 1), "Desconto Condicionado", documento.descontoCond);
  campo(ctx, coluna(0), topo + 0.69, largura(0, 1), "Total das Retenções (ISSQN / Federais)", documento.totalRetencoes);
  campo(ctx, coluna(1), topo + 0.69, largura(1, 1), "VALOR LÍQUIDO DA NFS-e", documento.valorLiquido);
  campo(ctx, coluna(2), topo + 0.69, largura(2, 1), "Total do IBS/CBS", documento.totalIbsCbs);
  campo(ctx, coluna(3), topo + 0.69, largura(3, 1), "VALOR LÍQUIDO DA NFS-e + IBS/CBS", documento.valorLiquidoIbsCbs, true);
}

function desenharComplemento(ctx: Ctx, conteudo: string, layout: Layout, deslocamento: number, linhas: number): void {
  const topo = layout.complemento + deslocamento;
  titulo(ctx, topo, "INFORMAÇÕES COMPLEMENTARES", 0.39, false);
  variasLinhas(ctx, cm(ESQUERDA), topo + 0.41, larguraCorpo(), "", conteudo, 6.5, linhas);
}

function desenharCanhoto(ctx: Ctx, documento: DocumentoDanfse): void {
  if (!documento.canhotoVisivel) return;
  linhaH(ctx, 28.1);
  linhaH(ctx, 28.77);
  for (const x of [0.3, COL2, COL3, 20.7]) linhaV(ctx, x, 28.1, 28.77);
  texto(ctx, "DATA CIENTIFICAÇÃO:", cm(ESQUERDA) + 2, 28.17, 6, ctx.negrito);
  texto(ctx, "IDENTIFICAÇÃO E ASSINATURA", cm(COL2) + 2, 28.17, 6, ctx.negrito);
  texto(ctx, "Nº NFS-e / CHAVE NFS-e", cm(COL3) + 2, 28.17, 6, ctx.negrito);
  variasLinhas(ctx, cm(COL3) + 2, 28.17, cm(DIREITA) - cm(COL3), "", `${documento.numeroNfse} / ${documento.chaveAcesso}`, 6.5, 2, false);
}

function desenharMoldura(ctx: Ctx): void {
  ctx.pagina.drawRectangle({
    x: cm(0.15),
    y: yDoTopo(29.55),
    width: cm(20.85 - 0.15),
    height: cm(29.55 - 0.15),
    borderColor: PRETO,
    borderWidth: 1,
  });
}

function desenharMarcaDagua(ctx: Ctx, marca: string): void {
  if (!marca) return;
  const tamanho = 60;
  const largura = ctx.negrito.widthOfTextAtSize(marca, tamanho);
  ctx.pagina.drawText(marca, {
    x: (PAGINA_LARGURA - largura) / 2,
    y: PAGINA_ALTURA / 2,
    size: tamanho,
    font: ctx.negrito,
    color: rgb(0.35, 0.35, 0.35),
    opacity: 0.35,
    rotate: degrees(45),
  });
}

function secao(ctx: Ctx, topo: number, nome: string, altura: number): void {
  titulo(ctx, topo, nome, altura, true);
}

function titulo(ctx: Ctx, topo: number, nome: string, altura: number, sombreado: boolean): void {
  if (sombreado) retangulo(ctx, cm(ESQUERDA), yDoTopo(topo + altura), cm(COL2 - ESQUERDA), cm(altura), CINZA, true);
  texto(ctx, nome, cm(ESQUERDA) + cm(0.08), topo + 0.07, 7, ctx.negrito);
  linhaH(ctx, topo);
}

function aviso(ctx: Ctx, topo: number, mensagem: string, altura: number): void {
  linhaH(ctx, topo);
  linhaH(ctx, topo + altura);
  const largura = larguraCorpo() - 2;
  centralizar(ctx, ajustar(ctx.regular, mensagem, 7.5, largura), cm(ESQUERDA) + 1, topo + (altura - 7.5 / CM) / 2, largura, 7.5, ctx.regular);
}

function campo(ctx: Ctx, x: number, topo: number, larguraCm: number, rotulo: string, valor: string, sombreado = false): void {
  celula(ctx, x, topo, larguraCm, rotulo, valor, 6, 7, 0, 0.3, sombreado, 0.015, 0.625);
}

function celula(
  ctx: Ctx,
  x: number,
  topo: number,
  larguraCm: number,
  rotulo: string,
  valor: string,
  tamanhoRotulo: number,
  tamanhoValor: number,
  offsetRotulo: number,
  offsetValor: number,
  sombreado = false,
  sombraTopo = 0,
  sombraAltura = 0,
): void {
  if (sombreado) retangulo(ctx, x, yDoTopo(topo + sombraTopo + sombraAltura), cm(larguraCm), cm(sombraAltura), CINZA, true);
  const larguraTexto = cm(larguraCm) - cm(0.16);
  texto(ctx, ajustar(ctx.negrito, rotulo, tamanhoRotulo, larguraTexto), x + cm(0.08), topo + offsetRotulo, tamanhoRotulo, ctx.negrito);
  texto(ctx, ajustar(ctx.regular, valor || "-", tamanhoValor, larguraTexto), x + cm(0.08), topo + offsetValor, tamanhoValor, ctx.regular);
}

function variasLinhas(
  ctx: Ctx,
  x: number,
  topo: number,
  larguraPt: number,
  rotulo: string,
  valor: string,
  tamanho: number,
  maximo: number,
  recuar = true,
): void {
  const recuo = recuar ? cm(0.08) : 0;
  if (rotulo) texto(ctx, rotulo, x + recuo, topo, 6, ctx.negrito);
  const linhas = quebrar(ctx.regular, valor, tamanho, larguraPt - 2 * recuo, maximo);
  linhas.forEach((linha, indice) => texto(ctx, linha, x + recuo, topo + 0.3 + indice * ((tamanho * 1.2) / CM), tamanho, ctx.regular));
}

function texto(ctx: Ctx, valor: string, x: number, topo: number, tamanho: number, fonte: PDFFont, cor = PRETO): void {
  ctx.pagina.drawText(valor, { x, y: base(fonte, topo, tamanho), size: tamanho, font: fonte, color: cor });
}

function centralizar(ctx: Ctx, valor: string, x: number, topo: number, larguraPt: number, tamanho: number, fonte: PDFFont, cor = PRETO): void {
  const inicio = x + Math.max(0, (larguraPt - fonte.widthOfTextAtSize(valor, tamanho)) / 2);
  texto(ctx, valor, inicio, topo, tamanho, fonte, cor);
}

function base(fonte: PDFFont, topo: number, tamanho: number): number {
  return yDoTopo(topo) - fonte.heightAtSize(tamanho) - tamanho * AJUSTE_BASE;
}

function linhaH(ctx: Ctx, topo: number): void {
  const y = yDoTopo(topo);
  ctx.pagina.drawLine({ start: { x: cm(ESQUERDA), y }, end: { x: cm(DIREITA), y }, thickness: 0.5, color: PRETO });
}

function linhaV(ctx: Ctx, xCm: number, topo: number, baseCm: number): void {
  ctx.pagina.drawLine({
    start: { x: cm(xCm), y: yDoTopo(topo) },
    end: { x: cm(xCm), y: yDoTopo(baseCm) },
    thickness: 0.5,
    color: PRETO,
  });
}

function retangulo(ctx: Ctx, x: number, y: number, largura: number, altura: number, cor: ReturnType<typeof rgb>, preenchido: boolean): void {
  ctx.pagina.drawRectangle({ x, y, width: largura, height: altura, color: preenchido ? cor : undefined, borderColor: preenchido ? undefined : cor });
}

function coluna(indice: number): number {
  return cm(LIMITES[indice] ?? 0);
}

function largura(inicio: number, quantidade: number): number {
  return (LIMITES[inicio + quantidade] ?? 0) - (LIMITES[inicio] ?? 0);
}

function larguraCorpo(): number {
  return cm(DIREITA - ESQUERDA);
}

function contarLinhas(fonte: PDFFont, valor: string, larguraPt: number, tamanho: number): number {
  return quebrar(fonte, valor, tamanho, larguraPt, 80).length;
}

function quebrar(fonte: PDFFont, valor: string, tamanho: number, larguraPt: number, maximo: number): string[] {
  const restanteInicial = valor.replace(/\s+/g, " ").trim();
  if (restanteInicial === "" || maximo <= 0) return ["-"];
  const linhas: string[] = [];
  let restante = restanteInicial;
  while (restante && linhas.length < maximo) {
    let quantidade = prefixo(fonte, restante, tamanho, larguraPt);
    if (quantidade <= 0) break;
    let parte = restante.slice(0, quantidade).trim();
    if (quantidade < restante.length) {
      const quebra = Math.max(parte.lastIndexOf(" "), parte.lastIndexOf("\n"));
      if (quebra > 0) parte = parte.slice(0, quebra).trim();
    }
    if (parte === "") break;
    if (linhas.length === maximo - 1 && parte.length < restante.trim().length) parte = ajustar(fonte, parte, tamanho, larguraPt);
    linhas.push(parte);
    restante = restante.slice(parte.length).trim();
  }
  return linhas.length > 0 ? linhas : ["-"];
}

function ajustar(fonte: PDFFont, valor: string, tamanho: number, larguraPt: number): string {
  if (fonte.widthOfTextAtSize(valor, tamanho) <= larguraPt) return valor;
  let menor = 0;
  let maior = valor.length;
  let melhor = "";
  while (menor <= maior) {
    const meio = Math.floor((menor + maior) / 2);
    const candidato = `${valor.slice(0, meio).trimEnd()}...`;
    if (fonte.widthOfTextAtSize(candidato, tamanho) <= larguraPt) {
      melhor = candidato;
      menor = meio + 1;
    } else {
      maior = meio - 1;
    }
  }
  return melhor === "..." ? "" : melhor;
}

function prefixo(fonte: PDFFont, valor: string, tamanho: number, larguraPt: number): number {
  if (fonte.widthOfTextAtSize(valor, tamanho) <= larguraPt) return valor.length;
  let menor = 0;
  let maior = valor.length;
  let melhor = 0;
  while (menor <= maior) {
    const meio = Math.floor((menor + maior) / 2);
    if (fonte.widthOfTextAtSize(valor.slice(0, meio), tamanho) <= larguraPt) {
      melhor = meio;
      menor = meio + 1;
    } else {
      maior = meio - 1;
    }
  }
  return melhor;
}
