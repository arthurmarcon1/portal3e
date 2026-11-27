-- =====================================================================
-- 0033 — Área da empresa: teto, perfil padrão e leitura desenhada
--
-- O tipo `empresa` (0032) nasce fechado. Todas as policies de hoje têm ramo
-- para `interno`, `contratante` ou para o titular (`pessoa_id`), e
-- `app.escopo_total()` só vale para interno — então, sem escopo, a empresa
-- não enxerga contrato nenhum, e com escopo enxerga só a estrutura comercial
-- dele (`contratos`, `unidades`, `contratantes`), como o contratante.
--
-- O resto sai por função com lista explícita de colunas (invariante 10):
-- policy decide linha; a função decide coluna. Nada de ramo `empresa` nas
-- policies de `pessoas`, `solicitacoes` ou `lancamentos_conecta`.
--
-- 1. Teto da empresa: ver pessoas, contratos, solicitações e lançamentos do
--    Conecta. Nunca documentos (nenhuma categoria), jornada, financeiro da
--    3e, administração, nem escrita.
-- 2. Perfil padrão "Gestor da empresa" nas organizações que já existem (o
--    seed cria o mesmo nas novas).
-- 3. `quadro_da_empresa()` — os mesmos campos que o contratante vê.
-- 4. `pedidos_da_empresa()` — situação dos pedidos, sem título, descrição
--    nem anexo: texto livre de pedido pessoal pode ter diagnóstico.
-- 5. `lancamentos_conecta_do_escopo()` — lançamentos conferidos do Conecta,
--    para a empresa (contratos do escopo) e para o produtor (só as
--    propriedades — unidades — do escopo dele). Alimentação pendente, áudio
--    e transcrição não saem daqui.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Teto
-- ---------------------------------------------------------------------
insert into tetos_de_permissao (tipo, modulo, acao) values
  ('empresa', 'pessoas',      'ver'),
  ('empresa', 'contratos',    'ver'),
  ('empresa', 'solicitacoes', 'ver'),
  ('empresa', 'alimentacoes', 'ver');

-- ---------------------------------------------------------------------
-- 2. Perfil padrão
-- ---------------------------------------------------------------------
insert into perfis (org_id, chave, nome, aplica_a, descricao)
select o.id, 'gestor_empresa', 'Gestor da empresa', 'empresa',
       'Empresa que opera o contrato: clientes, propriedades, quadro e pedidos.'
  from organizacoes o
on conflict (org_id, chave) do nothing;

insert into perfil_permissoes (perfil_id, modulo, acao)
select p.id, t.modulo, t.acao
  from perfis p
  join tetos_de_permissao t on t.tipo = 'empresa'
 where p.chave = 'gestor_empresa'
on conflict do nothing;

-- ---------------------------------------------------------------------
-- 3. Quadro
-- ---------------------------------------------------------------------
create or replace function public.quadro_da_empresa()
returns table (
  pessoa_id uuid,
  nome text,
  matricula text,
  cpf_final text,
  funcao text,
  contrato_id uuid,
  contrato_numero text,
  unidade_id uuid,
  unidade_nome text,
  situacao status_alocacao,
  data_inicio date
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p.id, p.nome, p.matricula,
         right(p.cpf, 3),              -- docs/02: só os 3 últimos, como para o contratante
         a.funcao, a.contrato_id, c.numero, a.unidade_id, u.nome, a.status, a.data_inicio
    from alocacoes a
    join pessoas p   on p.id = a.pessoa_id and p.org_id = a.org_id
    join contratos c on c.id = a.contrato_id
    join unidades u  on u.id = a.unidade_id
   where app.tipo() = 'empresa'
     and app.tem_permissao('pessoas', 'ver')
     and a.org_id = app.org_id()
     and a.contrato_id in (select app.contratos_permitidos())
     and a.unidade_id  in (select app.unidades_permitidas())
     and app.alocacao_vigente(a.status, a.data_fim)
     and p.status = 'ativo'
   order by p.nome, c.numero, u.nome
$$;

revoke all on function public.quadro_da_empresa() from public, anon;
grant execute on function public.quadro_da_empresa() to authenticated;

-- ---------------------------------------------------------------------
-- 4. Pedidos
-- ---------------------------------------------------------------------
-- Pedido do contrato (ocorrência, substituição) ou de pessoa com alocação
-- vigente no escopo. Saem o tipo, a situação e as datas — o bastante para
-- acompanhar. `titulo` e `descricao` são texto livre de quem abriu; num
-- afastamento, é onde mora o diagnóstico. Não saem.
create or replace function public.pedidos_da_empresa()
returns table (
  solicitacao_id uuid,
  protocolo text,
  tipo tipo_solicitacao,
  situacao status_solicitacao,
  pessoa_nome text,
  contrato_numero text,
  unidade_nome text,
  aberta_em timestamptz,
  prazo date,
  concluida_em timestamptz
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select s.id, s.protocolo, s.tipo, s.status, p.nome, c.numero, u.nome,
         s.criado_em, s.prazo, s.concluida_em
    from solicitacoes s
    left join pessoas p   on p.id = s.pessoa_id
    left join contratos c on c.id = s.contrato_id
    left join unidades u  on u.id = s.unidade_id
   where app.tipo() = 'empresa'
     and app.tem_permissao('solicitacoes', 'ver')
     and s.org_id = app.org_id()
     and (
       s.contrato_id in (select app.contratos_permitidos())
       or s.pessoa_id in (select q.pessoa_id from public.quadro_da_empresa() q)
     )
   order by s.criado_em desc
$$;

revoke all on function public.pedidos_da_empresa() from public, anon;
grant execute on function public.pedidos_da_empresa() to authenticated;

-- ---------------------------------------------------------------------
-- 5. Lançamentos do Conecta
-- ---------------------------------------------------------------------
create or replace function public.lancamentos_conecta_do_escopo()
returns table (
  lancamento_id uuid,
  contrato_id uuid,
  contrato_numero text,
  unidade_id uuid,
  unidade_nome text,
  rubrica text,
  descricao text,
  valor numeric,
  competencia date,
  lancado_em timestamptz
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select l.id, l.contrato_id, c.numero, l.unidade_id, u.nome, r.nome,
         l.descricao, l.valor, l.competencia, l.criado_em
    from lancamentos_conecta l
    join contratos c     on c.id = l.contrato_id
    join rubricas r      on r.id = l.rubrica_id
    left join unidades u on u.id = l.unidade_id
   where app.tipo() in ('empresa', 'contratante')
     and app.tem_permissao('alimentacoes', 'ver')
     and l.org_id = app.org_id()
     and l.contrato_id in (select app.contratos_permitidos())
     -- O produtor vê só as propriedades dele; lançamento sem propriedade é
     -- do contrato, não dele. A empresa vê o contrato inteiro.
     and (
       app.tipo() = 'empresa'
       or l.unidade_id in (select app.unidades_permitidas())
     )
   order by l.competencia desc, l.criado_em desc
$$;

revoke all on function public.lancamentos_conecta_do_escopo() from public, anon;
grant execute on function public.lancamentos_conecta_do_escopo() to authenticated;
