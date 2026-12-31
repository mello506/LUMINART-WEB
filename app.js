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

  function setStatus() {
    // O estado técnico da conexão não é exibido na interface pública.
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

  let activeMain = "SERIES";
  let activeSeriesType = "DESENHOS";
  let activeMode = "catalog";
  let activeValue = "";
  let activeView = "results";

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, char => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[char]);
  }

  function contentType(item) {
    const value = String(visualFor(item).type || "DESENHOS").toUpperCase();
    return ["FILMES", "SERIES", "NOVELAS", "DESENHOS", "ANIMES"].includes(value) ? value : "DESENHOS";
  }

  function itemTitle(item) {
    const meta = visualFor(item);
    return meta.title || item.title || (/^LINK[_-]?\d+$/i.test(item.key) ? decodeName(item.target) : item.key);
  }

  function itemLetter(item) {
    const first = itemTitle(item).normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().charAt(0).toUpperCase();
    return /^[A-Z]$/.test(first) ? first : "#";
  }

  function selectMain(main) {
    activeMain = main === "FILMES" ? "FILMES" : "SERIES";
    if (activeMain === "FILMES") {
      activeMode = "catalog";
      activeValue = "";
      activeView = "results";
    } else {
      activeSeriesType = "SERIES";
      activeMode = "catalog";
      activeValue = "";
      activeView = "results";
    }
    render();
  }

  function selectMode(mode) {
    if (!["collection", "genre", "letter"].includes(mode)) return;
    activeMode = mode;
    activeValue = "";
    activeView = "chooser";
    render();
  }

  function render() {
    const term = search.value.trim().toLocaleLowerCase("pt-BR");
    const currentType = activeMain === "FILMES" ? "FILMES" : activeSeriesType;
    const pool = entries.filter(item => contentType(item) === currentType);
    const matchesTerm = item => {
      const meta = visualFor(item);
      return [itemTitle(item), item.key, item.target, meta.category, meta.collection, meta.description]
        .join(" ").toLocaleLowerCase("pt-BR").includes(term);
    };

    document.querySelectorAll("[data-main]").forEach(button => {
      button.classList.toggle("active", button.dataset.main === activeMain);
    });

    const subNav = $("subNav");
    if (activeMain === "FILMES") {
      subNav.innerHTML = "";
      subNav.classList.add("hidden");
    } else {
      subNav.classList.remove("hidden");
      subNav.innerHTML = [["SERIES", "Séries"], ["NOVELAS", "Novelas"], ["DESENHOS", "Desenhos"], ["ANIMES", "Animes"]]
        .map(([type, label]) => '<button class="catalog-chip ' + (activeSeriesType === type ? "active" : "") +
          '" type="button" data-series-type="' + type + '">' + label + "</button>").join("");
    }

    $("detailNav").innerHTML = [["collection", "Coleções"], ["genre", "Gêneros"], ["letter", "Alfabético"]]
      .map(([mode, label]) => '<button class="catalog-chip ' +
        (activeMode === mode && activeView !== "home" ? "active" : "") +
        '" type="button" data-mode="' + mode + '">' + label + "</button>").join("");

    const searching = Boolean(term);
    let filtered = [];
    if (searching) {
      filtered = pool.filter(matchesTerm);
    } else if (activeView === "results") {
      if (activeMode === "collection" && activeValue) {
        filtered = pool.filter(item => visualFor(item).collection === activeValue);
      } else if (activeMode === "genre" && activeValue) {
        filtered = pool.filter(item => visualFor(item).category === activeValue);
      } else if (activeMode === "letter" && activeValue) {
        filtered = pool.filter(item => itemLetter(item) === activeValue);
      } else {
        filtered = pool.slice();
      }
    }

    const showResults = searching || activeView === "results";
    const selectionView = $("selectionView");
    selectionView.innerHTML = "";
    selectionView.classList.toggle("hidden", showResults || activeView === "home");

    if (!searching && activeView === "chooser") {
      const source = activeMode === "collection"
        ? pool.map(item => visualFor(item).collection)
        : activeMode === "genre"
          ? pool.map(item => visualFor(item).category)
          : pool.map(item => itemLetter(item));
      const options = [...new Set(source.map(value => String(value || "").trim()).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b, "pt-BR", { sensitivity: "base" }));
      const heading = activeMode === "collection" ? "Escolha uma coleção"
        : activeMode === "genre" ? "Escolha um gênero" : "Escolha uma letra";
      let choices = "";
      if (activeMode === "collection") {
        choices = '<div class="collection-choice-grid">' + options.map(name => {
          const meta = pool.map(item => visualFor(item)).find(item => item.collection === name) || {};
          const count = pool.filter(item => visualFor(item).collection === name).length;
          const image = meta.fanart ? '<img src="' + escapeHtml(meta.fanart) + '" alt="" loading="lazy" onerror="this.remove()">' : "";
          return '<button class="collection-choice-card" type="button" data-value="' + escapeHtml(name) + '">' +
            image + '<span class="collection-choice-shade"></span><strong>' + escapeHtml(name) +
            '</strong><small>' + count + (count === 1 ? " conteúdo" : " conteúdos") + "</small></button>";
        }).join("") + "</div>";
      } else {
        choices = '<div class="selection-options selection-options-list">' + options.map(value =>
          '<button class="selection-choice" type="button" data-value="' + escapeHtml(value) +
          '"><strong>' + escapeHtml(value) + '</strong><span>›</span></button>').join("") + "</div>";
      }
      selectionView.innerHTML = '<div class="selection-intro"><button class="back-home" type="button" data-home>← Voltar às categorias</button>' +
        "<h3>" + heading + "</h3><p>" + options.length +
        (options.length === 1 ? " opção disponível" : " opções disponíveis") + "</p></div>" +
        (options.length ? choices : '<div class="selection-empty">Ainda não há opções cadastradas nesta categoria.</div>');
    }

    const collectionDetail = $("collectionDetail");
    const showCollectionDetail = !searching && activeView === "results" && activeMode === "collection" && Boolean(activeValue);
    collectionDetail.innerHTML = "";
    collectionDetail.classList.toggle("hidden", !showCollectionDetail);
    if (showCollectionDetail) {
      const collectionMeta = pool.map(item => visualFor(item)).find(meta => meta.collection === activeValue) || {};
      const art = collectionMeta.fanart
        ? '<img class="collection-hero-art" src="' + escapeHtml(collectionMeta.fanart) + '" alt="" onerror="this.remove()">'
        : '<div class="collection-hero-placeholder"></div>';
      const description = collectionMeta.description || "Explore os conteúdos desta coleção.";
      const cards = filtered.map(item => {
        const meta = visualFor(item);
        const title = itemTitle(item);
        const poster = meta.poster
          ? '<img src="' + escapeHtml(meta.poster) + '" alt="' + escapeHtml(title) + '" loading="lazy" onerror="this.remove()">'
          : '<span class="poster-fallback">▶</span>';
        return '<article class="video-card" data-collection-play="' + escapeHtml(item.key) + '"><div class="poster">' +
          poster + '<div class="play-overlay"><span>▶</span></div></div><div class="video-meta"><h3>' +
          escapeHtml(title) + '</h3><p>' + escapeHtml(meta.category || "Conteúdo") + '</p></div></article>';
      }).join("");
      collectionDetail.innerHTML =
        '<div class="collection-page-toolbar"><button class="button button-outline" type="button" data-close-collection>← Voltar às coleções</button></div>' +
        '<section class="collection-hero">' + art + '<div class="collection-hero-shade"></div>' +
        '<div class="collection-hero-copy"><span class="eyebrow">COLEÇÃO</span><h2>' + escapeHtml(activeValue) +
        '</h2><p>' + escapeHtml(description) + '</p><span class="collection-film-count">' +
        filtered.length + (filtered.length === 1 ? " conteúdo" : " conteúdos") + '</span></div></section>' +
        '<section class="collection-posters-section" aria-label="Conteúdos da coleção">' +
        '<div class="collection-posters-heading"><h2>Conteúdos da coleção</h2></div>' +
        '<div class="collection-movie-grid">' + cards + '</div></section>';
      collectionDetail.querySelectorAll("[data-collection-play]").forEach(card => {
        card.addEventListener("click", () => {
          const item = entries.find(entry => entry.key === card.dataset.collectionPlay);
          if (item) playVideo({ ...item, title: itemTitle(item) });
        });
      });
    }

    const featuredHome = $("featuredHome");
    const showHome = !searching && activeView === "home";
    featuredHome.innerHTML = "";
    featuredHome.hidden = !showHome;
    featuredHome.classList.toggle("hidden", !showHome);
    if (showHome) {
      const highlights = pool.filter(item => visualFor(item).featured);
      const featured = (highlights.length ? highlights : pool).slice(0, 10);
      if (featured.length) {
        const row = document.createElement("div");
        row.className = "featured-row";
        const title = document.createElement("div");
        title.className = "featured-heading";
        title.innerHTML = "<h2>" + (activeMain === "FILMES" ? "Filmes em destaque" : "Conteúdos em destaque") + "</h2>";
        const track = document.createElement("div");
        track.className = "featured-track";
        featured.forEach(item => {
          const card = document.createElement("article");
          card.className = "featured-card";
          const poster = document.createElement("div");
          poster.className = "poster";
          if (visualFor(item).poster) {
            const img = document.createElement("img");
            img.src = visualFor(item).poster;
            img.alt = itemTitle(item);
            img.loading = "lazy";
            poster.appendChild(img);
          } else {
            poster.innerHTML = '<div class="featured-poster-placeholder"><span>▶</span><strong>' +
              escapeHtml(itemTitle(item)) + "</strong></div>";
          }
          const info = document.createElement("div");
          info.className = "video-meta";
          info.innerHTML = "<h3>" + escapeHtml(itemTitle(item)) + "</h3>";
          card.append(poster, info);
          card.addEventListener("click", () => playVideo({ ...item, title: itemTitle(item) }));
          track.appendChild(card);
        });
        row.append(title, track);
        featuredHome.appendChild(row);
      }
    }

    catalog.innerHTML = "";
    catalog.classList.toggle("hidden", !showResults || showCollectionDetail);
    $("resultsToolbar").classList.toggle("hidden", !showResults || showCollectionDetail);
    $("selectionLabel").textContent = searching ? "Resultados da busca"
      : activeMode === "collection" ? "Coleção: " + activeValue
        : activeMode === "genre" ? "Gênero: " + activeValue
          : activeMode === "letter" ? "Letra " + activeValue
            : (activeMain === "FILMES" ? "Filmes" : ({ SERIES: "Séries", NOVELAS: "Novelas", DESENHOS: "Desenhos", ANIMES: "Animes" }[activeSeriesType]));
    $("backToSelection").textContent = searching ? "← Voltar ao catálogo"
      : activeMode !== "catalog" ? "← Voltar às opções" : "← Início";
    $("libraryTitle").textContent = activeMain === "FILMES" ? "Filmes"
      : ({ SERIES: "Séries", NOVELAS: "Novelas", DESENHOS: "Desenhos", ANIMES: "Animes" }[activeSeriesType]);
    $("catalogCount").textContent = filtered.length + (filtered.length === 1 ? " conteúdo" : " conteúdos");

    if (showResults && !filtered.length) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.innerHTML = '<div class="empty-icon">▶</div><h3>' +
        (pool.length ? "Nenhum conteúdo encontrado" : "Categoria ainda sem conteúdos") +
        '</h3><p>' + (pool.length ? "Não há resultados para esta seleção." : "Os conteúdos desta categoria aparecerão quando forem cadastrados.") + "</p>";
      catalog.appendChild(empty);
    } else if (showResults) {
      const fragment = document.createDocumentFragment();
      filtered.sort((a, b) => {
        const af = visualFor(a).featured ? 1 : 0;
        const bf = visualFor(b).featured ? 1 : 0;
        return bf - af || itemTitle(a).localeCompare(itemTitle(b), "pt-BR", { sensitivity: "base" });
      }).forEach(item => {
        const title = itemTitle(item);
        const meta = visualFor(item);
        const card = document.createElement("article");
        card.className = "video-card" + (meta.featured ? " is-featured" : "");
        const poster = document.createElement("div");
        poster.className = "poster";
        if (meta.poster) {
          const img = document.createElement("img");
          img.src = meta.poster;
          img.alt = title;
          img.loading = "lazy";
          img.onerror = () => img.remove();
          poster.appendChild(img);
        } else {
          const fallback = document.createElement("span");
          fallback.className = "poster-fallback";
          fallback.textContent = "▶";
          poster.appendChild(fallback);
        }
        const overlay = document.createElement("div");
        overlay.className = "play-overlay";
        overlay.innerHTML = "<span>▶</span>";
        poster.appendChild(overlay);
        const info = document.createElement("div");
        info.className = "video-meta";
        info.innerHTML = "<h3>" + escapeHtml(title) + "</h3><p>" +
          escapeHtml([meta.category, meta.collection].filter(Boolean).join(" · ") || $("libraryTitle").textContent) + "</p>";
        card.append(poster, info);
        if (meta.fanart) card.style.backgroundImage = "linear-gradient(#10131b99,#10131bcc),url('" +
          String(meta.fanart).replace(/['"\\]/g, "") + "')";
        card.addEventListener("click", () => playVideo({ ...item, title }));
        fragment.appendChild(card);
      });
      catalog.appendChild(fragment);
    }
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
    $("visualType").value = meta.type || "DESENHOS";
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
      type: $("visualType").value,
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

  let moviPlayerPromise = null;
  let activeMoviPlayer = null;
  let playerLoadTimer = null;
  let playerRequestId = 0;

  function loadMoviPlayer() {
    if (!moviPlayerPromise) {
      moviPlayerPromise = import("https://cdn.jsdelivr.net/npm/movi-player@0.4.1/dist/element.js")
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
    if (playerLoadTimer) {
      clearTimeout(playerLoadTimer);
      playerLoadTimer = null;
    }
    if (activeMoviPlayer) {
      try {
        activeMoviPlayer.pause();
        activeMoviPlayer.removeAttribute("src");
        activeMoviPlayer.load?.();
      } catch {}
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

  function showMoviError(host, message, requestId) {
    if (requestId !== playerRequestId || !$("playerDialog").open) return;
    if (playerLoadTimer) {
      clearTimeout(playerLoadTimer);
      playerLoadTimer = null;
    }
    let box = host.querySelector(".lumi-player-status");
    if (!box) {
      box = document.createElement("div");
      box.className = "lumi-player-status";
      host.appendChild(box);
    }
    box.textContent = message;
    box.hidden = false;
    console.error("LUMINART-WEB / Movi-Player:", message);
  }

  function buildTrackControls(shell, player) {
    const bar = document.createElement("div");
    bar.className = "lumi-trackbar";
    bar.setAttribute("aria-label", "Controles de áudio e legendas");

    const audioButton = document.createElement("button");
    audioButton.type = "button";
    audioButton.className = "lumi-track-button";
    audioButton.setAttribute("aria-label", "Selecionar áudio");
    audioButton.title = "Áudio";
    audioButton.innerHTML = '<span aria-hidden="true">♫</span>';

    const subtitleButton = document.createElement("button");
    subtitleButton.type = "button";
    subtitleButton.className = "lumi-track-button";
    subtitleButton.setAttribute("aria-label", "Selecionar legendas");
    subtitleButton.title = "Legendas";
    subtitleButton.innerHTML = '<span class="lumi-subtitle-icon" aria-hidden="true">▤</span>';

    const audioMenu = document.createElement("div");
    audioMenu.className = "lumi-track-menu";
    audioMenu.hidden = true;
    audioMenu.setAttribute("role", "menu");
    audioMenu.setAttribute("aria-label", "Faixas de áudio");

    const subtitleMenu = document.createElement("div");
    subtitleMenu.className = "lumi-track-menu";
    subtitleMenu.hidden = true;
    subtitleMenu.setAttribute("role", "menu");
    subtitleMenu.setAttribute("aria-label", "Faixas de legendas");

    bar.append(audioButton, subtitleButton);
    shell.append(audioMenu, subtitleMenu, bar);

    const core = () => player.player || null;
    const readTracks = type => {
      const instance = core();
      if (!instance) return [];
      const method = type === "audio" ? "getAudioTracks" : "getSubtitleTracks";
      try {
        const tracks = typeof instance[method] === "function" ? instance[method]() : [];
        return Array.isArray(tracks) ? tracks : [];
      } catch (error) {
        console.warn("Não foi possível consultar as faixas:", error);
        return [];
      }
    };

    const trackLabel = (track, index, type) => {
      const language = track.language || track.lang || track.srclang || "";
      const title = track.title || track.label || track.name || "";
      const codec = track.codec || "";
      const channels = track.channels ? (track.channels === 6 ? "5.1" : track.channels === 8 ? "7.1" : track.channels + " canais") : "";
      const parts = [title, language ? String(language).toUpperCase() : "", codec, channels].filter(Boolean);
      return parts.length ? parts.join(" · ") : (type === "audio" ? "Áudio " : "Legenda ") + (index + 1);
    };

    const closeMenus = () => {
      audioMenu.hidden = true;
      subtitleMenu.hidden = true;
      audioButton.classList.remove("active");
      subtitleButton.classList.remove("active");
    };

    const makeOption = (label, selected, action) => {
      const option = document.createElement("button");
      option.type = "button";
      option.className = "lumi-track-option" + (selected ? " selected" : "");
      option.setAttribute("role", "menuitem");
      option.textContent = label;
      option.addEventListener("click", async () => {
        try {
          await action();
        } catch (error) {
          console.error("Falha ao trocar faixa:", error);
        }
        closeMenus();
      });
      return option;
    };

    const refreshMenus = () => {
      const audioTracks = readTracks("audio");
      const subtitleTracks = readTracks("subtitle");
      audioButton.disabled = audioTracks.length === 0;
      subtitleButton.disabled = subtitleTracks.length === 0;
      audioMenu.replaceChildren();
      subtitleMenu.replaceChildren();

      if (!audioTracks.length) {
        const empty = document.createElement("div");
        empty.className = "lumi-track-empty";
        empty.textContent = "Nenhuma faixa de áudio disponível";
        audioMenu.appendChild(empty);
      } else {
        audioTracks.forEach((track, index) => {
          const selected = Boolean(track.active || track.selected || track.isSelected);
          audioMenu.appendChild(makeOption(trackLabel(track, index, "audio"), selected, () => {
            const instance = core();
            if (typeof instance.setAudioTrack === "function") return instance.setAudioTrack(track.id);
            if (typeof instance.selectAudioTrack === "function") return instance.selectAudioTrack(track.id);
            if (typeof player.selectAudioLang === "function" && (track.language || track.lang)) {
              return player.selectAudioLang(track.language || track.lang);
            }
            throw new Error("A versão do Movi-Player não disponibiliza a seleção programática de áudio.");
          }));
        });
      }

      subtitleMenu.appendChild(makeOption("Desativar legendas", false, () => {
        const instance = core();
        if (typeof instance.setSubtitleTrack === "function") return instance.setSubtitleTrack(null);
        if (typeof instance.selectSubtitleTrack === "function") return instance.selectSubtitleTrack(null);
        if (typeof player.selectSubtitleLang === "function") return player.selectSubtitleLang(null);
        throw new Error("A versão do Movi-Player não disponibiliza a seleção programática de legendas.");
      }));
      if (!subtitleTracks.length) {
        const empty = document.createElement("div");
        empty.className = "lumi-track-empty";
        empty.textContent = "Nenhuma legenda disponível";
        subtitleMenu.appendChild(empty);
      } else {
        subtitleTracks.forEach((track, index) => {
          const selected = Boolean(track.active || track.selected || track.isSelected);
          subtitleMenu.appendChild(makeOption(trackLabel(track, index, "subtitle"), selected, () => {
            const instance = core();
            if (typeof instance.setSubtitleTrack === "function") return instance.setSubtitleTrack(track.id);
            if (typeof instance.selectSubtitleTrack === "function") return instance.selectSubtitleTrack(track.id);
            if (typeof player.selectSubtitleLang === "function" && (track.language || track.lang)) {
              return player.selectSubtitleLang(track.language || track.lang);
            }
            throw new Error("A versão do Movi-Player não disponibiliza a seleção programática de legendas.");
          }));
        });
      }
    };

    audioButton.addEventListener("click", () => {
      const opening = audioMenu.hidden;
      closeMenus();
      if (opening) {
        refreshMenus();
        audioMenu.hidden = false;
        audioButton.classList.add("active");
      }
    });
    subtitleButton.addEventListener("click", () => {
      const opening = subtitleMenu.hidden;
      closeMenus();
      if (opening) {
        refreshMenus();
        subtitleMenu.hidden = false;
        subtitleButton.classList.add("active");
      }
    });
    player.addEventListener("trackschange", refreshMenus);
    player.addEventListener("loadedmetadata", refreshMenus, { once: true });
    refreshMenus();
  }

  async function playVideo(item) {
    destroyPlayer();
    const requestId = playerRequestId;
    const host = $("playerHost");
    $("playerTitle").textContent = item.title || decodeName(item.target);
    $("playerDialog").showModal();

    let source;
    try {
      source = workerAddress(item.target);
    } catch (error) {
      showPlayerMessage(error.message || "O endereço do Worker é inválido.");
      return;
    }

    showPlayerMessage("Preparando o player...");

    try {
      await loadMoviPlayer();
      if (requestId !== playerRequestId || !$("playerDialog").open) return;

      host.innerHTML = "";
      const shell = document.createElement("div");
      shell.className = "lumi-player-shell";
      host.appendChild(shell);
      const player = document.createElement("movi-player");
      player.className = "lumi-movi-player";
      player.setAttribute("controls", "");
      player.setAttribute("autoplay", "");
      player.setAttribute("playsinline", "");
      player.setAttribute("preload", "metadata");
      player.setAttribute("theme", "dark");
      player.setAttribute("crossorigin", "anonymous");
      player.setAttribute("probesize", "8mb");
      player.setAttribute("title", item.title || "LUMINART");
      player.style.cssText = [
        "display:block",
        "width:100%",
        "height:100%",
        "min-height:220px",
        "aspect-ratio:16/9",
        "--movi-primary-color:var(--accent)",
        "--movi-bg-color:#05070b",
        "--movi-text-color:#f4f6fb"
      ].join(";");

      const clearLoadTimer = () => {
        if (playerLoadTimer) {
          clearTimeout(playerLoadTimer);
          playerLoadTimer = null;
        }
      };

      const markReady = () => {
        if (requestId !== playerRequestId) return;
        clearLoadTimer();
        const status = host.querySelector(".lumi-player-status");
        if (status) status.remove();
      };

      player.addEventListener("loadedmetadata", markReady, { once: true });
      player.addEventListener("canplay", markReady, { once: true });
      player.addEventListener("playing", markReady, { once: true });

      player.addEventListener("trackschange", () => {
        if (requestId !== playerRequestId || !player.player) return;
        try {
          console.info("LUMINART-WEB / Faixas detectadas:", {
            audio: player.player.getAudioTracks().length,
            subtitles: player.player.getSubtitleTracks().length
          });
        } catch (error) {
          console.warn("Não foi possível consultar as faixas do vídeo:", error);
        }
      });

      const onPlaybackError = event => {
        const detail = event && event.detail;
        let reason = "";
        if (typeof detail === "string") reason = detail;
        else if (detail && typeof detail === "object") {
          reason = detail.message || detail.title || detail.error || "";
          if (!reason) {
            try { reason = JSON.stringify(detail); } catch {}
          }
        }
        showMoviError(
          host,
          "O Movi-Player não conseguiu ler este vídeo. Verifique se o Worker permite requisições HTTP Range e CORS. " +
            (reason ? "Detalhe: " + String(reason).slice(0, 500) : "O fluxo foi recusado ou o formato/codec não pôde ser decodificado."),
          requestId
        );
      };

      player.addEventListener("error", onPlaybackError);
      player.addEventListener("errordisplay", onPlaybackError);

      shell.appendChild(player);
      activeMoviPlayer = player;
      player.src = source;
      buildTrackControls(shell, player);

      playerLoadTimer = setTimeout(() => {
        if (requestId !== playerRequestId || !$("playerDialog").open) return;
        if (player.readyState > 0 || player.currentTime > 0) return;
        showMoviError(
          host,
          "O vídeo não respondeu ao player. O Movi-Player precisa que o Worker aceite HTTP Range (206) e CORS para buscar partes do arquivo.",
          requestId
        );
      }, 30000);

      console.info("LUMINART-WEB / Movi-Player iniciado:", source);
    } catch (error) {
      console.error("LUMINART-WEB / Movi-Player:", error);
      if (requestId === playerRequestId) {
        showPlayerMessage(
          "Não foi possível carregar o Movi-Player: " +
          (error && error.message ? error.message : String(error))
        );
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
    message.textContent = "";
    message.hidden = true;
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
      message.textContent = "";
      message.hidden = true;
      setStatus();
    } catch (error) {
      entries = [];
      render();
      const reason = error && error.message ? error.message : String(error);
      message.className = "message error";
      message.textContent = "Não foi possível atualizar o catálogo. " + reason;
      message.hidden = false;
      setStatus("error", "Falha ao conectar ao mapa");
    } finally {
      $("refreshButton").disabled = false;
      $("refreshButton").textContent = "Atualizar catálogo";
    }
  }

  search.addEventListener("input", render);
  $("mainNav").addEventListener("click", event => {
    const button = event.target.closest("[data-main]");
    if (button) selectMain(button.dataset.main);
  });
  $("subNav").addEventListener("click", event => {
    const button = event.target.closest("[data-series-type]");
    if (!button) return;
    activeMain = "SERIES";
    activeSeriesType = button.dataset.seriesType;
    activeMode = "catalog";
    activeValue = "";
    activeView = "results";
    render();
  });
  $("detailNav").addEventListener("click", event => {
    const button = event.target.closest("[data-mode]");
    if (button) selectMode(button.dataset.mode);
  });
  $("selectionView").addEventListener("click", event => {
    const home = event.target.closest("[data-home]");
    const choice = event.target.closest("[data-value]");
    if (home) {
      activeMode = "catalog";
      activeValue = "";
      activeView = "home";
      render();
      return;
    }
    if (choice) {
      activeValue = choice.dataset.value;
      activeView = "results";
      render();
    }
  });
  $("collectionDetail").addEventListener("click", event => {
    if (event.target.closest("[data-close-collection]")) {
      activeValue = "";
      activeView = "chooser";
      render();
    }
  });
  $("backToSelection").addEventListener("click", () => {
    if (search.value.trim()) {
      search.value = "";
      activeMode = "catalog";
      activeValue = "";
      activeView = "results";
    } else if (activeMode !== "catalog") {
      activeValue = "";
      activeView = "chooser";
    } else {
      activeView = "home";
    }
    render();
  });
  $("refreshButton").addEventListener("click", loadMap);
  loadVisualDraft();
  if (ADMIN_MODE) {
    $("visualAdminOpen").hidden = false;
    $("visualAdminOpen").addEventListener("click", () => { location.href = "./admin.html"; });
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