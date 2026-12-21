alter table public.notas_fiscais
  drop constraint if exists notas_fiscais_cliente_cnpj_fkey;

alter table public.clientes
  alter column cnpj type varchar(14),
  alter column nome type varchar(300);

alter table public.clientes
  alter column cep type varchar(8),
  alter column logradouro type varchar(255),
  alter column numero type varchar(60),
  alter column bairro type varchar(60),
  alter column municipio type varchar(7);

alter table public.notas_fiscais
  alter column cliente_nome type varchar(300),
  alter column cliente_documento type varchar(14),
  alter column cliente_cnpj type varchar(14),
  alter column codigo_municipio type varchar(7),
  alter column codigo_servico type varchar(6),
  alter column serie type varchar(5),
  alter column descricao_servico type varchar(2000),
  alter column tomador_cep type varchar(8),
  alter column tomador_logradouro type varchar(255),
  alter column tomador_numero type varchar(60),
  alter column tomador_bairro type varchar(60),
  alter column tomador_municipio type varchar(7),
  alter column chave_acesso type varchar(50),
  alter column motivo_cancelamento type varchar(255);

alter table public.notas_fiscais
  add constraint notas_fiscais_cliente_cnpj_fkey
  foreign key (cliente_cnpj)
  references public.clientes(cnpj)
  on update cascade
  on delete set null;
