(() => {
"use strict";

const WORKER = "https://tube.melloantoniocarlos506.workers.dev";
const WORKER_HOST = new URL(WORKER).hostname.toLowerCase();
const input = document.getElementById("fantasy");
const result = document.getElementById("result");
const testButton = document.getElementById("test");

function makeWorkerUrl(value) {
  const raw = String(value || "").trim();
  if (!raw) throw new Error("Informe o link fantasia.");

  // Se já for o endereço do Worker, usa a URL original sem reconstruir
  // o caminho. Isso preserva exatamente /0:/, acentos e percent-encoding.
  if (/^https?:\/\//i.test(raw)) {
    const source = new URL(raw);
    if (source.hostname.toLowerCase() === WORKER_HOST) {
      return raw;
    }

    // Links fantasia de outros domínios são encaminhados ao Worker,
    // mantendo o caminho e a query string.
    return WORKER + source.pathname + source.search;
  }

  const path = raw.startsWith("/") ? raw : "/" + raw;
  return WORKER + path;
}

function openThroughWorker() {
  try {
    const url = makeWorkerUrl(input.value);
    result.textContent = "Abrindo pelo Worker:\n" + url;
    // Não usar noopener aqui: window.open pode retornar null mesmo
    // quando a aba abriu, gerando falso aviso de bloqueio.
    window.open(url, "_blank");
  } catch (error) {
    result.textContent = error.message || "Não foi possível preparar o endereço.";
  }
}

testButton.addEventListener("click", openThroughWorker);
input.addEventListener("keydown", event => {
  if (event.key === "Enter") openThroughWorker();
});
})();