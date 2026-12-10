import { describe, expect, it } from "vitest";

import { validarOriginal } from "./original";

const bytes = (...partes: Array<string | number[]>) =>
  new Uint8Array(
    partes.flatMap((p) => (typeof p === "string" ? [...p].map((c) => c.charCodeAt(0)) : p)).concat(Array(32).fill(0)),
  );

describe("validarOriginal", () => {
  it.each([
    ["OGG do WhatsApp", bytes("OggS"), "audio/ogg"],
    ["M4A do iPhone", bytes([0, 0, 0, 0x20], "ftypM4A "), "audio/mp4"],
    ["MP3 com ID3", bytes("ID3"), "audio/mpeg"],
    ["MP3 sem ID3", bytes([0xff, 0xfb, 0x90]), "audio/mpeg"],
    ["WAV", bytes("RIFF", [0, 0, 0, 0], "WAVE"), "audio/wav"],
    ["WebM do navegador", bytes([0x1a, 0x45, 0xdf, 0xa3]), "audio/webm"],
  ])("%s é áudio", (_, conteudo, mime) => {
    expect(validarOriginal(conteudo)).toMatchObject({ tipo: "audio", mime });
  });

  it("foto JPG", () => {
    expect(validarOriginal(bytes([0xff, 0xd8, 0xff]))).toMatchObject({ tipo: "foto", mime: "image/jpeg" });
  });

  it("PDF é documento (0046)", () => {
    expect(validarOriginal(bytes("%PDF-1.7"))).toEqual({ tipo: "documento", mime: "application/pdf", extensao: "pdf" });
  });

  it("formato desconhecido: mensagem que diz o que enviar", () => {
    expect(() => validarOriginal(bytes("PK\x03\x04"))).toThrow(/nem um PDF/);
  });

  it("acima de 7 MB: motivo 'grande', para o WhatsApp responder com o limite", () => {
    const grande = new Uint8Array(7 * 1024 * 1024 + 1);
    grande.set([0x25, 0x50, 0x44, 0x46, 0x2d]);
    expect(() => validarOriginal(grande)).toThrow(expect.objectContaining({ motivo: "grande" }));
  });

  it("vazio", () => {
    expect(() => validarOriginal(new Uint8Array())).toThrow(/vazio/);
  });
});
