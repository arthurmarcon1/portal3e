-- =====================================================================
-- 0035 — Telas por contrato
--
-- Decisão do Arthur (2026-11-27): o admin edita o que cada nível vê por
-- PERFIL (Acessos › Perfis, desde a F2.1, agora dentro do teto da 0031) e
-- também por CONTRATO — Santo Ângelo mostra lançamentos ao produtor; o
-- contrato de uma prefeitura, não.
--
-- 1. `contrato_telas_ocultas` — (contrato, tipo de usuário, módulo) que o
--    contrato NÃO mostra àquele público. Sem linha, mostra: o padrão é o
--    perfil decidir, e o contrato só tira. Vale para quem é de fora da 3e:
--    empresa, contratante e funcionário. A equipe interna não é afetada.
-- 2. O que pode ser escondido: para empresa e contratante, o que está no
--    teto do tipo; para o funcionário, só os pedidos. Os documentos dele não
--    — é onde ele dá ciência, e ciência que não se consegue dar é pendência
--    eterna e prova que não existe.
-- 3. `app.modulo_oculto(usuario, modulo)` — o módulo some para o usuário
--    quando TODOS os contratos do alcance dele o escondem (empresa e
--    contratante: o escopo; funcionário: as alocações vigentes). Com um
--    contrato só, que é o caso do produtor e da empresa, é exato. Sem
--    contrato no alcance, não esconde nada (e o escopo vazio já não
--    enxerga nada).
-- 4. `app.usuario_tem_permissao` e `minhas_permissoes()` descontam o oculto:
--    não é filtro de tela, é permissão que o banco deixa de reconhecer — as
--    funções da 0023/0033 e as policies que checam `tem_permissao` fecham
--    junto.
-- 5. `minhas_telas_ocultas()` — para a área do funcionário, que não tem
--    perfil e não passa por `tem_permissao`.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Tabela
-- ---------------------------------------------------------------------
create table contrato_telas_ocultas (
  contrato_id uuid not null constraint contrato_telas_ocultas_contrato_fk references contratos(id) on delete cascade,
  tipo        tipo_usuario not null,
  modulo      text not null,
  criado_em   timestamptz not null default now(),
  constraint contrato_telas_ocultas_pk primary key (contrato_id, tipo, modulo),
  constraint contrato_telas_ocultas_publico_externo check (tipo <> 'interno')
);

comment on table contrato_telas_ocultas is
  'Módulo que o contrato não mostra a um público de fora da 3e. Sem linha, mostra (docs/02, "Telas por contrato").';

-- ---------------------------------------------------------------------
-- 2. O que pode ser escondido
-- ---------------------------------------------------------------------
create or replace function app.tela_ocultavel(p_tipo tipo_usuario, p_modulo text)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select case
    when p_tipo in ('empresa', 'contratante') then exists (
      select 1 from tetos_de_permissao t where t.tipo = p_tipo and t.modulo = p_modulo
    )
    when p_tipo = 'funcionario' then p_modulo = 'solicitacoes'
    else false
  end
$$;

create or replace function app.tela_oculta_valida()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if not app.tela_ocultavel(new.tipo, new.modulo) then
    raise exception 'O módulo % não é tela que o contrato possa esconder de %.', new.modulo, new.tipo
      using errcode = 'check_violation', hint = 'tela_nao_ocultavel';
  end if;
  return new;
end;
$$;

create trigger contrato_telas_ocultas_valida
  before insert or update on contrato_telas_ocultas
  for each row execute function app.tela_oculta_valida();

-- ---------------------------------------------------------------------
-- 3. Oculto para o usuário
-- ---------------------------------------------------------------------
create or replace function app.contratos_do_alcance(p_usuario uuid)
returns setof uuid language sql stable security definer set search_path = public, pg_temp as $$
  select c.id
    from usuarios u
    join contratos c on c.org_id = u.org_id
   where u.id = p_usuario
     and (
       (u.tipo in ('empresa', 'contratante') and exists (
          select 1 from usuario_escopos e
           where e.usuario_id = u.id
             and (e.contrato_id = c.id
                  or (e.contrato_id is null and e.unidade_id in
                      (select cu.unidade_id from contrato_unidades cu where cu.contrato_id = c.id)))))
       or (u.tipo = 'funcionario' and exists (
          select 1 from alocacoes a
           where a.pessoa_id = u.pessoa_id
             and a.contrato_id = c.id
             and app.alocacao_vigente(a.status, a.data_fim)))
     )
$$;

create or replace function app.modulo_oculto(p_usuario uuid, p_modulo text)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  with alcance as (select app.contratos_do_alcance(p_usuario) as contrato_id),
       quem as (select u.tipo from usuarios u where u.id = p_usuario)
  select exists (select 1 from alcance)
     and not exists (
       select 1 from alcance a
        where not exists (
          select 1 from contrato_telas_ocultas o, quem
           where o.contrato_id = a.contrato_id and o.tipo = quem.tipo and o.modulo = p_modulo
        )
     )
$$;

-- Recebem o usuário por argumento: chamadas só de dentro das funções
-- SECURITY DEFINER abaixo, como as `app.usuario_*` da 0019. Ninguém pergunta
-- pelo alcance de outra pessoa.
revoke all on function app.contratos_do_alcance(uuid) from public, anon, authenticated;
revoke all on function app.modulo_oculto(uuid, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. Permissão desconta o oculto
-- ---------------------------------------------------------------------
create or replace function app.usuario_tem_permissao(p_usuario uuid, p_modulo text, p_acao text)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1
      from usuarios u
      join usuario_perfis up      on up.usuario_id = u.id
      join perfis p               on p.id = up.perfil_id and p.aplica_a = u.tipo
      join perfil_permissoes pp   on pp.perfil_id = p.id
      join tetos_de_permissao t   on t.tipo = u.tipo and t.modulo = pp.modulo and t.acao = pp.acao
     where u.id = p_usuario
       and u.status = 'ativo'
       and pp.modulo = p_modulo
       and pp.acao   = p_acao
  )
  and not (
    (select u.tipo from usuarios u where u.id = p_usuario) in ('empresa', 'contratante')
    and app.modulo_oculto(p_usuario, p_modulo)
  )
$$;

create or replace function public.minhas_permissoes()
returns table (modulo text, acao text)
language sql stable security definer set search_path = public, pg_temp as $$
  select distinct pp.modulo, pp.acao
    from usuarios u
    join usuario_perfis up      on up.usuario_id = u.id
    join perfis p               on p.id = up.perfil_id and p.aplica_a = u.tipo
    join perfil_permissoes pp   on pp.perfil_id = p.id
    join tetos_de_permissao t   on t.tipo = u.tipo and t.modulo = pp.modulo and t.acao = pp.acao
   where u.id = auth.uid()
     and u.status = 'ativo'
     and not (u.tipo in ('empresa', 'contratante') and app.modulo_oculto(u.id, pp.modulo))
$$;

-- ---------------------------------------------------------------------
-- 5. Para a área do funcionário
-- ---------------------------------------------------------------------
create or replace function public.minhas_telas_ocultas()
returns setof text
language sql stable security definer set search_path = public, pg_temp as $$
  select m from unnest(array['pessoas','contratos','documentos','jornada','solicitacoes',
                             'comunicacao','sst','relatorios','administracao','financeiro',
                             'alimentacoes']) m
   where app.tipo() <> 'interno'
     and app.modulo_oculto(auth.uid(), m)
$$;

revoke execute on function public.minhas_telas_ocultas() from public, anon;
grant execute on function public.minhas_telas_ocultas() to authenticated;

-- ---------------------------------------------------------------------
-- 6. RLS — a equipe com administração lê e muda; ninguém mais lê
-- ---------------------------------------------------------------------
alter table contrato_telas_ocultas enable row level security;

create policy contrato_telas_ocultas_leitura on contrato_telas_ocultas
  for select to authenticated
  using (
    app.tipo() = 'interno'
    and app.tem_permissao('administracao', 'ver')
    and exists (select 1 from contratos c where c.id = contrato_id and c.org_id = app.org_id())
  );

-- Sem `for all` (invariante 1): inserir esconde, apagar mostra. Não há update.
create policy contrato_telas_ocultas_insercao on contrato_telas_ocultas
  for insert to authenticated
  with check (
    app.tipo() = 'interno'
    and app.tem_permissao('administracao', 'editar')
    and exists (select 1 from contratos c where c.id = contrato_id and c.org_id = app.org_id())
  );

create policy contrato_telas_ocultas_exclusao on contrato_telas_ocultas
  for delete to authenticated
  using (
    app.tipo() = 'interno'
    and app.tem_permissao('administracao', 'editar')
    and exists (select 1 from contratos c where c.id = contrato_id and c.org_id = app.org_id())
  );
