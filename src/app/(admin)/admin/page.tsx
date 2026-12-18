import type { Metadata } from "next";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  Bell,
  Briefcase,
  CalendarCheck,
  CheckCircle2,
  ChevronRight,
  FilePlus2,
  FileSignature,
  HardHat,
  Inbox,
  ListOrdered,
  Mic,
  PieChart,
  ScrollText,
  ShieldCheck,
  TriangleAlert,
  Upload,
  UserX,
  Users,
  Wallet,
  Zap,
} from "lucide-react";

import { IconeEmQuadro, type Tom } from "@/components/icone-em-quadro";
import { Rosca } from "@/components/rosca";
import { formatarData } from "@/features/documentos/formato";
import { hojeEmBrasilia } from "@/features/documentos/funcionario";
import {
  campanhasDeCiencia,
  contarAlimentacoesPendentes,
  contarRascunhos,
  filaDeCiencia,
  filaDeSolicitacoes,
  ultimoFechamento,
  type ProgressoDeCampanha,
} from "@/features/inicio/queries";
import { dataPorExtenso, plural, saudacao } from "@/features/inicio/saudacao";
import { formatarReais } from "@/features/financeiro/painel";
import { previstosDaEquipe, type PrevistoDaEquipe } from "@/features/movimento/queries";
import { resumirPrevistos } from "@/features/movimento/resumo";
import { painelDeConformidade } from "@/features/sst/queries";
import { temPermissao } from "@/lib/auth/sessao";
import { paginaProtegida } from "@/lib/auth/pagina-protegida";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Início · Portal 3e" };

/** Quantas campanhas de ciência o início acompanha; o resto está no relatório. */
const CAMPANHAS = 4;

type Cartao = {
  chave: string;
  rotulo: string;
  valor: number;
  nota: string;
  href: string;
  icone: LucideIcon;
  tom: Tom;
  /** Pede ação quando passa de zero — o número ganha a cor de alerta, sempre com o rótulo. */
  alerta?: boolean;
};

type Atencao = { chave: string; titulo: string; detalhe: string; href: string; icone: LucideIcon; tom: Tom };

type Atalho = { href: string; titulo: string; descricao: string; icone: LucideIcon; tom: Tom };

/**
 * Início da equipe interna: os números do dia, o andamento da ciência, o que
 * pede atenção e o caminho para onde a pessoa vai trabalhar — no desenho de
 * cartões do painel (docs/04, "Cartão de painel").
 *
 * Cada bloco aparece conforme o perfil — é filtro de tela; quem barra é
 * `paginaProtegida` em cada destino e a RLS em cada número. Cartão com zero
 * **não some**: "0 vencidas" é informação, e o cartão desaparecido parece
 * defeito. Todo número abre o destino **já no recorte que ele conta**
 * (`?responsavel=comigo`, `?situacao=vencidas`...).
 */
export default paginaProtegida(
  { tipo: "interno" },
  async function PaginaAdmin(_props, usuario) {
    const hoje = hojeEmBrasilia();
    const [
      vePessoas,
      criaPessoas,
      veContratos,
      veDocumentos,
      criaDocumentos,
      publicaEspelhos,
      veSolicitacoes,
      editaSolicitacoes,
      veSst,
      veRelatorios,
      veAdministracao,
      veAlimentacoes,
      veFinanceiro,
    ] = await Promise.all([
      temPermissao("pessoas", "ver"),
      temPermissao("pessoas", "criar"),
      temPermissao("contratos", "ver"),
      temPermissao("documentos", "ver"),
      temPermissao("documentos", "criar"),
      temPermissao("jornada", "criar"),
      temPermissao("solicitacoes", "ver"),
      temPermissao("solicitacoes", "editar"),
      temPermissao("sst", "ver"),
      temPermissao("relatorios", "ver"),
      temPermissao("administracao", "ver"),
      temPermissao("alimentacoes", "ver"),
      temPermissao("financeiro", "ver"),
    ]);
    // O relatório de pendências pede as duas (docs/05, F5.3) — o contador leva até ele.
    const acompanhaCiencia = veDocumentos && veRelatorios;

    const [solicitacoes, ciencia, rascunhos, sst, campanhas, fechamento, alimentacoes] = await Promise.all([
      veSolicitacoes ? filaDeSolicitacoes(usuario.id, hoje) : null,
      acompanhaCiencia ? filaDeCiencia(hoje) : null,
      criaDocumentos ? contarRascunhos() : null,
      veSst ? painelDeConformidade() : null,
      acompanhaCiencia ? campanhasDeCiencia(CAMPANHAS) : null,
      publicaEspelhos ? ultimoFechamento() : null,
      veAlimentacoes ? contarAlimentacoesPendentes() : null,
    ]);
    const previstos = veAlimentacoes ? await previstosDaEquipe("previsto") : null;
    const sstVencidos = sst ? sst.filter((l) => l.situacao === "vencido").length : 0;
    const sstAVencer = sst ? sst.filter((l) => l.situacao === "a_vencer").length : 0;

    // ---- Cartões de número ----
    const cartoes: Cartao[] = [];
    if (solicitacoes) {
      cartoes.push(
        editaSolicitacoes
          ? {
              chave: "com-voce",
              rotulo: "Solicitações com você",
              valor: solicitacoes.comVoce,
              nota: `${solicitacoes.semResponsavel} sem responsável · ${solicitacoes.vencidas} ${plural(solicitacoes.vencidas, ["vencida", "vencidas"])}`,
              href: "/admin/solicitacoes?responsavel=comigo",
              icone: Inbox,
              tom: "azul",
            }
          : {
              chave: "sem-responsavel",
              rotulo: "Solicitações sem responsável",
              valor: solicitacoes.semResponsavel,
              nota: `${solicitacoes.vencidas} ${plural(solicitacoes.vencidas, ["vencida", "vencidas"])}`,
              href: "/admin/solicitacoes?responsavel=sem",
              icone: Inbox,
              tom: "azul",
              alerta: true,
            },
      );
    }
    if (ciencia) {
      cartoes.push({
        chave: "ciencia",
        rotulo: "Ciências pendentes",
        valor: ciencia.pendentes,
        nota: `${ciencia.vencidas} ${plural(ciencia.vencidas, ["vencida", "vencidas"])}`,
        href: "/admin/relatorios/pendencias",
        icone: FileSignature,
        tom: "verde",
      });
    }
    if (sst) {
      cartoes.push({
        chave: "sst",
        rotulo: "SST vencido",
        valor: sstVencidos,
        nota: `${sstAVencer} ${plural(sstAVencer, ["vence", "vencem"])} em até 30 dias`,
        href: "/admin/sst?situacao=vencido",
        icone: HardHat,
        tom: "vermelho",
        alerta: true,
      });
    }
    if (alimentacoes !== null) {
      cartoes.push({
        chave: "alimentacoes",
        rotulo: "Alimentações a conferir",
        valor: alimentacoes,
        nota: "áudios e fotos do Conecta",
        href: "/admin/alimentacoes",
        icone: Mic,
        tom: "ambar",
        alerta: true,
      });
    } else if (rascunhos !== null) {
      cartoes.push({
        chave: "rascunhos",
        rotulo: "Rascunhos a publicar",
        valor: rascunhos,
        nota: "documentos ainda não publicados",
        href: "/admin/documentos?situacao=rascunho",
        icone: FilePlus2,
        tom: "ambar",
      });
    }

    // ---- Pede atenção: só o que está acima de zero, do mais urgente ao menos ----
    const atencao: Atencao[] = [];
    if (solicitacoes && solicitacoes.vencidas > 0) {
      atencao.push({
        chave: "sol-vencidas",
        titulo: `${solicitacoes.vencidas} ${plural(solicitacoes.vencidas, ["solicitação vencida", "solicitações vencidas"])}`,
        detalhe: "Passaram do prazo de resposta",
        href: "/admin/solicitacoes?prazo=vencidas",
        icone: TriangleAlert,
        tom: "vermelho",
      });
    }
    if (ciencia && ciencia.vencidas > 0) {
      atencao.push({
        chave: "ciencia-vencida",
        titulo: `${ciencia.vencidas} ${plural(ciencia.vencidas, ["ciência vencida", "ciências vencidas"])}`,
        detalhe: "Funcionários que não responderam no prazo",
        href: "/admin/relatorios/pendencias?situacao=vencidas",
        icone: FileSignature,
        tom: "vermelho",
      });
    }
    if (sstVencidos > 0) {
      atencao.push({
        chave: "sst-vencido",
        titulo: `${sstVencidos} ${plural(sstVencidos, ["ASO ou treinamento vencido", "ASOs e treinamentos vencidos"])}`,
        detalhe: "Regularize antes de a pessoa seguir no posto",
        href: "/admin/sst?situacao=vencido",
        icone: HardHat,
        tom: "vermelho",
      });
    }
    const vencidas = previstos?.filter((p) => p.vencimento < hoje).length ?? 0;
    if (vencidas > 0) {
      atencao.push({
        chave: "contas-vencidas",
        titulo: `${vencidas} ${plural(vencidas, ["conta vencida", "contas vencidas"])}`,
        detalhe: "Dos clientes, sem pagamento registrado",
        href: "/admin/alimentacoes/movimento",
        icone: Wallet,
        tom: "vermelho",
      });
    }
    if (solicitacoes && solicitacoes.semResponsavel > 0) {
      atencao.push({
        chave: "sem-responsavel",
        titulo: `${solicitacoes.semResponsavel} ${plural(solicitacoes.semResponsavel, ["solicitação sem responsável", "solicitações sem responsável"])}`,
        detalhe: "Ninguém pegou ainda",
        href: "/admin/solicitacoes?responsavel=sem",
        icone: UserX,
        tom: "ambar",
      });
    }
    if (alimentacoes) {
      atencao.push({
        chave: "alimentacoes",
        titulo: `${alimentacoes} ${plural(alimentacoes, ["alimentação a conferir", "alimentações a conferir"])}`,
        detalhe: "O produtor mandou; a equipe confere antes de lançar",
        href: "/admin/alimentacoes",
        icone: Mic,
        tom: "ambar",
      });
    }
    if (sstAVencer > 0) {
      atencao.push({
        chave: "sst-a-vencer",
        titulo: `${sstAVencer} ${plural(sstAVencer, ["vence", "vencem"])} em até 30 dias`,
        detalhe: "ASO e treinamentos para agendar",
        href: "/admin/sst?situacao=a_vencer",
        icone: CalendarCheck,
        tom: "ambar",
      });
    }
    if (rascunhos) {
      atencao.push({
        chave: "rascunhos",
        titulo: `${rascunhos} ${plural(rascunhos, ["rascunho a publicar", "rascunhos a publicar"])}`,
        detalhe: "Documentos que ainda não chegaram a ninguém",
        href: "/admin/documentos?situacao=rascunho",
        icone: FilePlus2,
        tom: "cinza",
      });
    }

    // ---- Atalhos ----
    const atalhos: Atalho[] = [];
    if (veAlimentacoes) {
      atalhos.push(
        { href: "/admin/alimentacoes/movimento", titulo: "A pagar e a receber", descricao: "Contas dos clientes, por vencimento", icone: Wallet, tom: "verde" },
        { href: "/admin/alimentacoes/lancamentos", titulo: "Lançamentos", descricao: "Procurar, lançar e editar", icone: ListOrdered, tom: "azul" },
      );
    }
    if (criaDocumentos) {
      atalhos.push({ href: "/admin/documentos/novo", titulo: "Novo documento", descricao: "Comunicado, norma ou treinamento", icone: FilePlus2, tom: "verde" });
    }
    if (publicaEspelhos) {
      atalhos.push({
        href: "/admin/jornada/publicar",
        titulo: "Publicar espelhos",
        descricao: fechamento ? `Último fechamento: ${competencia(fechamento)}` : "Nenhum fechamento publicado ainda",
        icone: CalendarCheck,
        tom: "azul",
      });
    }
    if (veFinanceiro) {
      atalhos.push({ href: "/admin/financeiro", titulo: "Financeiro", descricao: "Previsto × lançado por contrato", icone: Wallet, tom: "verde" });
    }
    if (criaPessoas) {
      atalhos.push({ href: "/admin/pessoas/importar", titulo: "Importar pessoas", descricao: "Planilha do quadro, com conferência", icone: Upload, tom: "roxo" });
    } else if (vePessoas) {
      atalhos.push({ href: "/admin/pessoas", titulo: "Pessoas", descricao: "Quadro, fichas e alocações", icone: Users, tom: "roxo" });
    }
    if (veRelatorios) {
      atalhos.push({ href: "/admin/relatorios", titulo: "Relatórios", descricao: "Pendências, ciências e quadro", icone: BarChart3, tom: "azul" });
    }
    if (veContratos) {
      atalhos.push({ href: "/admin/contratos", titulo: "Contratos", descricao: "Contratantes, contratos e unidades", icone: Briefcase, tom: "cinza" });
    }
    if (veAdministracao) {
      atalhos.push(
        { href: "/admin/acessos", titulo: "Acessos", descricao: "Usuários, perfis e escopos", icone: ShieldCheck, tom: "cinza" },
        { href: "/admin/auditoria", titulo: "Auditoria", descricao: "Quem fez o quê, e quando", icone: ScrollText, tom: "cinza" },
      );
    }

    // Botões do topo: as duas ações mais comuns que a pessoa pode fazer.
    const acoes = atalhos.slice(0, 2);

    return (
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 lg:px-8 lg:py-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm text-texto-suave">{dataPorExtenso()}</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight">
              {saudacao()}, {usuario.nome.split(" ")[0]}
            </h1>
          </div>
          {acoes.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {acoes.map((a, i) => (
                <Link
                  key={a.href}
                  href={a.href}
                  className={cn(
                    "inline-flex min-h-11 items-center gap-2 rounded-md px-4 text-sm font-medium shadow-[var(--sombra-card)]",
                    i === acoes.length - 1
                      ? "bg-acao text-white hover:bg-acao-hover"
                      : "border border-borda bg-fundo hover:bg-fundo-hover",
                  )}
                >
                  <a.icone aria-hidden strokeWidth={1.75} className="size-4" />
                  {a.titulo}
                </Link>
              ))}
            </div>
          ) : null}
        </div>

        {cartoes.length > 0 ? (
          <section
            aria-label="Números do dia"
            className={cn("mb-4 grid gap-4 sm:grid-cols-2", cartoes.length >= 4 ? "lg:grid-cols-4" : "lg:grid-cols-3")}
          >
            {cartoes.map((c) => (
              <CartaoDeNumero key={c.chave} cartao={c} />
            ))}
          </section>
        ) : null}

        {previstos ? <FinanceiroDosClientes previstos={previstos} hoje={hoje} /> : null}

        {/* Com um documento só, a rosca repetiria a barra ao lado. */}
        {campanhas && campanhas.length < 2 ? (
          <div className="mb-4">
            <CienciaEmAndamento campanhas={campanhas} />
          </div>
        ) : campanhas ? (
          <div className="mb-4 grid gap-4 lg:grid-cols-5">
            <div className="lg:col-span-3">
              <CienciaEmAndamento campanhas={campanhas} />
            </div>
            <div className="lg:col-span-2">
              <RespostaDaCiencia campanhas={campanhas} />
            </div>
          </div>
        ) : null}

        <div className="grid gap-4 lg:grid-cols-2">
          <PedeAtencao itens={atencao} />
          {atalhos.length > 0 ? <Atalhos atalhos={atalhos} /> : null}
        </div>
      </main>
    );
  },
);

/** Os pagamentos pendentes e o que vem, somando todos os clientes, com as próximas contas. */
function FinanceiroDosClientes({ previstos, hoje }: { previstos: PrevistoDaEquipe[]; hoje: string }) {
  const r = resumirPrevistos(previstos, hoje);
  const destino = "/admin/alimentacoes/movimento";
  const proximas = previstos.slice(0, 4);
  return (
    <section aria-labelledby="financeiro-clientes" className="superficie mb-4 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4">
        <div>
          <h2 id="financeiro-clientes" className="font-semibold">
            Financeiro dos clientes
          </h2>
          <p className="text-sm text-texto-suave">Contas a pagar e a receber, de todos</p>
        </div>
        <Link href={destino} className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-acao hover:underline">
          Ver todas
          <ChevronRight aria-hidden strokeWidth={1.75} className="size-4" />
        </Link>
      </div>
      <dl className="grid gap-px border-y border-borda bg-borda sm:grid-cols-3">
        {(
          [
            ["Pagamentos pendentes", r.pagarVencido, r.pagarVencido ? "text-erro" : ""],
            ["A pagar em 30 dias", r.pagar30, ""],
            ["A receber em 30 dias", r.receber30, r.receber30 ? "text-info" : ""],
          ] as const
        ).map(([rotulo, valor, cor]) => (
          <div key={rotulo} className="bg-fundo px-5 py-3">
            <dt className="text-sm text-texto-suave">{rotulo}</dt>
            <dd className={cn("text-lg font-semibold tabular-nums", cor)}>{formatarReais(valor)}</dd>
          </div>
        ))}
      </dl>
      {proximas.length === 0 ? (
        <p className="px-5 py-4 text-sm text-texto-suave">
          Nenhuma conta em aberto.{" "}
          <Link href={destino} className="font-medium text-acao hover:underline">
            Cadastrar a primeira
          </Link>
        </p>
      ) : (
        <ul className="divide-y divide-borda">
          {proximas.map((p) => (
            <li key={p.id}>
              <Link href={`${destino}?contrato=${p.contrato_id}`} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm hover:bg-fundo-hover">
                <span className="min-w-0">
                  <span className="block truncate font-medium">{p.descricao}</span>
                  <span className={cn("block truncate text-xs", p.vencimento < hoje ? "text-erro" : "text-texto-suave")}>
                    {p.vencimento < hoje ? "venceu" : "vence"} {formatarData(p.vencimento)} · {p.cliente}
                  </span>
                </span>
                <span className={cn("shrink-0 font-medium tabular-nums", p.sentido === "entrada" && "text-info")}>
                  {p.sentido === "saida" ? "−" : "+"} {formatarReais(p.valor)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function CartaoDeNumero({ cartao: c }: { cartao: Cartao }) {
  const atencao = c.alerta && c.valor > 0;
  return (
    <Link href={c.href} className="superficie group flex flex-col p-5 hover:bg-fundo-hover">
      <span className="flex items-start justify-between gap-3">
        <span className="text-sm font-medium">{c.rotulo}</span>
        <IconeEmQuadro icone={c.icone} tom={c.tom} />
      </span>
      <span className={cn("mt-2 text-[32px] font-semibold leading-tight tracking-tight tabular-nums", atencao && "text-erro")}>
        {c.valor}
      </span>
      <span className="mt-1 flex items-center justify-between gap-2 text-sm text-texto-suave">
        {c.nota}
        <ChevronRight aria-hidden strokeWidth={1.75} className="size-4 shrink-0 opacity-0 transition-opacity group-hover:opacity-100" />
      </span>
    </Link>
  );
}

function CabecalhoDeCard({ id, titulo, subtitulo, icone, tom, acao }: {
  id: string;
  titulo: string;
  subtitulo: string;
  icone: LucideIcon;
  tom: Tom;
  acao?: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <h2 id={id} className="text-sm font-medium">{titulo}</h2>
        <p className="mt-0.5 text-sm text-texto-suave">{subtitulo}</p>
        {acao}
      </div>
      <IconeEmQuadro icone={icone} tom={tom} />
    </div>
  );
}

function CienciaEmAndamento({ campanhas }: { campanhas: ProgressoDeCampanha[] }) {
  return (
    <section aria-labelledby="andamento" className="superficie grid h-full content-start gap-5 p-6">
      <CabecalhoDeCard
        id="andamento"
        titulo="Ciência em andamento"
        subtitulo="os documentos mais recentes esperando resposta"
        icone={BarChart3}
        tom="verde"
        acao={
          <Link href="/admin/relatorios/pendencias" className="mt-2 inline-block text-sm font-medium text-acao hover:underline">
            Ver todas as pendências
          </Link>
        }
      />
      {campanhas.length === 0 ? (
        <p className="py-6 text-center text-sm text-texto-suave">
          Nenhum documento esperando ciência. Quando um comunicado ou espelho for publicado, o andamento aparece aqui.
        </p>
      ) : (
        <ul className="grid gap-5">
          {campanhas.map((c) => {
            const fracao = c.total > 0 ? c.respondidos / c.total : 0;
            return (
              <li key={c.chave}>
                <Link
                  href={
                    c.escopo === "coletivo"
                      ? `/admin/documentos/${c.documento_id}`
                      : `/admin/documentos?situacao=publicado&tipo=${encodeURIComponent(c.tipo_nome)}`
                  }
                  className="-mx-2 grid gap-2 rounded-md px-2 py-1.5 hover:bg-fundo-hover"
                >
                  <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className="font-medium">{c.titulo}</span>
                    <span className="text-sm tabular-nums">
                      <span className="font-semibold">{c.respondidos}</span>
                      <span className="text-texto-suave"> de {c.total}</span>
                    </span>
                  </span>
                  <span aria-hidden className="h-2 overflow-hidden rounded-full bg-fundo-hover">
                    <span className="block h-full rounded-full bg-acao" style={{ width: `${fracao * 100}%` }} />
                  </span>
                  <span className="text-sm text-texto-suave">
                    {c.tipo_nome}
                    {c.prazo ? ` · prazo ${formatarData(c.prazo)}` : ""} · {c.total - c.respondidos}{" "}
                    {plural(c.total - c.respondidos, ["pendente", "pendentes"])}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Rosca de quanto já respondeu nos documentos acompanhados acima. */
function RespostaDaCiencia({ campanhas }: { campanhas: ProgressoDeCampanha[] }) {
  const respondidos = campanhas.reduce((s, c) => s + c.respondidos, 0);
  const total = campanhas.reduce((s, c) => s + c.total, 0);
  const pendentes = total - respondidos;
  const percentual = total > 0 ? Math.round((respondidos / total) * 100) : 0;

  return (
    <section aria-labelledby="resposta" className="superficie grid h-full content-start gap-5 p-6">
      <CabecalhoDeCard
        id="resposta"
        titulo="Resposta da ciência"
        subtitulo={`nos ${campanhas.length} ${plural(campanhas.length, ["documento", "documentos"])} ao lado`}
        icone={PieChart}
        tom="azul"
      />
      {total === 0 ? (
        <p className="py-6 text-center text-sm text-texto-suave">A rosca aparece quando houver documento esperando ciência.</p>
      ) : (
        <>
          <Rosca
            centro={`${percentual}%`}
            legendaCentro="responderam"
            rotuloAcessivel={`${respondidos} de ${total} responderam; ${pendentes} pendentes`}
            fatias={[
              { chave: "respondidos", rotulo: "Responderam", valor: respondidos, cor: "#15803d" },
              { chave: "pendentes", rotulo: "Pendentes", valor: pendentes, cor: "#b45309" },
            ]}
          />
          <p className="border-t border-borda pt-4 text-sm text-texto-suave">
            <span className="font-semibold text-sucesso">{respondidos}</span> de {total} já deram ciência
          </p>
        </>
      )}
    </section>
  );
}

function PedeAtencao({ itens }: { itens: Atencao[] }) {
  return (
    <section aria-labelledby="atencao" className="superficie grid content-start gap-4 p-6">
      <CabecalhoDeCard
        id="atencao"
        titulo="Pede atenção"
        subtitulo={itens.length === 0 ? "nada pendente agora" : `${itens.length} ${plural(itens.length, ["item", "itens"])}`}
        icone={Bell}
        tom="ambar"
      />
      {itens.length === 0 ? (
        <p className="flex items-center gap-3 rounded-md bg-acao-suave px-4 py-3 text-sm text-acao">
          <CheckCircle2 aria-hidden strokeWidth={1.75} className="size-5 shrink-0" />
          Tudo em dia: nada vencido e nada esperando você.
        </p>
      ) : (
        <ul className="grid gap-1">
          {itens.map((i) => (
            <li key={i.chave}>
              <Link href={i.href} className="-mx-2 flex items-center gap-3 rounded-md px-2 py-2.5 hover:bg-fundo-hover">
                <IconeEmQuadro icone={i.icone} tom={i.tom} tamanho="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{i.titulo}</span>
                  <span className="block text-sm text-texto-suave">{i.detalhe}</span>
                </span>
                <span
                  aria-hidden
                  className={cn("size-2 shrink-0 rounded-full", i.tom === "vermelho" ? "bg-erro" : "bg-alerta")}
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Atalhos({ atalhos }: { atalhos: Atalho[] }) {
  return (
    <section aria-labelledby="atalhos" className="superficie grid content-start gap-4 p-6">
      <CabecalhoDeCard id="atalhos" titulo="Atalhos" subtitulo="onde você trabalha" icone={Zap} tom="roxo" />
      <ul className="grid gap-1 sm:grid-cols-2">
        {atalhos.map((a) => (
          <li key={a.href}>
            <Link href={a.href} className="-mx-2 flex items-center gap-3 rounded-md px-2 py-2.5 hover:bg-fundo-hover">
              <IconeEmQuadro icone={a.icone} tom={a.tom} tamanho="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{a.titulo}</span>
                <span className="block text-xs text-texto-suave">{a.descricao}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** "2026-08-01" → "08/2026". */
function competencia(iso: string): string {
  const [ano, mes] = iso.split("-");
  return `${mes}/${ano}`;
}
