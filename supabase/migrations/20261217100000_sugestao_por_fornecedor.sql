-- =====================================================================
-- 0048 — Sugestão de conta pelo histórico do fornecedor
--
-- Pedido de 2026-12-17: a conferência trata cada lançamento como o
-- primeiro, mas com um ano importado o banco já sabe para onde vai cada
-- fornecedor. Para cada fornecedor do cliente do contrato: entre os últimos
-- 20 lançamentos dele (movimento, com rubrica), a rubrica — a folha do
-- plano, subconta ou conta sem subcontas — que mais se repetiu, quantas
-- vezes e em quantos. Empate: a usada mais recentemente.
--
-- Sem IA: é contagem. `security invoker`: roda com a RLS de quem chama —
-- interno com `alimentacoes:ver`, no escopo (0030, 0039). Para quem não lê
-- `lancamentos_conecta` (empresa, contratante), a contagem sai vazia.
-- =====================================================================

create function public.sugestoes_por_fornecedor(p_contrato uuid)
returns table (fornecedor text, rubrica_id uuid, vezes integer, de integer)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with recentes as (
    select l.fornecedor_id, f.nome as fornecedor, l.rubrica_id,
           row_number() over (
             partition by l.fornecedor_id
             order by coalesce(l.data, l.competencia) desc, l.criado_em desc, l.id
           ) as n
      from lancamentos_conecta l
      join fornecedores f on f.id = l.fornecedor_id
      join contratos c    on c.contratante_id = f.contratante_id and c.id = p_contrato
     where l.tipo = 'movimento'
       and l.rubrica_id is not null
  ),
  contagem as (
    select fornecedor_id, fornecedor, rubrica_id,
           count(*)::integer as vezes,
           (sum(count(*)) over (partition by fornecedor_id))::integer as de,
           row_number() over (partition by fornecedor_id order by count(*) desc, min(n)) as ordem
      from recentes
     where n <= 20
     group by fornecedor_id, fornecedor, rubrica_id
  )
  select fornecedor, rubrica_id, vezes, de from contagem where ordem = 1
$$;

comment on function public.sugestoes_por_fornecedor(uuid) is
  'Por fornecedor do cliente do contrato: a rubrica mais usada nos últimos 20 lançamentos, quantas vezes e em quantos. Com a RLS de quem chama. 0048.';

revoke all on function public.sugestoes_por_fornecedor(uuid) from public, anon;
grant execute on function public.sugestoes_por_fornecedor(uuid) to authenticated;
