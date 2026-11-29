-- 0036 — WhatsApp na alimentação do Conecta.
--
-- A alimentação passa a dizer por onde chegou (`canal`) e, quando veio do
-- WhatsApp, o id da mensagem na Meta (`mensagem_externa_id`). O id é único:
-- a Meta reenvia o webhook quando não recebe 200 a tempo, e o reenvio não pode
-- virar uma segunda alimentação.
--
-- Quem grava a alimentação do WhatsApp é o route handler, com service_role
-- (não há sessão: quem fala é a Meta). Por isso a policy de insert continua
-- como está — interno, com `alimentacoes:criar` —, e as checagens de quem
-- envia moram em `src/features/whatsapp/receber.ts` (docs/03).
--
-- Canal e id da mensagem são parte do original: entram na lista do que não
-- muda depois de criado.

alter table alimentacoes
  add column canal text not null default 'portal'
    constraint alimentacoes_canal_valido check (canal in ('portal', 'whatsapp', 'simulador')),
  add column mensagem_externa_id text;

create unique index alimentacoes_mensagem_externa_unica
  on alimentacoes (mensagem_externa_id)
  where mensagem_externa_id is not null;

comment on column alimentacoes.canal is
  'Por onde chegou: portal (upload da equipe), whatsapp (webhook da Meta) ou simulador (tela do admin que imita o webhook).';
comment on column alimentacoes.mensagem_externa_id is
  'Id da mensagem no WhatsApp (wamid). Único: reenvio do webhook não duplica a alimentação.';

create or replace function app.alimentacao_ao_atualizar()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if app.sujeito_as_travas() then
    if old.status <> 'pendente' then
      raise exception 'Esta alimentação já foi decidida e não muda mais.' using errcode = '55000';
    end if;
    if new.org_id is distinct from old.org_id
       or new.contrato_id is distinct from old.contrato_id
       or new.tipo is distinct from old.tipo
       or new.arquivo_path is distinct from old.arquivo_path
       or new.arquivo_mime is distinct from old.arquivo_mime
       or new.arquivo_bytes is distinct from old.arquivo_bytes
       or new.arquivo_hash is distinct from old.arquivo_hash
       or new.enviada_por is distinct from old.enviada_por
       or new.canal is distinct from old.canal
       or new.mensagem_externa_id is distinct from old.mensagem_externa_id
       or new.criado_em is distinct from old.criado_em then
      raise exception 'O original de uma alimentação não muda.' using errcode = '55000';
    end if;
    -- Quem decide é quem está logado, agora — não o que o cliente mandou.
    if new.status <> 'pendente' then
      new.decidida_por := auth.uid();
      new.decidida_em := now();
    else
      new.decidida_por := null;
      new.decidida_em := null;
    end if;
  end if;
  new.atualizado_em := now();
  return new;
end $$;
