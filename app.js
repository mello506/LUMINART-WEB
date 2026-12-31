(() => {
  "use strict";

  const MAP_URL = "https://luminart.online/Add-on-v19/01-LUMITUBE/maps/index.php?mapa=mapa_links_desenhos.json";
  const WORKER_URL = "https://tube.melloantoniocarlos506.workers.dev";
  const WORKER_HOST = new URL(WORKER_URL).hostname.toLowerCase();

  const $ = (id) => document.getElementById(id);
  const catalog = $("catalog");
  const message = $("message");
  const status = document.querySelector(".source-status");
  const search = $("searchInput");
  let entries = [];

  function setStatus(state, text) {
    status.className = "source-status " + state;
    $("statusText").textContent = text;
  }

  function cleanText(value) {
    return String(value == null ? "" : value).trim();
  }

  function firstString(object, names) {
    for (const name of names) {
      if (typeof object[name] === "string" && object[name].trim()) return object[name].trim();
    }
    return "";
  }

  function extractEntries(data) {
    let source = data;
    if (source && !Array.isArray(source) && typeof source === "object") {
      for (const name of ["links", "map", "maps", "videos", "desenhos", "items", "arquivos"]) {
        if (source[name] && (Array.isArray(source[name]) || typeof source[name] === "object")) {
          source = source[name];
          break;
        }
      }
    }

    const result = [];
    const add = (key, value) => {
      let target = "";
      let title = "";
      if (typeof value === "string") {
        const keyText = cleanText(key);
        const keyIsUrl = /^https?:\\/\\//i.test(keyText);
        const valueIsUrl = /^https?:\\/\\//i.test(value.trim());
        // O mapa legado usa a URL fantasia como chave e o destino como valor.
        // Para o novo Worker, a chave é a rota reproduzível quando ela já é uma URL.
        if (keyIsUrl) {
          target = keyText;
          title = decodeName(keyText);
        } else {
          target = value.trim();
          title = keyText;
        }
        // Compatibilidade com mapas em que a chave é um identificador e o valor é a URL.
        if (!target && valueIsUrl) target = value.trim();
      } else if (value && typeof value === "object") {
        target = firstString(value, ["url", "link", "path", "src", "target", "href", "arquivo"]);
        title = firstString(value, ["title", "titulo", "name", "nome", "label"]);
      }
      if (!target) return;
      result.push({ key: cleanText(key), title, target });
    };

    if (Array.isArray(source)) {
      source.forEach((item, index) => {
        if (typeof item === "string") add(String(index + 1), item);
        else if (item && typeof item === "object") {
          const key = firstString(item, ["id", "key", "fantasy", "fantasia", "name", "nome", "title", "titulo"]) || String(index + 1);
          add(key, item);
        }
      });
    } else if (source && typeof source === "object") {
      Object.entries(source).forEach(([key, value]) => add(key, value));
    }
    return result;
  }

  function decodeName(value) {
    let text = String(value || "");
    try { text = decodeURIComponent(text); } catch {}
    text = text.split(/[?#]/)[0].replace(/\\/g, "/").split("/").filter(Boolean).pop() || text;
    text = text.replace(/\.[a-z0-9]{2,5}$/i, "").replace(/[_]+/g, " ").replace(/\s+/g, " ").trim();
    return text || "Desenho";
  }

  function workerAddress(target) {
    const raw = String(target || "").trim();
    if (!raw) throw new Error("Endereço vazio no mapa.");
    if (/^https?:\/\//i.test(raw)) {
      const source = new URL(raw);
      if (source.hostname.toLowerCase() === WORKER_HOST) return source.href;
      return WORKER_URL + source.pathname + source.search + source.hash;
    }
    return WORKER_URL + (raw.startsWith("/") ? raw : "/" + raw);
  }

  function render() {
    const term = search.value.trim().toLocaleLowerCase("pt-BR");
    const filtered = entries.filter(item => (item.title + " " + item.key + " " + item.target)
      .toLocaleLowerCase("pt-BR").includes(term));

    catalog.innerHTML = "";
    if (!filtered.length) {
      const empty = document.createElement("div");
      empty.className = "empty";
      empty.textContent = entries.length ? "Nenhum desenho corresponde à busca." : "O mapa do cPanel não retornou links.";
      catalog.appendChild(empty);
      return;
    }

    const fragment = document.createDocumentFragment();
    filtered.forEach(item => {
      const title = item.title || (/^LINK[_-]?\d+$/i.test(item.key) ? decodeName(item.target) : item.key);
      const card = document.createElement("article");
      card.className = "item";
      const icon = document.createElement("span");
      icon.className = "item-icon";
      icon.textContent = "▶";
      const info = document.createElement("div");
      info.className = "item-info";
      const name = document.createElement("strong");
      name.textContent = title;
      const detail = document.createElement("small");
      detail.textContent = "Abrir pelo Worker LUMITUBE";
      info.append(name, detail);
      const button = document.createElement("button");
      button.className = "play";
      button.type = "button";
      button.textContent = "ASSISTIR";
      button.addEventListener("click", () => {
        try {
          window.location.assign(workerAddress(item.target));
        } catch (error) {
          message.textContent = error.message || "Não foi possível abrir este desenho.";
          message.className = "message error";
        }
      });
      card.append(icon, info, button);
      fragment.appendChild(card);
    });
    catalog.appendChild(fragment);
  }

  async function loadMap() {
    $("refreshButton").disabled = true;
    $("refreshButton").textContent = "Carregando...";
    message.className = "message";
    message.textContent = "Consultando o único mapa autorizado: desenhos no cPanel...";
    setStatus("", "Lendo mapa do cPanel...");
    try {
      const response = await fetch(MAP_URL + "?v=" + Date.now(), {
        method: "GET",
        mode: "cors",
        cache: "no-store"
      });
      if (!response.ok) throw new Error("O cPanel respondeu HTTP " + response.status + ".");
      const data = await response.json();
      const parsed = extractEntries(data);
      if (!parsed.length) throw new Error("O JSON foi recebido, mas não encontrei entradas de links reconhecíveis.");
      entries = parsed;
      render();
      message.textContent = entries.length + (entries.length === 1 ? " link carregado" : " links carregados") + " diretamente do mapa do cPanel.";
      setStatus("ok", "Mapa do cPanel conectado");
    } catch (error) {
      entries = [];
      render();
      const reason = error && error.message ? error.message : String(error);
      message.className = "message error";
      message.textContent = "Não foi possível ler o mapa do cPanel. " + reason + " Verifique se o arquivo público permite acesso CORS ao GitHub Pages.";
      setStatus("error", "Falha ao conectar ao mapa");
    } finally {
      $("refreshButton").disabled = false;
      $("refreshButton").textContent = "Atualizar mapa";
    }
  }

  search.addEventListener("input", render);
  $("refreshButton").addEventListener("click", loadMap);
  loadMap();
})();