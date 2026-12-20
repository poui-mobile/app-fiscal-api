alter table public.clientes
  drop constraint if exists clientes_cnpj_check;

alter table public.clientes
  add constraint clientes_cnpj_check
  check (cnpj ~ '^\d{11}$|^\d{14}$');
