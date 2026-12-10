-- =====================================================================
-- 0040 — Conta bancária / caixa do cliente, e o saldo de abertura do mês
--
-- Roadmap Bica (2026-12-09, prompt 1, item 2). O livro caixa da fazenda diz
-- em cada linha de onde saiu ou para onde entrou o dinheiro ("Santander",
-- "Caixa", "Aplicações"), e abre cada mês com o saldo de cada conta.
--
-- 1. `contas_bancarias` — do cliente (contratante), como `fornecedores`
--    (0039). Nome único por cliente.
-- 2. `saldos_de_abertura` — saldo de uma conta no dia 1 de um mês. Pode ser
--    negativo (conta no cheque especial). Um por conta e mês; corrigir é
--    update, com quem e quando na auditoria da Server Action.
-- 3. `lancamentos_conecta.conta_bancaria_id`, opcional.
--
-- Mesma regra de acesso dos cadastros do cliente (0039).
-- =====================================================================

create table contas_bancarias (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null constraint contas_bancarias_org_fk references organizacoes(id) on delete cascade,
  contratante_id uuid not null constraint contas_bancarias_contratante_fk references contratantes(id) on delete restrict,
  nome           text not null constraint contas_bancarias_nome_preenchido check (length(trim(nome)) > 0),
  status         status_generico not null default 'ativo',
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now()
);

create unique index contas_bancarias_nome_unico on contas_bancarias (contratante_id, lower(trim(nome)));

comment on table contas_bancarias is
  'Conta bancária ou caixa de um cliente (contratante): de onde sai e para onde entra o dinheiro do lançamento. 0040.';

alter table contas_bancarias enable row level security;

create policy contas_bancarias_leitura on contas_bancarias for select to authenticated
  using (
    org_id = app.org_id() and app.tipo() = 'interno'
    and app.tem_permissao('alimentacoes', 'ver')
    and contratante_id in (select app.contratantes_permitidos())
  );

create policy contas_bancarias_insercao on contas_bancarias for insert to authenticated
  with check (
    org_id = app.org_id() and app.tipo() = 'interno'
    and app.tem_permissao('alimentacoes', 'editar')
    and contratante_id in (select app.contratantes_permitidos())
  );

create policy contas_bancarias_atualizacao on contas_bancarias for update to authenticated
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

create trigger trg_contas_bancarias_atualizado_em
  before update on contas_bancarias
  for each row execute function app.set_atualizado_em();

-- ---------------------------------------------------------------------
-- Saldo de abertura
-- ---------------------------------------------------------------------
create table saldos_de_abertura (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null constraint saldos_de_abertura_org_fk references organizacoes(id) on delete cascade,
  conta_bancaria_id uuid not null constraint saldos_de_abertura_conta_fk references contas_bancarias(id) on delete restrict,
  competencia       date not null constraint saldos_de_abertura_competencia_mes check (extract(day from competencia) = 1),
  saldo             numeric(14, 2) not null,
  criado_em         timestamptz not null default now(),
  atualizado_em     timestamptz not null default now(),
  constraint saldos_de_abertura_um_por_mes unique (conta_bancaria_id, competencia)
);

comment on table saldos_de_abertura is
  'Saldo de uma conta bancária no dia 1 do mês. Pode ser negativo. Um por conta e mês. 0040.';

alter table saldos_de_abertura enable row level security;

-- O acesso segue o da conta: quem lê/edita a conta lê/edita o saldo dela.
create policy saldos_de_abertura_leitura on saldos_de_abertura for select to authenticated
  using (
    org_id = app.org_id() and app.tipo() = 'interno'
    and app.tem_permissao('alimentacoes', 'ver')
    and conta_bancaria_id in (
      select cb.id from contas_bancarias cb where cb.contratante_id in (select app.contratantes_permitidos())
    )
  );

create policy saldos_de_abertura_insercao on saldos_de_abertura for insert to authenticated
  with check (
    org_id = app.org_id() and app.tipo() = 'interno'
    and app.tem_permissao('alimentacoes', 'editar')
    and conta_bancaria_id in (
      select cb.id from contas_bancarias cb where cb.contratante_id in (select app.contratantes_permitidos())
    )
  );

create policy saldos_de_abertura_atualizacao on saldos_de_abertura for update to authenticated
  using (
    org_id = app.org_id() and app.tipo() = 'interno'
    and app.tem_permissao('alimentacoes', 'editar')
    and conta_bancaria_id in (
      select cb.id from contas_bancarias cb where cb.contratante_id in (select app.contratantes_permitidos())
    )
  )
  with check (
    org_id = app.org_id() and app.tipo() = 'interno'
    and app.tem_permissao('alimentacoes', 'editar')
    and conta_bancaria_id in (
      select cb.id from contas_bancarias cb where cb.contratante_id in (select app.contratantes_permitidos())
    )
  );

create trigger trg_saldos_de_abertura_atualizado_em
  before update on saldos_de_abertura
  for each row execute function app.set_atualizado_em();

alter table lancamentos_conecta
  add column conta_bancaria_id uuid
    constraint lancamentos_conecta_conta_bancaria_fk references contas_bancarias(id) on delete restrict;

comment on column lancamentos_conecta.conta_bancaria_id is
  'Conta bancária ou caixa de onde saiu (saída) ou para onde entrou (entrada) o dinheiro. Opcional. 0040.';
