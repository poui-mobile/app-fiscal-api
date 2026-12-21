const TRIBUTACAO_ISSQN: Record<number, string> = {
  1: "Operação Tributável",
  2: "Imunidade",
  3: "Exportação de Serviço",
  4: "Não Incidência",
};

const SIMPLES_NACIONAL: Record<number, string> = {
  1: "1 - Não Optante",
  2: "2 - Optante - MEI",
  3: "3 - Optante - ME/EPP",
};

const RETENCAO_ISSQN: Record<number, string> = {
  1: "Não Retido",
  2: "Retido pelo Tomador",
  3: "Retido pelo Intermediário",
};

const TIPO_EMITENTE: Record<number, string> = {
  1: "Prestador",
  2: "Tomador",
  3: "Intermediário",
};

const CSTAT: Record<string, string> = {
  "100": "NFS-e Regular",
  "101": "NFS-e Cancelada",
  "102": "NFS-e Substituída",
  "103": "NFS-e de Decisão Judicial ou Administrativa",
  "104": "NFS-e Emitida em Contingência",
  "105": "NFS-e de Ajuste",
};

const FINALIDADE: Record<number, string> = {
  0: "NFS-e regular",
  1: "NFS-e de substituição",
  2: "NFS-e de ajuste",
};

const AMBIENTE_GERADOR: Record<string, string> = {
  "1": "Ambiente de Produção",
  "2": "Ambiente de Homologação",
};

const TIPO_AMBIENTE: Record<number, string> = {
  1: "Produção",
  2: "Homologação",
};

const RETENCAO_PIS_COFINS: Record<number, string> = {
  0: "PIS/COFINS/CSLL Não Retidos",
  1: "PIS/COFINS Retidos",
  2: "PIS/COFINS Não Retidos",
  3: "PIS/COFINS/CSLL Retidos",
  4: "PIS/COFINS Retidos, CSLL Não Retido",
  5: "PIS Retido, COFINS/CSLL Não Retido",
  6: "COFINS Retido, PIS/CSLL Não Retido",
  7: "PIS Não Retido, COFINS/CSLL Retidos",
  8: "PIS/COFINS Não Retidos, CSLL Retido",
  9: "COFINS Não Retido, PIS/CSLL Retidos",
};

const REGIME_APURACAO_SN: Record<number, string> = {
  1: "1 - Regime de apuração dos tributos federais e municipal pelo SN",
  2: "2 - Regime de apuração dos tributos federais pelo SN e ISSQN por fora do SN",
};

const REGIME_ESPECIAL: Record<number, string> = {
  0: "Nenhum",
  1: "Ato Cooperado (Cooperativa)",
  2: "Estimativa",
  3: "Microempresa Municipal",
  4: "Notário ou Registrador",
  5: "Profissional Autônomo",
  6: "Sociedade de Profissionais",
  9: "Outros",
};

export function traco(valor: string | undefined): string {
  const texto = (valor ?? "").trim();
  return texto === "" ? "-" : texto;
}

export function primeiroNaoVazio(...valores: string[]): string {
  for (const valor of valores) {
    if (valor.trim() !== "") return valor.trim();
  }
  return "";
}

export function formatarMoeda(valor: number): string {
  const negativo = valor < 0;
  const [inteiro, frac] = Math.abs(valor).toFixed(2).split(".");
  const comMilhar = inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${negativo ? "-" : ""}R$ ${comMilhar},${frac}`;
}

export function formatarPercentual(valor: number | undefined): string {
  if (valor === undefined) return "-";
  return `${valor.toFixed(2).replace(".", ",")} %`;
}

export function formatarData(valor: string): string {
  const encontrado = /^(\d{4})-(\d{2})-(\d{2})/.exec(valor.trim());
  if (!encontrado) return traco(valor);
  return `${encontrado[3]}/${encontrado[2]}/${encontrado[1]}`;
}

export function formatarDataHora(valor: string): string {
  const encontrado = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})/.exec(valor.trim());
  if (!encontrado) return formatarData(valor);
  return `${encontrado[3]}/${encontrado[2]}/${encontrado[1]} ${encontrado[4]}:${encontrado[5]}:${encontrado[6]}`;
}

export function formatarDocumento(valor: string): string {
  const digitos = valor.replace(/\D/g, "");
  if (digitos.length === 14) {
    return digitos.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
  }
  if (digitos.length === 11) {
    return digitos.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
  }
  return valor.trim();
}

export function formatarCep(valor: string): string {
  const digitos = valor.replace(/\D/g, "");
  if (digitos.length !== 8) return valor.trim();
  return `${digitos.slice(0, 2)}.${digitos.slice(2, 5)}-${digitos.slice(5)}`;
}

export function formatarMoedaOuTraco(valor: number | undefined): string {
  if (valor === undefined || valor === 0) return "-";
  return formatarMoeda(valor);
}

export function formatarNumeroPercentualOuTraco(valor: number | undefined): string {
  if (valor === undefined || valor === 0) return "-";
  return valor.toFixed(2).replace(".", ",");
}

export function formatarPercentualOuTraco(valor: number | undefined): string {
  if (valor === undefined || valor === 0) return "-";
  return `${valor.toFixed(2).replace(".", ",")}%`;
}

export function formatarCodigoTributacaoNacional(valor: string): string {
  const digitos = valor.replaceAll(".", "").trim();
  if (digitos.length !== 6) return digitos;
  return `${digitos.slice(0, 2)}.${digitos.slice(2, 4)}.${digitos.slice(4)}`;
}

export function formatarNbs(valor: string): string {
  const digitos = valor.replace(/\D/g, "");
  if (digitos.length !== 9) return valor.trim();
  return `${digitos.slice(0, 1)}.${digitos.slice(1, 5)}.${digitos.slice(5, 7)}.${digitos.slice(7)}`;
}

export function codigoTributacao(nacional: string, municipal: string): string {
  const nac = nacional.trim();
  const mun = municipal.trim();
  if (nac === "") return mun;
  const formatado = formatarCodigoTributacaoNacional(nac);
  if (mun === "") return formatado;
  return `${formatado} / ${mun}`;
}

export function combinarComBarra(...valores: string[]): string {
  const partes = valores.map((valor) => traco(valor));
  if (partes.every((parte) => parte === "-")) return "-";
  return partes.join(" / ");
}

export function codigoPaisOuBr(valor: string): string {
  const texto = valor.trim();
  return texto === "" ? "BR" : texto.toUpperCase();
}

export function mapearRetencaoPisCofins(codigo: number): string {
  return RETENCAO_PIS_COFINS[codigo] ?? "-";
}

export function mapearRegimeApuracaoSn(codigo: number): string {
  return REGIME_APURACAO_SN[codigo] ?? "-";
}

export function exibirPisCofins(competencia: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(competencia)) return true;
  return competencia <= "2026-12-31";
}

export function formatarTelefone(valor: string): string {
  const digitos = valor.replace(/\D/g, "");
  if (digitos.length === 11) {
    return digitos.replace(/^(\d{2})(\d{5})(\d{4})$/, "($1) $2-$3");
  }
  if (digitos.length === 10) {
    return digitos.replace(/^(\d{2})(\d{4})(\d{4})$/, "($1) $2-$3");
  }
  return valor.trim();
}

export function montarEndereco(endereco: {
  logradouro: string;
  numero: string;
  complemento: string;
  bairro: string;
}): string {
  const partes = [endereco.logradouro, endereco.numero, endereco.complemento, endereco.bairro]
    .map((parte) => parte.trim())
    .filter((parte) => parte !== "");
  return partes.join(", ");
}

export function mapearTributacaoIssqn(codigo: number): string {
  return TRIBUTACAO_ISSQN[codigo] ?? traco(codigo ? String(codigo) : "");
}

export function mapearSimplesNacional(codigo: number): string {
  return SIMPLES_NACIONAL[codigo] ?? "-";
}

export function mapearRetencaoIssqn(codigo: number): string {
  return RETENCAO_ISSQN[codigo] ?? traco(codigo ? String(codigo) : "");
}

export function mapearTipoEmitente(codigo: number): string {
  return TIPO_EMITENTE[codigo] ?? "-";
}

export function mapearCstat(codigo: string): string {
  return CSTAT[codigo.trim()] ?? traco(codigo);
}

export function mapearFinalidade(codigo: number | undefined): string {
  if (codigo === undefined) return "-";
  return FINALIDADE[codigo] ?? String(codigo);
}

export function mapearAmbienteGerador(codigo: string): string {
  return AMBIENTE_GERADOR[codigo.trim()] ?? traco(codigo);
}

export function mapearTipoAmbiente(codigo: number): string {
  return TIPO_AMBIENTE[codigo] ?? "-";
}

export function mapearRegimeEspecial(codigo: number): string {
  return REGIME_ESPECIAL[codigo] ?? (codigo ? String(codigo) : "Nenhum");
}

export function truncar(texto: string, maximo: number): string {
  const runes = [...texto];
  if (runes.length <= maximo) return texto;
  const limite = Math.max(0, maximo - 3);
  return runes.slice(0, limite).join("").trimEnd() + "...";
}
