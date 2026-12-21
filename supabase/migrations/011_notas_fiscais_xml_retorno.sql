alter table public.notas_fiscais
  add column if not exists xml_retorno text;
