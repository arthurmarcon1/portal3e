-- =====================================================================
-- 0042 — Plano de contas em dois níveis, por cliente
--
-- Roadmap Bica (2026-12-09, prompt 1, item 4). A rubrica do Conecta é plana
-- e da organização. A planilha da fazenda tem conta pai e subconta
-- ("Bovinos" → "Vacinas", "Sal mineral"…), e o plano é DELA: decisão do
-- gestor (2026-12-09), plano de contas por cliente.
--
-- 1. `rubricas.pai_id` — a conta pai. Dois níveis, nunca mais: a pai não
--    tem pai. A subconta herda a natureza da pai (0038), sempre.
-- 2. `rubricas.contratante_id` — de quem é o plano. NULL = rubrica da
--    organização: as que já existem continuam assim, como contas de nível 1
--    sem filhas, e valem para todo cliente que não tem plano próprio.
--    Cliente com plano próprio usa só o dele (`planoDoCliente()` no app).
-- 3. A chave deixa de ser única na organização e passa a ser única por
--    plano: (org, cliente, chave), com NULL contando como um plano só.
-- 4. Leitura: quem vê `alimentacoes` vê as rubricas da organização e as do
--    plano dos clientes do seu escopo.
-- 5. `lancamentos_conecta_do_escopo()`: `rubrica` passa a ser a CONTA (a
--    pai, quando o lançamento está numa subconta) — é por conta que os
--    painéis agrupam — e `subconta` vem no fim. Para as rubricas de hoje,
--    sem pai, nada muda: `rubrica` continua o próprio nome e `subconta` é
--    NULL. Lista explícita (invariante 10).
--
-- Rubrica continua sem policy de escrita: entra por seed ou por script de
-- importação do plano (service_role). A conferência passa a exigir rubrica
-- do plano do cliente do contrato na 0044, junto com os campos novos.
-- =====================================================================

alter table rubricas
  add column pai_id uuid constraint rubricas_pai_fk references rubricas(id) on delete restrict,
  add column contratante_id uuid constraint rubricas_contratante_fk references contratantes(id) on delete restrict,
  add constraint rubricas_pai_nao_e_ela check (pai_id is null or pai_id <> id);

comment on column rubricas.pai_id is
  'Conta pai. Dois níveis: conta (sem pai) e subconta. A subconta herda a natureza da pai. 0042.';
comment on column rubricas.contratante_id is
  'De quem é o plano de contas. NULL = da organização, vale para cliente sem plano próprio. 0042.';

alter table rubricas drop constraint rubricas_chave_unica;
alter table rubricas add constraint rubricas_chave_unica
  unique nulls not distinct (org_id, contratante_id, chave);

create index rubricas_por_pai on rubricas (pai_id) where pai_id is not null;

-- Dois níveis, mesmo plano, mesma natureza.
create or replace function app.rubrica_ao_gravar()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_pai rubricas;
begin
  if new.pai_id is not null then
    select * into v_pai from rubricas where id = new.pai_id;
    if v_pai.pai_id is not null then
      raise exception 'O plano de contas tem dois níveis: a conta pai não pode ser subconta.' using errcode = '22023';
    end if;
    if v_pai.org_id is distinct from new.org_id or v_pai.contratante_id is distinct from new.contratante_id then
      raise exception 'A subconta é do mesmo plano de contas da conta pai.' using errcode = '22023';
    end if;
    new.natureza := v_pai.natureza;
  end if;
  -- Quem já é pai não vira subconta.
  if new.pai_id is not null and tg_op = 'UPDATE' and exists (select 1 from rubricas f where f.pai_id = new.id) then
    raise exception 'Esta conta tem subcontas e não pode virar subconta.' using errcode = '22023';
  end if;
  return new;
end $$;

create trigger trg_rubricas_ao_gravar
  before insert or update on rubricas
  for each row execute function app.rubrica_ao_gravar();

-- A natureza da pai manda nas filhas.
create or replace function app.rubrica_natureza_nas_filhas()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  update rubricas set natureza = new.natureza where pai_id = new.id and natureza <> new.natureza;
  return null;
end $$;

create trigger trg_rubricas_natureza_nas_filhas
  after update of natureza on rubricas
  for each row when (old.natureza is distinct from new.natureza)
  execute function app.rubrica_natureza_nas_filhas();

drop policy rubricas_leitura on rubricas;
create policy rubricas_leitura on rubricas for select to authenticated
  using (
    org_id = app.org_id() and app.tipo() = 'interno' and app.tem_permissao('alimentacoes', 'ver')
    and (contratante_id is null or contratante_id in (select app.contratantes_permitidos()))
  );

-- ---------------------------------------------------------------------
-- Leitura de fora da 3e: rubrica = conta; subconta no fim
-- ---------------------------------------------------------------------
drop function public.lancamentos_conecta_do_escopo();

create function public.lancamentos_conecta_do_escopo()
returns table (
  lancamento_id uuid,
  contrato_id uuid,
  contrato_numero text,
  unidade_id uuid,
  unidade_nome text,
  rubrica text,
  rubrica_chave text,
  descricao text,
  valor numeric,
  competencia date,
  lancado_em timestamptz,
  custo_de text,
  responsavel text,
  natureza text,
  subconta text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select l.id, l.contrato_id, c.numero, l.unidade_id, u.nome,
         coalesce(p.nome, r.nome), coalesce(p.chave, r.chave),
         l.descricao, l.valor, l.competencia, l.criado_em, l.custo_de, l.responsavel,
         r.natureza::text,
         case when p.id is not null then r.nome end
    from lancamentos_conecta l
    join contratos c     on c.id = l.contrato_id
    join rubricas r      on r.id = l.rubrica_id
    left join rubricas p on p.id = r.pai_id
    left join unidades u on u.id = l.unidade_id
   where app.tipo() in ('empresa', 'contratante')
     and app.tem_permissao('alimentacoes', 'ver')
     and l.org_id = app.org_id()
     and l.contrato_id in (select app.contratos_permitidos())
     -- O produtor vê só as propriedades dele, e só o custo da propriedade:
     -- o que a empresa gastou para atendê-lo é dado da empresa (0037, docs/06).
     and (
       app.tipo() = 'empresa'
       or (l.unidade_id in (select app.unidades_permitidas()) and l.custo_de = 'propriedade')
     )
   order by l.competencia desc, l.criado_em desc
$$;

revoke all on function public.lancamentos_conecta_do_escopo() from public, anon;
grant execute on function public.lancamentos_conecta_do_escopo() to authenticated;
