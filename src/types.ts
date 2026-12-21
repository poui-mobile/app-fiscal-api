import { exceedsLimit, FIELD_LIMITS } from "./field-limits.js";
import { findCodigoTributacao, normalizeCodigoTributacao } from "./nfse/codigos-tributacao.js";
import { findMunicipio } from "./nfse/municipios.js";
import type { NfseEnvironmentName } from "./nfse/environments.js";

export const DOCUMENT_STATUSES = ["rascunho", "emitida", "cancelada"] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

export type FiscalItem = {
  description: string;
  quantity: number;
  unitPriceCents: number;
};

export type Cliente = {
  cnpj: string;
  nome: string;
  cep: string | null;
  logradouro: string | null;
  numero: string | null;
  bairro: string | null;
  municipio: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ClienteInput = {
  cnpj: string;
  nome: string;
  cep?: string;
  logradouro?: string;
  numero?: string;
  bairro?: string;
  municipio?: string;
};

export function isValidCpfOrCnpjDigits(digits: string): boolean {
  return digits.length === 11 || digits.length === 14;
}

export function validateClienteInput(input: ClienteInput): string | null {
  const cnpj = (input.cnpj ?? "").replace(/\D/g, "");
  if (!isValidCpfOrCnpjDigits(cnpj)) {
    return "Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido.";
  }
  if (!input.nome || input.nome.trim().length < 2) {
    return "Informe o nome ou razão social do cliente.";
  }
  if (exceedsLimit(input.nome, FIELD_LIMITS.nome)) {
    return `O nome do cliente deve ter no máximo ${FIELD_LIMITS.nome} caracteres.`;
  }
  const cep = (input.cep ?? "").replace(/\D/g, "");
  if (cep.length !== FIELD_LIMITS.cep) {
    return "Informe o CEP do cliente com 8 dígitos.";
  }
  if (!input.logradouro || input.logradouro.trim().length < 2) {
    return "Informe o logradouro do cliente.";
  }
  if (exceedsLimit(input.logradouro, FIELD_LIMITS.logradouro)) {
    return `O logradouro deve ter no máximo ${FIELD_LIMITS.logradouro} caracteres.`;
  }
  if (!input.numero || input.numero.trim().length < 1) {
    return "Informe o número do endereço do cliente.";
  }
  if (exceedsLimit(input.numero, FIELD_LIMITS.numero)) {
    return `O número deve ter no máximo ${FIELD_LIMITS.numero} caracteres.`;
  }
  if (!input.bairro || input.bairro.trim().length < 2) {
    return "Informe o bairro do cliente.";
  }
  if (exceedsLimit(input.bairro, FIELD_LIMITS.bairro)) {
    return `O bairro deve ter no máximo ${FIELD_LIMITS.bairro} caracteres.`;
  }
  const municipio = (input.municipio ?? "").replace(/\D/g, "");
  if (!findMunicipio(municipio)) {
    return "Selecione um município válido da tabela IBGE.";
  }
  return null;
}

export type FiscalDocument = {
  id: string;
  number: number;
  serie: string;
  environment: NfseEnvironmentName;
  customerName: string;
  customerTaxId: string;
  clienteCnpj: string | null;
  municipalityCode: string;
  serviceCode: string;
  serviceDescription: string | null;
  customerPostalCode: string | null;
  customerStreet: string | null;
  customerNumber: string | null;
  customerDistrict: string | null;
  customerMunicipalityCode: string | null;
  issueDate: string;
  items: FiscalItem[];
  taxRatePercent: number;
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
  status: DocumentStatus;
  chaveAcesso: string | null;
  protocolo: string | null;
  modoSimulado: boolean;
  motivoCancelamento: string | null;
  xmlTransmissao: string | null;
  xmlRetorno: string | null;
  erroTransmissao: string | null;
  createdAt: string;
  updatedAt: string;
};

export type DocumentInput = {
  number?: number;
  serie?: string;
  customerName: string;
  customerTaxId: string;
  municipalityCode?: string;
  serviceCode?: string;
  serviceDescription?: string;
  customerPostalCode?: string;
  customerStreet?: string;
  customerNumber?: string;
  customerDistrict?: string;
  customerMunicipalityCode?: string;
  issueDate: string;
  taxRatePercent: number;
  items: { description: string; quantity: number; unitPrice: number }[];
};

export function toCents(amount: number) {
  return Math.round(amount * 100);
}

export function calculateTotals(
  items: Pick<FiscalItem, "quantity" | "unitPriceCents">[],
  taxRatePercent: number,
) {
  const subtotalCents = items.reduce(
    (sum, item) => sum + Math.round(item.quantity * item.unitPriceCents),
    0,
  );
  const taxCents = Math.round((subtotalCents * taxRatePercent) / 100);
  return { subtotalCents, taxCents, totalCents: subtotalCents + taxCents };
}

export function validateDocumentInput(input: DocumentInput): string | null {
  if (!input.customerName || input.customerName.trim().length < 2) {
    return "Informe o nome ou razão social do tomador.";
  }
  if (exceedsLimit(input.customerName, FIELD_LIMITS.nome)) {
    return `O nome do tomador deve ter no máximo ${FIELD_LIMITS.nome} caracteres.`;
  }

  const taxId = (input.customerTaxId ?? "").replace(/\D/g, "");
  if (taxId.length !== 11 && taxId.length !== 14) {
    return "CPF deve ter 11 dígitos e CNPJ deve ter 14 dígitos.";
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.issueDate ?? "")) {
    return "Informe uma data de emissão válida (AAAA-MM-DD).";
  }

  const municipality = (input.municipalityCode ?? "3547809").replace(/\D/g, "");
  if (!findMunicipio(municipality)) {
    return "Selecione um município do prestador válido da tabela IBGE.";
  }

  const serie = (input.serie ?? "1").replace(/\D/g, "");
  if (serie && (serie.length > FIELD_LIMITS.serie || !/^[0-9]{1,5}$/.test(serie))) {
    return `A série da DPS deve ter no máximo ${FIELD_LIMITS.serie} dígitos.`;
  }

  const serviceCode = normalizeCodigoTributacao(input.serviceCode);
  if (!findCodigoTributacao(serviceCode)) {
    return "Selecione um código de tributação nacional válido da lista oficial da NFS-e.";
  }

  if (!input.serviceDescription || input.serviceDescription.trim().length < 5) {
    return "Informe a descrição do serviço prestado.";
  }
  if (exceedsLimit(input.serviceDescription, FIELD_LIMITS.descricaoServico)) {
    return `A descrição do serviço deve ter no máximo ${FIELD_LIMITS.descricaoServico} caracteres.`;
  }

  const cep = (input.customerPostalCode ?? "").replace(/\D/g, "");
  if (cep.length !== FIELD_LIMITS.cep) {
    return "Informe o CEP do tomador com 8 dígitos.";
  }
  if (!input.customerStreet || input.customerStreet.trim().length < 2) {
    return "Informe o logradouro do tomador.";
  }
  if (exceedsLimit(input.customerStreet, FIELD_LIMITS.logradouro)) {
    return `O logradouro do tomador deve ter no máximo ${FIELD_LIMITS.logradouro} caracteres.`;
  }
  if (!input.customerNumber || input.customerNumber.trim().length < 1) {
    return "Informe o número do endereço do tomador.";
  }
  if (exceedsLimit(input.customerNumber, FIELD_LIMITS.numero)) {
    return `O número do tomador deve ter no máximo ${FIELD_LIMITS.numero} caracteres.`;
  }
  if (!input.customerDistrict || input.customerDistrict.trim().length < 2) {
    return "Informe o bairro do tomador.";
  }
  if (exceedsLimit(input.customerDistrict, FIELD_LIMITS.bairro)) {
    return `O bairro do tomador deve ter no máximo ${FIELD_LIMITS.bairro} caracteres.`;
  }
  const tomaMunicipio = (input.customerMunicipalityCode ?? "").replace(/\D/g, "");
  if (!findMunicipio(tomaMunicipio)) {
    return "Selecione um município do tomador válido da tabela IBGE.";
  }

  if (
    !Number.isFinite(input.taxRatePercent) ||
    input.taxRatePercent < 0 ||
    input.taxRatePercent > 100
  ) {
    return "A alíquota deve estar entre 0% e 100%.";
  }

  if (!Array.isArray(input.items) || input.items.length === 0) {
    return "Adicione pelo menos um item de serviço.";
  }

  for (const item of input.items) {
    if (!item.description || item.description.trim().length === 0) {
      return "Todos os itens precisam de descrição.";
    }
    if (exceedsLimit(item.description, FIELD_LIMITS.descricaoItem)) {
      return `A descrição de cada item deve ter no máximo ${FIELD_LIMITS.descricaoItem} caracteres.`;
    }
    if (!Number.isFinite(item.quantity) || item.quantity <= 0) {
      return "A quantidade de cada item deve ser maior que zero.";
    }
    if (!Number.isFinite(item.unitPrice) || item.unitPrice < 0) {
      return "O valor unitário de cada item não pode ser negativo.";
    }
  }

  return null;
}
