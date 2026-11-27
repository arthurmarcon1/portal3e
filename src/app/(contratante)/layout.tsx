import type { ReactNode } from "react";

import { CabecalhoArea } from "@/components/cabecalho-area";
import { NavArea, type LinkDaArea } from "@/components/nav-area";
import { exigirTipo, temPermissao } from "@/lib/auth/sessao";

/**
 * Área do contratante.
 *
 * O `exigirTipo` abaixo protege o que ESTE layout desenha (cabeçalho, nome
 * do usuário). Ele não segura as páginas: no Next 16 o layout não
 * controla se o resto da rota renderiza — os segmentos rodam em paralelo e
 * entram no RSC payload mesmo que o layout redirecione. Quem segura cada
 * página é `paginaProtegida`, que refaz o tipo e checa o módulo antes de a
 * página começar (ver `src/lib/auth/pagina-protegida.tsx`).
 *
 * O proxy (`src/proxy.ts`) é conveniência de roteamento — ele manda a pessoa
 * para a própria área antes de a tela piscar. Some com o proxy inteiro e nada
 * vaza. A documentação do Next diz o mesmo: Proxy é interceptação de
 * requisição, não camada de autorização (e já houve CVE de bypass de
 * middleware).
 *
 * Por último, a RLS, que segura o dado mesmo se as camadas de cima falharem.
 *
 * Abas só do que o perfil pode abrir — filtro de tela, não de acesso. O
 * produtor rural, com três módulos, vê três abas; nada de menu lateral.
 */
export default async function LayoutContratante({ children }: { children: ReactNode }) {
  const usuario = await exigirTipo("contratante");
  const [veLancamentos, vePessoas, veSolicitacoes] = await Promise.all([
    temPermissao("alimentacoes", "ver"),
    temPermissao("pessoas", "ver"),
    temPermissao("solicitacoes", "ver"),
  ]);

  const links: LinkDaArea[] = [{ href: "/cliente", rotulo: "Início" }];
  if (veLancamentos) links.push({ href: "/cliente/lancamentos", rotulo: "Lançamentos" });
  if (vePessoas) links.push({ href: "/cliente/pessoas", rotulo: "Funcionários" });
  if (veSolicitacoes) links.push({ href: "/cliente/solicitacoes", rotulo: "Solicitações" });

  return (
    <div className="flex min-h-dvh flex-col">
      <CabecalhoArea nome={usuario.nome} inicio="/cliente" />
      <NavArea links={links} />
      {children}
    </div>
  );
}
