alter table public.notas_fiscais
  add column if not exists descricao_servico text;

alter table public.notas_fiscais
  add column if not exists tomador_cep text;

alter table public.notas_fiscais
  add column if not exists tomador_logradouro text;

alter table public.notas_fiscais
  add column if not exists tomador_numero text;

alter table public.notas_fiscais
  add column if not exists tomador_bairro text;

alter table public.notas_fiscais
  add column if not exists tomador_municipio text;
