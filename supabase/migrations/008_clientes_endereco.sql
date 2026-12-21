alter table public.clientes add column if not exists cep varchar(8);
alter table public.clientes add column if not exists logradouro varchar(255);
alter table public.clientes add column if not exists numero varchar(60);
alter table public.clientes add column if not exists bairro varchar(60);
alter table public.clientes add column if not exists municipio varchar(7);
