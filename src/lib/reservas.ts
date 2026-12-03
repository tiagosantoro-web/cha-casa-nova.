"use client";

import { useEffect, useSyncExternalStore } from "react";
import { evento } from "@/data/evento";
import snapshot from "@/data/reservas-snapshot.json";
import { reservasAtivas } from "./reservas-ativas";

/**
 * Reservas compartilhadas entre todos os convidados, guardadas numa planilha do Google
 * (veja google-apps-script/reservas.gs). Sem `reservasUrl`, o site funciona só com o
 * `escolhido` marcado à mão em presentes.ts.
 */
export { reservasAtivas };

const ATUALIZAR_A_CADA = 30_000;
const EVENTO = "cha-casa-nova:reservas";
const CACHE = "cha-casa-nova:reservas";
// Lista gravada no último build (scripts/atualizar-reservas.mjs): a página já abre com ela.
const inicial = reservasAtivas ? snapshot.escolhidos : [];
let reservados: string[] = inicial;

/** Consulta iniciada por um script no <head> (layout.tsx), antes de o React carregar. */
declare global {
  interface Window {
    __reservas?: Promise<unknown>;
  }
}

function definir(ids: unknown, salvar = true) {
  if (!Array.isArray(ids)) return;
  const lista = ids.filter((id): id is string => typeof id === "string").sort();
  if (salvar) {
    try {
      localStorage.setItem(CACHE, JSON.stringify({ em: Date.now(), escolhidos: lista }));
    } catch {
      // Navegação privada ou armazenamento bloqueado: segue sem cache.
    }
  }
  if (lista.join() === reservados.join()) return;
  reservados = lista;
  window.dispatchEvent(new Event(EVENTO));
}

/** Última lista vista neste aparelho, se for mais nova que a do build. */
function usarCache() {
  try {
    const cache = JSON.parse(localStorage.getItem(CACHE) ?? "null");
    if (cache && cache.em > snapshot.em) definir(cache.escolhidos, false);
  } catch {
    // Cache ausente ou inválido.
  }
}

let primeira = true;

export async function carregarReservas(): Promise<void> {
  if (!reservasAtivas) return;
  try {
    // A primeira leitura aproveita a consulta que já saiu no <head>.
    const antecipada = primeira ? window.__reservas : undefined;
    primeira = false;
    const dados = (await antecipada) ?? (await (await fetch(evento.reservasUrl, { cache: "no-store" })).json());
    if ((dados as { ok?: boolean })?.ok) definir((dados as { escolhidos?: unknown }).escolhidos);
  } catch {
    // Sem conexão: mantém a última lista conhecida e tenta de novo na próxima atualização.
  }
}

export type ResultadoReserva = "ok" | "ja-escolhido" | "erro";

/** Reserva o presente na planilha. Só uma pessoa consegue reservar cada item. */
export async function reservarPresente(id: string): Promise<ResultadoReserva> {
  try {
    // text/plain evita a checagem prévia de CORS, que o Apps Script não responde.
    const resposta = await fetch(evento.reservasUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ id }),
    });
    const dados = await resposta.json();
    definir(dados?.escolhidos);
    if (dados?.ok) return "ok";
    return dados?.motivo === "ja-escolhido" ? "ja-escolhido" : "erro";
  } catch {
    return "erro";
  }
}

function inscrever(callback: () => void) {
  window.addEventListener(EVENTO, callback);
  return () => window.removeEventListener(EVENTO, callback);
}

/** Ids reservados por qualquer convidado, atualizados a cada 30 s e ao voltar para a aba. */
export function useReservas(): string[] {
  useEffect(() => {
    if (!reservasAtivas) return;
    usarCache();
    carregarReservas();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") carregarReservas();
    }, ATUALIZAR_A_CADA);
    const aoVoltar = () => {
      if (document.visibilityState === "visible") carregarReservas();
    };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", aoVoltar);
    };
  }, []);
  return useSyncExternalStore(inscrever, () => reservados, () => inicial);
}
