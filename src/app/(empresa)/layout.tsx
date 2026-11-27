import type { ReactNode } from "react";

import { CabecalhoArea } from "@/components/cabecalho-area";
import { NavArea, type LinkDaArea } from "@/components/nav-area";
import { exigirTipo, temPermissao } from "@/lib/auth/sessao";

/**
 * Área da empresa que opera o contrato (Marcon, ou a 3e em Santo Ângelo).
 *
 * O `exigirTipo` abaixo protege o que ESTE layout desenha (cabeçalho e
 * abas). Ele não segura as páginas: no Next 16 os segmentos renderizam em
 * paralelo. Quem segura cada página é `paginaProtegida`; o dado, a RLS e as
 * funções da 0033.
 *
 * Abas só do que o perfil pode abrir — filtro de tela, não de acesso.
 */
export default async function LayoutEmpresa({ children }: { children: ReactNode }) {
  const usuario = await exigirTipo("empresa");
  const [veLancamentos, vePessoas, vePedidos] = await Promise.all([
    temPermissao("alimentacoes", "ver"),
    temPermissao("pessoas", "ver"),
    temPermissao("solicitacoes", "ver"),
  ]);

  const links: LinkDaArea[] = [{ href: "/empresa", rotulo: "Início" }];
  if (veLancamentos) links.push({ href: "/empresa/lancamentos", rotulo: "Lançamentos" });
  if (vePessoas) links.push({ href: "/empresa/quadro", rotulo: "Funcionários" });
  if (vePedidos) links.push({ href: "/empresa/pedidos", rotulo: "Pedidos" });

  return (
    <div className="flex min-h-dvh flex-col">
      <CabecalhoArea nome={usuario.nome} inicio="/empresa" />
      <NavArea links={links} />
      {children}
    </div>
  );
}
