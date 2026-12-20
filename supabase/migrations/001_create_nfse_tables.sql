create table if not exists public.notas_fiscais (
  id uuid primary key default gen_random_uuid(),
  numero integer not null,
  ambiente text not null check (ambiente in ('homologacao', 'producao')) default 'homologacao',
  cliente_nome text not null,
  cliente_documento text not null,
  codigo_municipio text not null default '3550308',
  codigo_servico text not null default '010101',
  data_emissao date not null,
  itens jsonb not null default '[]'::jsonb,
  aliquota_percent numeric(5,2) not null default 0,
  subtotal_cents integer not null default 0,
  imposto_cents integer not null default 0,
  total_cents integer not null default 0,
  status text not null check (status in ('rascunho', 'emitida', 'cancelada')) default 'rascunho',
  chave_acesso text,
  protocolo text,
  modo_simulado boolean not null default true,
  motivo_cancelamento text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_notas_fiscais_numero on public.notas_fiscais (numero desc);
create index if not exists idx_notas_fiscais_status on public.notas_fiscais (status);
create index if not exists idx_notas_fiscais_ambiente on public.notas_fiscais (ambiente);

alter table public.notas_fiscais enable row level security;

create policy "Permitir acesso autenticado ou service role"
  on public.notas_fiscais
  for all
  using (true)
  with check (true);
