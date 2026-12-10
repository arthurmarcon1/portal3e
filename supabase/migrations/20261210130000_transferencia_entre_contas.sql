-- =====================================================================
-- 0043 — Transferência entre contas: não é entrada nem saída
--
-- Roadmap Bica (2026-12-09, prompt 1, item 5). Na planilha da fazenda, 13
-- linhas de aplicação, resgate e saque somam R$ 284.000,00 como RECEITA,
-- porque a planilha não tem como dizer "o dinheiro só mudou de conta".
-- Dinheiro que vai do Santander para a aplicação não é ganho nem gasto.
--
-- 1. `lancamentos_conecta.tipo`: 'movimento' (o de sempre — entrada ou
--    saída, pela natureza da rubrica) ou 'transferencia'. Tudo o que existe
--    é movimento: o default diz isso.
-- 2. Transferência não exige rubrica: `rubrica_id` deixa de ser obrigatório,
--    mas continua obrigatório no movimento (check).
-- 3. `conta_destino_id`: na transferência, `conta_bancaria_id` (0040) é de
--    onde sai e `conta_destino_id` para onde entra. Ao menos uma das duas
--    tem de estar dita (a planilha às vezes só registra um lado), e não podem
--    ser a mesma. Fora da transferência, não há destino.
-- 4. `lancamentos_conecta_do_escopo()` devolve só movimento: transferência
--    não entra nos painéis de Entradas, Saídas e Resultado. Mesma assinatura;
--    a lista de colunas não muda.
-- =====================================================================

alter table lancamentos_conecta
  add column tipo text not null default 'movimento'
    constraint lancamentos_conecta_tipo_valido check (tipo in ('movimento', 'transferencia')),
  add column conta_destino_id uuid
    constraint lancamentos_conecta_conta_destino_fk references contas_bancarias(id) on delete restrict,
  alter column rubrica_id drop not null,
  add constraint lancamentos_conecta_movimento_com_rubrica
    check (tipo <> 'movimento' or rubrica_id is not null),
  add constraint lancamentos_conecta_destino_so_na_transferencia
    check (tipo = 'transferencia' or conta_destino_id is null),
  add constraint lancamentos_conecta_transferencia_com_conta
    check (tipo <> 'transferencia' or conta_bancaria_id is not null or conta_destino_id is not null),
  add constraint lancamentos_conecta_transferencia_entre_contas_diferentes
    check (conta_bancaria_id is null or conta_destino_id is null or conta_bancaria_id <> conta_destino_id);

comment on column lancamentos_conecta.tipo is
  'movimento (entrada ou saída, pela natureza da rubrica) ou transferencia (dinheiro que só mudou de conta: fora dos painéis). 0043.';
comment on column lancamentos_conecta.conta_destino_id is
  'Na transferência, a conta para onde o dinheiro entrou; conta_bancaria_id é de onde saiu. 0043.';

create or replace function public.lancamentos_conecta_do_escopo()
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
  natureza text,
  subconta text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select l.id, l.contrato_id, c.numero, l.unidade_id, u.nome,
         coalesce(p.nome, r.nome), coalesce(p.chave, r.chave),
         l.descricao, l.valor, l.competencia, l.criado_em, l.custo_de, l.responsavel,
         r.natureza::text,
         case when p.id is not null then r.nome end
    from lancamentos_conecta l
    join contratos c     on c.id = l.contrato_id
    join rubricas r      on r.id = l.rubrica_id
    left join rubricas p on p.id = r.pai_id
    left join unidades u on u.id = l.unidade_id
   where app.tipo() in ('empresa', 'contratante')
     and app.tem_permissao('alimentacoes', 'ver')
     and l.org_id = app.org_id()
     and l.contrato_id in (select app.contratos_permitidos())
     -- Transferência entre contas não é entrada nem saída (0043).
     and l.tipo = 'movimento'
     -- O produtor vê só as propriedades dele, e só o custo da propriedade:
     -- o que a empresa gastou para atendê-lo é dado da empresa (0037, docs/06).
     and (
       app.tipo() = 'empresa'
       or (l.unidade_id in (select app.unidades_permitidas()) and l.custo_de = 'propriedade')
     )
   order by l.competencia desc, l.criado_em desc
$$;
