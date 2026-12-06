#!/usr/bin/env node
/**
 * Prepara o Conecta no projeto dev da nuvem SEM resetar o banco:
 * `npm run conecta:demo:nuvem`.
 *
 * Por quê: o dev também serve a demonstração publicada, com dados cadastrados
 * à mão (o contrato "Santo Ângelo 2026" com a planilha), então
 * `db:reset:nuvem` está fora de questão. Mas o que o Conecta precisa vem do
 * seed, que só roda em banco recriado. Este script insere SÓ essas linhas, com
 * os MESMOS ids do `supabase/seed.sql` (os testes de integração dependem
 * deles):
 *
 * - permissão `alimentacoes` (ver, criar, editar) do Admin geral (docs/02);
 * - contratante, contrato "Santo Ângelo (provisório)" e as propriedades
 *   "Estância Aurora (provisório)" e "Fazenda São Pedro (provisório)" — todos
 *   FICTÍCIOS (docs/06). O contrato com a planilha real não é tocado;
 * - as 13 rubricas provisórias (a folha em cinco: salários, INSS, FGTS,
 *   férias, 13º), com a natureza (receita · despesa, 0038).
 *
 * - três logins FICTÍCIOS de Santo Ângelo, um por nível (senha do seed,
 *   portal3e2026): a empresa (`gestor.empresa@conecta.portal3e`, escopo no
 *   contrato), o produtor (`produtor@conecta.portal3e`, só a Estância Aurora,
 *   telefone fictício (55) 99900-0001 para o simulador do WhatsApp) e um
 *   funcionário rural (CPF fictício 020.005.551-87, alocado na Aurora).
 *   Empresa e produtor com os mesmos ids do seed.
 *
 * Idempotente (`on conflict do nothing`): rodar de novo não duplica nem
 * sobrescreve. Para o WhatsApp de verdade, troque o telefone do produtor
 * pelo seu em Acessos — o seu número não passa por script.
 *
 * Só roda contra o projeto linkado, e só se ele for o de `.env.local`
 * (SUPABASE_PROJECT_REF) — a mesma trava do `db-reset-nuvem.mjs`.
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
const CONTRATANTE = "ceb8612f-2b0f-4740-adac-b04057707bf3";
const CONTRATO = "f308779d-7b6d-471a-90d3-c5e8ff5ec51d";
const AURORA = "6a6179a4-eebb-4b28-b637-af0964dca4ad";
const SAO_PEDRO = "a13e1d26-b2f7-4c6b-a6d0-a6b7209f6a30";
const EMPRESA = "231af161-3d5a-4841-aaf1-a2a1e90d2473";
const PRODUTOR = "6a4ff680-191a-45c2-8e41-f46eeb7fd94a";
const FUNCIONARIO = "5b0e7c2a-3f41-4d8e-9a6c-2e7d1f0c9a01";
const PESSOA_FUNCIONARIO = "7c1f8d3b-4a52-4e9f-8b7d-3f8e2a1d0b12";
const ALOCACAO_FUNCIONARIO = "9d2a9e4c-5b63-4fa0-9c8e-4a9f3b2e1c23";
// Fictício, com dígito verificador válido, fora da faixa do seed (CLAUDE.md).
const CPF_FUNCIONARIO = "02000555187";

const SQL = `
begin;

insert into perfil_permissoes (perfil_id, modulo, acao)
select p.id, m.modulo, m.acao
  from perfis p
  cross join (values ('alimentacoes', 'ver'), ('alimentacoes', 'criar'), ('alimentacoes', 'editar')) as m(modulo, acao)
 where p.org_id = '${ORG}' and p.chave = 'admin_geral'
on conflict do nothing;

insert into contratantes (id, org_id, nome, cnpj) values
  ('${CONTRATANTE}', '${ORG}', 'Contratante provisório — Santo Ângelo', null)
on conflict do nothing;

insert into unidades (id, org_id, contratante_id, nome, endereco, cidade, uf) values
  ('${AURORA}', '${ORG}', '${CONTRATANTE}', 'Estância Aurora (provisório)', null, 'Santo Ângelo', 'RS'),
  ('${SAO_PEDRO}', '${ORG}', '${CONTRATANTE}', 'Fazenda São Pedro (provisório)', null, 'Santo Ângelo', 'RS')
on conflict do nothing;

insert into contratos (id, org_id, contratante_id, numero, descricao, vigencia_inicio) values
  ('${CONTRATO}', '${ORG}', '${CONTRATANTE}', 'Santo Ângelo (provisório)',
   '3e Conecta — prova de conceito. Dados fictícios até a Marcon mandar os reais.', '2026-11-01')
on conflict do nothing;

insert into contrato_unidades (contrato_id, unidade_id) values
  ('${CONTRATO}', '${AURORA}'),
  ('${CONTRATO}', '${SAO_PEDRO}')
on conflict do nothing;

insert into rubricas (id, org_id, chave, nome, natureza, palavras_chave) values
  ('7de25b52-578c-4a62-b98d-8069136cfc1d', '${ORG}', 'combustivel', 'Combustível', 'despesa',
   array['gasolina', 'diesel', 'combustivel', 'abasteci', 'abastecimento', 'abastecer', 'etanol', 'alcool', 'posto']),
  ('2bfe605b-48f3-4780-b57d-e7b878a017b9', '${ORG}', 'venda_gado', 'Venda de gado', 'receita',
   array['gado', 'boi', 'bois', 'novilho', 'novilhos', 'novilha', 'terneiro', 'terneiros', 'vaca', 'vacas', 'rebanho', 'cabeca', 'cabecas', 'leilao']),
  ('4784f5e9-b1e0-442a-afa7-a4c7d2653b4f', '${ORG}', 'venda_graos', 'Venda de grãos', 'receita',
   array['soja', 'milho', 'trigo', 'arroz', 'grao', 'graos', 'saca', 'sacas', 'cooperativa']),
  ('e9976335-6207-4f96-bec4-095b1b8a34ed', '${ORG}', 'insumos', 'Insumos e materiais', 'despesa',
   array['adubo', 'semente', 'sementes', 'fertilizante', 'ureia', 'defensivo', 'veneno', 'herbicida', 'racao', 'sal mineral', 'vacina', 'calcario', 'material', 'materiais', 'arame']),
  ('50f798dd-077f-4ae2-9ed2-d728afecb155', '${ORG}', 'manutencao', 'Manutenção', 'despesa',
   array['conserto', 'consertei', 'manutencao', 'peca', 'pecas', 'pneu', 'pneus', 'mecanico', 'oficina', 'revisao', 'troca de oleo']),
  ('0f12ffaf-6ca0-4949-a0d9-fba3aa2e0761', '${ORG}', 'folha_salarios', 'Folha — salários', 'despesa',
   array['salario', 'salarios', 'peao', 'peoes', 'funcionario', 'funcionarios', 'folha', 'diarista', 'diaria', 'diarias']),
  ('39407d92-f7ce-4ec2-b20d-f6fee1b221d7', '${ORG}', 'folha_inss', 'Folha — INSS', 'despesa',
   array['inss', 'previdencia', 'gps']),
  ('6f51e28a-5365-4c9c-916f-0959d47a0b78', '${ORG}', 'folha_fgts', 'Folha — FGTS', 'despesa',
   array['fgts']),
  ('ed53df7b-2b8a-400c-b522-3983480000df', '${ORG}', 'folha_ferias', 'Folha — férias', 'despesa',
   array['ferias', 'terco']),
  ('13b194b2-7c39-434e-a912-2ba7b807c802', '${ORG}', 'folha_13', 'Folha — 13º salário', 'despesa',
   array['decimo', 'decimo terceiro', '13o', 'natalina']),
  ('6d3ae412-3a19-4f26-8884-1cf6329f7218', '${ORG}', 'arrendamento', 'Arrendamento', 'despesa',
   array['arrendamento', 'arrendei', 'arrendo', 'arrendada', 'aluguel da terra']),
  ('b9a88816-ca72-4c5b-af90-3b54cc74afd5', '${ORG}', 'frete', 'Frete', 'despesa',
   array['frete', 'fretes', 'carreto', 'caminhoneiro', 'transporte']),
  ('84c1fa31-32e3-4bd1-a95e-76a5d5294426', '${ORG}', 'outras', 'Outras', 'despesa', '{}')
on conflict do nothing;

-- A folha em quatro (pedido do gerente, 2026-12-03): no banco que já tinha a
-- rubrica única "Folha e encargos", ela vira "Folha — salários" (mesmo id —
-- os lançamentos antigos eram salário) e as outras três entram acima.
update rubricas
   set chave = 'folha_salarios', nome = 'Folha — salários',
       palavras_chave = array['salario', 'salarios', 'peao', 'peoes', 'funcionario', 'funcionarios', 'folha', 'diarista', 'diaria', 'diarias']
 where id = '0f12ffaf-6ca0-4949-a0d9-fba3aa2e0761' and chave = 'folha';

-- Férias e 13º separados (teste de 2026-12-06): a rubrica única "Folha —
-- férias e 13º" vira "Folha — férias" (mesmo id) e o 13º entra acima, com id
-- próprio. Os lançamentos antigos dela são acertados por demo:marcon:nuvem.
update rubricas
   set chave = 'folha_ferias', nome = 'Folha — férias', palavras_chave = array['ferias', 'terco']
 where id = 'ed53df7b-2b8a-400c-b522-3983480000df' and chave = 'folha_ferias_13';

-- Logins fictícios de Santo Ângelo, um por nível.
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                        confirmation_token, recovery_token, email_change_token_new, email_change) values
  ('00000000-0000-0000-0000-000000000000', '${EMPRESA}', 'authenticated', 'authenticated', 'gestor.empresa@conecta.portal3e',
   crypt('portal3e2026', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', '${PRODUTOR}', 'authenticated', 'authenticated', 'produtor@conecta.portal3e',
   crypt('portal3e2026', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', '${FUNCIONARIO}', 'authenticated', 'authenticated', '${CPF_FUNCIONARIO}@func.3e.portal3e',
   crypt('portal3e2026', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '')
on conflict do nothing;

insert into auth.identities (id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), au.id, jsonb_build_object('sub', au.id::text, 'email', au.email), 'email', au.id::text, now(), now(), now()
  from auth.users au
 where au.id in ('${EMPRESA}', '${PRODUTOR}', '${FUNCIONARIO}')
on conflict do nothing;

insert into pessoas (id, org_id, nome, cpf, matricula) values
  ('${PESSOA_FUNCIONARIO}', '${ORG}', 'Pedro Lima (teste)', '${CPF_FUNCIONARIO}', 'SA-001')
on conflict do nothing;

insert into alocacoes (id, org_id, pessoa_id, contrato_id, unidade_id, funcao, data_inicio, status) values
  ('${ALOCACAO_FUNCIONARIO}', '${ORG}', '${PESSOA_FUNCIONARIO}', '${CONTRATO}', '${AURORA}', 'Peão de campo', '2026-11-01', 'ativa')
on conflict do nothing;

insert into usuarios (id, org_id, pessoa_id, tipo, nome, email_login, telefone, precisa_trocar_senha) values
  ('${EMPRESA}', '${ORG}', null, 'empresa', 'Gestor da empresa — Santo Ângelo (teste)', 'gestor.empresa@conecta.portal3e', null, false),
  ('${PRODUTOR}', '${ORG}', null, 'contratante', 'Produtor da Estância Aurora (teste)', 'produtor@conecta.portal3e', '(55) 99900-0001', false),
  ('${FUNCIONARIO}', '${ORG}', '${PESSOA_FUNCIONARIO}', 'funcionario', 'Pedro Lima (teste)', '${CPF_FUNCIONARIO}@func.3e.portal3e', null, false)
on conflict do nothing;

insert into usuario_perfis (usuario_id, perfil_id)
select u.id, p.id
  from (values ('${EMPRESA}'::uuid, 'gestor_empresa'), ('${PRODUTOR}'::uuid, 'produtor')) as u(id, chave)
  join perfis p on p.org_id = '${ORG}' and p.chave = u.chave
on conflict do nothing;

insert into usuario_escopos (usuario_id, contrato_id, unidade_id)
select e.usuario_id, e.contrato_id, e.unidade_id
  from (values ('${EMPRESA}'::uuid, '${CONTRATO}'::uuid, null::uuid),
               ('${PRODUTOR}'::uuid, null::uuid, '${AURORA}'::uuid)) as e(usuario_id, contrato_id, unidade_id)
 where not exists (
   select 1 from usuario_escopos x
    where x.usuario_id = e.usuario_id
      and x.contrato_id is not distinct from e.contrato_id
      and x.unidade_id is not distinct from e.unidade_id);

commit;

select
  (select count(*) from usuarios where id in ('${EMPRESA}', '${PRODUTOR}', '${FUNCIONARIO}')) as logins,
  (select count(*) from rubricas where org_id = '${ORG}') as rubricas,
  (select count(*) from contrato_unidades where contrato_id = '${CONTRATO}') as propriedades,
  (select count(*) from perfil_permissoes pp join perfis p on p.id = pp.perfil_id
     where p.chave = 'admin_geral' and p.org_id = '${ORG}' and pp.modulo = 'alimentacoes') as permissoes_admin;
`;

const r = spawnSync("npx", ["supabase", "db", "query", "--linked", SQL], { encoding: "utf8" });
if (r.status !== 0) abortar("Falhou — nada foi gravado (transação).", r.stderr || r.stdout);
const inicio = r.stdout.lastIndexOf("{\"rows\"") >= 0 ? r.stdout.lastIndexOf("{\"rows\"") : r.stdout.indexOf("{");
process.stdout.write(`\x1b[32mConecta pronto no projeto ${refLinkado}.\x1b[0m\n${r.stdout.slice(inicio).trim()}\n`);
