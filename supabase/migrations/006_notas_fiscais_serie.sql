alter table public.notas_fiscais
  add column if not exists serie text not null default '1';
