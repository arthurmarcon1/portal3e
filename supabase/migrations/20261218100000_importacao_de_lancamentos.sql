-- =====================================================================
-- 0052 — Importação de lançamentos pela tela
--
-- Pedido do Arthur (2026-12-18): a importação do livro caixa deixa de ser
-- só comando de terminal (scripts/importar-livro-caixa.mts, que continua
-- valendo para carga grande) e ganha tela em /admin/importacao — é por ela
-- que todo cliente novo entra.
--
-- 1. Módulo novo `importacao` nos checks de `perfil_permissoes` e do teto.
--    `importacao:criar` = "importar lançamentos". Só a equipe 3e (teto do
--    interno); na matriz, só o Admin geral (decisão de 2026-12-18, docs/02).
-- 2. **Linha sem conta entra como pendente** (decisão de 2026-12-18; antes
--    ficava de fora, docs/06 2026-12-09). Movimento sem rubrica, só vindo
--    de importação, com `sentido` (entrada/saída) — sem rubrica não há
--    natureza de onde tirar o lado. Aparece em `pendencias_do_mes()` como
--    `sem_conta`, conta no saldo das contas bancárias e é classificado pela
--    correção do lançamento (0049), que passa a aceitar a primeira rubrica.
--    Os painéis (lancamentos_conecta_do_escopo) continuam só com o
--    classificado: sem conta, não há onde somar.
-- 3. `mapeamentos_de_importacao` — o mapeamento coluna → campo salvo com
--    nome, por cliente. Na próxima planilha do mesmo cliente, vem escolhido.
-- 4. `estado_para_importacao()` e `importar_lancamentos()` — o que a
--    pré-visualização precisa saber do banco, e a gravação numa transação
--    só, idempotente (`importacao_chave`, 0045). Quem chama é a Server
--    Action com o client do usuário: a permissão é checada aqui, no banco.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Módulo novo
-- ---------------------------------------------------------------------
alter table perfil_permissoes drop constraint perfil_permissoes_modulo_check;
alter table perfil_permissoes add constraint perfil_permissoes_modulo_check
  check (modulo in ('pessoas','contratos','documentos','jornada','solicitacoes',
                    'comunicacao','sst','relatorios','administracao','financeiro',
                    'alimentacoes','importacao'));

alter table tetos_de_permissao drop constraint tetos_de_permissao_modulo_check;
alter table tetos_de_permissao add constraint tetos_de_permissao_modulo_check
  check (modulo in ('pessoas','contratos','documentos','jornada','solicitacoes',
                    'comunicacao','sst','relatorios','administracao','financeiro',
                    'alimentacoes','importacao'));

-- Equipe interna: tudo, como os outros módulos (0031). Empresa e contratante: nada.
insert into tetos_de_permissao (tipo, modulo, acao)
select 'interno', 'importacao', a
  from unnest(array['ver','criar','editar','excluir','exportar']) a
on conflict do nothing;

-- Só o Admin geral importa (docs/02). O seed repete esta linha.
insert into perfil_permissoes (perfil_id, modulo, acao)
select p.id, 'importacao', 'criar'
  from perfis p
 where p.chave = 'admin_geral'
on conflict do nothing;

-- ---------------------------------------------------------------------
-- 2. Lançamento pendente: movimento importado sem conta
-- ---------------------------------------------------------------------
alter table lancamentos_conecta
  add column sentido text
    constraint lancamentos_conecta_sentido_valido check (sentido in ('entrada', 'saida')),
  add constraint lancamentos_conecta_sentido_so_no_movimento
    check (sentido is null or tipo = 'movimento');

alter table lancamentos_conecta drop constraint lancamentos_conecta_movimento_com_rubrica;
alter table lancamentos_conecta add constraint lancamentos_conecta_movimento_com_rubrica
  check (
    tipo <> 'movimento'
    or rubrica_id is not null
    or (origem = 'importacao' and sentido is not null)
  );

comment on column lancamentos_conecta.sentido is
  'Entrada ou saída do movimento importado sem conta (pendente): sem rubrica, é daqui que sai o lado. 0052.';

-- Saldo das contas: o pendente conta pelo sentido.
create or replace function public.contas_do_contrato(p_contrato uuid)
returns table (
  conta_id uuid,
  conta text,
  competencia date,
  saldo_abertura numeric,
  entradas numeric,
  saidas numeric,
  transferencias_entrada numeric,
  transferencias_saida numeric
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with permitido as (
    select c.id, c.contratante_id
      from contratos c
     where c.id = p_contrato
       and c.org_id = app.org_id()
       and app.tipo() in ('empresa', 'interno')
       and app.tem_permissao('alimentacoes', 'ver')
       and c.id in (select app.contratos_permitidos())
  ),
  contas as (
    select cb.id, cb.nome
      from contas_bancarias cb
      join permitido p on p.contratante_id = cb.contratante_id
  ),
  com_lado as (
    select l.*,
           coalesce(r.natureza::text, case l.sentido when 'entrada' then 'receita' when 'saida' then 'despesa' end) as lado
      from lancamentos_conecta l
      join permitido p on p.id = l.contrato_id
      left join rubricas r on r.id = l.rubrica_id
  ),
  movimento as (
    select l.conta_bancaria_id as conta_id, l.competencia,
           coalesce(sum(l.valor) filter (where l.tipo = 'movimento' and l.lado = 'receita'), 0) as entradas,
           coalesce(sum(l.valor) filter (where l.tipo = 'movimento' and l.lado = 'despesa'), 0) as saidas,
           0::numeric as transferencias_entrada,
           coalesce(sum(l.valor) filter (where l.tipo = 'transferencia'), 0) as transferencias_saida
      from com_lado l
     where l.conta_bancaria_id in (select id from contas)
     group by 1, 2
    union all
    select l.conta_destino_id, l.competencia, 0, 0, sum(l.valor), 0
      from com_lado l
     where l.tipo = 'transferencia'
       and l.conta_destino_id in (select id from contas)
     group by 1, 2
  ),
  meses as (
    select s.conta_bancaria_id as conta_id, s.competencia from saldos_de_abertura s where s.conta_bancaria_id in (select id from contas)
    union
    select m.conta_id, m.competencia from movimento m
  )
  select c.id, c.nome, me.competencia,
         s.saldo,
         coalesce(sum(m.entradas), 0),
         coalesce(sum(m.saidas), 0),
         coalesce(sum(m.transferencias_entrada), 0),
         coalesce(sum(m.transferencias_saida), 0)
    from meses me
    join contas c on c.id = me.conta_id
    left join saldos_de_abertura s on s.conta_bancaria_id = me.conta_id and s.competencia = me.competencia
    left join movimento m on m.conta_id = me.conta_id and m.competencia = me.competencia
   group by c.id, c.nome, me.competencia, s.saldo
   order by me.competencia, c.nome
$$;

comment on function public.contas_do_contrato(uuid) is
  'Saldo de abertura e movimento por conta bancária do cliente e mês, no contrato. O pendente sem conta entra pelo sentido (0052). Empresa e interno com alimentacoes:ver, no escopo. 0047.';

-- Pendência nova: `sem_conta`.
create or replace function public.pendencias_do_mes(p_contrato uuid, p_competencia date)
returns table (tipo text, id uuid, descricao text, valor numeric, unidade text, rubrica text)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with do_mes as (
    select l.*, coalesce(p.nome || ' › ', '') || r.nome as rubrica_nome, u.nome as unidade_nome,
           r.id is not null and exists (select 1 from rubricas f where f.pai_id = r.id and f.status = 'ativo') as conta_com_subcontas
      from lancamentos_conecta l
      left join rubricas r on r.id = l.rubrica_id
      left join rubricas p on p.id = r.pai_id
      left join unidades u on u.id = l.unidade_id
     where l.contrato_id = p_contrato
       and l.competencia = date_trunc('month', p_competencia)::date
       and l.tipo = 'movimento'
       and l.custo_de = 'propriedade'
  )
  select 'sem_conta', d.id, d.descricao, d.valor, d.unidade_nome, null::text from do_mes d where d.rubrica_id is null
  union all
  select 'sem_conta_bancaria', d.id, d.descricao, d.valor, d.unidade_nome, d.rubrica_nome from do_mes d where d.conta_bancaria_id is null
  union all
  select 'sem_subconta', d.id, d.descricao, d.valor, d.unidade_nome, d.rubrica_nome from do_mes d where d.conta_com_subcontas
  union all
  select 'sem_fornecedor', d.id, d.descricao, d.valor, d.unidade_nome, d.rubrica_nome from do_mes d where d.fornecedor_id is null
  union all
  select 'alimentacao_pendente', a.id, coalesce(a.transcricao, 'Sem transcrição'), null::numeric, null, null
    from alimentacoes a
   where a.contrato_id = p_contrato
     and a.status = 'pendente'
     and (
       coalesce(a.extracao ->> 'competencia', '') !~ '^\d{4}-\d{2}'
       or left(a.extracao ->> 'competencia', 7) <= to_char(p_competencia, 'YYYY-MM')
     )
$$;

comment on function public.pendencias_do_mes(uuid, date) is
  'O que impede fechar o mês do contrato: lançamento da propriedade sem conta do plano (importado, 0052), sem conta bancária, sem subconta, sem fornecedor; alimentação pendente do mês ou sem mês. Com a RLS de quem chama. 0049.';

-- Correção: o pendente recebe a primeira rubrica, do lado do sentido.
create or replace function public.corrigir_lancamento(
  p_lancamento     uuid,
  p_rubrica        uuid,
  p_fornecedor     uuid default null,
  p_conta_bancaria uuid default null
)
returns void
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_lancamento lancamentos_conecta;
  v_contrato   contratos;
  v_lado       text;
begin
  select * into v_lancamento from lancamentos_conecta where id = p_lancamento;
  if v_lancamento.id is null then
    raise exception 'Lançamento não encontrado, ou você não pode corrigi-lo.' using errcode = 'P0002';
  end if;
  if v_lancamento.tipo <> 'movimento' then
    raise exception 'Transferência entre contas não tem rubrica nem fornecedor para corrigir.' using errcode = '22023';
  end if;
  select * into v_contrato from contratos where id = v_lancamento.contrato_id;

  if p_rubrica is null or not exists (
    select 1 from rubricas r
     where r.id = p_rubrica and r.org_id = v_contrato.org_id and r.status = 'ativo'
       and r.contratante_id is not distinct from (
         case when exists (select 1 from rubricas x where x.contratante_id = v_contrato.contratante_id and x.status = 'ativo')
              then v_contrato.contratante_id end
       )
       and not exists (select 1 from rubricas f where f.pai_id = r.id and f.status = 'ativo')
  ) then
    raise exception 'Escolha uma rubrica ativa do plano de contas deste cliente (a subconta, quando a conta tem subcontas).' using errcode = '22023';
  end if;
  -- Entrada continua entrada e saída continua saída. O pendente (sem rubrica)
  -- tem o lado no `sentido`.
  v_lado := coalesce(
    (select natureza::text from rubricas where id = v_lancamento.rubrica_id),
    case v_lancamento.sentido when 'entrada' then 'receita' when 'saida' then 'despesa' end
  );
  if (select natureza::text from rubricas where id = p_rubrica) is distinct from v_lado then
    raise exception 'A rubrica nova tem de ser da mesma natureza (entrada ou saída) do lançamento.' using errcode = '22023';
  end if;
  if p_fornecedor is not null and not exists (
    select 1 from fornecedores f where f.id = p_fornecedor and f.contratante_id = v_contrato.contratante_id
  ) then
    raise exception 'O fornecedor escolhido não é deste cliente.' using errcode = '22023';
  end if;
  if p_conta_bancaria is not null and not exists (
    select 1 from contas_bancarias cb where cb.id = p_conta_bancaria and cb.contratante_id = v_contrato.contratante_id
  ) then
    raise exception 'A conta bancária escolhida não é deste cliente.' using errcode = '22023';
  end if;

  update lancamentos_conecta
     set rubrica_id = p_rubrica, fornecedor_id = p_fornecedor, conta_bancaria_id = p_conta_bancaria
   where id = p_lancamento;
  if not found then
    raise exception 'Lançamento não encontrado, ou você não pode corrigi-lo.' using errcode = 'P0002';
  end if;
end $$;

comment on function public.corrigir_lancamento(uuid, uuid, uuid, uuid) is
  'Corrige rubrica, fornecedor e conta bancária de um lançamento (movimento); classifica o pendente importado sem conta (0052). Validações da conferência (0044). 0049.';

-- ---------------------------------------------------------------------
-- 3. Mapeamento salvo, por cliente
-- ---------------------------------------------------------------------
create table mapeamentos_de_importacao (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null constraint mapeamentos_de_importacao_org_fk references organizacoes(id) on delete cascade,
  contratante_id uuid not null constraint mapeamentos_de_importacao_contratante_fk references contratantes(id) on delete restrict,
  nome           text not null constraint mapeamentos_de_importacao_nome_preenchido check (length(trim(nome)) between 1 and 80),
  mapeamento     jsonb not null constraint mapeamentos_de_importacao_mapeamento_objeto check (jsonb_typeof(mapeamento) = 'object'),
  status         status_generico not null default 'ativo',
  criado_por     uuid not null constraint mapeamentos_de_importacao_criado_por_fk references usuarios(id) on delete restrict,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now()
);

create unique index mapeamentos_de_importacao_nome_unico
  on mapeamentos_de_importacao (contratante_id, lower(trim(nome)));

comment on table mapeamentos_de_importacao is
  'Qual coluna da planilha do cliente vira qual campo do lançamento. Salvo com nome; o mais recente vem escolhido na próxima importação do cliente. 0052.';

alter table mapeamentos_de_importacao enable row level security;

create policy mapeamentos_de_importacao_leitura on mapeamentos_de_importacao for select to authenticated
  using (
    org_id = app.org_id() and app.tipo() = 'interno' and app.tem_permissao('importacao', 'criar')
    and contratante_id in (select app.contratantes_permitidos())
  );

-- Escrita sem `for all` (invariante 1): insert e update, nunca delete (status).
create policy mapeamentos_de_importacao_insercao on mapeamentos_de_importacao for insert to authenticated
  with check (
    org_id = app.org_id() and app.tipo() = 'interno' and app.tem_permissao('importacao', 'criar')
    and contratante_id in (select app.contratantes_permitidos())
    and criado_por = auth.uid()
  );

create policy mapeamentos_de_importacao_atualizacao on mapeamentos_de_importacao for update to authenticated
  using (
    org_id = app.org_id() and app.tipo() = 'interno' and app.tem_permissao('importacao', 'criar')
    and contratante_id in (select app.contratantes_permitidos())
  )
  with check (
    org_id = app.org_id() and app.tipo() = 'interno' and app.tem_permissao('importacao', 'criar')
    and contratante_id in (select app.contratantes_permitidos())
  );

create trigger trg_mapeamentos_de_importacao_atualizado_em
  before update on mapeamentos_de_importacao
  for each row execute function app.set_atualizado_em();

-- ---------------------------------------------------------------------
-- 4. O que a pré-visualização precisa saber, e a gravação
-- ---------------------------------------------------------------------

-- Só o que a conta da pré-visualização usa: o plano, os cadastros por nome,
-- as chaves já importadas e os meses fechados do contrato.
create function public.estado_para_importacao(p_contrato uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_contrato contratos;
begin
  select * into v_contrato from contratos
   where id = p_contrato and org_id = app.org_id() and id in (select app.contratos_permitidos());
  if v_contrato.id is null or app.tipo() <> 'interno' or not app.tem_permissao('importacao', 'criar') then
    raise exception 'Você não pode importar lançamentos neste contrato.' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'rubricas', coalesce((
      select jsonb_agg(jsonb_build_object('chave', r.chave, 'natureza', r.natureza, 'pai', p.chave))
        from rubricas r left join rubricas p on p.id = r.pai_id
       where r.contratante_id = v_contrato.contratante_id), '[]'::jsonb),
    'fornecedores', coalesce((
      select jsonb_agg(lower(trim(f.nome))) from fornecedores f where f.contratante_id = v_contrato.contratante_id), '[]'::jsonb),
    'contas', coalesce((
      select jsonb_agg(lower(trim(cb.nome))) from contas_bancarias cb where cb.contratante_id = v_contrato.contratante_id), '[]'::jsonb),
    'chaves', coalesce((
      select jsonb_agg(l.importacao_chave) from lancamentos_conecta l
       where l.contrato_id = p_contrato and l.importacao_chave is not null), '[]'::jsonb),
    'meses_fechados', coalesce((
      select jsonb_agg(distinct to_char(f.competencia, 'YYYY-MM-DD'))
        from fechamentos_de_mes f
        join contratos c on c.id = f.contrato_id
       where c.contratante_id = v_contrato.contratante_id and f.reaberto_em is null), '[]'::jsonb),
    'unidades', coalesce((
      select jsonb_agg(cu.unidade_id) from contrato_unidades cu where cu.contrato_id = p_contrato), '[]'::jsonb)
  );
end $$;

comment on function public.estado_para_importacao(uuid) is
  'Plano, cadastros, chaves já importadas e meses fechados, para a pré-visualização da importação. Interno com importacao:criar, no escopo. 0052.';

revoke all on function public.estado_para_importacao(uuid) from public, anon;
grant execute on function public.estado_para_importacao(uuid) to authenticated;

--
-- p_dados (montado e conferido pela Server Action, a partir da planilha):
-- {
-- "plano":        [{ "chave", "nome", "natureza", "subcontas": [{ "chave", "nome" }] }],
-- "fornecedores": ["nome", …],
-- "contas":       ["nome", …],
-- "saldos":       [{ "conta", "competencia", "saldo" }],
-- "lancamentos":  [{ "chave", "tipo", "rubrica", "sentido", "unidade", "descricao", "valor",
-- "data", "fornecedor", "conta", "conta_destino", "forma", "cheque" }]
-- }
-- Devolve as contagens e as chaves que ficaram de fora (mês fechado, já existiam).
--
create function public.importar_lancamentos(p_contrato uuid, p_dados jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_contrato    contratos;
  v_conta       jsonb;
  v_sub         jsonb;
  v_item        jsonb;
  v_id          uuid;
  v_pai         uuid;
  v_competencia date;
  v_rubrica     uuid;
  v_natureza    text;
  v_esperada    text;
  v_sentido     text;
  v_n           integer;
  v_rubricas    integer := 0;
  v_fornecedores integer := 0;
  v_contas      integer := 0;
  v_saldos      integer := 0;
  v_novos       integer := 0;
  v_pendentes   integer := 0;
  v_transf      integer := 0;
  v_existiam    jsonb := '[]'::jsonb;
  v_fechados    jsonb := '[]'::jsonb;
  v_saldos_fechados jsonb := '[]'::jsonb;
begin
  select * into v_contrato from contratos
   where id = p_contrato and org_id = app.org_id() and id in (select app.contratos_permitidos());
  if v_contrato.id is null or app.tipo() <> 'interno' or not app.tem_permissao('importacao', 'criar') then
    raise exception 'Você não pode importar lançamentos neste contrato.' using errcode = '42501';
  end if;

  -- Plano: o que já existe fica como está (nome e natureza do banco vencem).
  for v_conta in select * from jsonb_array_elements(coalesce(p_dados -> 'plano', '[]'::jsonb)) loop
    if coalesce(v_conta ->> 'natureza', '') not in ('receita', 'despesa') then
      raise exception 'Conta % sem natureza.', v_conta ->> 'nome' using errcode = '22023';
    end if;
    insert into rubricas (org_id, contratante_id, chave, nome, natureza)
    values (v_contrato.org_id, v_contrato.contratante_id, v_conta ->> 'chave', v_conta ->> 'nome', (v_conta ->> 'natureza')::natureza_lancamento)
    on conflict on constraint rubricas_chave_unica do nothing;
    get diagnostics v_n = row_count;
    v_rubricas := v_rubricas + v_n;
    select id into v_pai from rubricas
     where org_id = v_contrato.org_id and contratante_id = v_contrato.contratante_id and chave = v_conta ->> 'chave';
    for v_sub in select * from jsonb_array_elements(coalesce(v_conta -> 'subcontas', '[]'::jsonb)) loop
      insert into rubricas (org_id, contratante_id, chave, nome, pai_id)
      values (v_contrato.org_id, v_contrato.contratante_id, v_sub ->> 'chave', v_sub ->> 'nome', v_pai)
      on conflict on constraint rubricas_chave_unica do nothing;
      get diagnostics v_n = row_count;
      v_rubricas := v_rubricas + v_n;
    end loop;
  end loop;

  for v_item in select * from jsonb_array_elements(coalesce(p_dados -> 'fornecedores', '[]'::jsonb)) loop
    insert into fornecedores (org_id, contratante_id, nome)
    values (v_contrato.org_id, v_contrato.contratante_id, btrim(v_item #>> '{}'))
    on conflict (contratante_id, lower(trim(nome))) do nothing;
    get diagnostics v_n = row_count;
    v_fornecedores := v_fornecedores + v_n;
  end loop;

  for v_item in select * from jsonb_array_elements(coalesce(p_dados -> 'contas', '[]'::jsonb)) loop
    insert into contas_bancarias (org_id, contratante_id, nome)
    values (v_contrato.org_id, v_contrato.contratante_id, btrim(v_item #>> '{}'))
    on conflict (contratante_id, lower(trim(nome))) do nothing;
    get diagnostics v_n = row_count;
    v_contas := v_contas + v_n;
  end loop;

  -- Saldos: a planilha vale (como no script). Mês fechado em qualquer
  -- contrato do cliente não muda (0050): fica de fora, listado.
  for v_item in select * from jsonb_array_elements(coalesce(p_dados -> 'saldos', '[]'::jsonb)) loop
    v_competencia := date_trunc('month', (v_item ->> 'competencia')::date)::date;
    select id into v_id from contas_bancarias
     where contratante_id = v_contrato.contratante_id and lower(trim(nome)) = lower(trim(v_item ->> 'conta'));
    if v_id is null then
      raise exception 'Conta bancária % não encontrada.', v_item ->> 'conta' using errcode = '22023';
    end if;
    if exists (select 1 from contratos c where c.contratante_id = v_contrato.contratante_id and app.mes_fechado(c.id, v_competencia)) then
      v_saldos_fechados := v_saldos_fechados || jsonb_build_array(jsonb_build_object('conta', v_item ->> 'conta', 'competencia', v_competencia));
      continue;
    end if;
    insert into saldos_de_abertura (org_id, conta_bancaria_id, competencia, saldo)
    values (v_contrato.org_id, v_id, v_competencia, (v_item ->> 'saldo')::numeric)
    on conflict on constraint saldos_de_abertura_um_por_mes do update set saldo = excluded.saldo;
    v_saldos := v_saldos + 1;
  end loop;

  for v_item in select * from jsonb_array_elements(coalesce(p_dados -> 'lancamentos', '[]'::jsonb)) loop
    v_competencia := date_trunc('month', (v_item ->> 'data')::date)::date;
    if app.mes_fechado(p_contrato, v_competencia) then
      v_fechados := v_fechados || jsonb_build_array(v_item ->> 'chave');
      continue;
    end if;
    if (v_item ->> 'unidade') is not null and not exists (
      select 1 from contrato_unidades cu where cu.contrato_id = p_contrato and cu.unidade_id = (v_item ->> 'unidade')::uuid
    ) then
      raise exception 'Uma propriedade escolhida não é unidade deste contrato.' using errcode = '22023';
    end if;

    v_rubrica := null;
    if v_item ->> 'tipo' = 'movimento' and (v_item ->> 'rubrica') is not null then
      select id, natureza::text into v_rubrica, v_natureza from rubricas
       where org_id = v_contrato.org_id and contratante_id = v_contrato.contratante_id and chave = v_item ->> 'rubrica';
      if v_rubrica is null then
        raise exception 'Conta % não está no plano do cliente.', v_item ->> 'rubrica' using errcode = '22023';
      end if;
      v_esperada := 'despesa';
      if v_item ->> 'sentido' = 'entrada' then v_esperada := 'receita'; end if;
      if v_natureza <> v_esperada then
        raise exception 'Lançamento do lado errado da conta % (entrada numa conta de despesa, ou o contrário).', v_item ->> 'rubrica'
          using errcode = '22023';
      end if;
    end if;

    v_sentido := null;
    if v_item ->> 'tipo' = 'movimento' and v_rubrica is null then v_sentido := v_item ->> 'sentido'; end if;

    insert into lancamentos_conecta (
      org_id, contrato_id, unidade_id, rubrica_id, descricao, valor, competencia, data, criado_por,
      origem, importacao_chave, tipo, sentido, fornecedor_id, conta_bancaria_id, conta_destino_id,
      forma_pagamento, cheque_numero
    ) values (
      v_contrato.org_id, p_contrato, (v_item ->> 'unidade')::uuid, v_rubrica, v_item ->> 'descricao',
      (v_item ->> 'valor')::numeric, v_competencia, (v_item ->> 'data')::date, auth.uid(),
      'importacao', v_item ->> 'chave', v_item ->> 'tipo',
      v_sentido,
      (select id from fornecedores where contratante_id = v_contrato.contratante_id
          and lower(trim(nome)) = lower(trim(v_item ->> 'fornecedor'))),
      (select id from contas_bancarias where contratante_id = v_contrato.contratante_id
          and lower(trim(nome)) = lower(trim(v_item ->> 'conta'))),
      (select id from contas_bancarias where contratante_id = v_contrato.contratante_id
          and lower(trim(nome)) = lower(trim(v_item ->> 'conta_destino'))),
      (v_item ->> 'forma')::forma_pagamento, v_item ->> 'cheque'
    )
    on conflict (contrato_id, importacao_chave) where importacao_chave is not null do nothing;
    get diagnostics v_n = row_count;
    if v_n = 0 then
      v_existiam := v_existiam || jsonb_build_array(v_item ->> 'chave');
    else
      v_novos := v_novos + 1;
      if v_item ->> 'tipo' = 'transferencia' then v_transf := v_transf + 1;
      elsif v_rubrica is null then v_pendentes := v_pendentes + 1;
      end if;
    end if;
  end loop;

  return jsonb_build_object(
    'rubricas_novas', v_rubricas,
    'fornecedores_novos', v_fornecedores,
    'contas_novas', v_contas,
    'saldos_gravados', v_saldos,
    'saldos_mes_fechado', v_saldos_fechados,
    'lancamentos_novos', v_novos,
    'pendentes_novos', v_pendentes,
    'transferencias_novas', v_transf,
    'ja_existiam', v_existiam,
    'mes_fechado', v_fechados
  );
end $$;

comment on function public.importar_lancamentos(uuid, jsonb) is
  'Grava a importação de lançamentos de planilha numa transação: plano, fornecedores, contas, saldos e lançamentos, sem duplicar (importacao_chave). Interno com importacao:criar, no escopo. 0052.';

revoke all on function public.importar_lancamentos(uuid, jsonb) from public, anon;
grant execute on function public.importar_lancamentos(uuid, jsonb) to authenticated;
