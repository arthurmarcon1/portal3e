-- =====================================================================
-- 0039 — Fornecedor como cadastro, ligado ao lançamento do Conecta
--
-- Roadmap Bica (2026-12-09, prompt 1, item 1). A planilha financeira da
-- fazenda tem um fornecedor/cliente em cada linha do livro caixa — 227
-- distintos. Texto livre na descrição não serve para somar "quanto foi para
-- a cooperativa no ano"; vira cadastro.
--
-- 1. `fornecedores` — DO CLIENTE (contratante), não da organização: é o livro
--    caixa da fazenda, e o fornecedor de uma não aparece na conferência da
--    outra (decisão do gestor, 2026-12-09: plano de contas e cadastros por
--    cliente). Nome obrigatório, único por cliente sem diferença de
--    maiúscula; CPF/CNPJ opcional, só dígitos.
-- 2. `lancamentos_conecta.fornecedor_id`, opcional: tudo o que já existe
--    continua valendo sem fornecedor.
--
-- Leitura e escrita: interno com `alimentacoes`, no escopo de contrato —
-- o fornecedor é visível a quem enxerga algum contrato do cliente. Escrita
-- em policies separadas (invariante 1: nunca `for all`). Sem delete:
-- fornecedor que não se usa mais vira `inativo` (invariante 8).
-- Fora da 3e ninguém lê a tabela (invariante 10); se um dia a empresa ou o
-- produtor precisar do nome, sai por função com lista explícita.
-- =====================================================================

-- Clientes (contratantes) em que o usuário enxerga ao menos um contrato.
create or replace function app.contratantes_permitidos()
returns setof uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select distinct c.contratante_id
    from contratos c
   where c.id in (select app.contratos_permitidos())
$$;

revoke all on function app.contratantes_permitidos() from public, anon;
grant execute on function app.contratantes_permitidos() to authenticated;

create table fornecedores (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null constraint fornecedores_org_fk references organizacoes(id) on delete cascade,
  contratante_id uuid not null constraint fornecedores_contratante_fk references contratantes(id) on delete restrict,
  nome           text not null constraint fornecedores_nome_preenchido check (length(trim(nome)) > 0),
  documento      text constraint fornecedores_documento_valido
                   check (documento is null or documento ~ '^([0-9]{11}|[0-9]{14})$'),
  status         status_generico not null default 'ativo',
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now()
);

create unique index fornecedores_nome_unico on fornecedores (contratante_id, lower(trim(nome)));

comment on table fornecedores is
  'Fornecedor ou cliente que aparece no livro caixa de um cliente (contratante). Cadastro do cliente, não da organização. 0039.';
comment on column fornecedores.documento is 'CPF (11) ou CNPJ (14), só dígitos. Opcional.';

alter table fornecedores enable row level security;

create policy fornecedores_leitura on fornecedores for select to authenticated
  using (
    org_id = app.org_id() and app.tipo() = 'interno'
    and app.tem_permissao('alimentacoes', 'ver')
    and contratante_id in (select app.contratantes_permitidos())
  );

create policy fornecedores_insercao on fornecedores for insert to authenticated
  with check (
    org_id = app.org_id() and app.tipo() = 'interno'
    and app.tem_permissao('alimentacoes', 'editar')
    and contratante_id in (select app.contratantes_permitidos())
  );

create policy fornecedores_atualizacao on fornecedores for update to authenticated
  using (
    org_id = app.org_id() and app.tipo() = 'interno'
    and app.tem_permissao('alimentacoes', 'editar')
    and contratante_id in (select app.contratantes_permitidos())
  )
  with check (
    org_id = app.org_id() and app.tipo() = 'interno'
    and app.tem_permissao('alimentacoes', 'editar')
    and contratante_id in (select app.contratantes_permitidos())
  );

create trigger trg_fornecedores_atualizado_em
  before update on fornecedores
  for each row execute function app.set_atualizado_em();

alter table lancamentos_conecta
  add column fornecedor_id uuid constraint lancamentos_conecta_fornecedor_fk references fornecedores(id) on delete restrict;

comment on column lancamentos_conecta.fornecedor_id is
  'Fornecedor ou cliente do lançamento, do cadastro do mesmo cliente do contrato. Opcional. 0039.';
