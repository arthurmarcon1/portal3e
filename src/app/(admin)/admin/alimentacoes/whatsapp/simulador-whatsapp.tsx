"use client";

import { FileText, ImageIcon, Mic, Paperclip, Send, Square } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";

import { AvisoErro } from "@/components/aviso-erro";
import { CampoSelecao } from "@/components/campo-selecao";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TAMANHO_MAXIMO } from "@/features/documentos/arquivo-limites";
import { simularMensagem } from "@/features/whatsapp/actions";

type Bolha =
  | { id: string; lado: "produtor"; tipo: "audio" | "imagem" | "documento"; nome: string; previa: string | null; legenda: string | null }
  | { id: string; lado: "conecta"; texto: string; alimentacaoId: string | null };

/**
 * A conversa simulada: à esquerda quem manda, à direita a tela de celular com
 * o que o produtor veria. Grava pelo microfone (MediaRecorder: webm no
 * Chrome, mp4 no Safari — os dois o Portal aceita) ou anexa um arquivo.
 */
export function SimuladorWhatsapp({
  remetentes,
  transcricaoAutomatica,
  whatsappReal,
}: {
  remetentes: { id: string; nome: string; telefone: string }[];
  transcricaoAutomatica: boolean;
  whatsappReal: boolean;
}) {
  const idTelefone = useId();
  const idArquivo = useId();
  const idLegenda = useId();
  const [remetente, setRemetente] = useState<string | undefined>(remetentes.length === 1 ? remetentes[0].id : undefined);
  const [telefone, setTelefone] = useState(remetentes.length === 1 ? remetentes[0].telefone : "");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [legenda, setLegenda] = useState("");
  const [bolhas, setBolhas] = useState<Bolha[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [gravando, setGravando] = useState(false);
  const gravador = useRef<MediaRecorder | null>(null);
  const fimDaConversa = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fimDaConversa.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [bolhas]);

  function escolherRemetente(id: string) {
    setRemetente(id);
    setTelefone(remetentes.find((r) => r.id === id)?.telefone ?? "");
  }

  async function alternarGravacao() {
    setErro(null);
    if (gravando) {
      gravador.current?.stop();
      return;
    }
    try {
      const fluxo = await navigator.mediaDevices.getUserMedia({ audio: true });
      const pedacos: Blob[] = [];
      const r = new MediaRecorder(fluxo);
      r.ondataavailable = (e) => pedacos.push(e.data);
      r.onstop = () => {
        fluxo.getTracks().forEach((t) => t.stop());
        const tipo = r.mimeType || "audio/webm";
        const extensao = tipo.includes("mp4") ? "m4a" : "webm";
        setArquivo(new File(pedacos, `audio-gravado.${extensao}`, { type: tipo }));
        setGravando(false);
      };
      gravador.current = r;
      r.start();
      setGravando(true);
    } catch {
      setErro("Não consegui usar o microfone. Libere o acesso no navegador ou anexe um arquivo.");
    }
  }

  async function enviar(evento: React.FormEvent) {
    evento.preventDefault();
    setErro(null);
    if (telefone.replace(/\D/g, "").length < 10) return setErro("Informe o telefone de quem envia, com DDD.");
    if (!arquivo) return setErro("Grave um áudio ou escolha um arquivo.");
    if (arquivo.size > TAMANHO_MAXIMO) return setErro("O arquivo passa de 7 MB. Use um áudio mais curto, uma foto menor ou o PDF em partes.");

    const imagem = arquivo.type.startsWith("image/");
    const pdf = arquivo.type === "application/pdf";
    const comLegenda = imagem || pdf;
    const minha: Bolha = {
      id: crypto.randomUUID(),
      lado: "produtor",
      tipo: imagem ? "imagem" : pdf ? "documento" : "audio",
      nome: arquivo.name,
      previa: pdf ? null : URL.createObjectURL(arquivo),
      legenda: comLegenda && legenda.trim() ? legenda.trim() : null,
    };
    setBolhas((b) => [...b, minha]);

    const dados = new FormData();
    dados.set("telefone", telefone);
    dados.set("arquivo", arquivo);
    if (comLegenda && legenda.trim()) dados.set("legenda", legenda.trim());
    setEnviando(true);
    const r = await simularMensagem(dados);
    setEnviando(false);
    if (!r.ok) {
      setErro(r.erro);
      return;
    }
    setArquivo(null);
    setLegenda("");
    setBolhas((b) => [
      ...b,
      {
        id: crypto.randomUUID(),
        lado: "conecta",
        texto: r.dados.resposta || "(mensagem repetida — ignorada)",
        alimentacaoId: r.dados.alimentacaoId,
      },
    ]);
  }

  const imagemEscolhida = arquivo?.type.startsWith("image/") ?? false;

  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
      <form onSubmit={enviar} className="superficie grid content-start gap-5 p-6" noValidate>
        <div>
          <h2 className="text-sm font-medium">Quem manda</h2>
          <p className="mt-0.5 text-sm text-texto-suave">
            O telefone tem de estar no cadastro de um acesso ativo, ligado a um contrato.
          </p>
        </div>

        {remetentes.length > 0 ? (
          <CampoSelecao
            rotulo="Remetente"
            opcoes={remetentes}
            valor={remetente}
            aoMudar={escolherRemetente}
            placeholder="Escolha quem manda…"
          />
        ) : null}
        <div className="grid gap-1.5">
          <Label htmlFor={idTelefone}>Telefone</Label>
          <Input
            id={idTelefone}
            inputMode="tel"
            autoComplete="off"
            value={telefone}
            onChange={(e) => {
              setTelefone(e.target.value);
              setRemetente(undefined);
            }}
            placeholder="(55) 99999-0000"
          />
        </div>

        <div className="grid gap-2">
          <span className="text-sm font-medium">O que ele manda</span>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant={gravando ? "destructive" : "outline"} onClick={alternarGravacao} className="min-h-11">
              {gravando ? <Square aria-hidden className="size-4" /> : <Mic aria-hidden className="size-4" />}
              {gravando ? "Parar gravação" : "Gravar áudio"}
            </Button>
            <label
              htmlFor={idArquivo}
              className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-borda bg-fundo px-4 text-sm font-medium hover:bg-fundo-hover"
            >
              <Paperclip aria-hidden className="size-4" />
              Anexar áudio ou foto
            </label>
            <input
              id={idArquivo}
              type="file"
              accept="audio/*,image/jpeg,image/png,application/pdf,.pdf"
              className="sr-only"
              onChange={(e) => setArquivo(e.target.files?.[0] ?? null)}
            />
          </div>
          <p className="text-sm text-texto-suave" aria-live="polite">
            {gravando ? "Gravando… fale o gasto como o produtor falaria." : arquivo ? `Pronto para enviar: ${arquivo.name}` : "Nada escolhido ainda."}
          </p>
        </div>

        {imagemEscolhida ? (
          <div className="grid gap-1.5">
            <Label htmlFor={idLegenda}>Legenda da foto ou do PDF (opcional)</Label>
            <Input
              id={idLegenda}
              value={legenda}
              onChange={(e) => setLegenda(e.target.value)}
              placeholder="gasolina da caminhonete, 320 reais, Estância Aurora"
            />
          </div>
        ) : null}

        <AvisoErro mensagem={erro} />

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={enviando || gravando} className="min-h-11">
            <Send aria-hidden className="size-4" />
            {enviando ? "Enviando…" : "Enviar pelo WhatsApp"}
          </Button>
        </div>

        <ul className="grid gap-1 border-t border-borda pt-4 text-sm text-texto-suave">
          <li>Transcrição automática: {transcricaoAutomatica ? "ligada" : "desligada — a equipe ouve e digita na conferência"}.</li>
          <li>WhatsApp real (Meta): {whatsappReal ? "configurado" : "ainda não configurado — este simulador faz o papel dele"}.</li>
        </ul>
      </form>

      {/* O celular do produtor */}
      <section aria-label="Conversa" className="overflow-hidden rounded-lg border border-borda bg-[#eae6df] shadow-[var(--sombra-elevada)]">
        <div className="flex items-center gap-3 bg-acao px-4 py-3 text-white">
          <span aria-hidden className="grid size-9 place-content-center rounded-full bg-white text-sm font-bold text-acao">
            3e
          </span>
          <div>
            <p className="text-sm font-semibold">3e Conecta</p>
            <p className="text-xs text-[#cfe3d6]">{enviando ? "digitando…" : "online"}</p>
          </div>
        </div>
        <div className="flex h-[520px] flex-col gap-2 overflow-y-auto p-3" aria-live="polite">
          {bolhas.length === 0 ? (
            <p className="m-auto max-w-56 rounded-md bg-white/80 px-3 py-2 text-center text-xs text-texto-suave">
              A conversa aparece aqui como o produtor veria no celular.
            </p>
          ) : null}
          {bolhas.map((b) =>
            b.lado === "produtor" ? (
              <div key={b.id} className="max-w-[85%] self-end rounded-lg rounded-tr-sm bg-[#d7f0dc] p-2 text-sm shadow-sm">
                {b.tipo === "imagem" && b.previa ? (
                  // eslint-disable-next-line @next/next/no-img-element -- prévia local (blob:), não passa pelo otimizador
                  <img src={b.previa} alt="Foto enviada" className="max-h-52 rounded-md" />
                ) : b.previa ? (
                  <audio controls src={b.previa} className="h-10 w-56" />
                ) : null}
                <p className="mt-1 flex items-center gap-1 text-xs text-texto-suave">
                  {b.tipo === "imagem" ? (
                    <ImageIcon aria-hidden className="size-3" />
                  ) : b.tipo === "documento" ? (
                    <FileText aria-hidden className="size-3" />
                  ) : (
                    <Mic aria-hidden className="size-3" />
                  )}
                  {b.legenda ?? b.nome}
                </p>
              </div>
            ) : (
              <div key={b.id} className="max-w-[85%] self-start whitespace-pre-line rounded-lg rounded-tl-sm bg-white p-3 text-sm shadow-sm">
                {b.texto}
                {b.alimentacaoId ? (
                  <Link
                    href={`/admin/alimentacoes/${b.alimentacaoId}`}
                    className="mt-2 block text-xs font-medium text-acao hover:underline"
                  >
                    Abrir na conferência (visão da equipe)
                  </Link>
                ) : null}
              </div>
            ),
          )}
          <div ref={fimDaConversa} />
        </div>
      </section>
    </div>
  );
}
