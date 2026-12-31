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
  let visualCatalog = { version: 1, items: {} };
  let visualDraft = {};
  const ADMIN_MODE = new URLSearchParams(location.search).get("modo") === "admin";
  const VISUAL_FILE = "catalogo_visual.json";
  const VISUAL_DRAFT_KEY = "luminart_visual_draft_v1";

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

  function visualKey(item) {
    return String(item.target || "").trim().replace(/\\/g, "/").toLocaleLowerCase("pt-BR");
  }

  function visualFor(item) {
    return visualDraft[visualKey(item)] || {};
  }

  function safeImage(url, alt, className) {
    if (!url) return "";
    return '<img class="' + className + '" src="' + escapeHtml(url) + '" alt="' + escapeHtml(alt || "") + '" loading="lazy" onerror="this.style.display=\'none\'">';
  }

  function render() {
    const term = search.value.trim().toLocaleLowerCase("pt-BR");
    const filtered = entries.filter(item => {
      const meta = visualFor(item);
      const title = meta.title || item.title || item.key;
      return (title + " " + item.key + " " + item.target + " " + (meta.category || "") + " " + (meta.collection || "") + " " + (meta.description || ""))
        .toLocaleLowerCase("pt-BR").includes(term);
    }).sort((a, b) => {
      const af = visualFor(a).featured ? 1 : 0;
      const bf = visualFor(b).featured ? 1 : 0;
      return bf - af || (visualFor(a).title || a.title || a.key).localeCompare(
        visualFor(b).title || b.title || b.key, "pt-BR", { sensitivity: "base" });
    });

    const featuredHome = $("featuredHome");
    catalog.innerHTML = "";
    featuredHome.innerHTML = "";

    function displayTitle(item) {
      const meta = visualFor(item);
      return meta.title || item.title || (/^LINK[_-]?\\d+$/i.test(item.key) ? decodeName(item.target) : item.key);
    }

    function makePoster(item, title, featured) {
      const meta = visualFor(item);
      const poster = document.createElement("div");
      poster.className = "poster";
      if (meta.poster) {
        const img = document.createElement("img");
        img.src = meta.poster;
        img.alt = title;
        img.loading = "lazy";
        img.onerror = () => { img.remove(); };
        poster.appendChild(img);
      } else if (featured) {
        const placeholder = document.createElement("div");
        placeholder.className = "featured-poster-placeholder";
        const icon = document.createElement("span");
        icon.textContent = "▶";
        const label = document.createElement("strong");
        label.textContent = title;
        placeholder.append(icon, label);
        poster.appendChild(placeholder);
      } else {
        const fallback = document.createElement("span");
        fallback.className = "poster-fallback";
        fallback.textContent = "▶";
        poster.appendChild(fallback);
      }
      if (!featured) {
        const overlay = document.createElement("div");
        overlay.className = "play-overlay";
        const play = document.createElement("span");
        play.textContent = "▶";
        overlay.appendChild(play);
        poster.appendChild(overlay);
      }
      return poster;
    }

    function makeInfo(item, title, featured) {
      const meta = visualFor(item);
      const info = document.createElement("div");
      info.className = "video-meta";
      const heading = document.createElement("h3");
      heading.textContent = title;
      const detail = document.createElement("p");
      detail.textContent = [meta.category, meta.collection].filter(Boolean).join(" · ") || "Desenho";
      info.append(heading, detail);
      return info;
    }

    function bindCardBackground(card, item) {
      const fanart = visualFor(item).fanart;
      if (fanart) {
        card.style.backgroundImage = "linear-gradient(#10131b99,#10131bcc),url('" +
          String(fanart).replace(/['"\\\\]/g, "") + "')";
      }
    }

    const featuredItems = term ? [] : filtered.filter(item => visualFor(item).featured).slice(0, 12);
    featuredHome.hidden = featuredItems.length === 0;
    if (featuredItems.length) {
      const row = document.createElement("div");
      row.className = "featured-row";
      const heading = document.createElement("div");
      heading.className = "featured-heading";
      const headingText = document.createElement("h2");
      headingText.textContent = "Desenhos em destaque";
      heading.appendChild(headingText);
      const track = document.createElement("div");
      track.className = "featured-track";
      featuredItems.forEach(item => {
        const title = displayTitle(item);
        const card = document.createElement("article");
        card.className = "featured-card";
        card.append(makePoster(item, title, true), makeInfo(item, title, true));
        card.addEventListener("click", () => playVideo({ ...item, title }));
        bindCardBackground(card, item);
        track.appendChild(card);
      });
      row.append(heading, track);
      featuredHome.appendChild(row);
    }

    if (!filtered.length) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      const icon = document.createElement("div");
      icon.className = "empty-icon";
      icon.textContent = "▶";
      const heading = document.createElement("h3");
      heading.textContent = entries.length ? "Nenhum desenho encontrado" : "Sua biblioteca está pronta";
      const description = document.createElement("p");
      description.textContent = entries.length
        ? "Tente outro termo de busca."
        : "O mapa do cPanel ainda não retornou desenhos.";
      empty.append(icon, heading, description);
      catalog.appendChild(empty);
    } else {
      const fragment = document.createDocumentFragment();
      filtered.forEach(item => {
        const title = displayTitle(item);
        const card = document.createElement("article");
        card.className = "video-card" + (visualFor(item).featured ? " is-featured" : "");
        card.append(makePoster(item, title, false), makeInfo(item, title, false));
        card.addEventListener("click", () => playVideo({ ...item, title }));
        bindCardBackground(card, item);
        fragment.appendChild(card);
      });
      catalog.appendChild(fragment);
    }

    const count = $("catalogCount");
    if (count) count.textContent = filtered.length + (filtered.length === 1 ? " desenho" : " desenhos");
  }

  function loadVisualDraft() {
    try {
      const saved = JSON.parse(localStorage.getItem(VISUAL_DRAFT_KEY) || "{}");
      if (saved && typeof saved === "object" && !Array.isArray(saved)) visualDraft = saved;
    } catch { visualDraft = {}; }
  }

  function openVisualAdmin() {
    const dialog = $("visualAdminDialog");
    const select = $("visualItemSelect");
    select.innerHTML = "";
    entries.forEach((item, index) => {
      const meta = visualFor(item);
      const option = new Option(meta.title || item.title || decodeName(item.target), String(index));
      select.add(option);
    });
    if (entries.length) {
      select.value = "0";
      loadVisualEditor();
    }
    dialog.showModal();
  }

  function loadVisualEditor() {
    const index = Number($("visualItemSelect").value);
    const item = entries[index];
    if (!item) return;
    const meta = visualFor(item);
    $("visualTitle").value = meta.title || item.title || decodeName(item.target);
    $("visualPoster").value = meta.poster || "";
    $("visualFanart").value = meta.fanart || "";
    $("visualDescription").value = meta.description || "";
    $("visualCategory").value = meta.category || "";
    $("visualCollection").value = meta.collection || "";
    $("visualFeatured").checked = meta.featured === true;
    $("visualPreview").innerHTML = safeImage(meta.poster, "Prévia da capa", "visual-preview-image") || "";
  }

  function saveVisualEditor() {
    const item = entries[Number($("visualItemSelect").value)];
    if (!item) return;
    const key = visualKey(item);
    visualDraft[key] = {
      title: $("visualTitle").value.trim(),
      poster: $("visualPoster").value.trim(),
      fanart: $("visualFanart").value.trim(),
      description: $("visualDescription").value.trim(),
      category: $("visualCategory").value.trim(),
      collection: $("visualCollection").value.trim(),
      featured: $("visualFeatured").checked
    };
    localStorage.setItem(VISUAL_DRAFT_KEY, JSON.stringify(visualDraft));
    visualCatalog = { version: 1, items: visualDraft };
    render();
    loadVisualEditor();
    $("visualAdminStatus").textContent = "Personalização salva neste navegador. Publique no GitHub para disponibilizar aos outros dispositivos.";
  }

  async function publishVisualCatalog() {
    const token = $("visualGithubToken").value.trim();
    if (!token) {
      $("visualAdminStatus").textContent = "Informe o token GitHub para publicar.";
      return;
    }
    const button = $("publishVisualCatalog");
    button.disabled = true;
    button.textContent = "Publicando...";
    try {
      const api = "https://api.github.com/repos/mello506/LUMINART-WEB/contents/" + VISUAL_FILE;
      const headers = { "Accept": "application/vnd.github+json", "Authorization": "Bearer " + token, "X-GitHub-Api-Version": "2022-11-28" };
      const current = await fetch(api, { headers });
      let sha = "";
      if (current.ok) sha = (await current.json()).sha;
      else if (current.status !== 404) throw new Error("Leitura do GitHub: HTTP " + current.status);
      const content = JSON.stringify({ version: 1, updated_at: new Date().toISOString(), items: visualDraft }, null, 2);
      const bytes = new TextEncoder().encode(content);
      let binary = "";
      bytes.forEach(byte => binary += String.fromCharCode(byte));
      const response = await fetch(api, {
        method: "PUT",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({
          message: "Atualiza personalizações visuais do catálogo de desenhos",
          content: btoa(binary),
          ...(sha ? { sha } : {})
        })
      });
      if (!response.ok) {
        const detail = await response.json().catch(() => ({}));
        throw new Error("Publicação recusada: HTTP " + response.status + (detail.message ? " — " + detail.message : ""));
      }
      $("visualAdminStatus").textContent = "Personalizações publicadas no GitHub. A atualização do site pode levar alguns instantes.";
      $("visualGithubToken").value = "";
    } catch (error) {
      $("visualAdminStatus").textContent = error.message || String(error);
    } finally {
      button.disabled = false;
      button.textContent = "Publicar personalizações";
    }
  }

  async function loadVisualCatalog() {
    try {
      const response = await fetch("./" + VISUAL_FILE + "?v=" + Date.now(), { cache: "no-store" });
      if (response.ok) {
        const data = await response.json();
        if (data && data.items && typeof data.items === "object") visualCatalog = data;
      }
    } catch (error) {
      console.warn("Catálogo visual ainda não disponível:", error);
    }
    visualDraft = { ...(visualCatalog.items || {}), ...visualDraft };
    render();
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
  loadVisualDraft();
  if (ADMIN_MODE) {
    $("visualAdminOpen").hidden = false;
    $("visualAdminOpen").addEventListener("click", openVisualAdmin);
    $("visualItemSelect").addEventListener("change", loadVisualEditor);
    $("visualSaveItem").addEventListener("click", saveVisualEditor);
    $("publishVisualCatalog").addEventListener("click", publishVisualCatalog);
    $("visualPoster").addEventListener("input", () => {
      $("visualPreview").innerHTML = safeImage($("visualPoster").value.trim(), "Prévia da capa", "visual-preview-image");
    });
  }
  $("visualAdminClose").addEventListener("click", () => $("visualAdminDialog").close());
  Promise.all([loadMap(), loadVisualCatalog()]);
})();