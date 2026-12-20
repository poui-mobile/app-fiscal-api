create table if not exists public.configuracoes (
  chave text primary key,
  valor jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.configuracoes enable row level security;

drop policy if exists "Permitir acesso autenticado ou service role" on public.configuracoes;
create policy "Permitir acesso autenticado ou service role"
  on public.configuracoes
  for all
  using (true)
  with check (true);
