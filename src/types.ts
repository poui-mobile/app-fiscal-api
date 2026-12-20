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
  createdAt: string;
  updatedAt: string;
};

export type ClienteInput = {
  cnpj: string;
  nome: string;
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

  const taxId = (input.customerTaxId ?? "").replace(/\D/g, "");
  if (taxId.length !== 11 && taxId.length !== 14) {
    return "CPF deve ter 11 dígitos e CNPJ deve ter 14 dígitos.";
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.issueDate ?? "")) {
    return "Informe uma data de emissão válida (AAAA-MM-DD).";
  }

  const municipality = (input.municipalityCode ?? "3550308").replace(/\D/g, "");
  if (municipality.length !== 7) {
    return "O código IBGE do município deve ter 7 dígitos.";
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
    if (!Number.isFinite(item.quantity) || item.quantity <= 0) {
      return "A quantidade de cada item deve ser maior que zero.";
    }
    if (!Number.isFinite(item.unitPrice) || item.unitPrice < 0) {
      return "O valor unitário de cada item não pode ser negativo.";
    }
  }

  return null;
}
