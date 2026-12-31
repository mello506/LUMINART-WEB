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


  let shakaPromise = null;
  let activeShakaPlayer = null;
  let activeShakaUi = null;
  let playerRequestId = 0;

  function loadShakaPlayer() {
    if (!shakaPromise) {
      shakaPromise = new Promise((resolve, reject) => {
        if (window.shaka && window.shaka.Player) return resolve(window.shaka);
        const script = document.createElement("script");
        script.src = "https://cdn.jsdelivr.net/npm/shaka-player@5.4.0/dist/shaka-player.experimental.js";
        script.async = true;
        script.onload = () => window.shaka && window.shaka.Player
          ? resolve(window.shaka)
          : reject(new Error("Shaka Player não inicializou."));
        script.onerror = () => reject(new Error("Não foi possível carregar o Shaka Player."));
        document.head.appendChild(script);
      }).catch(error => {
        shakaPromise = null;
        throw error;
      });
    }
    return shakaPromise;
  }

  function destroyPlayer() {
    playerRequestId += 1;
    if (activeShakaUi) {
      try { activeShakaUi.destroy(); } catch {}
      activeShakaUi = null;
    }
    if (activeShakaPlayer) {
      try { activeShakaPlayer.destroy(); } catch {}
      activeShakaPlayer = null;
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

    showPlayerMessage("Conectando ao Worker e preparando o Shaka Player...");
    try {
      const shaka = await loadShakaPlayer();
      if (requestId !== playerRequestId || !$("playerDialog").open) return;

      shaka.polyfill.installAll();
      if (!shaka.Player.isBrowserSupported()) {
        throw new Error("Este navegador não oferece suporte aos recursos necessários do Shaka Player.");
      }

      const host = $("playerHost");
      host.innerHTML = "";
      const container = document.createElement("div");
      container.className = "shaka-video-container";
      container.style.cssText = "position:relative;width:100%;height:100%;background:#000";
      const video = document.createElement("video");
      video.className = "shaka-video";
      video.setAttribute("playsinline", "");
      video.setAttribute("autoplay", "");
      video.preload = "metadata";
      video.style.cssText = "width:100%;height:100%;object-fit:contain";
      container.appendChild(video);
      host.appendChild(container);

      const player = new shaka.Player();
      activeShakaPlayer = player;
      await player.attach(video);
      if (requestId !== playerRequestId || !$("playerDialog").open) {
        destroyPlayer();
        return;
      }

      player.addEventListener("error", event => {
        const error = event.detail || {};
        console.error("LUMINART-WEB / Shaka Player:", error);
        showPlayerMessage("O Shaka Player não conseguiu reproduzir o fluxo do Worker. Detalhe: " + (error.message || error.code || "erro de mídia/rede"));
      });

      if (shaka.ui && shaka.ui.Overlay) {
        activeShakaUi = new shaka.ui.Overlay(player, container, video);
        activeShakaUi.configure({
          controlPanelElements: [
            "play_pause", "time_and_duration", "spacer", "mute", "volume",
            "fullscreen", "overflow_menu"
          ],
          overflowMenuButtons: ["captions", "language", "playback_rate", "picture_in_picture"],
          enableTooltips: true
        });
      } else {
        video.controls = true;
      }

      player.configure({
        streaming: { bufferingGoal: 30, rebufferingGoal: 2 },
        abr: { enabled: true }
      });

      const path = decodeURIComponent(new URL(source).pathname);
      const isMkv = /\.mkv$/i.test(path);
      await player.load(source, 0, isMkv ? "video/x-matroska" : undefined);
      if (requestId !== playerRequestId || !$("playerDialog").open) return;

      console.info("LUMINART-WEB / Shaka carregado pelo Worker:", {
        audioTracks: player.getVariantTracks().filter(track => track.audioId !== null).length,
        textTracks: player.getTextTracks().length
      });
    } catch (error) {
      console.error("LUMINART-WEB / Shaka Player:", error);
      if (requestId === playerRequestId) {
        showPlayerMessage("Falha ao reproduzir pelo Worker: " + (error && error.message ? error.message : String(error)));
      }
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