-- =====================================================================
-- 0044 — Conferência com os campos do livro caixa
--
-- Roadmap Bica (2026-12-09, prompt 1). As 0039–0043 criaram fornecedor,
-- conta bancária, forma de pagamento, plano de contas por cliente e
-- transferência. Aqui a conferência passa a gravá-los — todos opcionais, com
-- default, então a chamada de antes (8 argumentos) continua igual.
--
-- `conferir_alimentacao()` muda de assinatura, então a antiga sai (drop):
-- uma sobrecarga com default deixaria a chamada ambígua (como na 0037).
--
-- Regras novas, todas na função (a RLS continua sendo a de quem chama —
-- SECURITY INVOKER):
-- - Movimento exige rubrica, e a rubrica tem de ser do plano do cliente do
--   contrato: o plano próprio, se ele tiver; senão, as da organização (0042).
--   E é folha da árvore: subconta, ou conta sem subcontas.
-- - Transferência não leva rubrica nem "de quem é o custo"; leva ao menos uma
--   conta (de onde sai / para onde entra), diferentes (0043).
-- - Fornecedor e contas são do cliente do contrato.
-- - Número de cheque só com forma cheque, só dígitos (0041).
-- =====================================================================

drop function public.conferir_alimentacao(uuid, uuid, uuid, text, numeric, date, text, text);

create function public.conferir_alimentacao(
  p_alimentacao     uuid,
  p_rubrica         uuid,
  p_unidade         uuid,
  p_descricao       text,
  p_valor           numeric,
  p_competencia     date,
  p_custo_de        text default 'propriedade',
  p_responsavel     text default null,
  p_tipo            text default 'movimento',
  p_fornecedor      uuid default null,
  p_conta_bancaria  uuid default null,
  p_conta_destino   uuid default null,
  p_forma_pagamento forma_pagamento default null,
  p_cheque_numero   text default null
)
returns uuid
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_alimentacao alimentacoes;
  v_contrato    contratos;
  v_lancamento  uuid;
  v_cheque      text := nullif(trim(coalesce(p_cheque_numero, '')), '');
begin
  if coalesce(p_tipo, '') not in ('movimento', 'transferencia') then
    raise exception 'Diga se é um movimento (entrada ou saída) ou uma transferência entre contas.' using errcode = '22023';
  end if;
  if coalesce(p_custo_de, '') not in ('propriedade', 'empresa') then
    raise exception 'Diga se o custo é da propriedade ou da empresa.' using errcode = '22023';
  end if;

  select c.* into v_contrato
    from contratos c join alimentacoes a on a.contrato_id = c.id
   where a.id = p_alimentacao;
  -- Sem contrato visível = alimentação que a pessoa não enxerga: o update
  -- abaixo devolve o erro certo (P0002).

  if p_unidade is not null and not exists (
    select 1 from contrato_unidades cu where cu.contrato_id = v_contrato.id and cu.unidade_id = p_unidade
  ) then
    raise exception 'O cliente escolhido não pertence ao contrato desta alimentação.' using errcode = '22023';
  end if;

  if p_tipo = 'movimento' then
    if p_rubrica is null or not exists (
      select 1 from rubricas r
       where r.id = p_rubrica and r.org_id = v_contrato.org_id and r.status = 'ativo'
         -- Plano do cliente se ele tiver um; senão, o da organização (0042).
         and r.contratante_id is not distinct from (
           case when exists (select 1 from rubricas x where x.contratante_id = v_contrato.contratante_id and x.status = 'ativo')
                then v_contrato.contratante_id end
         )
         -- Folha da árvore: conta com subcontas é título, não se lança nela.
         and not exists (select 1 from rubricas f where f.pai_id = r.id and f.status = 'ativo')
    ) then
      raise exception 'Escolha uma rubrica ativa do plano de contas deste cliente.' using errcode = '22023';
    end if;
  else
    if p_conta_bancaria is null and p_conta_destino is null then
      raise exception 'Na transferência, diga de qual conta saiu ou para qual entrou o dinheiro.' using errcode = '22023';
    end if;
    if p_conta_bancaria = p_conta_destino then
      raise exception 'Na transferência, a conta de origem e a de destino são diferentes.' using errcode = '22023';
    end if;
  end if;

  if p_fornecedor is not null and not exists (
    select 1 from fornecedores f where f.id = p_fornecedor and f.contratante_id = v_contrato.contratante_id
  ) then
    raise exception 'O fornecedor escolhido não é deste cliente.' using errcode = '22023';
  end if;

  if exists (
    select 1 from unnest(array[p_conta_bancaria, p_conta_destino]) as conta(id)
     where conta.id is not null and not exists (
       select 1 from contas_bancarias cb where cb.id = conta.id and cb.contratante_id = v_contrato.contratante_id
     )
  ) then
    raise exception 'A conta bancária escolhida não é deste cliente.' using errcode = '22023';
  end if;

  if v_cheque is not null and p_forma_pagamento is distinct from 'cheque' then
    raise exception 'O número do cheque só vale quando a forma de pagamento é cheque.' using errcode = '22023';
  end if;
  if v_cheque is not null and v_cheque !~ '^[0-9]{1,20}$' then
    raise exception 'O número do cheque tem só dígitos.' using errcode = '22023';
  end if;

  update alimentacoes set status = 'conferida'
   where id = p_alimentacao and status = 'pendente'
  returning * into v_alimentacao;

  if v_alimentacao.id is null then
    raise exception 'Esta alimentação não está pendente, ou você não pode conferi-la.' using errcode = 'P0002';
  end if;

  insert into lancamentos_conecta (org_id, contrato_id, unidade_id, alimentacao_id, rubrica_id,
                                   descricao, valor, competencia, criado_por, custo_de, responsavel,
                                   tipo, fornecedor_id, conta_bancaria_id, conta_destino_id,
                                   forma_pagamento, cheque_numero)
  values (v_alimentacao.org_id, v_alimentacao.contrato_id, p_unidade, v_alimentacao.id,
          case when p_tipo = 'movimento' then p_rubrica end,
          trim(p_descricao), p_valor, date_trunc('month', p_competencia)::date, auth.uid(),
          case when p_tipo = 'movimento' then p_custo_de else 'propriedade' end,
          case when p_tipo = 'movimento' then nullif(trim(coalesce(p_responsavel, '')), '') end,
          p_tipo, p_fornecedor, p_conta_bancaria,
          case when p_tipo = 'transferencia' then p_conta_destino end,
          p_forma_pagamento, v_cheque)
  returning id into v_lancamento;

  return v_lancamento;
end $$;

revoke all on function public.conferir_alimentacao(uuid, uuid, uuid, text, numeric, date, text, text, text, uuid, uuid, uuid, forma_pagamento, text) from public, anon;
grant execute on function public.conferir_alimentacao(uuid, uuid, uuid, text, numeric, date, text, text, text, uuid, uuid, uuid, forma_pagamento, text) to authenticated;
