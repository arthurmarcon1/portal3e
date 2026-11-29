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
 * - as 9 rubricas provisórias.
 *
 * Idempotente (`on conflict do nothing`): rodar de novo não duplica nem
 * sobrescreve. Não cria usuário: o produtor com telefone se cadastra em
 * Acessos (o número dele não passa por script).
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

insert into rubricas (id, org_id, chave, nome, palavras_chave) values
  ('7de25b52-578c-4a62-b98d-8069136cfc1d', '${ORG}', 'combustivel', 'Combustível',
   array['gasolina', 'diesel', 'combustivel', 'abasteci', 'abastecimento', 'abastecer', 'etanol', 'alcool', 'posto']),
  ('2bfe605b-48f3-4780-b57d-e7b878a017b9', '${ORG}', 'venda_gado', 'Venda de gado',
   array['gado', 'boi', 'bois', 'novilho', 'novilhos', 'novilha', 'terneiro', 'terneiros', 'vaca', 'vacas', 'rebanho', 'cabeca', 'cabecas', 'leilao']),
  ('4784f5e9-b1e0-442a-afa7-a4c7d2653b4f', '${ORG}', 'venda_graos', 'Venda de grãos',
   array['soja', 'milho', 'trigo', 'arroz', 'grao', 'graos', 'saca', 'sacas', 'cooperativa']),
  ('e9976335-6207-4f96-bec4-095b1b8a34ed', '${ORG}', 'insumos', 'Insumos e materiais',
   array['adubo', 'semente', 'sementes', 'fertilizante', 'ureia', 'defensivo', 'veneno', 'herbicida', 'racao', 'sal mineral', 'vacina', 'calcario', 'material', 'materiais', 'arame']),
  ('50f798dd-077f-4ae2-9ed2-d728afecb155', '${ORG}', 'manutencao', 'Manutenção',
   array['conserto', 'consertei', 'manutencao', 'peca', 'pecas', 'pneu', 'pneus', 'mecanico', 'oficina', 'revisao', 'troca de oleo']),
  ('0f12ffaf-6ca0-4949-a0d9-fba3aa2e0761', '${ORG}', 'folha', 'Folha e encargos',
   array['salario', 'salarios', 'peao', 'peoes', 'funcionario', 'funcionarios', 'folha', 'inss', 'fgts', 'diarista', 'diaria', 'diarias', 'ferias', 'decimo']),
  ('6d3ae412-3a19-4f26-8884-1cf6329f7218', '${ORG}', 'arrendamento', 'Arrendamento',
   array['arrendamento', 'arrendei', 'arrendo', 'arrendada', 'aluguel da terra']),
  ('b9a88816-ca72-4c5b-af90-3b54cc74afd5', '${ORG}', 'frete', 'Frete',
   array['frete', 'fretes', 'carreto', 'caminhoneiro', 'transporte']),
  ('84c1fa31-32e3-4bd1-a95e-76a5d5294426', '${ORG}', 'outras', 'Outras', '{}')
on conflict do nothing;

commit;

select
  (select count(*) from rubricas where org_id = '${ORG}') as rubricas,
  (select count(*) from contrato_unidades where contrato_id = '${CONTRATO}') as propriedades,
  (select count(*) from perfil_permissoes pp join perfis p on p.id = pp.perfil_id
     where p.chave = 'admin_geral' and p.org_id = '${ORG}' and pp.modulo = 'alimentacoes') as permissoes_admin;
`;

const r = spawnSync("npx", ["supabase", "db", "query", "--linked", SQL], { encoding: "utf8" });
if (r.status !== 0) abortar("Falhou — nada foi gravado (transação).", r.stderr || r.stdout);
const inicio = r.stdout.lastIndexOf("{\"rows\"") >= 0 ? r.stdout.lastIndexOf("{\"rows\"") : r.stdout.indexOf("{");
process.stdout.write(`\x1b[32mConecta pronto no projeto ${refLinkado}.\x1b[0m\n${r.stdout.slice(inicio).trim()}\n`);
