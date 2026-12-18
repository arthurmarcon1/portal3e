-- =====================================================================
-- 0053 — Previstos, pagamentos pendentes e lançamento pela tela
--
-- Pedido do Arthur (2026-12-18): "ter como cadastrar despesas com data
-- futura e valor; pagamentos pendentes; hoje parece que só tem
-- visualização". O Conecta só recebia lançamento por alimentação conferida
-- ou por importação. Agora a equipe interna trabalha o contrato:
--
-- 1. `previstos_conecta` — o que vai entrar ou sair numa data (conta de
--    luz do mês que vem, parcela do trator, venda combinada). Status
--    `previsto` → `pago` (vira lançamento) ou `cancelado` (com motivo).
--    Previsto não é lançamento: não entra nos painéis nem no saldo até ser
--    pago. "Pagamento pendente" = previsto com vencimento até hoje.
-- 2. `lancamentos_conecta.origem` ganha `manual`: lançamento feito na tela
--    pela equipe (direto, ou ao pagar um previsto). Sem alimentação e sem
--    chave de importação.
-- 3. Funções, todas checando interno com `alimentacoes:editar` no escopo e
--    as validações da conferência (rubrica folha do plano do cliente, do
--    lado certo; fornecedor e conta do cliente; propriedade do contrato):
--    `lancar_manual()`, `prever()`, `pagar_previsto()`, `cancelar_previsto()`,
--    `criar_rubrica()` (o plano de contas do cliente pela tela — rubrica
--    não tinha escrita fora de seed e script).
-- 4. `previstos_do_contrato()` — leitura com lista explícita de colunas
--    (invariante 10), para a empresa e o interno com `alimentacoes:ver`.
--    O contratante não recebe, como o saldo das contas (0047).
--
-- Fornecedor vai por NOME: existe (sem diferença de caixa) → usa; não
-- existe → cadastra no cliente, como a conferência faz.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Origem manual
-- ---------------------------------------------------------------------
alter table lancamentos_conecta drop constraint lancamentos_conecta_origem_valida;
alter table lancamentos_conecta add constraint lancamentos_conecta_origem_valida
  check (origem in ('alimentacao', 'importacao', 'manual'));

alter table lancamentos_conecta drop constraint lancamentos_conecta_origem_coerente;
alter table lancamentos_conecta add constraint lancamentos_conecta_origem_coerente check (
  (origem = 'alimentacao' and alimentacao_id is not null and importacao_chave is null)
  or (origem = 'importacao' and alimentacao_id is null and importacao_chave is not null)
  or (origem = 'manual' and alimentacao_id is null and importacao_chave is null)
);

comment on column lancamentos_conecta.origem is
  'alimentacao (conferência), importacao (planilha, 0045/0052) ou manual (lançado na tela pela equipe, ou previsto pago — 0053).';

-- ---------------------------------------------------------------------
-- 2. Previstos
-- ---------------------------------------------------------------------
create table previstos_conecta (
  id                  uuid primary key default gen_random_uuid(),
  org_id              uuid not null constraint previstos_conecta_org_fk references organizacoes(id) on delete cascade,
  contrato_id         uuid not null constraint previstos_conecta_contrato_fk references contratos(id) on delete restrict,
  unidade_id          uuid constraint previstos_conecta_unidade_fk references unidades(id) on delete restrict,
  sentido             text not null constraint previstos_conecta_sentido_valido check (sentido in ('entrada', 'saida')),
  rubrica_id          uuid constraint previstos_conecta_rubrica_fk references rubricas(id) on delete restrict,
  fornecedor_id       uuid constraint previstos_conecta_fornecedor_fk references fornecedores(id) on delete restrict,
  conta_bancaria_id   uuid constraint previstos_conecta_conta_fk references contas_bancarias(id) on delete restrict,
  forma_pagamento     forma_pagamento,
  descricao           text not null constraint previstos_conecta_descricao_preenchida check (length(trim(descricao)) > 0),
  valor               numeric(14, 2) not null constraint previstos_conecta_valor_positivo check (valor > 0),
  vencimento          date not null,
  status              text not null default 'previsto'
                        constraint previstos_conecta_status_valido check (status in ('previsto', 'pago', 'cancelado')),
  lancamento_id       uuid constraint previstos_conecta_lancamento_fk references lancamentos_conecta(id) on delete restrict
                        constraint previstos_conecta_um_lancamento unique,
  pago_em             date,
  motivo_cancelamento text,
  criado_por          uuid not null constraint previstos_conecta_criado_por_fk references usuarios(id) on delete restrict,
  criado_em           timestamptz not null default now(),
  atualizado_em       timestamptz not null default now(),
  constraint previstos_conecta_pago_coerente check ((status = 'pago') = (lancamento_id is not null and pago_em is not null)),
  constraint previstos_conecta_cancelado_com_motivo check (status <> 'cancelado' or length(trim(coalesce(motivo_cancelamento, ''))) >= 3)
);

create index previstos_conecta_por_contrato on previstos_conecta (contrato_id, status, vencimento);

comment on table previstos_conecta is
  'Entrada ou saída prevista numa data (conta a pagar/receber). Não é lançamento: vira um ao ser pago (pagar_previsto). 0053.';

create trigger trg_previstos_conecta_atualizado_em
  before update on previstos_conecta
  for each row execute function app.set_atualizado_em();

alter table previstos_conecta enable row level security;

create policy previstos_conecta_leitura on previstos_conecta for select to authenticated
  using (
    org_id = app.org_id() and app.tipo() = 'interno' and app.tem_permissao('alimentacoes', 'ver')
    and contrato_id in (select app.contratos_permitidos())
  );
-- Escrita só pelas funções abaixo (security definer): sem policy de insert,
-- update ou delete para a API.

-- ---------------------------------------------------------------------
-- 3. Validações comuns e funções de escrita
-- ---------------------------------------------------------------------

-- O contrato, se quem chama pode editar o Conecta nele; senão, 42501.
create function app.contrato_editavel_no_conecta(p_contrato uuid)
returns contratos
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v contratos;
begin
  select * into v from contratos
   where id = p_contrato and org_id = app.org_id() and id in (select app.contratos_permitidos());
  if v.id is null or app.tipo() <> 'interno' or not app.tem_permissao('alimentacoes', 'editar') then
    raise exception 'Você não pode lançar neste contrato.' using errcode = '42501';
  end if;
  return v;
end $$;

-- Rubrica folha do plano do cliente, do lado do sentido. Nula passa (previsto sem conta).
create function app.validar_rubrica_do_contrato(p_contrato contratos, p_rubrica uuid, p_sentido text)
returns void
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_natureza text;
  v_esperada text := 'despesa';
begin
  if p_rubrica is null then
    return;
  end if;
  if p_sentido = 'entrada' then
    v_esperada := 'receita';
  end if;
  select r.natureza::text into v_natureza
    from rubricas r
   where r.id = p_rubrica and r.org_id = p_contrato.org_id and r.status = 'ativo'
     and r.contratante_id is not distinct from (
       case when exists (select 1 from rubricas x where x.contratante_id = p_contrato.contratante_id and x.status = 'ativo')
            then p_contrato.contratante_id end
     )
     and not exists (select 1 from rubricas f where f.pai_id = r.id and f.status = 'ativo');
  if v_natureza is null then
    raise exception 'Escolha uma conta do plano deste cliente (a subconta, quando a conta tem subcontas).' using errcode = '22023';
  end if;
  if v_natureza <> v_esperada then
    raise exception 'A conta escolhida é de %, e o lançamento é de %.',
      (case v_natureza when 'receita' then 'entrada' else 'saída' end),
      (case p_sentido when 'entrada' then 'entrada' else 'saída' end) using errcode = '22023';
  end if;
end $$;

-- Fornecedor do cliente pelo nome: o que existe, ou um novo. Nome vazio = nenhum.
create function app.fornecedor_pelo_nome(p_contrato contratos, p_nome text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
begin
  if length(btrim(coalesce(p_nome, ''))) = 0 then
    return null;
  end if;
  select id into v_id from fornecedores
   where contratante_id = p_contrato.contratante_id and lower(trim(nome)) = lower(btrim(p_nome));
  if v_id is null then
    insert into fornecedores (org_id, contratante_id, nome)
    values (p_contrato.org_id, p_contrato.contratante_id, btrim(p_nome))
    returning id into v_id;
  end if;
  return v_id;
end $$;

create function app.validar_cadastros_do_contrato(p_contrato contratos, p_unidade uuid, p_conta uuid)
returns void
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if p_unidade is not null and not exists (
    select 1 from contrato_unidades cu where cu.contrato_id = p_contrato.id and cu.unidade_id = p_unidade
  ) then
    raise exception 'A propriedade escolhida não é deste contrato.' using errcode = '22023';
  end if;
  if p_conta is not null and not exists (
    select 1 from contas_bancarias cb where cb.id = p_conta and cb.contratante_id = p_contrato.contratante_id
  ) then
    raise exception 'A conta bancária escolhida não é deste cliente.' using errcode = '22023';
  end if;
end $$;

revoke all on function app.contrato_editavel_no_conecta(uuid) from public, anon;
revoke all on function app.validar_rubrica_do_contrato(contratos, uuid, text) from public, anon;
revoke all on function app.fornecedor_pelo_nome(contratos, text) from public, anon;
revoke all on function app.validar_cadastros_do_contrato(contratos, uuid, uuid) from public, anon;
grant execute on function app.contrato_editavel_no_conecta(uuid) to authenticated;
grant execute on function app.validar_rubrica_do_contrato(contratos, uuid, text) to authenticated;
grant execute on function app.fornecedor_pelo_nome(contratos, text) to authenticated;
grant execute on function app.validar_cadastros_do_contrato(contratos, uuid, uuid) to authenticated;

-- Lançamento feito na tela (realizado). Exige conta do plano.
create function public.lancar_manual(
  p_contrato       uuid,
  p_sentido        text,
  p_data           date,
  p_valor          numeric,
  p_descricao      text,
  p_rubrica        uuid,
  p_fornecedor     text default null,
  p_conta_bancaria uuid default null,
  p_unidade        uuid default null,
  p_forma          forma_pagamento default null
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
  if p_sentido not in ('entrada', 'saida') then
    raise exception 'Diga se é entrada ou saída.' using errcode = '22023';
  end if;
  if p_rubrica is null then
    raise exception 'Escolha a conta do plano.' using errcode = '22023';
  end if;
  perform app.validar_rubrica_do_contrato(v_contrato, p_rubrica, p_sentido);
  perform app.validar_cadastros_do_contrato(v_contrato, p_unidade, p_conta_bancaria);

  insert into lancamentos_conecta (
    org_id, contrato_id, unidade_id, rubrica_id, descricao, valor, competencia, data, criado_por,
    origem, tipo, fornecedor_id, conta_bancaria_id, forma_pagamento
  ) values (
    v_contrato.org_id, p_contrato, p_unidade, p_rubrica, btrim(p_descricao), round(p_valor, 2),
    date_trunc('month', p_data)::date, p_data, auth.uid(),
    'manual', 'movimento', app.fornecedor_pelo_nome(v_contrato, p_fornecedor), p_conta_bancaria, p_forma
  )
  returning id into v_id;
  return v_id;
end $$;

-- Previsto: uma vez, ou repetido todo mês (parcelas, conta fixa), até 36 vezes.
create function public.prever(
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
  v_i          integer;
begin
  if p_sentido not in ('entrada', 'saida') then
    raise exception 'Diga se é entrada ou saída.' using errcode = '22023';
  end if;
  if coalesce(p_vezes, 1) not between 1 and 36 then
    raise exception 'Repita de 1 a 36 vezes.' using errcode = '22023';
  end if;
  perform app.validar_rubrica_do_contrato(v_contrato, p_rubrica, p_sentido);
  perform app.validar_cadastros_do_contrato(v_contrato, p_unidade, p_conta_bancaria);
  v_fornecedor := app.fornecedor_pelo_nome(v_contrato, p_fornecedor);

  for v_i in 0 .. coalesce(p_vezes, 1) - 1 loop
    insert into previstos_conecta (
      org_id, contrato_id, unidade_id, sentido, rubrica_id, fornecedor_id, conta_bancaria_id,
      forma_pagamento, descricao, valor, vencimento, criado_por
    ) values (
      v_contrato.org_id, p_contrato, p_unidade, p_sentido, p_rubrica, v_fornecedor, p_conta_bancaria,
      p_forma,
      btrim(p_descricao) || (case when p_vezes > 1 then format(' (%s/%s)', v_i + 1, p_vezes) else '' end),
      round(p_valor, 2), (p_vencimento + make_interval(months => v_i))::date, auth.uid()
    );
  end loop;
  return coalesce(p_vezes, 1);
end $$;

-- Pagar: vira lançamento manual na data do pagamento. A conta do plano pode
-- ser escolhida agora (previsto sem conta); o valor pago pode diferir do previsto.
create function public.pagar_previsto(
  p_previsto       uuid,
  p_data           date,
  p_valor          numeric default null,
  p_rubrica        uuid default null,
  p_conta_bancaria uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_previsto previstos_conecta;
  v_contrato contratos;
  v_rubrica  uuid;
  v_conta    uuid;
  v_id       uuid;
begin
  select * into v_previsto from previstos_conecta where id = p_previsto for update;
  if v_previsto.id is null then
    raise exception 'Previsto não encontrado.' using errcode = 'P0002';
  end if;
  v_contrato := app.contrato_editavel_no_conecta(v_previsto.contrato_id);
  if v_previsto.status <> 'previsto' then
    raise exception 'Este previsto já está %.', (case v_previsto.status when 'pago' then 'pago' else 'cancelado' end) using errcode = '22023';
  end if;
  v_rubrica := coalesce(p_rubrica, v_previsto.rubrica_id);
  v_conta := coalesce(p_conta_bancaria, v_previsto.conta_bancaria_id);
  if v_rubrica is null then
    raise exception 'Escolha a conta do plano para registrar o pagamento.' using errcode = '22023';
  end if;
  perform app.validar_rubrica_do_contrato(v_contrato, v_rubrica, v_previsto.sentido);
  perform app.validar_cadastros_do_contrato(v_contrato, null, v_conta);

  insert into lancamentos_conecta (
    org_id, contrato_id, unidade_id, rubrica_id, descricao, valor, competencia, data, criado_por,
    origem, tipo, fornecedor_id, conta_bancaria_id, forma_pagamento
  ) values (
    v_contrato.org_id, v_contrato.id, v_previsto.unidade_id, v_rubrica, v_previsto.descricao,
    round(coalesce(p_valor, v_previsto.valor), 2), date_trunc('month', p_data)::date, p_data, auth.uid(),
    'manual', 'movimento', v_previsto.fornecedor_id, v_conta, v_previsto.forma_pagamento
  )
  returning id into v_id;

  update previstos_conecta
     set status = 'pago', lancamento_id = v_id, pago_em = p_data, rubrica_id = v_rubrica, conta_bancaria_id = v_conta
   where id = p_previsto;
  return v_id;
end $$;

create function public.cancelar_previsto(p_previsto uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_previsto previstos_conecta;
begin
  select * into v_previsto from previstos_conecta where id = p_previsto for update;
  if v_previsto.id is null then
    raise exception 'Previsto não encontrado.' using errcode = 'P0002';
  end if;
  perform app.contrato_editavel_no_conecta(v_previsto.contrato_id);
  if v_previsto.status <> 'previsto' then
    raise exception 'Só se cancela o que ainda está previsto.' using errcode = '22023';
  end if;
  if length(btrim(coalesce(p_motivo, ''))) < 3 then
    raise exception 'Diga o motivo do cancelamento.' using errcode = '22023';
  end if;
  update previstos_conecta set status = 'cancelado', motivo_cancelamento = btrim(p_motivo) where id = p_previsto;
end $$;

-- Conta ou subconta nova no plano do cliente. A subconta herda a natureza (trigger da 0042).
create function public.criar_rubrica(p_contratante uuid, p_nome text, p_natureza text default null, p_pai uuid default null)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_org   uuid;
  v_pai   rubricas;
  v_nat   text := p_natureza;
  v_chave text;
  v_id    uuid;
begin
  select org_id into v_org from contratantes where id = p_contratante and org_id = app.org_id();
  if v_org is null or app.tipo() <> 'interno' or not app.tem_permissao('alimentacoes', 'editar')
     or p_contratante not in (select app.contratantes_permitidos()) then
    raise exception 'Você não pode mudar o plano de contas deste cliente.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_nome, ''))) = 0 then
    raise exception 'Dê um nome à conta.' using errcode = '22023';
  end if;
  if p_pai is not null then
    select * into v_pai from rubricas where id = p_pai and contratante_id = p_contratante;
    if v_pai.id is null or v_pai.pai_id is not null then
      raise exception 'A conta pai tem de ser uma conta (não subconta) do plano deste cliente.' using errcode = '22023';
    end if;
    v_nat := v_pai.natureza::text;
    v_chave := v_pai.chave || '.' || regexp_replace(lower(unaccent_portal(btrim(p_nome))), '[^a-z0-9]+', '_', 'g');
  else
    if coalesce(v_nat, '') not in ('receita', 'despesa') then
      raise exception 'Diga se a conta é de entrada ou de saída.' using errcode = '22023';
    end if;
    v_chave := (case v_nat when 'receita' then 'r_' else 'd_' end)
               || regexp_replace(lower(unaccent_portal(btrim(p_nome))), '[^a-z0-9]+', '_', 'g');
  end if;
  v_chave := trim(both '_' from v_chave);
  if exists (select 1 from rubricas where org_id = v_org and contratante_id = p_contratante and chave = v_chave) then
    raise exception 'Já existe uma conta com esse nome no plano deste cliente.' using errcode = '23505';
  end if;
  insert into rubricas (org_id, contratante_id, chave, nome, natureza, pai_id)
  values (v_org, p_contratante, v_chave, btrim(p_nome), v_nat::natureza_lancamento, p_pai)
  returning id into v_id;
  return v_id;
end $$;

-- Sem a extensão unaccent: troca os acentos do português, que é o que o plano usa.
create function public.unaccent_portal(p text)
returns text
language sql
immutable
as $$
  select translate(p, 'áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ', 'aaaaaeeeeiiiiooooouuuucnAAAAAEEEEIIIIOOOOOUUUUCN')
$$;

-- ---------------------------------------------------------------------
-- 4. Leitura para a empresa e a equipe (lista explícita)
-- ---------------------------------------------------------------------
create function public.previstos_do_contrato(p_contrato uuid)
returns table (
  id uuid,
  vencimento date,
  descricao text,
  valor numeric,
  sentido text,
  status text,
  pago_em date,
  rubrica text,
  fornecedor text,
  unidade text,
  conta_bancaria text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p.id, p.vencimento, p.descricao, p.valor, p.sentido, p.status, p.pago_em,
         coalesce(pai.nome || ' › ', '') || r.nome, f.nome, u.nome, cb.nome
    from previstos_conecta p
    join contratos c on c.id = p.contrato_id
    left join rubricas r on r.id = p.rubrica_id
    left join rubricas pai on pai.id = r.pai_id
    left join fornecedores f on f.id = p.fornecedor_id
    left join unidades u on u.id = p.unidade_id
    left join contas_bancarias cb on cb.id = p.conta_bancaria_id
   where p.contrato_id = p_contrato
     and c.org_id = app.org_id()
     and app.tipo() in ('empresa', 'interno')
     and app.tem_permissao('alimentacoes', 'ver')
     and c.id in (select app.contratos_permitidos())
     and p.status <> 'cancelado'
   order by p.vencimento, p.descricao
$$;

comment on function public.previstos_do_contrato(uuid) is
  'Previstos (a pagar/receber) e pagos do contrato, sem os cancelados. Empresa e interno com alimentacoes:ver, no escopo. Contratante não. 0053.';

revoke all on function public.lancar_manual(uuid, text, date, numeric, text, uuid, text, uuid, uuid, forma_pagamento) from public, anon;
revoke all on function public.prever(uuid, text, date, numeric, text, uuid, text, uuid, uuid, forma_pagamento, integer) from public, anon;
revoke all on function public.pagar_previsto(uuid, date, numeric, uuid, uuid) from public, anon;
revoke all on function public.cancelar_previsto(uuid, text) from public, anon;
revoke all on function public.criar_rubrica(uuid, text, text, uuid) from public, anon;
revoke all on function public.previstos_do_contrato(uuid) from public, anon;
grant execute on function public.lancar_manual(uuid, text, date, numeric, text, uuid, text, uuid, uuid, forma_pagamento) to authenticated;
grant execute on function public.prever(uuid, text, date, numeric, text, uuid, text, uuid, uuid, forma_pagamento, integer) to authenticated;
grant execute on function public.pagar_previsto(uuid, date, numeric, uuid, uuid) to authenticated;
grant execute on function public.cancelar_previsto(uuid, text) to authenticated;
grant execute on function public.criar_rubrica(uuid, text, text, uuid) to authenticated;
grant execute on function public.previstos_do_contrato(uuid) to authenticated;
