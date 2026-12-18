-- =====================================================================
-- 0054 — Conecta editável de ponta a ponta
--
-- Pedido do Arthur (2026-12-18): "o resto quero tudo pronto, editável,
-- simples e efetivo". Até aqui o lançamento só mudava a classificação (0049),
-- o previsto só era pago ou cancelado (0053) e conta do plano só era criada.
--
-- 1. `editar_lancamento()` — valor, data, descrição, propriedade, forma e
--    classificação, com as validações da conferência e o mês aberto. No que
--    veio do produtor ou da planilha, mudar valor, data ou descrição exige
--    motivo. Entrada não vira saída: exclui e lança de novo. A trigger da
--    0049 continua barrando o UPDATE direto pela API.
-- 2. `excluir_lancamento()` / `restaurar_lancamento()` — a linha sai de
--    `lancamentos_conecta` (painel nenhum precisa lembrar de filtrar) e vai
--    inteira para `lancamentos_excluidos`, com motivo e autor; dá para voltar.
--    O pagamento de um previsto excluído devolve o previsto para "em aberto".
--    Lançamento de planilha excluído não volta numa nova importação.
-- 3. `transferir_entre_contas()` — transferência pela tela.
-- 4. Previstos: série (parcelas criadas juntas), `editar_previsto()` e
--    `cancelar_previsto()` só neste ou neste e nos seguintes,
--    `desfazer_pagamento()` e `reabrir_previsto()`.
-- 5. `editar_rubrica()` — renomear, desativar e reativar conta do plano.
--
-- Contas bancárias, fornecedores e saldos de abertura já têm policy de
-- insert e update (0039, 0040): a tela nova usa as que existem.
-- Quem escreve: interno com `alimentacoes:editar`, no escopo do contrato.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Lançamento
-- ---------------------------------------------------------------------
-- UPDATE direto (papel `authenticated`) só classifica; as funções abaixo são
-- `security definer`, rodam como dono e validam sozinhas.
create or replace function app.lancamento_so_muda_classificacao()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null or current_user <> 'authenticated' then
    return new;
  end if;
  if (to_jsonb(new) - array['rubrica_id', 'fornecedor_id', 'conta_bancaria_id'])
     is distinct from (to_jsonb(old) - array['rubrica_id', 'fornecedor_id', 'conta_bancaria_id']) then
    raise exception 'Valor, data e descrição só mudam pela edição do lançamento.' using errcode = '22023';
  end if;
  return new;
end $$;

create function public.editar_lancamento(
  p_lancamento     uuid,
  p_valor          numeric,
  p_descricao      text,
  p_data           date default null,
  p_rubrica        uuid default null,
  p_fornecedor     text default null,
  p_conta_bancaria uuid default null,
  p_conta_destino  uuid default null,
  p_unidade        uuid default null,
  p_forma          forma_pagamento default null,
  p_motivo         text default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v          lancamentos_conecta;
  v_contrato contratos;
  v_sentido  text;
  v_data     date;
  v_valor    numeric := round(p_valor, 2);
begin
  select * into v from lancamentos_conecta where id = p_lancamento for update;
  if v.id is null then
    raise exception 'Lançamento não encontrado.' using errcode = 'P0002';
  end if;
  v_contrato := app.contrato_editavel_no_conecta(v.contrato_id);

  if coalesce(v_valor, 0) <= 0 then
    raise exception 'O valor tem de ser maior que zero.' using errcode = '22023';
  end if;
  if length(btrim(coalesce(p_descricao, ''))) = 0 then
    raise exception 'Descreva o lançamento.' using errcode = '22023';
  end if;
  -- Sem data informada fica a que está (o conferido antigo só tem competência).
  v_data := coalesce(p_data, v.data);

  if v.origem <> 'manual'
     and (v_valor <> v.valor or v_data is distinct from v.data or btrim(p_descricao) <> v.descricao)
     and length(btrim(coalesce(p_motivo, ''))) < 3 then
    raise exception 'Este lançamento veio do produtor ou da planilha: para mudar valor, data ou descrição, diga o motivo.' using errcode = '22023';
  end if;

  if v.tipo = 'movimento' then
    v_sentido := coalesce(
      v.sentido,
      (select case natureza::text when 'receita' then 'entrada' else 'saida' end from rubricas where id = v.rubrica_id)
    );
    if p_rubrica is null and v.rubrica_id is not null then
      raise exception 'Escolha a conta do plano.' using errcode = '22023';
    end if;
    -- A conta que já estava fica, mesmo desativada depois.
    if p_rubrica is distinct from v.rubrica_id then
      perform app.validar_rubrica_do_contrato(v_contrato, p_rubrica, v_sentido);
    end if;
  elsif p_conta_bancaria is null or p_conta_destino is null or p_conta_bancaria = p_conta_destino then
    raise exception 'Na transferência, escolha duas contas diferentes: de onde saiu e para onde foi.' using errcode = '22023';
  end if;
  perform app.validar_cadastros_do_contrato(v_contrato, p_unidade, p_conta_bancaria);
  perform app.validar_cadastros_do_contrato(v_contrato, null, p_conta_destino);

  update lancamentos_conecta
     set valor = v_valor,
         descricao = btrim(p_descricao),
         data = v_data,
         competencia = coalesce(date_trunc('month', v_data)::date, v.competencia),
         rubrica_id = case when v.tipo = 'movimento' then p_rubrica end,
         fornecedor_id = case when v.tipo = 'movimento' then app.fornecedor_pelo_nome(v_contrato, p_fornecedor) end,
         conta_bancaria_id = p_conta_bancaria,
         conta_destino_id = case when v.tipo = 'transferencia' then p_conta_destino end,
         unidade_id = p_unidade,
         forma_pagamento = p_forma,
         cheque_numero = case when p_forma = 'cheque' then v.cheque_numero end
   where id = p_lancamento;

  update previstos_conecta set pago_em = v_data
   where lancamento_id = p_lancamento and v_data is not null and pago_em is distinct from v_data;
end $$;

comment on function public.editar_lancamento(uuid, numeric, text, date, uuid, text, uuid, uuid, uuid, forma_pagamento, text) is
  'Edita o lançamento inteiro, menos o lado (entrada/saída) e o contrato. Mês aberto; motivo obrigatório para valor, data e descrição do que não foi lançado na tela. 0054.';

-- ---------------------------------------------------------------------
-- 2. Excluir e restaurar
-- ---------------------------------------------------------------------
create table lancamentos_excluidos (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null constraint lancamentos_excluidos_org_fk references organizacoes(id) on delete cascade,
  contrato_id      uuid not null constraint lancamentos_excluidos_contrato_fk references contratos(id) on delete restrict,
  lancamento_id    uuid not null,
  previsto_id      uuid constraint lancamentos_excluidos_previsto_fk references previstos_conecta(id) on delete set null,
  importacao_chave text,
  descricao        text not null,
  valor            numeric(14, 2) not null,
  competencia      date not null,
  data             date,
  dados            jsonb not null constraint lancamentos_excluidos_dados_objeto check (jsonb_typeof(dados) = 'object'),
  motivo           text not null constraint lancamentos_excluidos_motivo_preenchido check (length(trim(motivo)) >= 3),
  excluido_por     uuid not null constraint lancamentos_excluidos_excluido_por_fk references usuarios(id) on delete restrict,
  excluido_em      timestamptz not null default now(),
  restaurado_por   uuid constraint lancamentos_excluidos_restaurado_por_fk references usuarios(id) on delete restrict,
  restaurado_em    timestamptz,
  constraint lancamentos_excluidos_restauracao_completa check ((restaurado_por is null) = (restaurado_em is null))
);

create index lancamentos_excluidos_por_contrato on lancamentos_excluidos (contrato_id, excluido_em desc);
create index lancamentos_excluidos_por_chave on lancamentos_excluidos (contrato_id, importacao_chave)
  where importacao_chave is not null and restaurado_em is null;

comment on table lancamentos_excluidos is
  'Lançamento excluído pela equipe: a linha inteira em `dados`, com motivo e autor. Restaurado = restaurado_em preenchido. 0054.';

alter table lancamentos_excluidos enable row level security;

create policy lancamentos_excluidos_leitura on lancamentos_excluidos for select to authenticated
  using (
    org_id = app.org_id() and app.tipo() = 'interno' and app.tem_permissao('alimentacoes', 'ver')
    and contrato_id in (select app.contratos_permitidos())
  );
-- Escrita só pelas funções abaixo.

-- A planilha reenviada não traz de volta o que alguém excluiu: a linha é
-- ignorada, e a importação a conta como "já existia".
create function app.lancamento_excluido_nao_reimporta()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.importacao_chave is not null and exists (
    select 1 from lancamentos_excluidos e
     where e.contrato_id = new.contrato_id and e.importacao_chave = new.importacao_chave and e.restaurado_em is null
  ) then
    return null;
  end if;
  return new;
end $$;

create trigger trg_lancamento_excluido_nao_reimporta
  before insert on lancamentos_conecta
  for each row execute function app.lancamento_excluido_nao_reimporta();

create function public.excluir_lancamento(p_lancamento uuid, p_motivo text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v          lancamentos_conecta;
  v_previsto uuid;
  v_id       uuid;
begin
  select * into v from lancamentos_conecta where id = p_lancamento for update;
  if v.id is null then
    raise exception 'Lançamento não encontrado.' using errcode = 'P0002';
  end if;
  perform app.contrato_editavel_no_conecta(v.contrato_id);
  if length(btrim(coalesce(p_motivo, ''))) < 3 then
    raise exception 'Diga o motivo da exclusão.' using errcode = '22023';
  end if;

  update previstos_conecta set status = 'previsto', lancamento_id = null, pago_em = null
   where lancamento_id = p_lancamento
  returning id into v_previsto;

  insert into lancamentos_excluidos (
    org_id, contrato_id, lancamento_id, previsto_id, importacao_chave, descricao, valor, competencia, data, dados, motivo, excluido_por
  ) values (
    v.org_id, v.contrato_id, v.id, v_previsto, v.importacao_chave, v.descricao, v.valor, v.competencia, v.data, to_jsonb(v), btrim(p_motivo), auth.uid()
  )
  returning id into v_id;

  delete from lancamentos_conecta where id = p_lancamento;
  return v_id;
end $$;

create function public.restaurar_lancamento(p_excluido uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v       lancamentos_excluidos;
  v_linha lancamentos_conecta;
begin
  select * into v from lancamentos_excluidos where id = p_excluido for update;
  if v.id is null then
    raise exception 'Lançamento excluído não encontrado.' using errcode = 'P0002';
  end if;
  perform app.contrato_editavel_no_conecta(v.contrato_id);
  if v.restaurado_em is not null then
    raise exception 'Este lançamento já foi restaurado.' using errcode = '22023';
  end if;
  -- O previsto que ele pagava já foi pago por outro: restaurar contaria duas vezes.
  if v.previsto_id is not null and exists (select 1 from previstos_conecta where id = v.previsto_id and status <> 'previsto') then
    raise exception 'O previsto deste pagamento já foi pago de novo ou cancelado. Restaurar contaria duas vezes.' using errcode = '22023';
  end if;

  -- Antes do insert: com a exclusão em aberto, a trigger da importação ignoraria a linha.
  update lancamentos_excluidos set restaurado_por = auth.uid(), restaurado_em = now() where id = p_excluido;
  v_linha := jsonb_populate_record(null::lancamentos_conecta, v.dados);
  insert into lancamentos_conecta select (v_linha).*;
  update previstos_conecta set status = 'pago', lancamento_id = v.lancamento_id, pago_em = coalesce(v.data, v.competencia)
   where id = v.previsto_id;
  return v.lancamento_id;
end $$;

-- A pré-visualização da importação também conta o excluído como já visto.
create or replace function public.estado_para_importacao(p_contrato uuid)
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
      select jsonb_agg(x.chave) from (
        select l.importacao_chave as chave from lancamentos_conecta l
         where l.contrato_id = p_contrato and l.importacao_chave is not null
        union
        select e.importacao_chave from lancamentos_excluidos e
         where e.contrato_id = p_contrato and e.importacao_chave is not null and e.restaurado_em is null
      ) x), '[]'::jsonb),
    'meses_fechados', coalesce((
      select jsonb_agg(distinct to_char(f.competencia, 'YYYY-MM-DD'))
        from fechamentos_de_mes f
        join contratos c on c.id = f.contrato_id
       where c.contratante_id = v_contrato.contratante_id and f.reaberto_em is null), '[]'::jsonb),
    'unidades', coalesce((
      select jsonb_agg(cu.unidade_id) from contrato_unidades cu where cu.contrato_id = p_contrato), '[]'::jsonb)
  );
end $$;

-- ---------------------------------------------------------------------
-- 3. Transferência pela tela
-- ---------------------------------------------------------------------
create function public.transferir_entre_contas(
  p_contrato  uuid,
  p_data      date,
  p_valor     numeric,
  p_origem    uuid,
  p_destino   uuid,
  p_descricao text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_contrato contratos := app.contrato_editavel_no_conecta(p_contrato);
  v_id       uuid;
begin
  if p_origem is null or p_destino is null or p_origem = p_destino then
    raise exception 'Escolha duas contas diferentes: de onde saiu e para onde foi.' using errcode = '22023';
  end if;
  if coalesce(p_valor, 0) <= 0 then
    raise exception 'O valor tem de ser maior que zero.' using errcode = '22023';
  end if;
  perform app.validar_cadastros_do_contrato(v_contrato, null, p_origem);
  perform app.validar_cadastros_do_contrato(v_contrato, null, p_destino);
  insert into lancamentos_conecta (
    org_id, contrato_id, descricao, valor, competencia, data, criado_por, origem, tipo, conta_bancaria_id, conta_destino_id
  ) values (
    v_contrato.org_id, p_contrato, coalesce(nullif(btrim(p_descricao), ''), 'Transferência entre contas'), round(p_valor, 2),
    date_trunc('month', p_data)::date, p_data, auth.uid(), 'manual', 'transferencia', p_origem, p_destino
  )
  returning id into v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- 4. Previstos: série, edição, desfazer
-- ---------------------------------------------------------------------
alter table previstos_conecta
  add column serie_id uuid,
  add column parcela  integer,
  add column parcelas integer,
  add constraint previstos_conecta_serie_completa check (
    (serie_id is null and parcela is null and parcelas is null)
    or (serie_id is not null and parcela between 1 and parcelas and parcelas > 1)
  );

create unique index previstos_conecta_parcela_unica on previstos_conecta (serie_id, parcela) where serie_id is not null;

comment on column previstos_conecta.serie_id is 'Mesmo valor nos previstos criados juntos (repetir todo mês). Nulo quando é um só. 0054.';

create or replace function public.prever(
  p_contrato       uuid,
  p_sentido        text,
  p_vencimento     date,
  p_valor          numeric,
  p_descricao      text,
  p_rubrica        uuid default null,
  p_fornecedor     text default null,
  p_conta_bancaria uuid default null,
  p_unidade        uuid default null,
  p_forma          forma_pagamento default null,
  p_vezes          integer default 1
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_contrato   contratos := app.contrato_editavel_no_conecta(p_contrato);
  v_fornecedor uuid;
  v_vezes      integer := coalesce(p_vezes, 1);
  v_serie      uuid;
  v_i          integer;
begin
  if p_sentido not in ('entrada', 'saida') then
    raise exception 'Diga se é entrada ou saída.' using errcode = '22023';
  end if;
  if v_vezes not between 1 and 36 then
    raise exception 'Repita de 1 a 36 vezes.' using errcode = '22023';
  end if;
  perform app.validar_rubrica_do_contrato(v_contrato, p_rubrica, p_sentido);
  perform app.validar_cadastros_do_contrato(v_contrato, p_unidade, p_conta_bancaria);
  v_fornecedor := app.fornecedor_pelo_nome(v_contrato, p_fornecedor);
  if v_vezes > 1 then
    v_serie := gen_random_uuid();
  end if;

  for v_i in 0 .. v_vezes - 1 loop
    insert into previstos_conecta (
      org_id, contrato_id, unidade_id, sentido, rubrica_id, fornecedor_id, conta_bancaria_id,
      forma_pagamento, descricao, valor, vencimento, criado_por, serie_id, parcela, parcelas
    ) values (
      v_contrato.org_id, p_contrato, p_unidade, p_sentido, p_rubrica, v_fornecedor, p_conta_bancaria,
      p_forma,
      btrim(p_descricao) || (case when v_vezes > 1 then format(' (%s/%s)', v_i + 1, v_vezes) else '' end),
      round(p_valor, 2), (p_vencimento + make_interval(months => v_i))::date, auth.uid(),
      v_serie, case when v_serie is not null then v_i + 1 end, case when v_serie is not null then v_vezes end
    );
  end loop;
  return v_vezes;
end $$;

-- `p_seguintes`: também as parcelas seguintes da série que ainda estão em
-- aberto. O vencimento delas só anda quando o desta muda. Devolve quantas mudaram.
create function public.editar_previsto(
  p_previsto       uuid,
  p_vencimento     date,
  p_valor          numeric,
  p_descricao      text,
  p_rubrica        uuid default null,
  p_fornecedor     text default null,
  p_conta_bancaria uuid default null,
  p_unidade        uuid default null,
  p_forma          forma_pagamento default null,
  p_seguintes      boolean default false
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v            previstos_conecta;
  v_contrato   contratos;
  v_fornecedor uuid;
  v_base       text;
  v_n          integer;
begin
  select * into v from previstos_conecta where id = p_previsto for update;
  if v.id is null then
    raise exception 'Previsto não encontrado.' using errcode = 'P0002';
  end if;
  v_contrato := app.contrato_editavel_no_conecta(v.contrato_id);
  if v.status <> 'previsto' then
    raise exception 'Só se edita o que está em aberto. Se já foi pago, edite o lançamento ou desfaça o pagamento.' using errcode = '22023';
  end if;
  if coalesce(p_valor, 0) <= 0 then
    raise exception 'O valor tem de ser maior que zero.' using errcode = '22023';
  end if;
  v_base := btrim(regexp_replace(coalesce(p_descricao, ''), '\s*\(\d+/\d+\)\s*$', ''));
  if length(v_base) = 0 then
    raise exception 'Descreva o previsto.' using errcode = '22023';
  end if;
  if p_rubrica is distinct from v.rubrica_id then
    perform app.validar_rubrica_do_contrato(v_contrato, p_rubrica, v.sentido);
  end if;
  perform app.validar_cadastros_do_contrato(v_contrato, p_unidade, p_conta_bancaria);
  v_fornecedor := app.fornecedor_pelo_nome(v_contrato, p_fornecedor);

  update previstos_conecta p
     set vencimento = case
           when p.id = p_previsto then p_vencimento
           when p_vencimento <> v.vencimento then (p_vencimento + make_interval(months => p.parcela - v.parcela))::date
           else p.vencimento end,
         valor = round(p_valor, 2),
         descricao = case when p.serie_id is not null then format('%s (%s/%s)', v_base, p.parcela, p.parcelas) else btrim(p_descricao) end,
         rubrica_id = p_rubrica,
         fornecedor_id = v_fornecedor,
         conta_bancaria_id = p_conta_bancaria,
         unidade_id = p_unidade,
         forma_pagamento = p_forma
   where p.id = p_previsto
      or (p_seguintes and v.serie_id is not null and p.serie_id = v.serie_id and p.parcela > v.parcela and p.status = 'previsto');
  get diagnostics v_n = row_count;
  return v_n;
end $$;

drop function public.cancelar_previsto(uuid, text);
create function public.cancelar_previsto(p_previsto uuid, p_motivo text, p_seguintes boolean default false)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v   previstos_conecta;
  v_n integer;
begin
  select * into v from previstos_conecta where id = p_previsto for update;
  if v.id is null then
    raise exception 'Previsto não encontrado.' using errcode = 'P0002';
  end if;
  perform app.contrato_editavel_no_conecta(v.contrato_id);
  if v.status <> 'previsto' then
    raise exception 'Só se cancela o que ainda está previsto.' using errcode = '22023';
  end if;
  if length(btrim(coalesce(p_motivo, ''))) < 3 then
    raise exception 'Diga o motivo do cancelamento.' using errcode = '22023';
  end if;
  update previstos_conecta p set status = 'cancelado', motivo_cancelamento = btrim(p_motivo)
   where p.id = p_previsto
      or (p_seguintes and v.serie_id is not null and p.serie_id = v.serie_id and p.parcela > v.parcela and p.status = 'previsto');
  get diagnostics v_n = row_count;
  return v_n;
end $$;

create function public.reabrir_previsto(p_previsto uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v previstos_conecta;
begin
  select * into v from previstos_conecta where id = p_previsto for update;
  if v.id is null then
    raise exception 'Previsto não encontrado.' using errcode = 'P0002';
  end if;
  perform app.contrato_editavel_no_conecta(v.contrato_id);
  if v.status <> 'cancelado' then
    raise exception 'Só se reabre o que foi cancelado.' using errcode = '22023';
  end if;
  update previstos_conecta set status = 'previsto', motivo_cancelamento = null where id = p_previsto;
end $$;

-- Desfazer o pagamento: o lançamento vai para os excluídos e o previsto volta
-- a ficar em aberto. Devolve o lançamento excluído.
create function public.desfazer_pagamento(p_previsto uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v previstos_conecta;
begin
  select * into v from previstos_conecta where id = p_previsto for update;
  if v.id is null then
    raise exception 'Previsto não encontrado.' using errcode = 'P0002';
  end if;
  perform app.contrato_editavel_no_conecta(v.contrato_id);
  if v.status <> 'pago' then
    raise exception 'Este previsto não está pago.' using errcode = '22023';
  end if;
  perform public.excluir_lancamento(v.lancamento_id, 'Pagamento desfeito');
  return v.lancamento_id;
end $$;

-- ---------------------------------------------------------------------
-- 5. Plano de contas
-- ---------------------------------------------------------------------
create function public.editar_rubrica(p_rubrica uuid, p_nome text, p_ativa boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v rubricas;
begin
  select * into v from rubricas where id = p_rubrica and org_id = app.org_id() for update;
  if v.id is null or v.contratante_id is null or app.tipo() <> 'interno' or not app.tem_permissao('alimentacoes', 'editar')
     or v.contratante_id not in (select app.contratantes_permitidos()) then
    raise exception 'Você não pode mudar o plano de contas deste cliente.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_nome, ''))) = 0 then
    raise exception 'Dê um nome à conta.' using errcode = '22023';
  end if;
  if exists (
    select 1 from rubricas r
     where r.contratante_id = v.contratante_id and r.id <> v.id and r.pai_id is not distinct from v.pai_id
       and r.natureza = v.natureza and lower(btrim(r.nome)) = lower(btrim(p_nome))
  ) then
    raise exception 'Já existe uma conta com esse nome neste lugar do plano.' using errcode = '23505';
  end if;
  if not p_ativa and exists (select 1 from rubricas f where f.pai_id = v.id and f.status = 'ativo') then
    raise exception 'Esta conta tem subcontas ativas. Desative as subcontas antes.' using errcode = '22023';
  end if;
  if p_ativa and v.pai_id is not null and exists (select 1 from rubricas where id = v.pai_id and status <> 'ativo') then
    raise exception 'A conta de cima está desativada. Reative-a antes.' using errcode = '22023';
  end if;
  update rubricas
     set nome = btrim(p_nome), status = (case when p_ativa then 'ativo' else 'inativo' end)::status_generico
   where id = p_rubrica;
end $$;

-- ---------------------------------------------------------------------
-- Quem executa
-- ---------------------------------------------------------------------
revoke all on function public.editar_lancamento(uuid, numeric, text, date, uuid, text, uuid, uuid, uuid, forma_pagamento, text) from public, anon;
revoke all on function public.excluir_lancamento(uuid, text) from public, anon;
revoke all on function public.restaurar_lancamento(uuid) from public, anon;
revoke all on function public.transferir_entre_contas(uuid, date, numeric, uuid, uuid, text) from public, anon;
revoke all on function public.editar_previsto(uuid, date, numeric, text, uuid, text, uuid, uuid, forma_pagamento, boolean) from public, anon;
revoke all on function public.cancelar_previsto(uuid, text, boolean) from public, anon;
revoke all on function public.reabrir_previsto(uuid) from public, anon;
revoke all on function public.desfazer_pagamento(uuid) from public, anon;
revoke all on function public.editar_rubrica(uuid, text, boolean) from public, anon;
grant execute on function public.editar_lancamento(uuid, numeric, text, date, uuid, text, uuid, uuid, uuid, forma_pagamento, text) to authenticated;
grant execute on function public.excluir_lancamento(uuid, text) to authenticated;
grant execute on function public.restaurar_lancamento(uuid) to authenticated;
grant execute on function public.transferir_entre_contas(uuid, date, numeric, uuid, uuid, text) to authenticated;
grant execute on function public.editar_previsto(uuid, date, numeric, text, uuid, text, uuid, uuid, forma_pagamento, boolean) to authenticated;
grant execute on function public.cancelar_previsto(uuid, text, boolean) to authenticated;
grant execute on function public.reabrir_previsto(uuid) to authenticated;
grant execute on function public.desfazer_pagamento(uuid) to authenticated;
grant execute on function public.editar_rubrica(uuid, text, boolean) to authenticated;
