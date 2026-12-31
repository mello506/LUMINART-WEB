(() => {
  "use strict";

  const MAPS_INDEX_URL = "https://luminart.online/Add-on-v19/01-LUMITUBE/maps/index.php";
  const MAPS_BASE_URL = "https://luminart.online/Add-on-v19/01-LUMITUBE/maps/";
  const WORKER_BASE_URL = "https://tube.melloantoniocarlos506.workers.dev";
  const CATEGORIES = ["Filmes", "Séries", "Desenhos", "Animes", "Novelas"];
  const state = { items: [], category: "Todos", query: "", maps: [] };

  const grid = document.getElementById("libraryGrid");
  const count = document.getElementById("itemCount");
  const status = document.getElementById("loadStatus");
  const title = document.getElementById("sectionTitle");
  const search = document.getElementById("searchInput");
  const modal = document.getElementById("playerModal");
  const video = document.getElementById("videoPlayer");
  const playerTitle = document.getElementById("playerTitle");
  const playerMessage = document.getElementById("playerMessage");
  let shakaPlayer = null;

  function setStatus(message, kind = "") {
    status.className = "status" + (kind ? " " + kind : "");
    status.lastChild.textContent = " " + message;
  }

  function normalizeCategory(value) {
    const text = String(value || "").toLowerCase();
    if (text.includes("desen")) return "Desenhos";
    if (text.includes("anime")) return "Animes";
    if (text.includes("novel")) return "Novelas";
    if (text.includes("serie") || text.includes("série")) return "Séries";
    if (text.includes("filme") || text.includes("movie")) return "Filmes";
    return "Outros";
  }

  function getMapName(entry) {
    if (typeof entry === "string") return entry;
    if (entry && typeof entry === "object") {
      return entry.arquivo || entry.nome || entry.file || entry.name || entry.url || "";
    }
    return "";
  }

  function decodeName(value) {
    const raw = String(value || "").split("/").filter(Boolean).pop() || "Sem título";
    const clean = raw.replace(/\.(mkv|mp4|avi|mov|wmv|flv|ts|m2ts|webm|mpd|m3u8)$/i, "");
    try { return decodeURIComponent(clean.replace(/\+/g, "%20")); }
    catch (_) { return clean; }
  }

  function pathFromFantasy(key) {
    let path = String(key || "").trim();
    if (/^https?:\/\//i.test(path)) {
      try { path = new URL(path).pathname; } catch (_) {}
    }
    if (!path.startsWith("/")) path = "/" + path;
    return path.split("/").map((part, index) => index === 0 ? "" : part).join("/");
  }

  function workerUrlFor(key) {
    return WORKER_BASE_URL.replace(/\/$/, "") + pathFromFantasy(key);
  }

  function addMapRecords(mapName, data) {
    if (!data || typeof data !== "object" || Array.isArray(data)) return;
    const mapCategory = normalizeCategory(mapName);
    Object.entries(data).forEach(([fantasyPath, driveUrl]) => {
      if (typeof driveUrl !== "string" || !driveUrl.trim()) return;
      const path = pathFromFantasy(fantasyPath);
      const parts = path.split("/").filter(Boolean);
      const category = normalizeCategory(parts[0] || mapName);
      const finalCategory = category === "Outros" ? mapCategory : category;
      const fileName = parts[parts.length - 1] || fantasyPath;
      state.items.push({
        id: fantasyPath,
        title: decodeName(fileName),
        category: finalCategory,
        path,
        source: driveUrl,
        map: mapName
      });
    });
  }

  async function fetchJson(url) {
    const response = await fetch(url, { method: "GET", mode: "cors", cache: "no-store" });
    if (!response.ok) throw new Error("HTTP " + response.status + " ao acessar " + url);
    return response.json();
  }

  async function loadLibrary() {
    setStatus("Conectando");
    grid.innerHTML = '<div class="empty-state"><div class="loader"></div><p>Lendo mapas do cPanel...</p></div>';
    state.items = [];
    try {
      const indexData = await fetchJson(MAPS_INDEX_URL);
      const maps = Array.isArray(indexData) ? indexData : indexData.mapas;
      if (!Array.isArray(maps)) throw new Error("O índice do cPanel não retornou a lista mapas.");
      state.maps = maps;
      const results = await Promise.allSettled(maps.map(async entry => {
        const mapName = getMapName(entry);
        if (!mapName) return;
        const url = /^https?:\/\//i.test(mapName) ? mapName : MAPS_BASE_URL + encodeURIComponent(mapName);
        const data = await fetchJson(url);
        addMapRecords(mapName, data);
      }));
      const failed = results.filter(result => result.status === "rejected");
      state.items.sort((a, b) => a.title.localeCompare(b.title, "pt-BR", { sensitivity: "base" }));
      render();
      if (state.items.length) {
        setStatus(failed.length ? "Parcial" : "Biblioteca conectada", failed.length ? "" : "ok");
      } else {
        setStatus("Mapas sem títulos", "error");
        showEmpty("Os mapas foram encontrados, mas nenhum registro válido foi carregado.");
      }
    } catch (error) {
      console.error(error);
      setStatus("Falha na conexão", "error");
      showEmpty("Não foi possível carregar os mapas do cPanel. " + error.message);
    }
  }

  function showEmpty(message) {
    grid.innerHTML = '<div class="empty-state"><p>' + escapeHtml(message) + '</p></div>';
    count.textContent = "0 títulos";
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, char => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[char]);
  }

  function symbolFor(item) {
    const words = item.title.trim().split(/\s+/).filter(Boolean);
    return (words.length > 1 ? words[0][0] + words[1][0] : item.title.slice(0, 2)).toUpperCase();
  }

  function render() {
    const filtered = state.items.filter(item => {
      const categoryMatch = state.category === "Todos" || item.category === state.category;
      const queryMatch = !state.query || (item.title + " " + item.category).toLocaleLowerCase("pt-BR").includes(state.query);
      return categoryMatch && queryMatch;
    });
    title.textContent = state.category === "Todos" ? "Todos os títulos" : state.category;
    count.textContent = filtered.length + (filtered.length === 1 ? " título" : " títulos");
    if (!filtered.length) {
      showEmpty(state.items.length ? "Nenhum título encontrado para este filtro." : "A biblioteca está vazia.");
      return;
    }
    grid.innerHTML = filtered.map(item => {
      const colors = { Filmes: "rgba(245,158,11,.34)", Séries: "rgba(56,189,248,.34)", Desenhos: "rgba(16,185,129,.34)", Animes: "rgba(236,72,153,.34)", Novelas: "rgba(249,115,22,.34)" };
      return '<article class="media-card" tabindex="0" role="button" data-item-id="' + escapeHtml(item.id) + '">' +
        '<div class="poster" style="--poster-glow:' + (colors[item.category] || "rgba(139,92,246,.34)") + '">' +
        '<span class="poster-category">' + escapeHtml(item.category) + '</span>' +
        '<span class="poster-symbol">' + escapeHtml(symbolFor(item)) + '</span>' +
        '<div class="poster-play"><span>▶</span></div></div>' +
        '<h3 class="media-title" title="' + escapeHtml(item.title) + '">' + escapeHtml(item.title) + '</h3>' +
        '<p class="media-subtitle">' + escapeHtml(item.category) + '</p></article>';
    }).join("");
    grid.querySelectorAll(".media-card").forEach(card => {
      const open = () => {
        const item = state.items.find(entry => entry.id === card.dataset.itemId);
        if (item) openPlayer(item);
      };
      card.addEventListener("click", open);
      card.addEventListener("keydown", event => {
        if (event.key === "Enter" || event.key === " ") { event.preventDefault(); open(); }
      });
    });
  }

  async function openPlayer(item) {
    playerTitle.textContent = item.title;
    modal.classList.add("open");
    modal.setAttribute("aria-hidden", "false");
    playerMessage.textContent = "Conectando ao Worker...";
    video.pause();
    video.removeAttribute("src");
    video.load();
    const url = workerUrlFor(item.path);
    try {
      if (window.shaka && shaka.Player.isBrowserSupported()) {
        if (!shakaPlayer) {
          shakaPlayer = new shaka.Player(video);
          shakaPlayer.addEventListener("error", event => {
            const detail = event.detail || {};
            playerMessage.textContent = "Falha do Shaka Player (" + (detail.code || "erro") + ").";
          });
        }
        if (/\.(mpd|m3u8)(\?|$)/i.test(url)) {
          await shakaPlayer.load(url);
          playerMessage.textContent = "Reprodução iniciada.";
          await video.play().catch(() => {});
          return;
        }
        await shakaPlayer.unload().catch(() => {});
      }
      video.src = url;
      video.load();
      playerMessage.textContent = "Fonte enviada ao navegador. A reprodução depende do formato de vídeo suportado pelo navegador.";
      video.play().catch(() => {
        playerMessage.textContent = "A fonte foi localizada. Pressione ▶ para iniciar ou verifique se o formato é compatível com o navegador.";
      });
    } catch (error) {
      console.error(error);
      playerMessage.textContent = "Não foi possível iniciar a reprodução: " + error.message;
    }
  }

  async function closePlayer() {
    video.pause();
    if (shakaPlayer) await shakaPlayer.unload().catch(() => {});
    video.removeAttribute("src");
    video.load();
    modal.classList.remove("open");
    modal.setAttribute("aria-hidden", "true");
  }

  function chooseCategory(category) {
    state.category = category;
    document.querySelectorAll("[data-category]").forEach(button => {
      button.classList.toggle("active", button.classList.contains("nav-item") && button.dataset.category === category);
      button.classList.toggle("selected", button.classList.contains("chip") && button.dataset.category === category);
    });
    render();
  }

  document.querySelectorAll("[data-category]").forEach(button => {
    button.addEventListener("click", () => chooseCategory(button.dataset.category));
  });
  search.addEventListener("input", () => {
    state.query = search.value.trim().toLocaleLowerCase("pt-BR");
    render();
  });
  document.getElementById("reloadButton").addEventListener("click", loadLibrary);
  document.getElementById("closePlayer").addEventListener("click", closePlayer);
  document.querySelectorAll("[data-close-player]").forEach(element => element.addEventListener("click", closePlayer));
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && modal.classList.contains("open")) closePlayer();
  });
  loadLibrary();
})();