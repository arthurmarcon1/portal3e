-- =====================================================================
-- 0050 — Fechamento do mês do contrato
--
-- Pedido de 2026-12-17, item 3: "saldo inicial + entradas − saídas = saldo
-- calculado, ao lado do saldo informado do extrato, com a diferença em
-- destaque. O mês só fecha sem diferença e sem pendência. Fechar trava a
-- edição e registra quem fechou e quando." Decisões do Arthur no mesmo dia:
--
-- - quem fecha é a equipe interna, em /admin (`alimentacoes:editar`);
-- - o saldo do extrato é digitado no fechamento, por conta; a abertura do
--   mês seguinte, quando importada, vem como sugestão;
-- - só o Admin geral reabre, com motivo, que vai à auditoria. "Admin geral"
--   é permissão, não nome de perfil (docs/03, decisão 4): reabrir exige
--   `alimentacoes:editar` E `administracao:editar` — hoje, só esse perfil.
--
-- O histórico fica: reabrir não apaga o fechamento, marca quem reabriu,
-- quando e por quê. Fechar de novo é uma linha nova.
--
-- 1. `fechamentos_de_mes` e `fechamento_saldos` (o calculado e o do extrato
--    de cada conta, no momento do fechamento). Leitura: interno com
--    `alimentacoes:ver`, no escopo. Escrita só pelas funções abaixo — sem
--    policy de escrita.
-- 2. `saldos_para_fechar()` — a conta do fechamento, por conta bancária, a
--    mesma de `saldosDoMes()` na tela (0047): a última abertura informada até
--    o mês, mais o movimento do contrato desde então. Traz a abertura do mês
--    seguinte, quando informada, como sugestão do extrato.
-- 3. `fechar_mes()` e `reabrir_mes()`.
-- 4. Trava: com o mês fechado, lançamento do contrato naquele mês não entra,
--    não muda e não sai; saldo de abertura daquele mês, das contas do
--    cliente, também não. Vale para quem chega pela API (usuário ou
--    `service_role`: a importação respeita o fechamento). Só a conexão
--    direta ao banco, sem JWT (migração), passa.
-- 5. `meses_fechados()` — para a empresa ver "mês fechado/aberto", com lista
--    explícita de colunas (invariante 10).
-- =====================================================================

create table fechamentos_de_mes (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null constraint fechamentos_de_mes_org_fk references organizacoes(id) on delete cascade,
  contrato_id       uuid not null constraint fechamentos_de_mes_contrato_fk references contratos(id) on delete restrict,
  competencia       date not null constraint fechamentos_de_mes_competencia_mes check (extract(day from competencia) = 1),
  fechado_por       uuid not null constraint fechamentos_de_mes_fechado_por_fk references usuarios(id) on delete restrict,
  fechado_em        timestamptz not null default now(),
  reaberto_por      uuid constraint fechamentos_de_mes_reaberto_por_fk references usuarios(id) on delete restrict,
  reaberto_em       timestamptz,
  motivo_reabertura text,
  criado_em         timestamptz not null default now(),
  atualizado_em     timestamptz not null default now(),
  constraint fechamentos_de_mes_reabertura_completa check (
    (reaberto_em is null and reaberto_por is null and motivo_reabertura is null)
    or (reaberto_em is not null and reaberto_por is not null and length(btrim(motivo_reabertura)) >= 10)
  )
);

comment on table fechamentos_de_mes is
  'Fechamento do mês de um contrato. Reaberto = reaberto_em preenchido; o histórico fica. Um fechamento vigente por contrato e mês. 0050.';

create unique index fechamentos_de_mes_um_vigente on fechamentos_de_mes (contrato_id, competencia) where reaberto_em is null;

create table fechamento_saldos (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null constraint fechamento_saldos_org_fk references organizacoes(id) on delete cascade,
  fechamento_id     uuid not null constraint fechamento_saldos_fechamento_fk references fechamentos_de_mes(id) on delete cascade,
  conta_bancaria_id uuid not null constraint fechamento_saldos_conta_fk references contas_bancarias(id) on delete restrict,
  saldo_calculado   numeric(14, 2) not null,
  saldo_extrato     numeric(14, 2) not null,
  criado_em         timestamptz not null default now(),
  constraint fechamento_saldos_um_por_conta unique (fechamento_id, conta_bancaria_id)
);

comment on table fechamento_saldos is
  'Saldo calculado e saldo do extrato de cada conta no fechamento do mês. 0050.';

alter table fechamentos_de_mes enable row level security;
alter table fechamento_saldos enable row level security;

create policy fechamentos_de_mes_leitura on fechamentos_de_mes for select to authenticated
  using (
    org_id = app.org_id() and app.tipo() = 'interno'
    and app.tem_permissao('alimentacoes', 'ver')
    and contrato_id in (select app.contratos_permitidos())
  );

create policy fechamento_saldos_leitura on fechamento_saldos for select to authenticated
  using (exists (select 1 from fechamentos_de_mes f where f.id = fechamento_id));

-- ---------------------------------------------------------------------
-- A trava
-- ---------------------------------------------------------------------

create function app.mes_fechado(p_contrato uuid, p_competencia date)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from fechamentos_de_mes
     where contrato_id = p_contrato
       and competencia = date_trunc('month', p_competencia)::date
       and reaberto_em is null
  )
$$;

-- Conexão direta ao banco (migração) não traz JWT; a API sempre traz, até a
-- do `service_role`.
create function app.sem_jwt()
returns boolean
language sql
stable
as $$ select nullif(current_setting('request.jwt.claims', true), '') is null $$;

create function app.lancamento_em_mes_aberto()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if app.sem_jwt() then
    return coalesce(new, old);
  end if;
  if tg_op in ('UPDATE', 'DELETE') and app.mes_fechado(old.contrato_id, old.competencia) then
    raise exception 'O mês de % está fechado: o lançamento não muda. Peça ao Admin geral para reabrir o mês.',
      to_char(old.competencia, 'MM/YYYY') using errcode = '22023';
  end if;
  if tg_op in ('INSERT', 'UPDATE') and app.mes_fechado(new.contrato_id, new.competencia) then
    raise exception 'O mês de % está fechado: não entra lançamento novo nele. Peça ao Admin geral para reabrir o mês.',
      to_char(new.competencia, 'MM/YYYY') using errcode = '22023';
  end if;
  return coalesce(new, old);
end $$;

create trigger trg_lancamento_em_mes_aberto
  before insert or update or delete on lancamentos_conecta
  for each row execute function app.lancamento_em_mes_aberto();

create function app.saldo_em_mes_aberto()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_linha saldos_de_abertura := coalesce(new, old);
begin
  if app.sem_jwt() then
    return coalesce(new, old);
  end if;
  if exists (
    select 1
      from contas_bancarias cb
      join contratos c on c.contratante_id = cb.contratante_id
     where cb.id in (old.conta_bancaria_id, new.conta_bancaria_id)
       and app.mes_fechado(c.id, v_linha.competencia)
  ) or (tg_op = 'UPDATE' and old.competencia is distinct from new.competencia and exists (
    select 1
      from contas_bancarias cb
      join contratos c on c.contratante_id = cb.contratante_id
     where cb.id = old.conta_bancaria_id
       and app.mes_fechado(c.id, old.competencia)
  )) then
    raise exception 'O mês de % está fechado: o saldo de abertura dele não muda. Peça ao Admin geral para reabrir o mês.',
      to_char(v_linha.competencia, 'MM/YYYY') using errcode = '22023';
  end if;
  return coalesce(new, old);
end $$;

create trigger trg_saldo_em_mes_aberto
  before insert or update or delete on saldos_de_abertura
  for each row execute function app.saldo_em_mes_aberto();

-- ---------------------------------------------------------------------
-- A conta do fechamento
-- ---------------------------------------------------------------------

create function public.saldos_para_fechar(p_contrato uuid, p_competencia date)
returns table (
  conta_id uuid,
  conta text,
  saldo_abertura numeric,
  abertura_informada boolean,
  entradas numeric,
  saidas numeric,
  transferencias numeric,
  saldo_calculado numeric,
  saldo_seguinte numeric
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with mes as (select date_trunc('month', p_competencia)::date as m),
  todas as (select * from contas_do_contrato(p_contrato)),
  ate as (select t.* from todas t, mes where t.competencia <= mes.m),
  base as (
    select distinct on (a.conta_id) a.conta_id, a.competencia as desde, a.saldo_abertura as saldo
      from ate a
     where a.saldo_abertura is not null
     order by a.conta_id, a.competencia desc
  ),
  por_conta as (
    select a.conta_id, min(a.conta) as conta,
           -- Movimento depois da última abertura informada e antes do mês.
           coalesce(sum(a.entradas - a.saidas + a.transferencias_entrada - a.transferencias_saida)
                    filter (where a.competencia >= b.desde and a.competencia < mes.m), 0) as antes,
           coalesce(sum(a.entradas) filter (where a.competencia = mes.m), 0) as entradas,
           coalesce(sum(a.saidas) filter (where a.competencia = mes.m), 0) as saidas,
           coalesce(sum(a.transferencias_entrada - a.transferencias_saida) filter (where a.competencia = mes.m), 0) as transferencias,
           bool_or(a.saldo_abertura is not null and a.competencia = mes.m) as informada,
           min(b.saldo) as base
      from ate a
      cross join mes
      left join base b on b.conta_id = a.conta_id
     group by a.conta_id
  )
  select p.conta_id, p.conta,
         p.base + p.antes,
         coalesce(p.informada, false),
         p.entradas, p.saidas, p.transferencias,
         round(p.base + p.antes + p.entradas - p.saidas + p.transferencias, 2),
         (select t.saldo_abertura from todas t, mes
           where t.conta_id = p.conta_id and t.competencia = (mes.m + interval '1 month')::date)
    from por_conta p
   order by p.conta
$$;

comment on function public.saldos_para_fechar(uuid, date) is
  'Por conta bancária do cliente: abertura do mês (informada ou levada do anterior), movimento do contrato, saldo calculado e a abertura informada do mês seguinte (sugestão do extrato). Sobre contas_do_contrato (0047). 0050.';

revoke all on function public.saldos_para_fechar(uuid, date) from public, anon;
grant execute on function public.saldos_para_fechar(uuid, date) to authenticated;

-- ---------------------------------------------------------------------
-- Fechar e reabrir
-- ---------------------------------------------------------------------

-- p_extratos: [{"conta_bancaria_id": "…", "saldo": 123.45}, …], uma por conta.
create function public.fechar_mes(p_contrato uuid, p_competencia date, p_extratos jsonb)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_mes        date := date_trunc('month', p_competencia)::date;
  v_contrato   contratos;
  v_fechamento uuid;
  v_conta      record;
  v_extrato    numeric;
  v_pendencias integer;
begin
  select * into v_contrato from contratos
   where id = p_contrato and org_id = app.org_id() and id in (select app.contratos_permitidos());
  if v_contrato.id is null or app.tipo() <> 'interno' or not app.tem_permissao('alimentacoes', 'editar') then
    raise exception 'Você não pode fechar o mês deste contrato.' using errcode = '42501';
  end if;
  if app.mes_fechado(p_contrato, v_mes) then
    raise exception 'O mês de % já está fechado.', to_char(v_mes, 'MM/YYYY') using errcode = '22023';
  end if;

  select count(distinct id) into v_pendencias from pendencias_do_mes(p_contrato, v_mes);
  if v_pendencias > 0 then
    raise exception 'Ainda há % item(ns) pendente(s) neste mês. Resolva a lista de pendências antes de fechar.', v_pendencias
      using errcode = '22023';
  end if;

  if exists (
    select 1 from jsonb_array_elements(coalesce(p_extratos, '[]'::jsonb)) e
     where not exists (select 1 from saldos_para_fechar(p_contrato, v_mes) s where s.conta_id::text = e ->> 'conta_bancaria_id')
  ) then
    raise exception 'Há saldo de extrato para uma conta que não é deste cliente.' using errcode = '22023';
  end if;

  insert into fechamentos_de_mes (org_id, contrato_id, competencia, fechado_por)
  values (v_contrato.org_id, p_contrato, v_mes, auth.uid())
  returning id into v_fechamento;

  for v_conta in select * from saldos_para_fechar(p_contrato, v_mes) loop
    if v_conta.saldo_calculado is null then
      raise exception 'A conta % não tem saldo de abertura informado: sem ele não há saldo calculado para conferir.', v_conta.conta
        using errcode = '22023';
    end if;
    select (e ->> 'saldo')::numeric into v_extrato
      from jsonb_array_elements(p_extratos) e
     where e ->> 'conta_bancaria_id' = v_conta.conta_id::text
     limit 1;
    if v_extrato is null then
      raise exception 'Informe o saldo do extrato da conta %.', v_conta.conta using errcode = '22023';
    end if;
    if abs(round(v_extrato, 2) - v_conta.saldo_calculado) >= 0.005 then
      raise exception 'A conta % não bate com o extrato: calculado %, extrato %. O mês só fecha sem diferença.',
        v_conta.conta, replace(to_char(v_conta.saldo_calculado, 'FM999999990.00'), '.', ','), replace(to_char(round(v_extrato, 2), 'FM999999990.00'), '.', ',')
        using errcode = '22023';
    end if;
    insert into fechamento_saldos (org_id, fechamento_id, conta_bancaria_id, saldo_calculado, saldo_extrato)
    values (v_contrato.org_id, v_fechamento, v_conta.conta_id, v_conta.saldo_calculado, round(v_extrato, 2));
    -- O extrato vira a abertura do mês seguinte, quando ela não foi informada.
    insert into saldos_de_abertura (org_id, conta_bancaria_id, competencia, saldo)
    values (v_contrato.org_id, v_conta.conta_id, (v_mes + interval '1 month')::date, round(v_extrato, 2))
    on conflict (conta_bancaria_id, competencia) do nothing;
  end loop;

  return v_fechamento;
end $$;

comment on function public.fechar_mes(uuid, date, jsonb) is
  'Fecha o mês do contrato: sem pendência e com o extrato de cada conta igual ao saldo calculado. Interno com alimentacoes:editar, no escopo. 0050.';

revoke all on function public.fechar_mes(uuid, date, jsonb) from public, anon;
grant execute on function public.fechar_mes(uuid, date, jsonb) to authenticated;

create function public.reabrir_mes(p_contrato uuid, p_competencia date, p_motivo text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_fechamento uuid;
begin
  if app.tipo() <> 'interno'
     or not app.tem_permissao('alimentacoes', 'editar')
     or not app.tem_permissao('administracao', 'editar')
     or not exists (select 1 from contratos where id = p_contrato and org_id = app.org_id() and id in (select app.contratos_permitidos())) then
    raise exception 'Só o Admin geral reabre um mês fechado.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_motivo, ''))) < 10 then
    raise exception 'Escreva o motivo da reabertura (pelo menos 10 caracteres).' using errcode = '22023';
  end if;

  update fechamentos_de_mes
     set reaberto_por = auth.uid(), reaberto_em = now(), motivo_reabertura = btrim(p_motivo), atualizado_em = now()
   where contrato_id = p_contrato
     and competencia = date_trunc('month', p_competencia)::date
     and reaberto_em is null
  returning id into v_fechamento;
  if v_fechamento is null then
    raise exception 'Este mês não está fechado.' using errcode = 'P0002';
  end if;
  return v_fechamento;
end $$;

comment on function public.reabrir_mes(uuid, date, text) is
  'Reabre o mês fechado do contrato, com motivo. Exige alimentacoes:editar e administracao:editar (Admin geral). O fechamento fica no histórico. 0050.';

revoke all on function public.reabrir_mes(uuid, date, text) from public, anon;
grant execute on function public.reabrir_mes(uuid, date, text) to authenticated;

-- ---------------------------------------------------------------------
-- Leitura para a empresa
-- ---------------------------------------------------------------------

create function public.meses_fechados(p_contrato uuid)
returns table (competencia date, fechado_em timestamptz)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select f.competencia, f.fechado_em
    from fechamentos_de_mes f
    join contratos c on c.id = f.contrato_id
   where f.contrato_id = p_contrato
     and f.reaberto_em is null
     and c.org_id = app.org_id()
     and app.tipo() in ('empresa', 'interno')
     and app.tem_permissao('alimentacoes', 'ver')
     and c.id in (select app.contratos_permitidos())
   order by f.competencia
$$;

comment on function public.meses_fechados(uuid) is
  'Meses fechados do contrato (só competência e quando). Empresa e interno com alimentacoes:ver, no escopo. 0050.';

revoke all on function public.meses_fechados(uuid) from public, anon;
grant execute on function public.meses_fechados(uuid) to authenticated;
