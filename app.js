(() => {
"use strict";

const WORKER = "https://tube.melloantoniocarlos506.workers.dev";
const input = document.getElementById("fantasy");
const result = document.getElementById("result");
const testButton = document.getElementById("test");

function makeWorkerUrl(value) {
  const raw = String(value || "").trim();
  if (!raw) throw new Error("Informe o link fantasia.");

  let path;
  if (/^https?:\/\//i.test(raw)) {
    const source = new URL(raw);
    path = source.pathname + source.search;
  } else {
    path = raw.startsWith("/") ? raw : "/" + raw;
  }

  // O navegador encaminha o caminho ao Worker. O Worker consulta
  // index.json e os mapas do cPanel; esta página não os carrega.
  return new URL(path, WORKER).href;
}

function openThroughWorker() {
  try {
    const url = makeWorkerUrl(input.value);
    result.textContent = "Encaminhando diretamente ao Worker:\n" + url;
    const opened = window.open(url, "_blank", "noopener,noreferrer");
    if (!opened) {
      result.textContent += "\nO navegador bloqueou a nova aba. Permita pop-ups para este site.";
    }
  } catch (error) {
    result.textContent = error.message || "Não foi possível preparar o endereço.";
  }
}

testButton.addEventListener("click", openThroughWorker);
input.addEventListener("keydown", event => {
  if (event.key === "Enter") openThroughWorker();
});
})();