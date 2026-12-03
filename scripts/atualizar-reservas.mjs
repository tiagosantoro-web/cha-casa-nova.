// Roda antes do `npm run build`: grava a lista de presentes já escolhidos na planilha,
// para que a página publicada já abra com esses itens indisponíveis.
// Sem internet, mantém o arquivo anterior e o build continua.
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const arquivo = new URL("../src/data/reservas-snapshot.json", import.meta.url);
const evento = readFileSync(new URL("../src/data/evento.ts", import.meta.url), "utf8");
const url = evento.match(/reservasUrl:\s*"([^"]*)"/)?.[1] ?? "";

if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url)) {
  console.log("reservas: planilha não configurada, lista vazia.");
} else {
  try {
    const resposta = await fetch(url, { signal: AbortSignal.timeout(15000) });
    const dados = await resposta.json();
    if (!dados?.ok || !Array.isArray(dados.escolhidos)) throw new Error("resposta inesperada");
    const escolhidos = dados.escolhidos.filter((id) => typeof id === "string").sort();
    const anterior = existsSync(arquivo) ? JSON.parse(readFileSync(arquivo, "utf8")).escolhidos : null;
    // Lista igual: não regrava, para não gerar alteração no Git a cada build.
    if (JSON.stringify(anterior) === JSON.stringify(escolhidos)) {
      console.log(`reservas: lista sem mudanças (${escolhidos.length} itens).`);
      process.exit(0);
    }
    writeFileSync(arquivo, JSON.stringify({ em: Date.now(), escolhidos }, null, 2) + "\n");
    console.log(`reservas: ${escolhidos.length} itens escolhidos gravados.`);
  } catch (erro) {
    console.warn(`reservas: não deu para consultar a planilha (${erro.message}); mantendo a lista anterior.`);
  }
}
