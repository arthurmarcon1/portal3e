-- =====================================================================
-- 0038 — Natureza da rubrica: receita ou despesa
--
-- Teste do sistema (2026-12-06): os painéis da empresa e do produtor somavam
-- venda de gado com combustível no mesmo "Lançado no mês". Entrada e saída
-- não se somam. Quem diz o que é cada uma é a RUBRICA — não uma lista fixa
-- na tela —, então ela ganha `natureza`.
--
-- 1. `rubricas.natureza`, no enum `natureza_lancamento` do financeiro
--    (0029: 'receita' | 'despesa'). Default 'despesa': rubrica nova sem
--    natureza dita é gasto, o caso comum. As vendas viram receita.
-- 2. `lancamentos_conecta_do_escopo()` devolve também `natureza`. Coluna
--    nova no fim; a lista continua explícita (invariante 10).
-- =====================================================================

alter table rubricas
  add column natureza natureza_lancamento not null default 'despesa';

comment on column rubricas.natureza is
  'Receita (entra dinheiro: venda de gado, de grãos) ou despesa (sai). Os painéis nunca somam as duas. 0038.';

-- Bancos que já têm as rubricas provisórias (o dev). Em banco novo não há
-- linha nenhuma aqui: o seed já as cria com a natureza.
update rubricas set natureza = 'receita' where chave in ('venda_gado', 'venda_graos');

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
  natureza text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select l.id, l.contrato_id, c.numero, l.unidade_id, u.nome, r.nome, r.chave,
         l.descricao, l.valor, l.competencia, l.criado_em, l.custo_de, l.responsavel,
         r.natureza::text
    from lancamentos_conecta l
    join contratos c     on c.id = l.contrato_id
    join rubricas r      on r.id = l.rubrica_id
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
