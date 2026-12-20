create table if not exists public.clientes (
  cnpj text primary key check (cnpj ~ '^\d{14}$'),
  nome text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_clientes_nome on public.clientes (nome);

alter table public.clientes enable row level security;

create policy "Permitir acesso autenticado ou service role"
  on public.clientes
  for all
  using (true)
  with check (true);

alter table public.notas_fiscais
  add column if not exists cliente_cnpj text references public.clientes(cnpj)
    on update cascade
    on delete set null;

create index if not exists idx_notas_fiscais_cliente_cnpj
  on public.notas_fiscais (cliente_cnpj);
