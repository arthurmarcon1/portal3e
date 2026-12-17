-- =====================================================================
-- 0047 — Saldo das contas do cliente, para a empresa e para a equipe
--
-- Visão do contrato (pedido de 2026-12-17, tela 2): por conta bancária do
-- cliente (Santander, Caixa, Aplicações), o saldo de abertura e o movimento
-- de cada mês. O saldo de fechamento é conta da tela: abertura + entradas −
-- saídas + transferências que entraram − transferências que saíram.
--
-- `contas_bancarias` e `saldos_de_abertura` seguem lidas só por interno
-- (0040). A empresa lê por esta função, com lista explícita de colunas
-- (CLAUDE.md, invariante 10) — nunca a tabela. O contratante (produtor) NÃO
-- recebe: decisão do Arthur de 2026-12-17, saldo de conta fica com quem
-- fecha o mês (empresa e equipe interna).
--
-- Uma linha por conta e mês em que a conta tem saldo de abertura OU
-- movimento no contrato. O movimento é só o do contrato pedido: a conta é
-- do cliente, mas a empresa só enxerga os contratos do escopo.
-- =====================================================================

create function public.contas_do_contrato(p_contrato uuid)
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
  movimento as (
    -- De onde saiu (saída e transferência) ou para onde entrou (entrada).
    select l.conta_bancaria_id as conta_id, l.competencia,
           coalesce(sum(l.valor) filter (where l.tipo = 'movimento' and r.natureza = 'receita'), 0) as entradas,
           coalesce(sum(l.valor) filter (where l.tipo = 'movimento' and r.natureza = 'despesa'), 0) as saidas,
           0::numeric as transferencias_entrada,
           coalesce(sum(l.valor) filter (where l.tipo = 'transferencia'), 0) as transferencias_saida
      from lancamentos_conecta l
      join permitido p on p.id = l.contrato_id
      left join rubricas r on r.id = l.rubrica_id
     where l.conta_bancaria_id in (select id from contas)
     group by 1, 2
    union all
    -- Para onde foi a transferência.
    select l.conta_destino_id, l.competencia, 0, 0, sum(l.valor), 0
      from lancamentos_conecta l
      join permitido p on p.id = l.contrato_id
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
  'Saldo de abertura e movimento por conta bancária do cliente e mês, no contrato. Empresa e interno com alimentacoes:ver, no escopo. Contratante não. 0047.';

revoke all on function public.contas_do_contrato(uuid) from public, anon;
grant execute on function public.contas_do_contrato(uuid) to authenticated;
