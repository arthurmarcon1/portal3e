-- =====================================================================
-- 0055 — Lista de lançamentos da equipe, com busca, filtros e páginas
--
-- A tela de movimento mostrava só os últimos 15. `buscar_lancamentos()` filtra,
-- soma e pagina no banco: o PostgREST corta em 1.000 linhas, e somar na tela
-- daria total errado calado. `security invoker`: a RLS de
-- `lancamentos_conecta` decide as linhas (interno com alimentacoes:ver, no
-- escopo). As somas não contam transferência nem custo da empresa (0037),
-- como os painéis.
-- =====================================================================
create function public.buscar_lancamentos(
  p_contrato uuid default null,
  p_mes      date default null,
  p_lado     text default null,   -- entrada, saida ou transferencia
  p_busca    text default null,
  p_limite   integer default 50,
  p_pular    integer default 0
)
returns table (
  id uuid,
  contrato_id uuid,
  cliente text,
  data date,
  competencia date,
  descricao text,
  valor numeric,
  tipo text,
  lado text,
  origem text,
  custo_de text,
  rubrica text,
  fornecedor text,
  unidade text,
  conta text,
  conta_destino text,
  total_linhas bigint,
  total_entradas numeric,
  total_saidas numeric
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with todos as (
    select l.id, l.contrato_id, ct.nome as cliente, l.data, l.competencia, l.descricao, l.valor, l.tipo,
           case when l.tipo = 'transferencia' then 'transferencia'
                when r.natureza is not null then case r.natureza::text when 'receita' then 'entrada' else 'saida' end
                else l.sentido end as lado,
           l.origem, l.custo_de,
           coalesce(pai.nome || ' › ', '') || r.nome as rubrica,
           f.nome as fornecedor, u.nome as unidade, cb.nome as conta, cd.nome as conta_destino, l.criado_em
      from lancamentos_conecta l
      join contratos c on c.id = l.contrato_id
      join contratantes ct on ct.id = c.contratante_id
      left join rubricas r on r.id = l.rubrica_id
      left join rubricas pai on pai.id = r.pai_id
      left join fornecedores f on f.id = l.fornecedor_id
      left join unidades u on u.id = l.unidade_id
      left join contas_bancarias cb on cb.id = l.conta_bancaria_id
      left join contas_bancarias cd on cd.id = l.conta_destino_id
     where (p_contrato is null or l.contrato_id = p_contrato)
       and (p_mes is null or l.competencia = date_trunc('month', p_mes)::date)
  ),
  filtrados as (
    select * from todos t
     where (p_lado is null or t.lado = p_lado)
       and (
         nullif(btrim(p_busca), '') is null
         -- strpos, não LIKE: "%" e "_" digitados são texto.
         or strpos(
              lower(unaccent_portal(concat_ws(' ', t.descricao, t.fornecedor, t.rubrica, t.unidade, t.conta, t.conta_destino,
                                              replace(t.valor::text, '.', ',')))),
              lower(unaccent_portal(btrim(p_busca)))
            ) > 0
       )
  )
  select f.id, f.contrato_id, f.cliente, f.data, f.competencia, f.descricao, f.valor, f.tipo, f.lado, f.origem, f.custo_de,
         f.rubrica, f.fornecedor, f.unidade, f.conta, f.conta_destino,
         count(*) over (),
         coalesce(sum(f.valor) filter (where f.lado = 'entrada' and f.custo_de = 'propriedade') over (), 0),
         coalesce(sum(f.valor) filter (where f.lado = 'saida' and f.custo_de = 'propriedade') over (), 0)
    from filtrados f
   order by coalesce(f.data, f.competencia) desc, f.criado_em desc, f.id
   limit least(greatest(p_limite, 1), 200) offset greatest(p_pular, 0)
$$;

comment on function public.buscar_lancamentos(uuid, date, text, text, integer, integer) is
  'Lançamentos do Conecta para a equipe, filtrados e paginados, com o total do filtro em cada linha. Com a RLS de quem chama. 0055.';

revoke all on function public.buscar_lancamentos(uuid, date, text, text, integer, integer) from public, anon;
grant execute on function public.buscar_lancamentos(uuid, date, text, text, integer, integer) to authenticated;
