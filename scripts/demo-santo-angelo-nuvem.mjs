#!/usr/bin/env node
/**
 * Santo Ângelo no modelo da 3e: `npm run demo:santo-angelo:nuvem`.
 *
 * O contrato "Santo Ângelo 2026" (Prefeitura de Santo Ângelo, com a planilha
 * de custo importada pela tela) é o exemplo de como a 3e usa o Portal: a 3e
 * (equipe interna) administra, a Prefeitura é o CLIENTE e os funcionários são
 * os postos da planilha. Este script monta, no dev da nuvem e sem resetar:
 *
 * - a unidade "Prefeitura de Santo Ângelo — sede (provisório)", ligada ao
 *   contrato (toda alocação precisa de unidade; renomeie quando souber o local);
 * - a EMPRESA: `gestor@3e-santoangelo.portal3e`, tipo `empresa`, perfil "Gestor
 *   da empresa", escopo no contrato — a 3e no mesmo papel que a Marcon tem
 *   com os produtores (docs/02);
 * - o CLIENTE: `gestor@prefeitura-santoangelo.portal3e`, perfil "Gestor do
 *   contrato", escopo no contrato — a Prefeitura, como o produtor é da Marcon;
 * - UM funcionário FICTÍCIO no cargo VISITADOR, da planilha:
 *   "Carla Mendes (teste)", CPF fictício 020.005.552-68, login pelo CPF.
 *
 * Fictício de propósito: CLAUDE.md proíbe dado real de funcionário em qualquer
 * banco desta fase (nem nome, nem CPF da planilha). O cargo não é dado pessoal.
 * Os funcionários reais entram no projeto de produção (F3).
 *
 * O contrato é achado pelo número, não por id: ele foi criado à mão no dev.
 * Idempotente (`on conflict do nothing`). Senha: portal3e2026. Só roda contra
 * o projeto de `.env.local` (SUPABASE_PROJECT_REF), como os outros scripts.
 * O modelo da Marcon (empresa + produtor) fica em `conecta:demo:nuvem`.
 */

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

function abortar(titulo, detalhe = "") {
  process.stderr.write(`\n\x1b[31m${titulo}\x1b[0m\n${detalhe}\n`);
  process.exit(1);
}

if (!existsSync(".env.local")) abortar("Sem .env.local: não sei qual é o projeto dev.");
process.loadEnvFile(".env.local");
const refEsperado = process.env.SUPABASE_PROJECT_REF;
const refLinkado = existsSync("supabase/.temp/project-ref") ? readFileSync("supabase/.temp/project-ref", "utf8").trim() : null;
if (!refEsperado || refLinkado !== refEsperado) {
  abortar("O projeto linkado não é o projeto dev de .env.local — não mexo.", `linkado: ${refLinkado ?? "(nenhum)"} · .env.local: ${refEsperado ?? "(vazio)"}`);
}

const ORG = "1fac8b3c-4860-5606-836b-ca4c8dd420d0";
const NUMERO = "Santo Ângelo 2026";
const UNIDADE = "cb8949c2-956d-4c22-b370-b351366d032d";
const CLIENTE = "2721ee3f-eaab-401c-92cd-79a06038a9f4";
const FUNCIONARIO = "5327e3ea-4021-4077-bc1f-c1720f9f9adc";
const PESSOA = "8b3674fe-c8d1-4149-8374-c4200c7ef31c";
const ALOCACAO = "25cece1c-0a68-426e-968f-17601479ea07";
// Fictício, com dígito verificador válido, fora da faixa do seed (CLAUDE.md).
const CPF = "02000555268";
const EMAIL_CLIENTE = "gestor@prefeitura-santoangelo.portal3e";
const EMPRESA = "d3a82e48-6c4f-4bce-8781-5767032d4586";
const EMAIL_EMPRESA = "gestor@3e-santoangelo.portal3e";

const SQL = `
begin;

do $$
begin
  if not exists (select 1 from contratos where org_id = '${ORG}' and numero = '${NUMERO}') then
    raise exception 'Contrato "${NUMERO}" não existe neste banco — crie-o pela tela antes.';
  end if;
end $$;

insert into unidades (id, org_id, contratante_id, nome, endereco, cidade, uf)
select '${UNIDADE}', c.org_id, c.contratante_id, 'Prefeitura de Santo Ângelo — sede (provisório)', null, 'Santo Ângelo', 'RS'
  from contratos c where c.org_id = '${ORG}' and c.numero = '${NUMERO}'
on conflict do nothing;

insert into contrato_unidades (contrato_id, unidade_id)
select c.id, '${UNIDADE}' from contratos c where c.org_id = '${ORG}' and c.numero = '${NUMERO}'
on conflict do nothing;

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                        confirmation_token, recovery_token, email_change_token_new, email_change) values
  ('00000000-0000-0000-0000-000000000000', '${EMPRESA}', 'authenticated', 'authenticated', '${EMAIL_EMPRESA}',
   crypt('portal3e2026', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', '${CLIENTE}', 'authenticated', 'authenticated', '${EMAIL_CLIENTE}',
   crypt('portal3e2026', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', '${FUNCIONARIO}', 'authenticated', 'authenticated', '${CPF}@func.3e.portal3e',
   crypt('portal3e2026', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '')
on conflict do nothing;

insert into auth.identities (id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), au.id, jsonb_build_object('sub', au.id::text, 'email', au.email), 'email', au.id::text, now(), now(), now()
  from auth.users au where au.id in ('${EMPRESA}', '${CLIENTE}', '${FUNCIONARIO}')
on conflict do nothing;

insert into pessoas (id, org_id, nome, cpf, matricula) values
  ('${PESSOA}', '${ORG}', 'Carla Mendes (teste)', '${CPF}', 'SA-3E-001')
on conflict do nothing;

insert into alocacoes (id, org_id, pessoa_id, contrato_id, unidade_id, funcao, data_inicio, status)
select '${ALOCACAO}', '${ORG}', '${PESSOA}', c.id, '${UNIDADE}', 'Visitador', '2026-11-01', 'ativa'
  from contratos c where c.org_id = '${ORG}' and c.numero = '${NUMERO}'
on conflict do nothing;

insert into usuarios (id, org_id, pessoa_id, tipo, nome, email_login, precisa_trocar_senha) values
  ('${EMPRESA}', '${ORG}', null, 'empresa', '3e Gestão de Pessoas — Santo Ângelo (teste)', '${EMAIL_EMPRESA}', false),
  ('${CLIENTE}', '${ORG}', null, 'contratante', 'Gestor do contrato — Prefeitura de Santo Ângelo (teste)', '${EMAIL_CLIENTE}', false),
  ('${FUNCIONARIO}', '${ORG}', '${PESSOA}', 'funcionario', 'Carla Mendes (teste)', '${CPF}@func.3e.portal3e', false)
on conflict do nothing;

insert into usuario_perfis (usuario_id, perfil_id)
select '${CLIENTE}', p.id from perfis p where p.org_id = '${ORG}' and p.chave = 'gestor_contrato'
on conflict do nothing;

insert into usuario_perfis (usuario_id, perfil_id)
select '${EMPRESA}', p.id from perfis p where p.org_id = '${ORG}' and p.chave = 'gestor_empresa'
on conflict do nothing;

insert into usuario_escopos (usuario_id, contrato_id, unidade_id)
select u.id, c.id, null
  from contratos c
  cross join (values ('${CLIENTE}'::uuid), ('${EMPRESA}'::uuid)) as u(id)
 where c.org_id = '${ORG}' and c.numero = '${NUMERO}'
   and not exists (select 1 from usuario_escopos x where x.usuario_id = u.id and x.contrato_id = c.id);

commit;

select
  (select count(*) from contrato_unidades cu join contratos c on c.id = cu.contrato_id where c.numero = '${NUMERO}') as unidades,
  (select count(*) from alocacoes where id = '${ALOCACAO}' and status = 'ativa') as funcionario_alocado,
  (select count(*) from usuario_escopos where usuario_id = '${CLIENTE}') as escopo_do_cliente,
  (select count(*) from usuario_escopos where usuario_id = '${EMPRESA}') as escopo_da_empresa;
`;

const r = spawnSync("npx", ["supabase", "db", "query", "--linked", SQL], { encoding: "utf8" });
if (r.status !== 0) abortar("Falhou — nada foi gravado (transação).", r.stderr || r.stdout);
process.stdout.write(`\x1b[32mSanto Ângelo (modelo 3e) pronto no projeto ${refLinkado}.\x1b[0m\n${r.stdout.trim()}\n`);
