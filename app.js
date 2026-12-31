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

  function formatTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
    const value = Math.floor(seconds);
    return Math.floor(value / 60) + ":" + String(value % 60).padStart(2, "0");
  }

  function setupCustomControls(player, video, container) {
    const controls = container.querySelector(".lumi-controls");
    const playButton = controls.querySelector("[data-action=play]");
    const seek = controls.querySelector("[data-action=seek]");
    const current = controls.querySelector("[data-time=current]");
    const duration = controls.querySelector("[data-time=duration]");
    const volume = controls.querySelector("[data-action=volume]");
    const audio = controls.querySelector("[data-track=audio]");
    const subtitles = controls.querySelector("[data-track=subtitles]");
    const fullscreen = controls.querySelector("[data-action=fullscreen]");
    const updatePlay = () => {
      playButton.textContent = video.paused ? "▶" : "Ⅱ";
      playButton.setAttribute("aria-label", video.paused ? "Reproduzir" : "Pausar");
    };
    video.addEventListener("play", updatePlay);
    video.addEventListener("pause", updatePlay);
    playButton.addEventListener("click", () => video.paused ? video.play().catch(() => {}) : video.pause());
    video.addEventListener("loadedmetadata", () => {
      duration.textContent = formatTime(video.duration);
      seek.max = Number.isFinite(video.duration) ? video.duration : 0;
    });
    video.addEventListener("timeupdate", () => {
      current.textContent = formatTime(video.currentTime);
      if (!seek.matches(":active")) seek.value = video.currentTime || 0;
    });
    seek.addEventListener("input", () => current.textContent = formatTime(Number(seek.value)));
    seek.addEventListener("change", () => video.currentTime = Number(seek.value));
    volume.addEventListener("input", () => {
      video.volume = Number(volume.value);
      video.muted = video.volume === 0;
    });
    fullscreen.addEventListener("click", () => {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      else container.requestFullscreen().catch(() => {});
    });

    const variants = player.getVariantTracks();
    const active = variants.find(track => track.active) || variants.find(track => track.videoId != null) || variants[0];
    const audioTracks = [];
    const seenAudio = new Set();
    variants.forEach(track => {
      if (track.audioId == null || seenAudio.has(track.audioId)) return;
      seenAudio.add(track.audioId);
      audioTracks.push(track);
    });
    audio.innerHTML = "";
    if (audioTracks.length) {
      audioTracks.forEach((track, index) => {
        const option = new Option(track.label || track.language || ("Áudio " + (index + 1)), String(track.audioId));
        option.selected = !!(active && track.audioId === active.audioId);
        audio.add(option);
      });
      audio.disabled = audioTracks.length < 2;
      audio.addEventListener("change", () => {
        const chosen = audioTracks.find(track => String(track.audioId) === audio.value);
        if (!chosen) return;
        const matches = variants.filter(track => track.audioId === chosen.audioId);
        player.selectVariantTrack(matches.find(track => active && track.videoId === active.videoId) || matches[0], true);
      });
    } else {
      audio.add(new Option("Áudio indisponível", ""));
      audio.disabled = true;
    }

    const textTracks = player.getTextTracks();
    subtitles.innerHTML = "";
    subtitles.add(new Option("Desativadas", "off"));
    textTracks.forEach((track, index) => subtitles.add(new Option(track.label || track.language || ("Legenda " + (index + 1)), String(track.id))));
    subtitles.disabled = textTracks.length === 0;
    subtitles.addEventListener("change", () => {
      if (subtitles.value === "off") {
        player.setTextTrackVisibility(false);
      } else {
        const chosen = textTracks.find(track => String(track.id) === subtitles.value);
        if (chosen) {
          player.selectTextTrack(chosen);
          player.setTextTrackVisibility(true);
        }
      }
    });
    if (!variants.some(track => track.videoId != null)) {
      const statusBox = container.querySelector(".lumi-player-status");
      statusBox.textContent = "O fluxo chegou ao player, mas não foi identificada uma faixa de vídeo compatível. O áudio sozinho não comprova que o vídeo possa ser decodificado.";
      statusBox.hidden = false;
    }
    updatePlay();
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
    showPlayerMessage("Conectando ao Worker...");
    try {
      const shaka = await loadShakaPlayer();
      if (requestId !== playerRequestId || !$("playerDialog").open) return;
      shaka.polyfill.installAll();
      if (!shaka.Player.isBrowserSupported()) throw new Error("Este navegador não oferece suporte aos recursos necessários do player.");
      const host = $("playerHost");
      host.innerHTML = "";
      const container = document.createElement("div");
      container.className = "lumi-player";
      container.innerHTML = '<video class="lumi-video" playsinline preload="metadata"></video>' +
        '<div class="lumi-player-status" hidden></div>' +
        '<div class="lumi-controls">' +
        '<button class="lumi-control-button" data-action="play" type="button" aria-label="Reproduzir">▶</button>' +
        '<span class="lumi-time" data-time="current">0:00</span>' +
        '<input class="lumi-seek" data-action="seek" type="range" min="0" max="0" step="0.1" value="0" aria-label="Posição do vídeo">' +
        '<span class="lumi-time" data-time="duration">0:00</span>' +
        '<label class="lumi-track"><span>ÁUDIO</span><select data-track="audio" aria-label="Selecionar áudio"></select></label>' +
        '<label class="lumi-track"><span>LEGENDAS</span><select data-track="subtitles" aria-label="Selecionar legendas"></select></label>' +
        '<label class="lumi-volume"><span>VOLUME</span><input data-action="volume" type="range" min="0" max="1" step="0.05" value="1" aria-label="Volume"></label>' +
        '<button class="lumi-control-button" data-action="fullscreen" type="button" aria-label="Tela cheia">⛶</button></div>';
      host.appendChild(container);
      const video = container.querySelector("video");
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
        const statusBox = container.querySelector(".lumi-player-status");
        statusBox.textContent = "Falha no fluxo de mídia: " + (error.message || error.code || "erro de rede ou decodificação");
        statusBox.hidden = false;
      });
      player.configure({ streaming: { bufferingGoal: 30, rebufferingGoal: 2 }, abr: { enabled: true } });
      const path = decodeURIComponent(new URL(source).pathname);
      const isMkv = /\.mkv$/i.test(path);
      await player.load(source, 0, isMkv ? "video/x-matroska" : undefined);
      if (requestId !== playerRequestId || !$("playerDialog").open) return;
      setupCustomControls(player, video, container);
      await video.play().catch(() => {});
      console.info("LUMINART-WEB / Player:", {
        audioTracks: player.getVariantTracks().filter(track => track.audioId != null).length,
        videoTracks: player.getVariantTracks().filter(track => track.videoId != null).length,
        textTracks: player.getTextTracks().length
      });
    } catch (error) {
      console.error("LUMINART-WEB / Player:", error);
      if (requestId === playerRequestId) showPlayerMessage("Falha ao reproduzir pelo Worker: " + (error && error.message ? error.message : String(error)));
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