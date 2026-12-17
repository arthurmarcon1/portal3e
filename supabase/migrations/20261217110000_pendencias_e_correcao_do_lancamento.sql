-- =====================================================================
-- 0049 — Pendências do mês e correção da classificação do lançamento
--
-- Pedido de 2026-12-17 ("o que falta para eu fechar novembro"), decisões do
-- Arthur no mesmo dia: quem fecha é a equipe interna, em /admin; o
-- lançamento conferido passa a poder ser CORRIGIDO — só a classificação
-- (rubrica, fornecedor, conta bancária), nunca valor, data, descrição ou
-- contrato —, e só com o mês aberto (a trava vem com o fechamento, 0050).
-- Até aqui o lançamento não mudava depois de criado (docs/06, "Ciclo de
-- vida do lançamento"); estorno e exclusão continuam fora.
--
-- 1. Policy de UPDATE em `lancamentos_conecta`, só para interno com
--    `alimentacoes:editar`, no escopo. Só UPDATE (invariante 1: nunca
--    `for all`).
-- 2. Trigger: quem tem sessão só muda `rubrica_id`, `fornecedor_id` e
--    `conta_bancaria_id`. Sem sessão (migração, script de manutenção com a
--    conexão do banco) não passa por aqui.
-- 3. `corrigir_lancamento()` — as mesmas validações da conferência (0044):
--    rubrica ativa e folha do plano do cliente; fornecedor e conta do
--    cliente. `security invoker`: a policy acima decide quem pode.
-- 4. `pendencias_do_mes()` — o que impede fechar o mês de um contrato:
--    lançamento da propriedade sem conta bancária, em conta que tem
--    subcontas (sem a subconta), sem fornecedor; alimentação pendente que é
--    (ou pode ser) do mês. O custo da empresa para atender (0037) não entra:
--    não sai da conta do cliente.
-- =====================================================================

create policy lancamentos_conecta_correcao on lancamentos_conecta for update to authenticated
  using (
    org_id = app.org_id() and app.tipo() = 'interno'
    and app.tem_permissao('alimentacoes', 'editar')
    and contrato_id in (select app.contratos_permitidos())
  )
  with check (
    org_id = app.org_id() and app.tipo() = 'interno'
    and app.tem_permissao('alimentacoes', 'editar')
    and contrato_id in (select app.contratos_permitidos())
  );

create or replace function app.lancamento_so_muda_classificacao()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if (to_jsonb(new) - array['rubrica_id', 'fornecedor_id', 'conta_bancaria_id'])
     is distinct from (to_jsonb(old) - array['rubrica_id', 'fornecedor_id', 'conta_bancaria_id']) then
    raise exception 'No lançamento conferido só se corrige a rubrica, o fornecedor e a conta. Valor, data e descrição não mudam.'
      using errcode = '22023';
  end if;
  return new;
end $$;

create trigger trg_lancamento_so_muda_classificacao
  before update on lancamentos_conecta
  for each row execute function app.lancamento_so_muda_classificacao();

create function public.corrigir_lancamento(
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
  -- Entrada continua entrada e saída continua saída: trocar a natureza mudaria
  -- o valor dos painéis, e isso não é correção de classificação.
  if (select natureza from rubricas where id = p_rubrica)
     is distinct from (select natureza from rubricas where id = v_lancamento.rubrica_id) then
    raise exception 'A rubrica nova tem de ser da mesma natureza (entrada ou saída) da atual.' using errcode = '22023';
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
  'Corrige rubrica, fornecedor e conta bancária de um lançamento (movimento). Validações da conferência (0044). 0049.';

revoke all on function public.corrigir_lancamento(uuid, uuid, uuid, uuid) from public, anon;
grant execute on function public.corrigir_lancamento(uuid, uuid, uuid, uuid) to authenticated;

create function public.pendencias_do_mes(p_contrato uuid, p_competencia date)
returns table (tipo text, id uuid, descricao text, valor numeric, unidade text, rubrica text)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with do_mes as (
    select l.*, coalesce(p.nome || ' › ', '') || r.nome as rubrica_nome, u.nome as unidade_nome,
           exists (select 1 from rubricas f where f.pai_id = r.id and f.status = 'ativo') as conta_com_subcontas
      from lancamentos_conecta l
      join rubricas r      on r.id = l.rubrica_id
      left join rubricas p on p.id = r.pai_id
      left join unidades u on u.id = l.unidade_id
     where l.contrato_id = p_contrato
       and l.competencia = date_trunc('month', p_competencia)::date
       and l.tipo = 'movimento'
       and l.custo_de = 'propriedade'
  )
  select 'sem_conta_bancaria', d.id, d.descricao, d.valor, d.unidade_nome, d.rubrica_nome from do_mes d where d.conta_bancaria_id is null
  union all
  select 'sem_subconta', d.id, d.descricao, d.valor, d.unidade_nome, d.rubrica_nome from do_mes d where d.conta_com_subcontas
  union all
  select 'sem_fornecedor', d.id, d.descricao, d.valor, d.unidade_nome, d.rubrica_nome from do_mes d where d.fornecedor_id is null
  union all
  -- Alimentação que ainda não virou lançamento: a do mês sugerido, ou sem
  -- mês sugerido (pode ser deste). Conservador de propósito: fechar com uma
  -- nota desse mês ainda na fila é o erro que o fechamento existe para evitar.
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
  'O que impede fechar o mês do contrato: lançamento da propriedade sem conta bancária, sem subconta, sem fornecedor; alimentação pendente do mês ou sem mês. Com a RLS de quem chama. 0049.';

revoke all on function public.pendencias_do_mes(uuid, date) from public, anon;
grant execute on function public.pendencias_do_mes(uuid, date) to authenticated;
