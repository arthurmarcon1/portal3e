#!/usr/bin/env node
/**
 * Marcon no Campo FICTÍCIA no dev da nuvem: `npm run demo:marcon:nuvem`.
 *
 * Para ver o controle de quem opera vários contratos de fazenda: a Marcon é
 * o usuário `empresa` com escopo em 3 contratos, cada contrato é uma fazenda
 * com o seu produtor (`contratante`, perfil Produtor rural, escopo na
 * unidade) e dois peões com login pelo CPF. Cada fazenda ganha lançamentos
 * conferidos de outubro a dezembro, para os gráficos da empresa e do
 * produtor não nascerem vazios. Cria também o Admin geral do gerente, que
 * troca a senha no primeiro acesso.
 *
 * Os dados moram em `scripts/demo-marcon.json`.
 *
 * Os lançamentos de exemplo entram como alimentação já conferida pelo Admin
 * geral do seed, com `canal = 'simulador'` (não vieram da Meta) e um áudio
 * de 1 segundo de silêncio no bucket: o player da conferência abre, e o
 * texto da transcrição diz o que foi "dito". É dado de demonstração, por
 * isso entra direto no banco, e não por `conferir_alimentacao()`.
 *
 * Regras de CLAUDE.md seguidas aqui:
 * - nada de dado real: nomes "(teste)", CPFs inventados com dígito válido,
 *   fora da faixa do seed (01000791998–01023757044);
 * - CPF já usado por OUTRA pessoa aborta tudo, em vez de sobrescrever;
 * - idempotente: ids determinísticos (UUID a partir da chave) e
 *   `on conflict do nothing`, numa transação só;
 * - só roda contra o projeto de `.env.local` (SUPABASE_PROJECT_REF).
 *
 * Depende de `conecta:demo:nuvem` (rubricas e perfis do Conecta).
 */

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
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
const URL_SUPABASE = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL_SUPABASE?.includes(refEsperado) || !SERVICE) abortar("NEXT_PUBLIC_SUPABASE_URL/SERVICE_ROLE de .env.local não são do projeto dev.");

const ORG = "1fac8b3c-4860-5606-836b-ca4c8dd420d0";
/** Admin geral do seed: quem "conferiu" os lançamentos de exemplo. */
const ADMIN_SEED = "460759de-e5a3-5bf7-92ad-41ca4ac4f9a6";
const BUCKET = "alimentacoes";
const SEED_MIN = "01000791998";
const SEED_MAX = "01023757044";

const dados = JSON.parse(readFileSync("scripts/demo-marcon.json", "utf8"));

/** UUID v5-like da chave: o mesmo a cada execução, então rodar de novo não duplica. */
function id(...partes) {
  const h = createHash("sha1").update(`portal3e-demo-marcon:${partes.join(":")}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${((parseInt(h[16], 16) & 3) | 8).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

function cpfValido(c) {
  if (!/^\d{11}$/.test(c) || /^(\d)\1+$/.test(c)) return false;
  const dv = (n) => {
    const s = [...c.slice(0, n)].reduce((t, d, i) => t + Number(d) * (n + 1 - i), 0);
    return ((s * 10) % 11) % 10;
  };
  return dv(9) === Number(c[9]) && dv(10) === Number(c[10]);
}

for (const f of dados.fazendas) {
  for (const p of f.peoes) {
    if (!cpfValido(p.cpf)) abortar(`CPF inválido no JSON: ${p.nome}.`);
    if (p.cpf >= SEED_MIN && p.cpf <= SEED_MAX) abortar(`CPF de ${p.nome} cai na faixa do seed — escolha outro.`);
  }
  for (const nome of [f.contratante, f.unidade, f.produtor.nome, ...f.peoes.map((p) => p.nome)]) {
    if (!nome.endsWith("(teste)")) abortar(`${nome}: nome de demo termina em "(teste)".`);
  }
}

// ---------------------------------------------------------------------
// O áudio dos lançamentos de exemplo: 1 s de silêncio, WAV PCM 8 kHz mono.
// ---------------------------------------------------------------------
function silencio() {
  const amostras = 8000;
  const b = Buffer.alloc(44 + amostras * 2);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + amostras * 2, 4);
  b.write("WAVE", 8);
  b.write("fmt ", 12);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24);
  b.writeUInt32LE(16000, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36);
  b.writeUInt32LE(amostras * 2, 40);
  return b;
}
const AUDIO = silencio();
const HASH = createHash("sha256").update(AUDIO).digest("hex");

const q = (v) => (v === null ? "null" : `'${String(v).replace(/'/g, "''")}'`);
/** Todo login criado aqui: id e e-mail, para a trava de e-mail duplicado e o resumo. */
const logins = [];
const auth = (uid, email) => {
  logins.push({ id: uid, email });
  return `('00000000-0000-0000-0000-000000000000', ${q(uid)}, 'authenticated', 'authenticated', ${q(email)},
   crypt('portal3e2026', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '')`;
};

// ---------------------------------------------------------------------
// Monta as linhas
// ---------------------------------------------------------------------
const MARCON = id("usuario", dados.marcon.chave);
const GERENTE = id("usuario", dados.gerente.chave);
const usuariosAuth = [
  auth(MARCON, dados.marcon.email),
  auth(GERENTE, dados.gerente.email),
];
const usuarios = [
  `(${q(MARCON)}, '${ORG}', null, 'empresa', ${q(dados.marcon.nome)}, ${q(dados.marcon.email)}, false)`,
  `(${q(GERENTE)}, '${ORG}', null, 'interno', ${q(dados.gerente.nome)}, ${q(dados.gerente.email)}, true)`,
];
const perfis = [`(${q(MARCON)}::uuid, 'gestor_empresa')`, `(${q(GERENTE)}::uuid, 'admin_geral')`];
const escopos = [];
const contratantes = [];
const unidades = [];
const contratos = [];
const vinculos = [];
const pessoas = [];
const alocacoes = [];
const alimentacoes = [];
const lancamentos = [];
const arquivos = [];
/** id, rubrica, descrição e valor de cada lançamento: acerta o que já existia (ver o SQL). */
const sincronia = [];

for (const f of dados.fazendas) {
  const contratante = id("contratante", f.chave);
  const unidade = id("unidade", f.chave);
  const contrato = id("contrato", f.chave);
  const produtor = id("usuario", "produtor", f.chave);

  contratantes.push(`(${q(contratante)}, '${ORG}', ${q(f.contratante)}, null, true)`);
  unidades.push(`(${q(unidade)}, '${ORG}', ${q(contratante)}, ${q(f.unidade)}, null, ${q(f.cidade)}, 'RS')`);
  contratos.push(
    `(${q(contrato)}, '${ORG}', ${q(contratante)}, ${q(f.contrato)}, 'Marcon no Campo — demonstração. Dados fictícios.', '2026-10-01')`,
  );
  vinculos.push(`(${q(contrato)}, ${q(unidade)})`);
  escopos.push(`(${q(MARCON)}::uuid, ${q(contrato)}::uuid, null::uuid)`, `(${q(produtor)}::uuid, null::uuid, ${q(unidade)}::uuid)`);

  usuariosAuth.push(auth(produtor, f.produtor.email));
  usuarios.push(`(${q(produtor)}, '${ORG}', null, 'contratante', ${q(f.produtor.nome)}, ${q(f.produtor.email)}, false)`);
  perfis.push(`(${q(produtor)}::uuid, 'produtor')`);

  for (const p of f.peoes) {
    const pessoa = id("pessoa", p.cpf);
    const usuario = id("usuario", "peao", p.cpf);
    const email = `${p.cpf}@func.3e.portal3e`;
    pessoas.push(`(${q(pessoa)}, '${ORG}', ${q(p.nome)}, ${q(p.cpf)}, ${q(p.matricula)})`);
    alocacoes.push(`(${q(id("alocacao", p.cpf))}, '${ORG}', ${q(pessoa)}, ${q(contrato)}, ${q(unidade)}, ${q(p.funcao)}, '2026-10-01', 'ativa')`);
    usuariosAuth.push(auth(usuario, email));
    usuarios.push(`(${q(usuario)}, '${ORG}', ${q(pessoa)}, 'funcionario', ${q(p.nome)}, ${q(email)}, false)`);
  }

  for (const [i, l] of f.lancamentos.entries()) {
    const alim = id("alimentacao", f.chave, i);
    const caminho = `${ORG}/2026/${alim}.wav`;
    const competencia = `${l.mes}-01`;
    const enviada = `${l.mes}-${String(l.dia).padStart(2, "0")} 10:15:00-03`;
    const conferida = `${l.mes}-${String(l.dia).padStart(2, "0")} 16:40:00-03`;
    const extracao = {
      versao: "regras-v1",
      valor: l.valor,
      faltou: [],
      descricao: l.texto,
      competencia,
      unidade_id: unidade,
      rubrica_chave: l.rubrica,
    };
    arquivos.push(caminho);
    // Custo da empresa (0037): quem mandou foi a própria Marcon, não o produtor.
    const daEmpresa = l.custo_de === "empresa";
    alimentacoes.push(
      `(${q(alim)}, ${q(contrato)}, 'audio', ${q(caminho)}, ${q(daEmpresa ? MARCON : produtor)}, ${q(l.texto)}, ${q(JSON.stringify(extracao))}, ${q(enviada)}, ${q(conferida)}, ${q(l.rubrica)})`,
    );
    sincronia.push(`(${q(id("lancamento", f.chave, i))}, ${q(l.rubrica)}, ${q(l.texto)}, ${l.valor})`);
    lancamentos.push(
      `(${q(id("lancamento", f.chave, i))}, ${q(contrato)}, ${q(unidade)}, ${q(alim)}, ${q(l.rubrica)}, ${q(l.texto)}, ${l.valor}, ${q(competencia)}, ${q(conferida)}, ${q(daEmpresa ? "empresa" : "propriedade")}, ${l.responsavel ? q(l.responsavel) : "null"})`,
    );
  }
}

const peoesIds = dados.fazendas.flatMap((f) => f.peoes.map((p) => `(${q(p.cpf)}, ${q(id("pessoa", p.cpf))}::uuid)`));
const todosUsuarios = logins.map((l) => q(l.id)).join(", ");

const SQL = `
begin;

do $$
begin
  if (select count(*) from rubricas where org_id = '${ORG}' and status = 'ativo'
        and chave in ('folha_salarios', 'folha_inss', 'folha_fgts', 'folha_ferias', 'folha_13')) < 5 then
    raise exception 'Rubricas da folha ausentes — rode conecta:demo:nuvem antes.';
  end if;
  if not exists (select 1 from perfis where org_id = '${ORG}' and chave = 'produtor')
     or not exists (select 1 from perfis where org_id = '${ORG}' and chave = 'gestor_empresa') then
    raise exception 'Perfis do Conecta ausentes neste banco.';
  end if;
  if not exists (select 1 from usuarios where id = '${ADMIN_SEED}') then
    raise exception 'Admin geral do seed ausente — os lançamentos de exemplo precisam de quem conferiu.';
  end if;
  -- CPF fictício usado por outra pessoa: aborta, nunca sobrescreve.
  if exists (
    select 1 from pessoas p
      join (values ${peoesIds.join(", ")}) as e(cpf, id) on e.cpf = p.cpf
     where p.org_id = '${ORG}' and p.id <> e.id
  ) then
    raise exception 'Um CPF da Marcon fictícia já pertence a outra pessoa neste banco. Nada foi gravado.';
  end if;
  -- E-mail de login de outro usuário: idem.
  if exists (
    select 1 from auth.users au
      join (values ${logins.map((l) => `(${q(l.id)}::uuid, ${q(l.email)})`).join(", ")}) as e(id, email)
        on e.email = au.email
     where au.id <> e.id
  ) then
    raise exception 'Um e-mail de login da Marcon fictícia já é de outro usuário. Nada foi gravado.';
  end if;
end $$;

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                        confirmation_token, recovery_token, email_change_token_new, email_change) values
  ${usuariosAuth.join(",\n  ")}
on conflict do nothing;

insert into auth.identities (id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), au.id, jsonb_build_object('sub', au.id::text, 'email', au.email), 'email', au.id::text, now(), now(), now()
  from auth.users au
 where au.id in (${todosUsuarios})
on conflict do nothing;

-- demonstracao (0051): fazenda inventada sai dos números da empresa; acerta também as já criadas.
insert into contratantes (id, org_id, nome, cnpj, demonstracao) values
  ${contratantes.join(",\n  ")}
on conflict (id) do update set demonstracao = true;

insert into unidades (id, org_id, contratante_id, nome, endereco, cidade, uf) values
  ${unidades.join(",\n  ")}
on conflict do nothing;

insert into contratos (id, org_id, contratante_id, numero, descricao, vigencia_inicio) values
  ${contratos.join(",\n  ")}
on conflict do nothing;

insert into contrato_unidades (contrato_id, unidade_id) values
  ${vinculos.join(",\n  ")}
on conflict do nothing;

insert into pessoas (id, org_id, nome, cpf, matricula) values
  ${pessoas.join(",\n  ")}
on conflict do nothing;

insert into alocacoes (id, org_id, pessoa_id, contrato_id, unidade_id, funcao, data_inicio, status) values
  ${alocacoes.join(",\n  ")}
on conflict do nothing;

insert into usuarios (id, org_id, pessoa_id, tipo, nome, email_login, precisa_trocar_senha) values
  ${usuarios.join(",\n  ")}
on conflict do nothing;

insert into usuario_perfis (usuario_id, perfil_id)
select u.id, p.id
  from (values ${perfis.join(", ")}) as u(id, chave)
  join perfis p on p.org_id = '${ORG}' and p.chave = u.chave
on conflict do nothing;

insert into usuario_escopos (usuario_id, contrato_id, unidade_id)
select e.usuario_id, e.contrato_id, e.unidade_id
  from (values ${escopos.join(", ")}) as e(usuario_id, contrato_id, unidade_id)
 where not exists (
   select 1 from usuario_escopos x
    where x.usuario_id = e.usuario_id
      and x.contrato_id is not distinct from e.contrato_id
      and x.unidade_id is not distinct from e.unidade_id);

-- Lançamentos de exemplo: alimentação já conferida + o lançamento dela.
insert into alimentacoes (id, org_id, contrato_id, tipo, arquivo_path, arquivo_mime, arquivo_bytes, arquivo_hash,
                          enviada_por, transcricao, transcricao_origem, extracao, status, decidida_por, decidida_em,
                          canal, criado_em, atualizado_em)
select a.id::uuid, '${ORG}', a.contrato_id::uuid, a.tipo::tipo_alimentacao, a.caminho, 'audio/wav', ${AUDIO.length}, '${HASH}',
       a.enviada_por::uuid, a.texto, 'demo', (a.extracao::jsonb - 'rubrica_chave') || jsonb_build_object('rubrica_id', r.id),
       'conferida', '${ADMIN_SEED}', a.conferida::timestamptz, 'simulador', a.enviada::timestamptz, a.conferida::timestamptz
  from (values
  ${alimentacoes.join(",\n  ")}
  ) as a(id, contrato_id, tipo, caminho, enviada_por, texto, extracao, enviada, conferida, rubrica)
  join rubricas r on r.org_id = '${ORG}' and r.chave = a.rubrica
on conflict do nothing;

insert into lancamentos_conecta (id, org_id, contrato_id, unidade_id, alimentacao_id, rubrica_id, descricao, valor,
                                 competencia, criado_por, criado_em, custo_de, responsavel)
select l.id::uuid, '${ORG}', l.contrato_id::uuid, l.unidade_id::uuid, l.alimentacao_id::uuid, r.id, l.descricao, l.valor,
       l.competencia::date, '${ADMIN_SEED}', l.criado_em::timestamptz, l.custo_de, l.responsavel
  from (values
  ${lancamentos.join(",\n  ")}
  ) as l(id, contrato_id, unidade_id, alimentacao_id, rubrica, descricao, valor, competencia, criado_em, custo_de, responsavel)
  join rubricas r on r.org_id = '${ORG}' and r.chave = l.rubrica
on conflict do nothing;

-- Lançamento de exemplo que já existia com rubrica ou valor antigos (férias e
-- 13º separados em 2026-12-06): acerta pelo id determinístico, só os desta
-- demo fictícia. A alimentação de origem não muda (é imutável depois de
-- conferida) — a transcrição dela continua dizendo "férias e 13º".
update lancamentos_conecta l
   set rubrica_id = r.id, valor = v.valor, descricao = v.descricao
  from (values
  ${sincronia.join(",\n  ")}
  ) as v(id, rubrica, descricao, valor)
  join rubricas r on r.org_id = '${ORG}' and r.chave = v.rubrica
 where l.id = v.id::uuid
   and (l.rubrica_id <> r.id or l.valor <> v.valor or l.descricao <> v.descricao);

commit;

select
  (select count(*) from usuario_escopos where usuario_id = '${MARCON}') as contratos_da_marcon,
  (select count(*) from usuarios where id in (${todosUsuarios})) as logins,
  (select count(*) from alocacoes a join contratos c on c.id = a.contrato_id
    where c.numero like 'Marcon — %' and a.status = 'ativa') as peoes_alocados,
  (select count(*) from lancamentos_conecta l join contratos c on c.id = l.contrato_id
    where c.numero like 'Marcon — %') as lancamentos;
`;

// O áudio antes do banco: se o upload falhar, nada é gravado.
for (const caminho of arquivos) {
  const r = await fetch(`${URL_SUPABASE}/storage/v1/object/${BUCKET}/${caminho}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${SERVICE}`, "Content-Type": "audio/wav", "x-upsert": "true" },
    body: AUDIO,
  });
  if (!r.ok) abortar(`Upload do áudio de exemplo falhou (${r.status}) — nada foi gravado no banco.`, await r.text());
}

const r = spawnSync("npx", ["supabase", "db", "query", "--linked", SQL], { encoding: "utf8" });
if (r.status !== 0) abortar("Falhou — nada foi gravado no banco (transação). Os áudios de exemplo ficaram no bucket e são sobrescritos na próxima execução.", r.stderr || r.stdout);
const inicio = r.stdout.lastIndexOf("{\"rows\"") >= 0 ? r.stdout.lastIndexOf("{\"rows\"") : r.stdout.indexOf("{");
process.stdout.write(`\x1b[32mMarcon no Campo pronta no projeto ${refLinkado}.\x1b[0m\n${r.stdout.slice(inicio).trim()}\n`);
