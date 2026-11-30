#!/usr/bin/env node
/**
 * Equipe fictícia de Santo Ângelo: `npm run demo:santo-angelo:equipe:nuvem`.
 *
 * A planilha de custo do contrato "Santo Ângelo 2026" prevê 5 postos
 * (coordenador, 2 visitadores, atendente, educador social), mas o demo tinha
 * só a Carla — o quadro do cliente, a publicação de espelhos e o painel de
 * ciência ficavam com cara de sistema vazio. Este script completa os postos
 * com pessoas FICTÍCIAS, cada uma com login pelo CPF (senha do seed,
 * `portal3e2026`, sem troca obrigatória — é demonstração).
 *
 * A equipe mora em `scripts/demo-santo-angelo-equipe.json`, que também
 * alimenta `gerar-espelhos-demo.mjs --equipe=` — o CPF do PDF e o do banco
 * saem do mesmo lugar, e o casamento na publicação acha todo mundo.
 *
 * Regras de CLAUDE.md seguidas aqui:
 * - nada de dado real: nomes "(teste)", CPFs inventados com dígito válido,
 *   fora da faixa do seed (01000791998–01023757044);
 * - CPF já usado por OUTRA pessoa aborta tudo, em vez de sobrescrever;
 * - idempotente (`on conflict do nothing`), numa transação só;
 * - só roda contra o projeto de `.env.local` (SUPABASE_PROJECT_REF).
 *
 * Depende de `demo:santo-angelo:nuvem` (unidade, Carla). Não publica espelho
 * nem registra ciência: isso é pela tela, que é o que se quer demonstrar.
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
const equipe = JSON.parse(readFileSync("scripts/demo-santo-angelo-equipe.json", "utf8"));
const NUMERO = equipe.contrato.numero;
const UNIDADE = equipe.unidade.id;
const novos = equipe.funcionarios.filter((f) => !f.ja_existe);

const SEED_MIN = "01000791998";
const SEED_MAX = "01023757044";
for (const f of novos) {
  if (!/^\d{11}$/.test(f.cpf)) abortar(`CPF malformado no JSON: ${f.nome}.`);
  if (f.cpf >= SEED_MIN && f.cpf <= SEED_MAX) abortar(`CPF de ${f.nome} cai na faixa do seed — escolha outro.`);
  if (!f.nome.endsWith("(teste)")) abortar(`${f.nome}: nome de demo termina em "(teste)".`);
}

const q = (v) => `'${String(v).replace(/'/g, "''")}'`;
const valores = (fn) => novos.map(fn).join(",\n  ");
const ids = novos.map((f) => `${q(f.id)}::uuid`).join(", ");

const SQL = `
begin;

do $$
begin
  if not exists (select 1 from contratos where org_id = '${ORG}' and numero = ${q(NUMERO)}) then
    raise exception 'Contrato "%" não existe neste banco — rode demo:santo-angelo:nuvem antes.', ${q(NUMERO)};
  end if;
  if not exists (select 1 from unidades where id = '${UNIDADE}') then
    raise exception 'Unidade de Santo Ângelo não existe — rode demo:santo-angelo:nuvem antes.';
  end if;
  -- CPF da equipe usado por outra pessoa: aborta, nunca sobrescreve.
  if exists (
    select 1 from pessoas p
      join (values ${novos.map((f) => `(${q(f.cpf)}, ${q(f.pessoa_id)}::uuid)`).join(", ")}) as e(cpf, id) on e.cpf = p.cpf
     where p.org_id = '${ORG}' and p.id <> e.id
  ) then
    raise exception 'Um CPF da equipe fictícia já pertence a outra pessoa neste banco. Nada foi gravado.';
  end if;
end $$;

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                        confirmation_token, recovery_token, email_change_token_new, email_change) values
  ${valores((f) => `('00000000-0000-0000-0000-000000000000', ${q(f.id)}, 'authenticated', 'authenticated', ${q(`${f.cpf}@func.3e.portal3e`)},
   crypt('portal3e2026', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '')`)}
on conflict do nothing;

insert into auth.identities (id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), au.id, jsonb_build_object('sub', au.id::text, 'email', au.email), 'email', au.id::text, now(), now(), now()
  from auth.users au where au.id in (${ids})
on conflict do nothing;

insert into pessoas (id, org_id, nome, cpf, matricula) values
  ${valores((f) => `(${q(f.pessoa_id)}, '${ORG}', ${q(f.nome)}, ${q(f.cpf)}, ${q(f.matricula)})`)}
on conflict do nothing;

insert into alocacoes (id, org_id, pessoa_id, contrato_id, unidade_id, funcao, data_inicio, status)
select e.alocacao_id, '${ORG}', e.pessoa_id, c.id, '${UNIDADE}', e.funcao, e.inicio, 'ativa'
  from contratos c
  cross join (values
  ${valores((f) => `(${q(f.alocacao_id)}::uuid, ${q(f.pessoa_id)}::uuid, ${q(f.funcao)}, ${q(f.data_inicio)}::date)`)}
  ) as e(alocacao_id, pessoa_id, funcao, inicio)
 where c.org_id = '${ORG}' and c.numero = ${q(NUMERO)}
on conflict do nothing;

insert into usuarios (id, org_id, pessoa_id, tipo, nome, email_login, precisa_trocar_senha) values
  ${valores((f) => `(${q(f.id)}, '${ORG}', ${q(f.pessoa_id)}, 'funcionario', ${q(f.nome)}, ${q(`${f.cpf}@func.3e.portal3e`)}, false)`)}
on conflict do nothing;

commit;

select
  (select count(*) from alocacoes a join contratos c on c.id = a.contrato_id
    where c.numero = ${q(NUMERO)} and a.status = 'ativa') as alocados_no_contrato,
  (select count(*) from usuarios where id in (${ids})) as logins_da_equipe;
`;

const r = spawnSync("npx", ["supabase", "db", "query", "--linked", SQL], { encoding: "utf8" });
if (r.status !== 0) abortar("Falhou — nada foi gravado (transação).", r.stderr || r.stdout);
const inicio = r.stdout.indexOf("{");
process.stdout.write(`\x1b[32mEquipe de Santo Ângelo pronta no projeto ${refLinkado}.\x1b[0m\n${r.stdout.slice(inicio).trim()}\n`);
