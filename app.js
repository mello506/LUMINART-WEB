(() => {
  "use strict";

  const MAP_INDEX_URL = "https://luminart.online/Add-on-v19/01-LUMITUBE/maps/index.php";
  const WORKER_URL = "https://tube.melloantoniocarlos506.workers.dev";
  const WORKER_HOST = new URL(WORKER_URL).hostname.toLowerCase();

  const $ = (id) => document.getElementById(id);
  const catalog = $("catalog");
  const message = $("message");
  const status = document.querySelector(".source-status");
  const search = $("searchInput");
  const searchSuggestions = $("searchSuggestions");
  let entries = [];
  let mapEntries = [];
  let visualCatalog = { version: 2, items: {} };
  const SPECIALIZED_VISUAL_FILES = [
    "catalogo_visual_filmes.json",
    "catalogo_visual_series.json",
    "catalogo_visual_desenhos.json",
    "catalogo_visual_novelas.json",
    "catalogo_visual_animes.json"
  ];
  let seriesVisualCatalog = { version: 2, items: {} };
  let filmVisualByUrl = new Map();
  let filmVisualIdByUrl = new Map();
  let seriesCatalog = { version: 2, series: {}, episodes: {} };
  let drawingsVisualCatalog = { version: 2, category: "DESENHOS", items: {} };
  let drawingsCatalog = { version: 2, category: "DESENHOS", videos: [] };
  let visualDraft = {};
  const ADMIN_MODE = new URLSearchParams(location.search).get("modo") === "admin";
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
      let sourceUrl = "";
      if (typeof value === "string") {
        const keyText = cleanText(key);
        const keyIsUrl = /^https?:\/\//i.test(keyText);
        const valueText = value.trim();
        const valueIsUrl = /^https?:\/\//i.test(valueText);
        if (keyIsUrl) {
          target = keyText;
          title = decodeName(keyText);
          if (valueIsUrl) sourceUrl = valueText;
          if (valueIsUrl && /drive\.google\.com/i.test(valueText)) driveUrl = valueText;
        } else {
          target = valueText;
          title = keyText;
          if (valueIsUrl) sourceUrl = valueText;
          if (valueIsUrl && /drive\.google\.com/i.test(valueText)) driveUrl = valueText;
        }
      } else if (value && typeof value === "object") {
        target = firstString(value, ["url", "link", "path", "src", "target", "href", "arquivo"]);
        driveUrl = firstString(value, ["driveUrl", "drive_url", "original", "origem", "googleDrive"]);
        title = firstString(value, ["title", "titulo", "name", "nome", "label"]);
      }
      if (!target) return;
      result.push({ key: cleanText(key), title, target, driveUrl, sourceUrl });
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
    return String(item && item.target || "").trim().replace(/\\/g, "/").toLocaleLowerCase("pt-BR");
  }

  function normalizeVisualUrl(value) {
    const raw = String(value || "").trim().replace(/\\/g, "/");
    if (!raw) return "";
    try {
      const parsed = new URL(raw);
      parsed.hash = "";
      return (parsed.protocol + "//" + parsed.hostname.toLowerCase() +
        parsed.pathname + parsed.search).toLocaleLowerCase("pt-BR");
    } catch {
      return raw.toLocaleLowerCase("pt-BR");
    }
  }

  function normalizeFilmFile(value) {
    let raw = String(value || "").trim();
    if (!raw) return "";
    try { raw = decodeURIComponent(raw); } catch {}
    raw = raw.split(/[?#]/)[0].replace(/\\/g, "/");
    return (raw.split("/").filter(Boolean).pop() || raw).normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
  }

  function resolveFilmVisual(item) {
    if (!item || item.type !== "FILMES") return null;
    const candidates = [item.sourceUrl, item.target, item.driveUrl]
      .map(normalizeVisualUrl).filter(Boolean);
    let id = "";
    for (const key of candidates) {
      id = filmVisualIdByUrl.get(key) || "";
      if (id) break;
    }
    if (!id) {
      const filenames = [item.sourceUrl, item.target, item.driveUrl]
        .map(normalizeFilmFile).filter(Boolean);
      for (const filename of filenames) {
        id = filmVisualIdByUrl.get("file:" + filename) || "";
        if (id) break;
      }
    }
    return id ? { id, meta: filmVisualByUrl.get(id) || {} } : null;
  }

  function visualFor(item) {
    if (item && item.seriesMeta) return item.seriesMeta;
    if (item && item.drawingMeta) return item.drawingMeta;
    const film = resolveFilmVisual(item);
    if (film) return film.meta;
    return visualDraft[visualKey(item)] || {};
  }

  let interfaceConfig = { version: 1, featured: [], collections: [] };
  function editorialId(item) {
    const category = contentType(item).toLowerCase();
    const film = resolveFilmVisual(item);
    const key = item && item.seriesId ? item.seriesId
      : item && item.drawingId ? item.drawingId
        : film ? film.id
          : (visualKey(item) || item.key);
    return category + ":" + String(key || "");
  }
  function collectionsFor(item) {
    const id = editorialId(item);
    return (interfaceConfig.collections || []).filter(collection =>
      Array.isArray(collection.items) && collection.items.includes(id)
    );
  }
  function collectionNamesFor(item) {
    return collectionsFor(item).map(collection => collection.name);
  }

  function buildSeriesEntries() {
    const items = seriesVisualCatalog && seriesVisualCatalog.items;
    if (!items || typeof items !== "object" || Array.isArray(items)) return [];
    return Object.entries(items).map(([id, meta]) => ({
      key: id, title: cleanText(meta && meta.name) || id, target: id,
      type: "SERIES", seriesId: id, seriesMeta: meta && typeof meta === "object" ? meta : {}
    })).filter(item => item.title);
  }

  function buildDrawingEntries() {
    const items = drawingsVisualCatalog && drawingsVisualCatalog.items;
    if (!items || typeof items !== "object" || Array.isArray(items)) return [];
    return Object.entries(items).map(([id, meta]) => ({
      key: id, title: cleanText(meta && (meta.name || meta.title)) || id, target: id,
      type: "DESENHOS", drawingId: id,
      drawingMeta: meta && typeof meta === "object" ? meta : {}
    })).filter(item => item.title);
  }

  function isSeriesEpisodeEntry(item) {
    const fields = [item && item.key, item && item.title, item && item.target]
      .map(value => cleanText(value).replace(/\\/g, "/"));
    const combined = fields.join(" ").toLocaleLowerCase("pt-BR");
    const episodePattern = /(?:^|[\s._-])(?:S|T)\d{1,2}[\s._-]*E(?:P)?\d{1,3}(?:$|[\s._-])|temporada[\s._-]*\d+.*epis[oó]dio[\s._-]*\d+/i;
    if (fields.some(value => /^SRS_\d+_S\d+_EP\d+$/i.test(value))) return true;

    const seriesItems = Object.entries(seriesVisualCatalog && seriesVisualCatalog.items || {});
    return seriesItems.some(([id, meta]) => {
      const seriesName = cleanText(meta && meta.name).toLocaleLowerCase("pt-BR");
      const hasSeriesId = fields.some(value =>
        value.toUpperCase().includes((id + "_S").toUpperCase()) &&
        /_S\d+_EP\d+/i.test(value)
      );
      const hasSeriesName = seriesName.length > 5 && combined.includes(seriesName);
      return hasSeriesId || (hasSeriesName && episodePattern.test(combined));
    });
  }

  function rebuildEntries() {
    // Episódios de séries nunca aparecem soltos em Desenhos ou noutra categoria.
    // A biblioteca recebe apenas o card da série, com a capa do catálogo visual de Séries.
    entries = mapEntries.filter(item =>
      item.type !== "SERIES" &&
      !/^mapa_links_(?:series|desenhos)[.]json$/i.test(item.sourceMap || "") &&
      !isSeriesEpisodeEntry(item)
    ).concat(buildSeriesEntries(), buildDrawingEntries());
  }

  function normalizeCatalogMatch(value) {
    return cleanText(value)
      .replace(/\\/g, "/")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLocaleLowerCase("pt-BR")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  }

  function resolveSeriesCatalogItem(item) {
    if (!item) return null;
    const visualItems = seriesVisualCatalog && seriesVisualCatalog.items || {};
    const ids = Object.keys(visualItems);
    const rawFields = [item.seriesId, item.key, item.target, item.title]
      .map(cleanText).filter(Boolean);
    const normalizedFields = rawFields.map(normalizeCatalogMatch);
    const decodedTarget = normalizeCatalogMatch(decodeName(item.target || ""));
    const title = normalizeCatalogMatch(itemTitle(item));

    let id = rawFields.find(value => Object.prototype.hasOwnProperty.call(visualItems, value));
    if (!id) {
      id = ids.find(candidate => rawFields.some(value =>
        value.toLocaleUpperCase("pt-BR") === candidate.toLocaleUpperCase("pt-BR") ||
        value.toLocaleUpperCase("pt-BR").includes(candidate.toLocaleUpperCase("pt-BR") + "_S")
      ));
    }
    if (!id) {
      id = ids.find(candidate => {
        const meta = visualItems[candidate] || {};
        const names = [meta.name, meta.title].map(normalizeCatalogMatch).filter(Boolean);
        return names.some(name =>
          (title && title === name) ||
          (decodedTarget && decodedTarget === name) ||
          normalizedFields.some(field => field === name)
        );
      });
    }
    return id && visualItems[id] ? { id, meta: visualItems[id] } : null;
  }

  function resolveDrawingCatalogItem(item) {
    if (!item) return null;
    const visualItems = drawingsVisualCatalog && drawingsVisualCatalog.items || {};
    const ids = Object.keys(visualItems);
    const rawFields = [item.drawingId, item.key, item.target, item.title]
      .map(cleanText).filter(Boolean);
    const normalizedFields = rawFields.map(normalizeCatalogMatch);
    const decodedTarget = normalizeCatalogMatch(decodeName(item.target || ""));
    const title = normalizeCatalogMatch(itemTitle(item));

    let id = rawFields.find(value => Object.prototype.hasOwnProperty.call(visualItems, value));
    if (!id) {
      id = ids.find(candidate => rawFields.some(value =>
        value.toUpperCase().includes(candidate.toUpperCase() + "_S") ||
        value.toUpperCase() === candidate.toUpperCase()
      ));
    }
    if (!id) {
      id = ids.find(candidate => {
        const meta = visualItems[candidate] || {};
        const names = [meta.name, meta.title].map(normalizeCatalogMatch).filter(Boolean);
        return names.some(name =>
          (title && title === name) ||
          (decodedTarget && decodedTarget === name) ||
          normalizedFields.some(field => field === name)
        );
      });
    }
    return id && visualItems[id] ? { id, meta: visualItems[id] } : null;
  }

  function activateCatalogItem(item) {
    if (!item) return;
    const resolved = resolveSeriesCatalogItem(item);
    if (resolved) {
      const { id, meta } = resolved;
      activeSeriesType = "SERIES";
      openSeriesDetail({
        ...item,
        key: id,
        target: id,
        title: cleanText(meta.name || meta.title) || itemTitle(item),
        type: "SERIES",
        seriesId: id,
        seriesMeta: meta
      });
      return;
    }

    const drawing = resolveDrawingCatalogItem(item);
    if (drawing) {
      const { id, meta } = drawing;
      activeSeriesType = "DESENHOS";
      openDrawingDetail({
        ...item,
        key: id,
        target: id,
        title: cleanText(meta.name || meta.title) || itemTitle(item),
        type: "DESENHOS",
        drawingId: id,
        drawingMeta: meta
      });
      return;
    }

    playVideo({ ...item, title: itemTitle(item) });
  }

  function safeImage(url, alt, className) {
    if (!url) return "";
    return '<img class="' + className + '" src="' + escapeHtml(url) + '" alt="' + escapeHtml(alt || "") + '" loading="lazy" onerror="this.style.display=\'none\'">';
  }

  let activeMain = "SERIES";
  let activeSeriesType = "SERIES";
  let activeMode = "catalog";
  let activeValue = "";
  let activeView = "home";

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, char => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[char]);
  }

  function contentType(item) {
    const value = String(visualFor(item).type || item.type || "DESENHOS").toUpperCase();
    return ["FILMES", "SERIES", "NOVELAS", "DESENHOS", "ANIMES"].includes(value) ? value : "DESENHOS";
  }

  function typeFromMapName(fileName) {
    const name = String(fileName || "").toLowerCase();
    const match = name.match(/^mapa_links_(.+)[.]json$/i);
    const category = match ? match[1] : name.replace(/[.]json$/i, "").replace(/^mapa_links_?/i, "");
    const types = {
      filmes: "FILMES",
      series: "SERIES",
      séries: "SERIES",
      novelas: "NOVELAS",
      desenhos: "DESENHOS",
      animes: "ANIMES"
    };
    return types[category] || "DESENHOS";
  }

  function itemTitle(item) {
    const meta = visualFor(item);
    let name = cleanText(meta.name || meta.title || item.title ||
      (/^LINK[_-]?\d+$/i.test(item.key) ? decodeName(item.target) : item.key));

    if (contentType(item) === "FILMES") {
      const filename = decodeName(item.sourceUrl || item.target || "");
      const yearMatch = filename.match(/(?:^|[._\s-])((?:19|20)\d{2})(?=[._\s-]|$)/);
      const year = String(meta.year || (yearMatch && yearMatch[1]) || "").trim();
      if (!meta.name && !meta.title && yearMatch) {
        name = filename.slice(0, yearMatch.index)
          .replace(/[._\s-]+$/, "").trim() || name;
      }
      if (year) return name.replace(/\s*\(\d{4}\)\s*$/, "") + " (" + year + ")";
    }
    return name;
  }

  function itemLetter(item) {
    const first = itemTitle(item).normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().charAt(0).toUpperCase();
    return /^[A-Z]$/.test(first) ? first : "#";
  }

  function itemGenres(item) {
    const value = visualFor(item).category || visualFor(item).genre || "";
    return String(value).split(",").map(part => part.trim()).filter(Boolean);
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

  function renderSearchSuggestions() {
    if (!searchSuggestions) return;

    const term = normalizeCatalogMatch(search.value);
    searchSuggestions.innerHTML = "";

    if (!term) {
      searchSuggestions.hidden = true;
      return;
    }

    const typeLabels = {
      FILMES: "Filme",
      SERIES: "Série",
      NOVELAS: "Novela",
      DESENHOS: "Desenho",
      ANIMES: "Anime"
    };

    const seen = new Set();
    const suggestions = entries
      .map((item, index) => ({ item, index, title: itemTitle(item) }))
      .filter(record => {
        const title = normalizeCatalogMatch(record.title);
        const meta = visualFor(record.item);
        const searchable = normalizeCatalogMatch([
          record.title,
          record.item.key,
          record.item.target,
          meta.category,
          meta.genre
        ].join(" "));
        if (!searchable.includes(term) || !title || seen.has(title)) return false;
        seen.add(title);
        return true;
      })
      .sort((a, b) => {
        const aTitle = normalizeCatalogMatch(a.title);
        const bTitle = normalizeCatalogMatch(b.title);
        const aStarts = aTitle.startsWith(term) ? 0 : 1;
        const bStarts = bTitle.startsWith(term) ? 0 : 1;
        return aStarts - bStarts || a.title.localeCompare(b.title, "pt-BR", { sensitivity: "base" });
      })
      .slice(0, 8);

    suggestions.forEach(record => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "search-suggestion";
      button.dataset.searchSuggestion = String(record.index);
      button.setAttribute("role", "option");

      const title = document.createElement("strong");
      title.textContent = record.title;

      const category = document.createElement("span");
      category.textContent = typeLabels[contentType(record.item)] || "Conteúdo";

      button.append(title, category);
      searchSuggestions.appendChild(button);
    });

    searchSuggestions.hidden = suggestions.length === 0;
  }

  function render() {
    if (document.body.classList.contains("series-standalone")) return;
    const term = search.value.trim().toLocaleLowerCase("pt-BR");
    const currentType = activeMain === "FILMES" ? "FILMES" : activeSeriesType;
    const pool = entries.filter(item => contentType(item) === currentType);
    const matchesTerm = item => {
      const meta = visualFor(item);
      return [itemTitle(item), item.key, item.target, meta.category, meta.genre, meta.collection, meta.description, meta.overview]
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
        const selectedCollection = (interfaceConfig.collections || []).find(collection => collection.id === activeValue);
        const selectedIds = selectedCollection && Array.isArray(selectedCollection.items) ? selectedCollection.items : [];
        filtered = pool.filter(item => selectedIds.includes(editorialId(item)))
          .sort((a, b) => selectedIds.indexOf(editorialId(a)) - selectedIds.indexOf(editorialId(b)));
      } else if (activeMode === "genre" && activeValue) {
        filtered = pool.filter(item => itemGenres(item).includes(activeValue));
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
        ? (interfaceConfig.collections || []).filter(collection =>
            entries.some(item => Array.isArray(collection.items) && collection.items.includes(editorialId(item)))
          ).map(collection => collection.id)
        : activeMode === "genre"
          ? pool.flatMap(item => itemGenres(item))
          : pool.map(item => itemLetter(item));
      const options = [...new Set(source.map(value => String(value || "").trim()).filter(Boolean))];
      if (activeMode !== "collection") options.sort((a, b) => a.localeCompare(b, "pt-BR", { sensitivity: "base" }));
      const heading = activeMode === "collection" ? "Escolha uma coleção"
        : activeMode === "genre" ? "Escolha um gênero" : "Escolha uma letra";
      let choices = "";
      if (activeMode === "collection") {
        choices = '<div class="collection-choice-grid">' + options.map(id => {
          const collection = (interfaceConfig.collections || []).find(item => item.id === id);
          const count = collection ? collection.items.filter(itemId => entries.some(item => editorialId(item) === itemId)).length : 0;
          const collectionItems = collection ? entries.filter(item => collection.items.includes(editorialId(item))) : [];
          const firstItem = collectionItems.find(item => visualFor(item).poster) || collectionItems[0] || null;
          const meta = firstItem ? visualFor(firstItem) : {};
          const collectionCover = String(collection && collection.cover || meta.poster || "");
          const image = collectionCover ? '<div class="collection-choice-poster"><img src="' + escapeHtml(collectionCover) + '" alt="" loading="lazy" onerror="this.remove()"></div>' : '<div class="collection-choice-poster collection-choice-poster-empty"><span>▣</span></div>';
          return '<button class="collection-choice-card" type="button" data-value="' + escapeHtml(id) + '">' +
            image + '<span class="collection-choice-info"><strong>' + escapeHtml(collection ? collection.name : id) +
            '</strong><small>' + count + (count === 1 ? " conteúdo" : " conteúdos") + "</small></span></button>";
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
      const collectionMeta = (interfaceConfig.collections || []).find(item => item.id === activeValue) || {};
      const collectionItems = entries.filter(item => collectionMeta.items && collectionMeta.items.includes(editorialId(item)));
      const firstCollectionItem = collectionItems.find(item => visualFor(item).fanart) || collectionItems[0] || null;
      const collectionVisual = firstCollectionItem ? visualFor(firstCollectionItem) : {};
      const collectionFanart = String(collectionMeta.fanart || collectionVisual.fanart || "");
      const art = collectionFanart
        ? '<div class="collection-hero-art-frame" style="--fanart-image:url(&quot;' + escapeHtml(collectionFanart) + '&quot;)"><img class="collection-hero-art" src="' + escapeHtml(collectionFanart) + '" alt="" onerror="this.parentElement.remove()"></div>'
        : '<div class="collection-hero-placeholder"></div>';
      const description = collectionMeta.description || "Explore os conteúdos desta coleção.";
      const collectionFiltered = collectionItems;
      const cards = collectionFiltered.map(item => {
        const meta = visualFor(item);
        const title = itemTitle(item);
        const poster = meta.poster
          ? '<img src="' + escapeHtml(meta.poster) + '" alt="' + escapeHtml(title) + '" loading="lazy" onerror="this.remove()">'
          : '<span class="poster-fallback">▶</span>';
        return '<button class="collection-content-card" type="button" data-collection-play="' + escapeHtml(editorialId(item)) + '"><div class="poster">' +
          poster + '<div class="play-overlay"><span>▶</span></div></div><div class="video-meta"><h3>' +
          escapeHtml(title) + '</h3><p>' + escapeHtml(meta.category || meta.genre || "Conteúdo") + '</p></div></button>';
      }).join("");
      collectionDetail.innerHTML =
        '<div class="collection-page-toolbar"><button class="button button-outline" type="button" data-close-collection>← Voltar às coleções</button></div>' +
        '<section class="collection-hero">' + art + '<div class="collection-hero-shade"></div>' +
        '<div class="collection-hero-copy"><span class="eyebrow">COLEÇÃO</span><h2>' + escapeHtml(collectionMeta.name || activeValue) +
        '</h2><p>' + escapeHtml(description) + '</p><span class="collection-film-count">' +
        collectionFiltered.length + (collectionFiltered.length === 1 ? " conteúdo" : " conteúdos") + '</span></div></section>' +
        '<section class="series-episodes-section collection-items-section" aria-label="Conteúdos da coleção">' +
        '<div class="collection-posters-heading"><h2>Conteúdos da coleção</h2></div>' +
        '<div class="collection-movie-grid collection-content-posters">' + cards + '</div></section>';
      collectionDetail.querySelectorAll("[data-collection-play]").forEach(card => {
        card.addEventListener("click", () => {
          const item = entries.find(entry => editorialId(entry) === card.dataset.collectionPlay);
          if (item) activateCatalogItem(item);
        });
      });
    }

    const featuredHome = $("featuredHome");
    const showHome = !searching && activeView === "home";
    featuredHome.innerHTML = "";
    featuredHome.hidden = !showHome;
    featuredHome.classList.toggle("hidden", !showHome);
    if (showHome) {
      const recentSequence = item => {
        const type = contentType(item);
        const identity = type === "FILMES"
          ? (resolveFilmVisual(item) || {}).id
          : item.seriesId || item.key;
        const match = String(identity || "").match(/(\d+)$/);
        return match ? Number(match[1]) : 0;
      };

      const recentItems = isFilm => entries
        .map((item, index) => ({ item, index }))
        .filter(record => isFilm
          ? contentType(record.item) === "FILMES"
          : contentType(record.item) !== "FILMES")
        .sort((a, b) => recentSequence(b.item) - recentSequence(a.item) || b.index - a.index)
        .slice(0, 10)
        .map(record => record.item);

      const filmRecent = recentItems(true);
      // A fila SÉRIES reúne todas as categorias não cinematográficas:
      // séries, desenhos, novelas e animes, sempre limitada aos 10 IDs mais recentes.
      const seriesRecent = recentItems(false);

      if (filmRecent.length || seriesRecent.length) {
        const heading = document.createElement("div");
        heading.className = "featured-heading featured-home-heading";
        heading.innerHTML = "<h2>NOVIDADES DA SEMANA</h2>";
        featuredHome.appendChild(heading);
      }

      const renderFeaturedRow = (items, heading) => {
        if (!items.length) return;
        const row = document.createElement("div");
        row.className = "featured-row";
        const title = document.createElement("div");
        title.className = "featured-heading";
        title.innerHTML = "<h2>" + heading + "</h2>";
        const track = document.createElement("div");
        track.className = "featured-track";
        items.forEach(item => {
          const card = document.createElement("article");
          card.className = "featured-card";
          const poster = document.createElement("div");
          poster.className = "poster";
          const meta = visualFor(item);
          if (meta.poster) {
            const img = document.createElement("img");
            img.src = meta.poster;
            img.alt = itemTitle(item);
            img.loading = "lazy";
            img.onerror = () => img.remove();
            poster.appendChild(img);
          } else {
            poster.innerHTML = '<div class="featured-poster-placeholder"><span>▶</span><strong>' +
              escapeHtml(itemTitle(item)) + "</strong></div>";
          }
          const info = document.createElement("div");
          info.className = "video-meta";
          info.innerHTML = "<h3>" + escapeHtml(itemTitle(item)) + "</h3>";
          card.append(poster, info);
          card.addEventListener("click", () => activateCatalogItem(item));
          track.appendChild(card);
        });
        row.append(title, track);
        featuredHome.appendChild(row);
      };

      renderFeaturedRow(filmRecent, "FILMES");
      renderFeaturedRow(seriesRecent, "SÉRIES");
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
    $("libraryTitle").textContent = !searching && activeView === "home" ? ""
      : activeMain === "FILMES" ? "Filmes"
        : ({ SERIES: "Séries", NOVELAS: "Novelas", DESENHOS: "Desenhos", ANIMES: "Animes" }[activeSeriesType]);
    const homeFeaturedCount = !searching && activeView === "home"
      ? featuredHome.querySelectorAll(".featured-card").length
      : filtered.length;
    $("catalogCount").textContent = homeFeaturedCount + (homeFeaturedCount === 1 ? " conteúdo" : " conteúdos");

    if (showResults && !filtered.length) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.innerHTML = '<div class="empty-icon">▶</div><h3>' +
        (pool.length ? "Nenhum conteúdo encontrado" : "Categoria ainda sem conteúdos") +
        '</h3><p>' + (pool.length ? "Não há resultados para esta seleção." : "Os conteúdos desta categoria aparecerão quando forem cadastrados.") + "</p>";
      catalog.appendChild(empty);
    } else if (showResults) {
      const fragment = document.createDocumentFragment();
      filtered.sort((a, b) => itemTitle(a).localeCompare(itemTitle(b), "pt-BR", { sensitivity: "base" }))
      .forEach(item => {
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
          escapeHtml([meta.category || meta.genre, collectionNamesFor(item).join(", ")].filter(Boolean).join(" · ") || $("libraryTitle").textContent) + "</p>";
        card.append(poster, info);
        if (meta.fanart) card.style.backgroundImage = "linear-gradient(#10131b99,#10131bcc),url('" +
          String(meta.fanart).replace(/['"\\]/g, "") + "')";
        card.addEventListener("click", () => activateCatalogItem(item));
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
    $("visualType").value = meta.type || item.type || "DESENHOS";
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


  async function loadInterfaceConfig() {
    try {
      const response = await fetch("./configuracao_interface.json?v=" + Date.now(), { cache: "no-store" });
      if (!response.ok) return;
      const data = await response.json();
      interfaceConfig = {
        version: 1,
        featured: Array.isArray(data.featured) ? data.featured : [],
        collections: Array.isArray(data.collections) ? data.collections : []
      };
    } catch (error) {
      console.warn("Configuração editorial não disponível:", error);
    }
    render();
  }

  async function loadVisualCatalog() {
    const stamp = Date.now();
    const requests = await Promise.allSettled([
      ...SPECIALIZED_VISUAL_FILES.map(file =>
        fetch("./" + file + "?v=" + stamp, { cache: "no-store" })
      ),
      fetch("./catalog_series.json?v=" + stamp, { cache: "no-store" }),
      fetch("./catalog_desenhos.json?v=" + stamp, { cache: "no-store" })
    ]);

    const mergedItems = {};
    for (let index = 0; index < SPECIALIZED_VISUAL_FILES.length; index++) {
      const request = requests[index];
      if (request.status !== "fulfilled" || !request.value.ok) continue;
      try {
        const data = await request.value.json();
        if (!data || !data.items || typeof data.items !== "object" || Array.isArray(data.items)) {
          console.warn("Catálogo visual especializado inválido:", SPECIALIZED_VISUAL_FILES[index]);
          continue;
        }
        Object.assign(mergedItems, data.items);
        if (SPECIALIZED_VISUAL_FILES[index] === "catalogo_visual_series.json" && Number(data.version) >= 2) {
          seriesVisualCatalog = data;
        }
        if (SPECIALIZED_VISUAL_FILES[index] === "catalogo_visual_desenhos.json" && Number(data.version) >= 2) {
          drawingsVisualCatalog = data;
        }
      } catch (error) {
        console.warn("Não foi possível ler " + SPECIALIZED_VISUAL_FILES[index] + ":", error);
      }
    }
    visualCatalog = { version: 2, items: mergedItems };

    // Filmes são publicados como itens FLM_XXXXXX; o mapa do cPanel contém
    // os endereços de reprodução. A associação visual é feita pelo campo url
    // do catálogo, sem depender de o ID FLM aparecer no mapa de links.
    filmVisualByUrl = new Map();
    filmVisualIdByUrl = new Map();
    Object.entries(mergedItems).forEach(([id, meta]) => {
      if (!meta || typeof meta !== "object" || !/^FLM_\d{6}$/i.test(id)) return;
      const key = normalizeVisualUrl(meta.url);
      const filename = normalizeFilmFile(meta.url);
      if (key) filmVisualIdByUrl.set(key, id);
      if (filename) filmVisualIdByUrl.set("file:" + filename, id);
      filmVisualByUrl.set(id, meta);
    });

    const episodesRequest = requests[SPECIALIZED_VISUAL_FILES.length];
    if (episodesRequest.status === "fulfilled" && episodesRequest.value.ok) {
      try {
        const data = await episodesRequest.value.json();
        if (data && data.series && data.episodes) seriesCatalog = data;
      } catch (error) {
        console.warn("Catálogo interno de episódios inválido:", error);
      }
    }

    const drawingsRequest = requests[SPECIALIZED_VISUAL_FILES.length + 1];
    if (drawingsRequest.status === "fulfilled" && drawingsRequest.value.ok) {
      try {
        const data = await drawingsRequest.value.json();
        if (data && Array.isArray(data.videos)) drawingsCatalog = data;
      } catch (error) {
        console.warn("Catálogo de episódios de desenhos inválido:", error);
      }
    }

    visualDraft = { ...(visualCatalog.items || {}), ...visualDraft };
    rebuildEntries();
    render();
  }

  function openSeriesDetail(item) {
    const id = item.seriesId;
    const meta = item.seriesMeta || {};
    const detail = $("collectionDetail");
    const catalogEpisodeRecords = Object.entries(seriesCatalog && seriesCatalog.episodes || {})
      .filter(([marker]) => marker.startsWith(id + "_"))
      .map(([marker, episode]) => {
        const match = marker.match(/_S(\d+)_EP(\d+)$/i);
        const number = match ? Number(match[2]) : 0;
        const groupedNumbers = Array.isArray(episode && episode.episodes)
          ? episode.episodes.map(Number).filter(Number.isFinite)
          : [];
        return {
          marker, season: match ? Number(match[1]) : 0,
          number,
          numberEnd: Number(episode && (episode.number_end || episode.episode_end)) ||
            (groupedNumbers.length ? Math.max(...groupedNumbers) : number),
          thumbnail: Number(episode && episode.thumbnail) || number,
          name: cleanText(episode && (episode.nome || episode.name || episode.title)) || marker,
          url: cleanText(episode && (episode.url || episode.link))
        };
      })
      .filter(episode => episode.url);

    // Usa também o mapa publicado no cPanel quando catalog_series.json não estiver disponível.
    const seriesMapEntries = mapEntries.filter(entry =>
      /mapa_links_series(?:\.json)?$/i.test(cleanText(entry.sourceMap || "")) && cleanText(entry.target)
    );
    const rawSeriesName = cleanText(meta.name || meta.title || itemTitle(item));
    const seriesName = normalizeCatalogMatch(rawSeriesName);
    const seriesNameVariants = [...new Set([
      seriesName,
      normalizeCatalogMatch(rawSeriesName.replace(/\b(?:19|20)\d{2}\b/g, " ")),
      normalizeCatalogMatch(rawSeriesName + " " + cleanText(meta.year || ""))
    ].filter(Boolean))];
    const mapEpisodeRecords = seriesMapEntries.map(entry => {
      const fields = [entry.key, entry.title, entry.target].map(value => {
        let text = cleanText(value);
        try { text = decodeURIComponent(text); } catch {}
        return text;
      }).filter(Boolean);
      const combined = fields.join(" ");
      const rawPathSegments = fields.flatMap(value => {
        try {
          const parsed = new URL(value);
          return parsed.pathname.split("/").filter(Boolean).map(segment => {
            try { return decodeURIComponent(segment); } catch { return segment; }
          });
        } catch {
          return value.split(/[?#]/)[0].replace(/\\/g, "/").split("/").filter(Boolean);
        }
      });
      const pathSegments = rawPathSegments.map(normalizeCatalogMatch).filter(Boolean);
      const seriesPathMatches = !!seriesNameVariants.length && pathSegments.some(segment =>
        seriesNameVariants.some(name =>
          segment === name || segment.startsWith(name + " ") || name.startsWith(segment + " ")
        )
      );
      const episodeSegment = rawPathSegments
        .map(segment => segment.match(/^(?:S|T)(\d{1,2})[\s._-]*E(?:P)?(\d{1,3})(?:\.[a-z0-9]{2,5})?$/i))
        .find(Boolean);
      const match = episodeSegment
        || combined.match(/(?:^|[\s._\/-])(?:S|T)(\d{1,2})[\s._-]*E(?:P)?(\d{1,3})(?:$|[\s._\/-])/i)
        || combined.match(/_S(\d+)_EP(\d+)/i)
        || combined.match(/temporada[\s._-]*(\d+).*epis[oó]dio[\s._-]*(\d+)/i);
      if (!match || !seriesName || !seriesPathMatches) return null;

      const season = Number(match[1]);
      const number = Number(match[2]);
      return {
        marker: id + "_S" + String(season).padStart(2, "0") + "_EP" + String(number).padStart(3, "0"),
        season, number, numberEnd: number, thumbnail: number,
        name: cleanText(entry.title) || decodeName(entry.target),
        url: cleanText(entry.target)
      };
    }).filter(Boolean);

    const episodeMap = new Map();
    [...catalogEpisodeRecords, ...mapEpisodeRecords].forEach(episode => {
      if (!episodeMap.has(episode.marker)) episodeMap.set(episode.marker, episode);
    });
    const episodeRecords = [...episodeMap.values()]
      .sort((a, b) => a.season - b.season || a.number - b.number);
    const seasons = [...new Set(episodeRecords.map(episode => episode.season))].sort((a, b) => a - b);
    const fanart = cleanText(meta.fanart);
    const hero = fanart
      ? '<div class="collection-hero-art-frame" style="--fanart-image:url(&quot;' + escapeHtml(fanart) + '&quot;)"><img class="collection-hero-art" src="' + escapeHtml(fanart) + '" alt="" onerror="this.parentElement.remove()"></div>'
      : '<div class="collection-hero-placeholder"></div>';
    const seasonOptions = seasons.map(season =>
      '<option value="' + season + '">Temporada ' + String(season).padStart(2, "0") + '</option>'
    ).join("");
    detail.innerHTML =
      '<div class="collection-page-toolbar"><button class="button button-outline" type="button" data-close-series>← Voltar às séries</button></div>' +
      '<section class="collection-hero">' + hero + '<div class="collection-hero-shade"></div>' +
      '<div class="collection-hero-copy"><span class="eyebrow">SÉRIE</span><h2>' + escapeHtml(itemTitle(item)) + '</h2>' +
      '<p>' + escapeHtml([meta.year || "", meta.genre || ""].filter(Boolean).join(" · ")) + '</p>' +
      '<p>' + escapeHtml(meta.overview || "") + '</p>' +
      '<span class="collection-film-count">' + Number(meta.seasons || seasons.length || 0) +
      ' temporadas · ' + Number(meta.episodes || episodeRecords.length) + ' episódios</span></div></section>' +
      '<section class="series-episodes-section"><div class="series-season-picker"><h2>Episódios</h2>' +
      (seasons.length > 1 ? '<select id="seriesSeasonSelect" aria-label="Selecionar temporada">' + seasonOptions + '</select>' : '') +
      '</div><div id="seriesEpisodePosters" class="collection-movie-grid series-episode-posters"></div></section>';
    document.body.classList.add("series-standalone");
    const list = $("seriesEpisodePosters");
    function renderSeason(season) {
      const selected = episodeRecords.filter(episode => episode.season === season);
      list.innerHTML = selected.map(episode => {
        const thumbnailNumber = Number(episode.thumbnail) || Number(episode.number) || 0;
        const thumbnailDigits = activeSeriesType === "NOVELAS" ? 3 : 2;
        const thumbnailUrl = thumbnailNumber > 0
          ? "https://luminart.online/Add-on-v19/01-LUMITUBE/SRS-TUBE/" +
            String(thumbnailNumber).padStart(thumbnailDigits, "0") + "-thumb.png"
          : "";
        const poster = thumbnailUrl
          ? '<img src="' + escapeHtml(thumbnailUrl) + '" alt="' + escapeHtml(episode.name) + '" loading="lazy">'
          : '<span class="poster-fallback">▶</span>';
        const displayName = String(episode.name || "")
          .replace(/^\s*(?:s\s*\d{1,2}\s*[-_. ]*e\s*\d{1,3}|s\s*\d{1,2}\s*e\s*\d{1,3}|temporada\s*\d{1,2}\s*[-_. ]*(?:epis[oó]dio\s*)?\d{1,3}|(?:epis[oó]dio|ep)\s*\d{1,3}|\d{1,3})\s*[-_.):–—]+\s*/i, "")
          .trim() || episode.name;
        return '<button class="series-episode-poster" type="button" data-episode-marker="' + escapeHtml(episode.marker) + '">' +
          '<div class="poster">' + poster + '</div>' +
          '<div class="video-meta"><h3>' + escapeHtml(displayName) + '</h3></div></button>';
      }).join("");
      list.querySelectorAll("[data-episode-marker]").forEach(button => {
        button.addEventListener("click", () => {
          const episode = episodeRecords.find(record => record.marker === button.dataset.episodeMarker);
          if (episode) playVideo({ key: episode.marker, target: episode.url, title: episode.name, type: "SERIES" });
        });
      });
    }
    if (seasons.length) {
      renderSeason(seasons[0]);
      const selector = $("seriesSeasonSelect");
      if (selector) selector.addEventListener("change", () => renderSeason(Number(selector.value)));
    } else {
      list.innerHTML = '<div class="selection-empty">Os episódios desta série ainda não foram publicados no catálogo de episódios.</div>';
    }
  }

  function openDrawingDetail(item) {
    const id = item.drawingId;
    const meta = item.drawingMeta || {};
    const detail = $("collectionDetail");
    const drawingVideos = Array.isArray(drawingsCatalog && drawingsCatalog.videos)
      ? drawingsCatalog.videos.filter(video =>
          cleanText(video && video.work_id) === id ||
          cleanText(video && video.id).startsWith(id + "_")
        )
      : [];

    const drawingMapEntries = mapEntries.filter(entry =>
      /^mapa_links_desenhos[.]json$/i.test(entry.sourceMap || "") &&
      cleanText(entry.target)
    );

    // Identifica episódios pelo caminho fantasia e também pelo nome original do arquivo.
    // O mapa pode usar URL como chave e URL do Drive como valor; o episódio está no caminho fantasia.
    const decodeMapField = value => {
      let text = cleanText(value);
      try { text = decodeURIComponent(text); } catch {}
      return text.replace(/\\/g, "/");
    };
    const drawingName = normalizeCatalogMatch(meta.name || meta.title || itemTitle(item));
    const allDrawingIds = Object.keys(drawingsVisualCatalog && drawingsVisualCatalog.items || {});
    const episodeRecords = [];

    drawingMapEntries.forEach(entry => {
      const fields = [entry.key, entry.title, entry.target, entry.driveUrl]
        .map(decodeMapField).filter(Boolean);
      const combined = fields.join(" ");
      const normalizedCombined = normalizeCatalogMatch(combined);
      const markerMatch = combined.match(/(DSH_\d+_S\d{1,2}_EP\d{1,3})/i);
      const episodeMatch = combined.match(/(?:^|[^a-z0-9])(?:S|T)\s*0*(\d{1,2})[\s._-]*E(?:P)?\s*0*(\d{1,3})(?:$|[^0-9])/i)
        || combined.match(/_S(\d{1,2})_EP(\d{1,3})/i)
        || combined.match(/temporada[\s._-]*(\d+).*epis[oó]dio[\s._-]*(\d+)/i);
      let season;
      let number;
      if (markerMatch) {
        if (!markerMatch[0].toUpperCase().startsWith(id.toUpperCase() + "_")) return;
        const markerParts = markerMatch[0].match(/_S(\d{1,2})_EP(\d{1,3})$/i);
        if (!markerParts) return;
        season = Number(markerParts[1]);
        number = Number(markerParts[2]);
      } else {
        if (!episodeMatch) return;
        season = Number(episodeMatch[1]);
        number = Number(episodeMatch[2]);
        // Quando há vários desenhos, associa pelo nome da obra no caminho.
        const belongsById = fields.some(value => value.toUpperCase().includes(id.toUpperCase()));
        const belongsByName = drawingName && normalizedCombined.includes(drawingName);
        if (!belongsById && !belongsByName && allDrawingIds.length > 1) return;
      }
      if (!Number.isFinite(season) || !Number.isFinite(number) || number < 1) return;
      const target = cleanText(entry.target) || cleanText(entry.key);
      if (!target) return;
      const filename = fields.map(value => {
        try {
          const parsed = new URL(value);
          return decodeName(parsed.pathname);
        } catch {
          return decodeName(value);
        }
      }).find(value => value && !/^https?:/i.test(value)) || "Episódio " + number;
      const marker = id + "_S" + String(season).padStart(2, "0") + "_EP" + String(number).padStart(3, "0");
      episodeRecords.push({
        marker, season, number, numberEnd: number, thumbnail: number,
        name: filename, url: target
      });
    });

    const uniqueEpisodes = new Map();
    episodeRecords.forEach(episode => {
      const identity = episode.marker + "|" + episode.url;
      if (!uniqueEpisodes.has(identity)) uniqueEpisodes.set(identity, episode);
    });
    const episodes = [...uniqueEpisodes.values()]
      .sort((a, b) => a.season - b.season || a.number - b.number);
    const seasons = [...new Set(episodes.map(episode => episode.season))].sort((a, b) => a - b);
    const fanart = cleanText(meta.fanart);
    const hero = fanart
      ? '<div class="collection-hero-art-frame" style="--fanart-image:url(&quot;' + escapeHtml(fanart) + '&quot;)"><img class="collection-hero-art" src="' + escapeHtml(fanart) + '" alt="" onerror="this.parentElement.remove()"></div>'
      : '<div class="collection-hero-placeholder"></div>';
    const seasonOptions = seasons.map(season =>
      '<option value="' + season + '">Temporada ' + String(season).padStart(2, "0") + '</option>'
    ).join("");

    detail.innerHTML =
      '<div class="collection-page-toolbar"><button class="button button-outline" type="button" data-close-series>← Voltar aos desenhos</button></div>' +
      '<section class="collection-hero">' + hero + '<div class="collection-hero-shade"></div>' +
      '<div class="collection-hero-copy"><span class="eyebrow">DESENHO</span><h2>' + escapeHtml(itemTitle(item)) + '</h2>' +
      '<p>' + escapeHtml([meta.year || "", meta.genre || ""].filter(Boolean).join(" · ")) + '</p>' +
      '<p>' + escapeHtml(meta.overview || "") + '</p>' +
      '<span class="collection-film-count">' + Number(meta.seasons || seasons.length || 0) +
      ' temporadas · ' + Number(meta.episodes || episodes.length) + ' episódios</span></div></section>' +
      '<section class="series-episodes-section"><div class="series-season-picker"><h2>Episódios</h2>' +
      (seasons.length > 1 ? '<select id="seriesSeasonSelect" aria-label="Selecionar temporada">' + seasonOptions + '</select>' : '') +
      '</div><div id="seriesEpisodePosters" class="collection-movie-grid series-episode-posters"></div></section>';

    document.body.classList.add("series-standalone");
    const list = $("seriesEpisodePosters");

    function renderDrawingSeason(season) {
      const selected = episodes.filter(episode => episode.season === season);
      list.innerHTML = selected.map(episode => {
        const displayName = String(episode.name || "")
          .replace(/^\s*(?:s\s*\d{1,2}\s*[-_. ]*e\s*\d{1,3}|s\s*\d{1,2}\s*e\s*\d{1,3}|temporada\s*\d{1,2}\s*[-_. ]*(?:epis[oó]dio\s*)?\d{1,3}|(?:epis[oó]dio|ep)\s*\d{1,3}|\d{1,3})\s*[-_.):–—]+\s*/i, "")
          .trim() || episode.name;
        const thumbnailNumber = Number(episode.thumbnail) || Number(episode.number) || 0;
        const thumbnailUrl = thumbnailNumber > 0
          ? "https://luminart.online/Add-on-v19/01-LUMITUBE/SRS-TUBE/" +
            String(thumbnailNumber).padStart(2, "0") + "-thumb.png"
          : "";
        const poster = thumbnailUrl
          ? '<img src="' + escapeHtml(thumbnailUrl) + '" alt="' + escapeHtml(displayName) +
            '" loading="lazy" onerror="this.parentElement.innerHTML=\'<span class=&quot;poster-fallback&quot;>▶</span>\'">'
          : '<span class="poster-fallback">▶</span>';
        return '<button class="series-episode-poster" type="button" data-drawing-marker="' + escapeHtml(episode.marker) + '">' +
          '<div class="poster">' + poster + '</div>' +
          '<div class="video-meta"><h3>' + escapeHtml(displayName) + '</h3></div></button>';
      }).join("");

      list.querySelectorAll("[data-drawing-marker]").forEach(button => {
        button.addEventListener("click", () => {
          const episode = episodes.find(record => record.marker === button.dataset.drawingMarker);
          if (episode) playVideo({
            key: episode.marker,
            target: episode.url,
            title: episode.name,
            type: "DESENHOS"
          });
        });
      });
    }

    if (seasons.length) {
      renderDrawingSeason(seasons[0]);
      const selector = $("seriesSeasonSelect");
      if (selector) selector.addEventListener("change", () => renderDrawingSeason(Number(selector.value)));
    } else {
      list.innerHTML = '<div class="selection-empty">Os episódios deste desenho ainda não foram publicados no catálogo de episódios.</div>';
    }
  }

  function closeSeriesDetail() {
    document.body.classList.remove("series-standalone");
    $("collectionDetail").innerHTML = "";
    render();
  }

  let moviPlayerPromise = null;
  let activeMoviPlayer = null;
  let moviLoadTimer = null;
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
    if (moviLoadTimer) {
      clearTimeout(moviLoadTimer);
      moviLoadTimer = null;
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

  function showMoviStatus(host, message) {
    let box = host.querySelector(".lumi-player-status");
    if (!box) {
      box = document.createElement("div");
      box.className = "lumi-player-status";
      box.style.cssText = "position:absolute;z-index:8;left:12px;right:12px;top:12px;padding:10px 12px;background:#4b1717e8;color:#fff;border-radius:6px;font-size:12px;line-height:1.5;white-space:pre-wrap";
      host.appendChild(box);
    }
    box.textContent = message;
    box.hidden = false;
  }

  async function probeWorkerMedia(source, requestId, host) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    const startedAt = performance.now();
    try {
      const response = await fetch(source, {
        method: "GET",
        mode: "cors",
        credentials: "omit",
        cache: "no-store",
        headers: { Range: "bytes=0-1" },
        signal: controller.signal
      });
      const elapsed = Math.round(performance.now() - startedAt);
      const details = {
        status: response.status,
        ok: response.ok,
        elapsedMs: elapsed,
        contentType: response.headers.get("content-type") || "(ausente)",
        contentLength: response.headers.get("content-length") || "(não informado)",
        acceptRanges: response.headers.get("accept-ranges") || "(não informado)",
        contentRange: response.headers.get("content-range") || "(não informado)",
        allowOrigin: response.headers.get("access-control-allow-origin") || "(não exposto)",
        exposeHeaders: response.headers.get("access-control-expose-headers") || "(não informado)"
      };
      try { await response.body?.cancel(); } catch {}
      console.info("LUMINART / WORKER / TESTE RANGE:", details);
      const totalMatch = /\/(\d+)$/.exec(details.contentRange);
      if (totalMatch) {
        probeWorkerRangeOffsets(source, requestId, Number(totalMatch[1]));
      }
      if (requestId !== playerRequestId || !$("playerDialog").open) return;
      const contentRangeVisible = details.contentRange !== "(não informado)";
      const rangeOk = response.status === 206 &&
        (!contentRangeVisible || /^bytes\s+0-1\//i.test(details.contentRange));
      if (!rangeOk) {
        const reason = response.status === 200
          ? "O Worker ignorou Range e respondeu HTTP 200; o MOVI pode ficar preso ao buscar partes do arquivo."
          : "O Worker não confirmou uma resposta parcial HTTP 206 com Content-Range correto.";
        showMoviStatus(host, reason + "\n" +
          "Resposta: HTTP " + response.status +
          " | Content-Type: " + details.contentType +
          " | Accept-Ranges: " + details.acceptRanges +
          " | Content-Range: " + details.contentRange);
      }
    } catch (error) {
      if (requestId !== playerRequestId || !$("playerDialog").open) return;
      const reason = error && error.name === "AbortError"
        ? "O teste Range do Worker excedeu 12 segundos."
        : "Não foi possível testar o Worker por fetch/CORS: " +
          (error && error.message ? error.message : String(error));
      console.warn("LUMINART / WORKER / TESTE RANGE:", reason);
      showMoviStatus(host, reason +
        "\nA reprodução MOVI continua ativa; este teste serve apenas para identificar a resposta do Worker.");
    } finally {
      clearTimeout(timeout);
    }

  }

  async function probeWorkerRangeOffsets(source, requestId, totalBytes) {
    if (!Number.isFinite(totalBytes) || totalBytes < 1024 * 1024) return;
    const offsets = [0.05, 0.10, 0.25, 0.50, 0.75, 0.90]
      .map(fraction => Math.floor((totalBytes - 2) * fraction));
    const results = await Promise.all(offsets.map(async offset => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12000);
      const started = performance.now();
      try {
        const response = await fetch(source, {
          method: "GET",
          mode: "cors",
          credentials: "omit",
          cache: "no-store",
          headers: { Range: "bytes=" + offset + "-" + (offset + 1) },
          signal: controller.signal
        });
        const item = {
          offset,
          status: response.status,
          contentRange: response.headers.get("content-range") || "(não informado)",
          elapsedMs: Math.round(performance.now() - started)
        };
        try { await response.body?.cancel(); } catch {}
        return item;
      } catch (error) {
        return {
          offset,
          status: "ERRO",
          error: error && error.message ? error.message : String(error),
          elapsedMs: Math.round(performance.now() - started)
        };
      } finally {
        clearTimeout(timeout);
      }
    }));
    if (requestId === playerRequestId) {
      console.info("LUMINART / WORKER / TESTE RANGE EM PROFUNDIDADE:", results);
    }
  }

  function moviDiagnostics(player, requestId, host) {
    let playbackGestureUntil = 0;
    const markPlaybackGesture = event => {
      if (event && event.isTrusted) playbackGestureUntil = Date.now() + 1500;
    };
    // Só libera o evento play após interação real do usuário com os controles MOVI.
    player.addEventListener("pointerdown", markPlaybackGesture, true);
    player.addEventListener("keydown", markPlaybackGesture, true);

    let mediaWatchTimer = null;
    let shadowObserver = null;
    const report = (eventName, media) => {
      if (requestId !== playerRequestId) return;
      const state = media || player;
      const error = state.error || player.error || null;
      const info = {
        event: eventName,
        readyState: state.readyState,
        networkState: state.networkState,
        currentTime: Number.isFinite(state.currentTime) ? state.currentTime : null,
        duration: Number.isFinite(state.duration) ? state.duration : null,
        paused: state.paused,
        errorCode: error && error.code,
        errorMessage: error && error.message,
        src: state.currentSrc || player.getAttribute("src") || "",
        buffered: (() => {
          try {
            const ranges = [];
            for (let index = 0; index < state.buffered.length; index++) {
              ranges.push([
                Number(state.buffered.start(index).toFixed(2)),
                Number(state.buffered.end(index).toFixed(2))
              ]);
            }
            return ranges;
          } catch { return []; }
        })(),
        seekable: (() => {
          try {
            const ranges = [];
            for (let index = 0; index < state.seekable.length; index++) {
              ranges.push([
                Number(state.seekable.start(index).toFixed(2)),
                Number(state.seekable.end(index).toFixed(2))
              ]);
            }
            return ranges;
          } catch { return []; }
        })()
      };
      console.info("LUMINART / MOVI / DIAGNÓSTICO:", info);
      if (eventName === "error" || (error && error.code)) {
        const mediaErrors = {
          1: "reprodução interrompida",
          2: "falha de rede ao receber a mídia",
          3: "falha ao decodificar o arquivo ou codec",
          4: "formato ou origem não suportados"
        };
        const explanation = mediaErrors[error && error.code] || "erro de mídia sem código disponível";
        showMoviStatus(host,
          "MOVI: " + explanation + ".\n" +
          "readyState=" + info.readyState +
          " | networkState=" + info.networkState +
          " | erro=" + (info.errorCode || "não informado") +
          (info.errorMessage ? " | " + info.errorMessage : ""));
      }
    };

    const attachMedia = () => {
      if (requestId !== playerRequestId) return;
      const media = (player.shadowRoot && player.shadowRoot.querySelector("video")) ||
        player.querySelector("video") ||
        (player.player && (player.player.video || player.player.videoElement)) ||
        null;
      if (!media || media.dataset.luminartDiagnostics === "1") return;
      media.dataset.luminartDiagnostics = "1";
      // Impede autoplay também no <video> interno criado pelo MOVI.
      media.autoplay = false;
      media.removeAttribute("autoplay");
      ["loadstart", "loadedmetadata", "loadeddata", "canplay", "play", "playing",
       "waiting", "stalled", "suspend", "progress", "pause", "timeupdate", "ended", "error"].forEach(name => {
        media.addEventListener(name, () => report(name, media));
      });
      media.addEventListener("play", () => {
        if (Date.now() > playbackGestureUntil) {
          console.warn("LUMINART / MOVI: início automático bloqueado; aguarde o clique em Play.");
          media.pause();
        } else {
          playbackGestureUntil = 0;
        }
      }, true);
      console.info("LUMINART / MOVI: elemento de mídia interno identificado.", {
        tagName: media.tagName,
        crossOrigin: media.crossOrigin,
        preload: media.preload,
        autoplay: media.autoplay,
        autoplayAttribute: media.hasAttribute("autoplay")
      });
      if (mediaWatchTimer) {
        clearInterval(mediaWatchTimer);
        mediaWatchTimer = null;
      }
      if (shadowObserver) {
        shadowObserver.disconnect();
        shadowObserver = null;
      }
    };

    ["loadstart", "loadedmetadata", "loadeddata", "canplay", "play", "playing",
     "waiting", "stalled", "suspend", "progress", "pause", "timeupdate", "ended"].forEach(name => {
      player.addEventListener(name, () => {
        report(name, player);
        attachMedia();
      });
    });
    player.addEventListener("error", () => report("error", player));
    player.addEventListener("errordisplay", event => {
      const detail = event && event.detail;
      console.error("LUMINART / MOVI / ERROR DISPLAY:", detail || event);
      const message = typeof detail === "string" ? detail :
        detail && (detail.message || detail.title || detail.error) || "Falha interna do MOVI.";
      showMoviStatus(host, "MOVI: " + String(message).slice(0, 700));
    });
    player.addEventListener("trackschange", () => {
      if (requestId !== playerRequestId || !player.player) return;
      try {
        console.info("LUMINART / MOVI / FAIXAS:", {
          audio: player.player.getAudioTracks().length,
          subtitles: player.player.getSubtitleTracks().length
        });
      } catch (error) {
        console.warn("LUMINART / MOVI: não foi possível consultar as faixas.", error);
      }
    });
    player.addEventListener("loadedmetadata", attachMedia, { once: true });
    player.addEventListener("canplay", attachMedia, { once: true });

    // O MOVI cria o <video> dentro do shadowRoot após conectar o custom element.
    // Observa desde o início para remover autoplay antes de o vídeo interno iniciar.
    const watchShadowRoot = () => {
      if (requestId !== playerRequestId) return;
      attachMedia();
      const root = player.shadowRoot;
      if (root && !shadowObserver) {
        shadowObserver = new MutationObserver(attachMedia);
        shadowObserver.observe(root, { childList: true, subtree: true });
        attachMedia();
      }
    };
    watchShadowRoot();
    mediaWatchTimer = setInterval(watchShadowRoot, 50);
    setTimeout(() => {
      if (mediaWatchTimer) {
        clearInterval(mediaWatchTimer);
        mediaWatchTimer = null;
      }
    }, 10000);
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

    showPlayerMessage("Preparando o MOVI...");
    try {
      await loadMoviPlayer();
      if (requestId !== playerRequestId || !$("playerDialog").open) return;

      const host = $("playerHost");
      host.innerHTML = "";
      host.style.position = "relative";

      const player = document.createElement("movi-player");
      player.className = "lumi-movi-player";

      // Inicialização alinhada ao MOVI validado no LUMITUBE.
      // A reprodução permanece manual; o centro é ocultado sem alterar o Play da barra.
      player.setAttribute("controls", "");
      player.setAttribute("playsinline", "");
      player.setAttribute("preload", "metadata");
      player.setAttribute("autoplay", "");
      player.setAttribute("theme", "dark");
      player.setAttribute("controlslist", "nocenterplay");
      player.setAttribute("title", item.title || "LUMINART");
      player.style.cssText = [
        "display:block", "width:100%", "height:100%", "min-height:360px",
        "aspect-ratio:16/9", "--movi-primary-color:var(--accent)",
        "--movi-bg-color:#05070b", "--movi-text-color:#f4f6fb"
      ].join(";");

      player.addEventListener("error", event => {
        console.error("LUMINART / MOVI / ERRO:", event.detail || event);
      });
      player.addEventListener("errordisplay", event => {
        console.error("LUMINART / MOVI / ERRO DE EXIBIÇÃO:", event.detail || event);
      });

      const markReady = () => {
        if (requestId !== playerRequestId) return;
        if (moviLoadTimer) {
          clearTimeout(moviLoadTimer);
          moviLoadTimer = null;
        }
        const statusBox = host.querySelector(".lumi-player-status");
        if (statusBox) statusBox.remove();
      };
      player.addEventListener("loadedmetadata", markReady, { once: true });
      player.addEventListener("canplay", markReady, { once: true });
      player.addEventListener("playing", markReady, { once: true });

      // Primeiro conecta o componente; depois entrega a URL do Worker,
      // como no fluxo de montagem do LUMITUBE.
      activeMoviPlayer = player;
      host.appendChild(player);
      player.src = source;

      console.info("LUMINART / MOVI / INICIADO:", {
        title: item.title || decodeName(item.target),
        source,
        type: /\.mkv(?:[?#]|$)/i.test(source) ? "MKV" :
          /\.mp4(?:[?#]|$)/i.test(source) ? "MP4" : "outro"
      });
    } catch (error) {
      console.error("LUMINART / MOVI / FALHA AO INICIAR:", error);
      if (requestId === playerRequestId) {
        showPlayerMessage("Não foi possível iniciar o MOVI: " +
          (error && error.message ? error.message : String(error)));
      }
    }
  }
  $("playerClose").addEventListener("click", () => {
    destroyPlayer();
    $("playerDialog").close();
  });
  $("playerDialog").addEventListener("close", destroyPlayer);

  async function loadMap(manageButton = true) {
    if (manageButton) {
      $("refreshButton").disabled = true;
      $("refreshButton").textContent = "Carregando...";
    }
    message.className = "message";
    message.textContent = "";
    message.hidden = true;
    setStatus("", "Lendo índice de mapas do cPanel...");

    try {
      const indexResponse = await fetch(MAP_INDEX_URL + "?v=" + Date.now(), {
        method: "GET",
        mode: "cors",
        cache: "no-store"
      });

      if (!indexResponse.ok) {
        throw new Error("O índice do cPanel respondeu HTTP " + indexResponse.status + ".");
      }

      const indexData = await indexResponse.json();
      const mapNames = indexData && Array.isArray(indexData.mapas)
        ? [...new Set(indexData.mapas.filter(name =>
            typeof name === "string" &&
            /^mapa_links_[a-z0-9_-]+[.]json$/i.test(name.trim())
          ).map(name => name.trim()))]
        : [];

      if (!mapNames.length) {
        throw new Error("O índice do cPanel não informou arquivos mapa_links_*.json.");
      }

      const results = await Promise.all(mapNames.map(async mapName => {
        const url = MAP_INDEX_URL + "?mapa=" + encodeURIComponent(mapName) + "&v=" + Date.now();
        const response = await fetch(url, {
          method: "GET",
          mode: "cors",
          cache: "no-store"
        });

        if (!response.ok) {
          throw new Error(mapName + ": HTTP " + response.status);
        }

        const data = await response.json();
        const parsed = extractEntries(data);
        const type = typeFromMapName(mapName);

        return parsed.map(item => ({
          ...item,
          type,
          sourceMap: mapName
        }));
      }).map(promise => promise.catch(error => ({ mapError: error.message }))));

      const loadedEntries = results.filter(Array.isArray).flat();
      const failedMaps = results.filter(result => !Array.isArray(result));

      if (!loadedEntries.length) {
        const details = failedMaps.map(item => item.mapError).join("; ");
        throw new Error(
          "Nenhum conteúdo foi carregado dos mapas disponíveis." +
          (details ? " " + details : "")
        );
      }

      mapEntries = loadedEntries;
      rebuildEntries();
      render();
      setStatus();

      if (failedMaps.length) {
        const details = failedMaps.map(item => item.mapError).join(" | ");
        message.className = "message error";
        message.textContent =
          "Catálogo carregado parcialmente. Falha ao ler: " + details;
        message.hidden = false;
      } else {
        message.textContent = "";
        message.hidden = true;
      }

      console.info("LUMINART-WEB / Mapas carregados:", {
        mapasDisponiveis: mapNames,
        mapasComFalha: failedMaps.map(item => item.mapError),
        totalConteudos: entries.length
      });

    } catch (error) {
      entries = [];
      render();
      const reason = error && error.message ? error.message : String(error);
      message.className = "message error";
      message.textContent = "Não foi possível atualizar o catálogo. " + reason;
      message.hidden = false;
      setStatus("error", "Falha ao conectar aos mapas");
    } finally {
      if (manageButton) {
        $("refreshButton").disabled = false;
        $("refreshButton").textContent = "Atualizar catálogo";
      }
    }
  }

  async function refreshCatalog() {
    const button = $("refreshButton");
    button.disabled = true;
    button.textContent = "Atualizando...";
    message.hidden = true;
    message.textContent = "";

    try {
      await Promise.all([
        loadMap(false),
        loadVisualCatalog(),
        loadInterfaceConfig()
      ]);
    } catch (error) {
      console.error("LUMINART / ATUALIZAÇÃO DO CATÁLOGO:", error);
      message.className = "message error";
      message.textContent = "Não foi possível concluir a atualização do catálogo. " +
        (error && error.message ? error.message : String(error));
      message.hidden = false;
    } finally {
      button.disabled = false;
      button.textContent = "Atualizar catálogo";
    }
  }

  search.addEventListener("input", () => {
    renderSearchSuggestions();
    render();
  });

  search.addEventListener("focus", renderSearchSuggestions);
  search.addEventListener("keydown", event => {
    if (event.key === "ArrowDown" && !searchSuggestions.hidden) {
      const first = searchSuggestions.querySelector(".search-suggestion");
      if (first) {
        event.preventDefault();
        first.focus();
      }
    } else if (event.key === "Escape") {
      searchSuggestions.hidden = true;
    }
  });

  searchSuggestions.addEventListener("click", event => {
    const option = event.target.closest("[data-search-suggestion]");
    if (!option) return;

    const item = entries[Number(option.dataset.searchSuggestion)];
    if (!item) return;

    const type = contentType(item);
    activeMain = type === "FILMES" ? "FILMES" : "SERIES";
    if (type !== "FILMES") activeSeriesType = type;
    activeMode = "catalog";
    activeValue = "";
    activeView = "results";
    search.value = itemTitle(item);
    searchSuggestions.hidden = true;
    render();
    search.focus();
  });

  document.addEventListener("click", event => {
    if (!event.target.closest(".search-wrap")) {
      searchSuggestions.hidden = true;
    }
  });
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
      if (activeMode === "collection") document.body.classList.add("series-standalone");
    }
  });
  $("collectionDetail").addEventListener("click", event => {
    if (event.target.closest("[data-close-series]")) {
      closeSeriesDetail();
      return;
    }
    if (event.target.closest("[data-close-collection]")) {
      document.body.classList.remove("series-standalone");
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
  $("refreshButton").addEventListener("click", refreshCatalog);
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
  Promise.all([loadMap(), loadVisualCatalog(), loadInterfaceConfig()]);
})();