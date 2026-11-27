-- =====================================================================
-- 0031 — Teto de permissões por tipo de usuário
--
-- O furo que isto fecha: as policies de escrita da estrutura comercial e de
-- Acessos (`contratos`, `unidades`, `contratantes`, `usuarios`, `perfis`,
-- `perfil_permissoes`, `usuario_perfis`, `usuario_escopos`) checam
-- `app.tem_permissao(...)`, e não o tipo do usuário. A permissão em si é
-- dado editável em Acessos › Perfis — então bastava marcar "contratos:
-- editar" num perfil de contratante para o cliente cadastrar e apagar
-- contrato da organização inteira. Nada no banco impedia.
--
-- A correção não é espalhar `app.tipo() = 'interno'` por quarenta policies:
-- é a permissão nunca existir acima do que o tipo comporta.
--
-- 1. `tetos_de_permissao` — (tipo, módulo, ação) que um perfil daquele tipo
--    PODE ter. Matriz de docs/02 é o que o perfil TEM; o teto é o máximo.
--    Invariante de produto, como o teto de categorias do contratante em
--    `app.categoria_permitida()`: sem policy de escrita, muda só por migração.
-- 2. Trigger em `perfil_permissoes`: permissão fora do teto do perfil é
--    recusada com mensagem legível (a tela de Perfis já não oferece a caixa).
-- 3. Trigger em `usuario_perfis` e em `usuarios.tipo`: perfil só se liga a
--    usuário do tipo a que ele se aplica (`perfis.aplica_a`). Sem isto, um
--    perfil interno ligado a um contratante passaria por cima do teto.
-- 4. `app.tem_permissao` e `app.usuario_tem_permissao` cruzam com o teto e
--    com `aplica_a = tipo` mesmo assim. As travas acima impedem a linha de
--    nascer; o cruzamento garante que uma linha antiga, ou um teto reduzido
--    por migração futura, nunca vale. Falha fechada.
-- 5. `minhas_permissoes()` — o mesmo cálculo para a sessão do app. O app
--    lia `perfil_permissoes` direto e podia mostrar o que o banco recusa.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Teto
-- ---------------------------------------------------------------------
create table tetos_de_permissao (
  tipo   tipo_usuario not null,
  modulo text not null,
  acao   text not null,
  constraint tetos_de_permissao_pk primary key (tipo, modulo, acao),
  constraint tetos_de_permissao_modulo_check
    check (modulo in ('pessoas','contratos','documentos','jornada','solicitacoes',
                      'comunicacao','sst','relatorios','administracao','financeiro',
                      'alimentacoes')),
  constraint tetos_de_permissao_acao_check
    check (acao in ('ver','criar','editar','excluir','exportar'))
);

comment on table tetos_de_permissao is
  'Máximo que um perfil de cada tipo pode ter. Invariante de produto: muda só por migração (docs/02, "Teto por tipo").';

-- Equipe interna: tudo. O que cada perfil interno tem é a matriz de docs/02.
insert into tetos_de_permissao (tipo, modulo, acao)
select 'interno', m, a
  from unnest(array['pessoas','contratos','documentos','jornada','solicitacoes',
                    'comunicacao','sst','relatorios','administracao','financeiro',
                    'alimentacoes']) m,
       unnest(array['ver','criar','editar','excluir','exportar']) a;

-- Contratante: leitura e relatório do que é do contrato; solicitação do
-- contrato (abrir e responder). Nunca administração, financeiro da 3e nem
-- conferência do Conecta. É exatamente a união da matriz de hoje (docs/02).
insert into tetos_de_permissao (tipo, modulo, acao) values
  ('contratante', 'pessoas',      'ver'), ('contratante', 'pessoas',      'exportar'),
  ('contratante', 'contratos',    'ver'), ('contratante', 'contratos',    'exportar'),
  ('contratante', 'documentos',   'ver'), ('contratante', 'documentos',   'exportar'),
  ('contratante', 'jornada',      'ver'), ('contratante', 'jornada',      'exportar'),
  ('contratante', 'solicitacoes', 'ver'), ('contratante', 'solicitacoes', 'criar'),
  ('contratante', 'solicitacoes', 'editar'), ('contratante', 'solicitacoes', 'exportar'),
  ('contratante', 'comunicacao',  'ver'),
  ('contratante', 'sst',          'ver'), ('contratante', 'sst',          'exportar'),
  ('contratante', 'relatorios',   'ver'), ('contratante', 'relatorios',   'exportar');

-- Funcionário: nenhuma linha. O acesso dele é o próprio dado, pela RLS por
-- `pessoa_id` (docs/02), não por perfil.

alter table tetos_de_permissao enable row level security;

-- Leitura aberta a quem está logado: a tela de Perfis precisa dela e não há
-- nada de pessoa aqui. Escrita: nenhuma policy — só migração.
create policy tetos_de_permissao_leitura on tetos_de_permissao
  for select to authenticated using (true);

-- ---------------------------------------------------------------------
-- 2. Permissão fora do teto não nasce
-- ---------------------------------------------------------------------
create or replace function app.permissao_dentro_do_teto()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_tipo tipo_usuario;
begin
  select p.aplica_a into v_tipo from perfis p where p.id = new.perfil_id;
  if not exists (
    select 1 from tetos_de_permissao t
     where t.tipo = v_tipo and t.modulo = new.modulo and t.acao = new.acao
  ) then
    raise exception 'Permissão %:% está acima do teto de perfis do tipo %.', new.modulo, new.acao, v_tipo
      using errcode = 'check_violation', hint = 'teto_de_permissao';
  end if;
  return new;
end;
$$;

create trigger perfil_permissoes_dentro_do_teto
  before insert or update on perfil_permissoes
  for each row execute function app.permissao_dentro_do_teto();

-- Mudar o tipo a que um perfil se aplica reabriria o teto pelo outro lado.
create or replace function app.perfil_aplica_a_imutavel()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if new.aplica_a is distinct from old.aplica_a then
    raise exception 'O tipo a que um perfil se aplica não muda. Crie um perfil novo.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger perfis_aplica_a_imutavel
  before update of aplica_a on perfis
  for each row execute function app.perfil_aplica_a_imutavel();

-- ---------------------------------------------------------------------
-- 3. Perfil só se liga a usuário do mesmo tipo
-- ---------------------------------------------------------------------
create or replace function app.perfil_do_tipo_do_usuario()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not exists (
    select 1 from perfis p join usuarios u on u.id = new.usuario_id
     where p.id = new.perfil_id and p.aplica_a = u.tipo
  ) then
    raise exception 'Este perfil não se aplica ao tipo deste usuário.'
      using errcode = 'check_violation', hint = 'perfil_de_outro_tipo';
  end if;
  return new;
end;
$$;

create trigger usuario_perfis_do_tipo
  before insert or update on usuario_perfis
  for each row execute function app.perfil_do_tipo_do_usuario();

create or replace function app.tipo_com_perfis_coerentes()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.tipo is distinct from old.tipo and exists (
    select 1 from usuario_perfis up join perfis p on p.id = up.perfil_id
     where up.usuario_id = new.id and p.aplica_a <> new.tipo
  ) then
    raise exception 'Tire os perfis do usuário antes de mudar o tipo dele.'
      using errcode = 'check_violation', hint = 'perfil_de_outro_tipo';
  end if;
  return new;
end;
$$;

create trigger usuarios_tipo_com_perfis_coerentes
  before update of tipo on usuarios
  for each row execute function app.tipo_com_perfis_coerentes();

-- ---------------------------------------------------------------------
-- 4. A checagem do banco cruza com o teto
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
$$;

create or replace function app.tem_permissao(p_modulo text, p_acao text)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select app.usuario_tem_permissao(auth.uid(), p_modulo, p_acao)
$$;

-- ---------------------------------------------------------------------
-- 5. As permissões da sessão, pelo mesmo cálculo
-- ---------------------------------------------------------------------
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
$$;

revoke execute on function public.minhas_permissoes() from public, anon;
grant execute on function public.minhas_permissoes() to authenticated;
