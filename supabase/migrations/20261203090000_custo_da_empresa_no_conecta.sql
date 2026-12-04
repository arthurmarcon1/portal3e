-- =====================================================================
-- 0037 — Custo da empresa no Conecta, e a chave da rubrica na leitura
--
-- Pedido do gerente (2026-12-03, docs/06): separar o que a EMPRESA (a Marcon)
-- gastou para atender o cliente — a gasolina da visita, quem foi — do que foi
-- gasto NA propriedade. Os dois podem ter a mesma rubrica (gasolina dos dois,
-- alimentação dos dois); o que muda é de quem é o custo.
--
-- 1. `lancamentos_conecta.custo_de` ('propriedade' | 'empresa') e
--    `responsavel` (quem foi, texto livre, opcional). Tudo o que já existe é
--    da propriedade — o default diz isso.
-- 2. `conferir_alimentacao()` ganha os dois parâmetros, com default: quem
--    confere decide. A assinatura muda, então a antiga sai (drop) — uma
--    sobrecarga com default deixaria a chamada de 6 argumentos ambígua.
-- 3. `lancamentos_conecta_do_escopo()` devolve também `rubrica_chave`,
--    `custo_de` e `responsavel`. O PRODUTOR (contratante) continua vendo só o
--    custo da propriedade: o custo da empresa para atendê-lo é dado da
--    empresa, bloqueado por padrão (provisório — docs/06).
--
-- Lançamento continua sem update nem delete.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Colunas
-- ---------------------------------------------------------------------
alter table lancamentos_conecta
  add column custo_de text not null default 'propriedade'
    constraint lancamentos_conecta_custo_de_valido check (custo_de in ('propriedade', 'empresa')),
  add column responsavel text
    constraint lancamentos_conecta_responsavel_preenchido check (responsavel is null or length(trim(responsavel)) > 0);

comment on column lancamentos_conecta.custo_de is
  'De quem é o custo: da propriedade (gasto no cliente) ou da empresa (gasto para atender o cliente). 0037.';
comment on column lancamentos_conecta.responsavel is
  'Quem teve o custo (ex.: quem fez a visita). Texto livre, opcional. 0037.';

-- ---------------------------------------------------------------------
-- 2. Conferir
-- ---------------------------------------------------------------------
drop function public.conferir_alimentacao(uuid, uuid, uuid, text, numeric, date);

create function public.conferir_alimentacao(
  p_alimentacao uuid,
  p_rubrica     uuid,
  p_unidade     uuid,
  p_descricao   text,
  p_valor       numeric,
  p_competencia date,
  p_custo_de    text default 'propriedade',
  p_responsavel text default null
)
returns uuid
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_alimentacao alimentacoes;
  v_lancamento  uuid;
begin
  if coalesce(p_custo_de, '') not in ('propriedade', 'empresa') then
    raise exception 'Diga se o custo é da propriedade ou da empresa.' using errcode = '22023';
  end if;

  if p_unidade is not null and not exists (
    select 1 from contrato_unidades cu
      join alimentacoes a on a.contrato_id = cu.contrato_id
     where a.id = p_alimentacao and cu.unidade_id = p_unidade
  ) then
    raise exception 'O cliente escolhido não pertence ao contrato desta alimentação.' using errcode = '22023';
  end if;

  if not exists (
    select 1 from rubricas r
      join alimentacoes a on a.org_id = r.org_id
     where a.id = p_alimentacao and r.id = p_rubrica and r.status = 'ativo'
  ) then
    raise exception 'Escolha uma rubrica ativa.' using errcode = '22023';
  end if;

  update alimentacoes set status = 'conferida'
   where id = p_alimentacao and status = 'pendente'
  returning * into v_alimentacao;

  if v_alimentacao.id is null then
    raise exception 'Esta alimentação não está pendente, ou você não pode conferi-la.' using errcode = 'P0002';
  end if;

  insert into lancamentos_conecta (org_id, contrato_id, unidade_id, alimentacao_id, rubrica_id,
                                   descricao, valor, competencia, criado_por, custo_de, responsavel)
  values (v_alimentacao.org_id, v_alimentacao.contrato_id, p_unidade, v_alimentacao.id, p_rubrica,
          trim(p_descricao), p_valor, date_trunc('month', p_competencia)::date, auth.uid(),
          p_custo_de, nullif(trim(coalesce(p_responsavel, '')), ''))
  returning id into v_lancamento;

  return v_lancamento;
end $$;

revoke all on function public.conferir_alimentacao(uuid, uuid, uuid, text, numeric, date, text, text) from public, anon;
grant execute on function public.conferir_alimentacao(uuid, uuid, uuid, text, numeric, date, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 3. Leitura de fora da 3e (invariante 10: lista explícita de colunas)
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
  responsavel text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select l.id, l.contrato_id, c.numero, l.unidade_id, u.nome, r.nome, r.chave,
         l.descricao, l.valor, l.competencia, l.criado_em, l.custo_de, l.responsavel
    from lancamentos_conecta l
    join contratos c     on c.id = l.contrato_id
    join rubricas r      on r.id = l.rubrica_id
    left join unidades u on u.id = l.unidade_id
   where app.tipo() in ('empresa', 'contratante')
     and app.tem_permissao('alimentacoes', 'ver')
     and l.org_id = app.org_id()
     and l.contrato_id in (select app.contratos_permitidos())
     -- O produtor vê só as propriedades dele, e só o custo da propriedade:
     -- o que a empresa gastou para atendê-lo é dado da empresa (docs/06).
     -- A empresa vê o contrato inteiro, os dois custos.
     and (
       app.tipo() = 'empresa'
       or (l.unidade_id in (select app.unidades_permitidas()) and l.custo_de = 'propriedade')
     )
   order by l.competencia desc, l.criado_em desc
$$;

revoke all on function public.lancamentos_conecta_do_escopo() from public, anon;
grant execute on function public.lancamentos_conecta_do_escopo() to authenticated;
