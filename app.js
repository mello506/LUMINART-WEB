(() => {
"use strict";
const MAP_INDEX = "https://luminart.online/Add-on-v19/01-LUMITUBE/maps/index.php";
const DRAWINGS_MAP = "https://luminart.online/Add-on-v19/01-LUMITUBE/maps/mapa_links_desenhos.json";
const WORKER = "https://tube.melloantoniocarlos506.workers.dev";
const checks = document.getElementById("checks");
const result = document.getElementById("result");

async function checkUrl(url, label, asJson) {
  try {
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) throw new Error("HTTP " + response.status);
    const body = await response.text();
    if (asJson) {
      const data = JSON.parse(body);
      const total = data && typeof data === "object" ? Object.keys(data).length : 0;
      return label + ": OK — HTTP " + response.status + " — " + total + " registros/chaves";
    }
    return label + ": OK — HTTP " + response.status;
  } catch (error) {
    return label + ": FALHOU — " + error.message + " (pode ser bloqueio CORS do navegador)";
  }
}

async function checkConnections() {
  const lines = await Promise.all([
    checkUrl(MAP_INDEX, "Índice cPanel", false),
    checkUrl(DRAWINGS_MAP, "Mapa desenhos", true)
  ]);
  checks.textContent = lines.join("\n");
}
function makeWorkerUrl(value) {
  const raw = value.trim();
  if (!raw) throw new Error("Informe o link fantasia.");
  let path;
  if (/^https?:\/\//i.test(raw)) {
    const parsed = new URL(raw);
    path = parsed.pathname + parsed.search;
  } else {
    path = raw.startsWith("/") ? raw : "/" + raw;
  }
  return WORKER.replace(/\/$/, "") + path;
}
document.getElementById("test").addEventListener("click", () => {
  try {
    const url = makeWorkerUrl(document.getElementById("fantasy").value);
    result.textContent = "Abrindo pelo Worker:\n" + url;
    window.open(url, "_blank", "noopener");
  } catch (error) {
    result.textContent = error.message;
  }
});
document.getElementById("fantasy").addEventListener("keydown", event => {
  if (event.key === "Enter") document.getElementById("test").click();
});
checkConnections();
})();