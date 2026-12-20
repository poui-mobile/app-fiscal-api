create table if not exists public.clientes (
  cnpj text primary key check (cnpj ~ '^\d{14}$'),
  nome text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.clientes add column if not exists cnpj text;
alter table public.clientes add column if not exists nome text;
alter table public.clientes add column if not exists created_at timestamptz not null default now();
alter table public.clientes add column if not exists updated_at timestamptz not null default now();

create unique index if not exists idx_clientes_cnpj_unique on public.clientes (cnpj);
create index if not exists idx_clientes_nome on public.clientes (nome);

alter table public.clientes enable row level security;

drop policy if exists "Permitir acesso autenticado ou service role" on public.clientes;
create policy "Permitir acesso autenticado ou service role"
  on public.clientes
  for all
  using (true)
  with check (true);

alter table public.notas_fiscais
  add column if not exists cliente_cnpj text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'notas_fiscais_cliente_cnpj_fkey'
  ) then
    alter table public.notas_fiscais
      add constraint notas_fiscais_cliente_cnpj_fkey
      foreign key (cliente_cnpj)
      references public.clientes(cnpj)
      on update cascade
      on delete set null;
  end if;
end $$;

create index if not exists idx_notas_fiscais_cliente_cnpj
  on public.notas_fiscais (cliente_cnpj);
