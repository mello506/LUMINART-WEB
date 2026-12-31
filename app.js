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
      let driveUrl = "";
      if (typeof value === "string") {
        const keyText = cleanText(key);
        const keyIsUrl = /^https?:\/\//i.test(keyText);
        const valueText = value.trim();
        const valueIsUrl = /^https?:\/\//i.test(valueText);
        if (keyIsUrl) {
          target = keyText;
          title = decodeName(keyText);
          if (valueIsUrl && /drive\.google\.com/i.test(valueText)) driveUrl = valueText;
        } else {
          target = valueText;
          title = keyText;
          if (valueIsUrl && /drive\.google\.com/i.test(valueText)) driveUrl = valueText;
        }
      } else if (value && typeof value === "object") {
        target = firstString(value, ["url", "link", "path", "src", "target", "href", "arquivo"]);
        driveUrl = firstString(value, ["driveUrl", "drive_url", "original", "origem", "googleDrive"]);
        title = firstString(value, ["title", "titulo", "name", "nome", "label"]);
      }
      if (!target) return;
      result.push({ key: cleanText(key), title, target, driveUrl });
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
      button.addEventListener("click", () => playVideo(item));
      card.append(icon, info, button);
      fragment.appendChild(card);
    });
    catalog.appendChild(fragment);
  }


  let moviPlayerPromise = null;
  let activeMoviPlayer = null;
  let playerRequestId = 0;

  function loadMoviPlayer() {
    if (!moviPlayerPromise) {
      moviPlayerPromise = import("https://cdn.jsdelivr.net/npm/movi-player/dist/element.js")
        .then(() => customElements.whenDefined("movi-player"))
        .catch(error => {
          moviPlayerPromise = null;
          throw error;
        });
    }
    return moviPlayerPromise;
  }

  function destroyPlayer() {
    playerRequestId += 1;
    if (activeMoviPlayer) {
      try {
        activeMoviPlayer.pause();
        activeMoviPlayer.removeAttribute("src");
        activeMoviPlayer.load();
      } catch {}
      activeMoviPlayer.remove();
      activeMoviPlayer = null;
    }
    const host = $("playerHost");
    if (host) host.innerHTML = "";
  }

  function showPlayerMessage(text) {
    const host = $("playerHost");
    host.innerHTML = "";
    const box = document.createElement("div");
    box.className = "player-message";
    box.textContent = text;
    host.appendChild(box);
  }

  async function playVideo(item) {
    destroyPlayer();
    const requestId = playerRequestId;
    $("playerTitle").textContent = item.title || decodeName(item.target);
    $("playerDialog").showModal();

    let source;
    try {
      source = workerAddress(item.target);
    } catch (error) {
      showPlayerMessage(error.message || "O endereço do Worker é inválido.");
      return;
    }

    showPlayerMessage("Preparando o Movi Player e conectando ao Worker...");
    try {
      await loadMoviPlayer();
      if (requestId !== playerRequestId || !$("playerDialog").open) return;

      const host = $("playerHost");
      host.innerHTML = "";
      const player = document.createElement("movi-player");
      player.setAttribute("controls", "");
      player.setAttribute("autoplay", "");
      player.setAttribute("playsinline", "");
      player.setAttribute("preload", "metadata");
      player.setAttribute("crossorigin", "anonymous");
      player.setAttribute("probesize", "8mb");
      player.setAttribute("theme", "dark");
      player.setAttribute("title", item.title || decodeName(item.target));
      player.style.cssText = "display:block;width:100%;height:100%;min-height:100%;--movi-primary-color:#a78bfa;--movi-bg-color:#05070b;--movi-text-color:#f4f6fb";

      let ready = false;
      let lastError = "";
      const fail = (detail) => {
        if (requestId !== playerRequestId || !$("playerDialog").open) return;
        const message = typeof detail === "string"
          ? detail
          : (detail && (detail.message || detail.title)) || "O Worker não entregou um fluxo reproduzível ao player.";
        lastError = message;
        console.error("LUMINART-WEB / Movi Player:", detail || message);
        showPlayerMessage("O Movi Player não conseguiu iniciar este vídeo pelo Worker. " + message);
      };

      ["loadedmetadata", "canplay", "playing"].forEach(type => {
        player.addEventListener(type, () => { ready = true; }, { once: true });
      });
      player.addEventListener("errordisplay", event => fail(event.detail));
      player.addEventListener("error", event => fail(event.detail || "Falha ao carregar a mídia pelo Worker."));

      host.appendChild(player);
      activeMoviPlayer = player;
      player.src = source;

      window.setTimeout(() => {
        if (requestId !== playerRequestId || !$("playerDialog").open || ready || player.readyState > 0) return;
        fail(lastError || "O vídeo não respondeu. O player precisa que o Worker entregue o arquivo com suporte a requisições de intervalo (HTTP Range).");
      }, 25000);
    } catch (error) {
      console.error("LUMINART-WEB / Movi Player:", error);
      if (requestId !== playerRequestId) return;
      showPlayerMessage("Não foi possível carregar o Movi Player. " + (error && error.message ? error.message : String(error)));
    }
  }

  $("playerClose").addEventListener("click", () => {
    destroyPlayer();
    $("playerDialog").close();
  });
  $("playerDialog").addEventListener("close", destroyPlayer);

  async function loadMap() {
    $("refreshButton").disabled = true;
    $("refreshButton").textContent = "Carregando...";
    message.className = "message";
    message.textContent = "Consultando o único mapa autorizado: desenhos no cPanel...";
    setStatus("", "Lendo mapa do cPanel...");
    try {
      const response = await fetch(MAP_URL + "&v=" + Date.now(), {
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