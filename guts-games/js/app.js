(() => {
  "use strict";

  const STORAGE_KEYS = {
    theme: "mini_arcade_theme",
    favorites: "mini_arcade_favorites",
  };

  const games = Array.isArray(window.GAMES_DATA) ? window.GAMES_DATA : [];

  const state = {
    category: "すべて",
    query: "",
    favorites: loadFavorites(),
    activeGame: null,
  };

  // DOM 要素
  const el = {
    themeToggle: document.getElementById("themeToggle"),
    playRandomBtn: document.getElementById("playRandomBtn"),
    totalGamesCount: document.getElementById("totalGamesCount"),
    favoriteGamesCount: document.getElementById("favoriteGamesCount"),
    categoryTabs: document.getElementById("categoryTabs"),
    searchInput: document.getElementById("searchInput"),
    resultsCount: document.getElementById("resultsCount"),
    gamesGrid: document.getElementById("gamesGrid"),
    emptyState: document.getElementById("emptyState"),
    resetFilterBtn: document.getElementById("resetFilterBtn"),
    currentYear: document.getElementById("currentYear"),

    // モーダル
    gameModal: document.getElementById("gameModal"),
    modalStage: document.getElementById("modalStage"),
    modalCategory: document.getElementById("modalCategory"),
    modalTitle: document.getElementById("modalTitle"),
    modalDesc: document.getElementById("modalDesc"),
    modalControls: document.getElementById("modalControls"),
    modalFavoriteBtn: document.getElementById("modalFavoriteBtn"),
    gameFrame: document.getElementById("gameFrame"),
    reloadGameBtn: document.getElementById("reloadGameBtn"),
    fullscreenBtn: document.getElementById("fullscreenBtn"),
    openNewTabBtn: document.getElementById("openNewTabBtn"),
    closeModalBtn: document.getElementById("closeModalBtn"),
  };

  /* ---------- 初期化 ---------- */
  function init() {
    initTheme();
    if (el.currentYear) {
      el.currentYear.textContent = String(new Date().getFullYear());
    }

    updateStats();
    renderCategoryTabs();
    renderGames();
    bindEvents();
    openFromHashIfNeeded();
  }

  /* ---------- テーマ切替 ---------- */
  function initTheme() {
    const saved = safeGetStorage(STORAGE_KEYS.theme);
    const theme = saved === "light" || saved === "dark" ? saved : "dark";
    document.documentElement.setAttribute("data-theme", theme);
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute("data-theme");
    const next = current === "light" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", next);
    safeSetStorage(STORAGE_KEYS.theme, next);
  }

  /* ---------- お気に入り管理 ---------- */
  function loadFavorites() {
    try {
      const raw = safeGetStorage(STORAGE_KEYS.favorites);
      const parsed = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(parsed) ? parsed : []);
    } catch {
      return new Set();
    }
  }

  function saveFavorites() {
    safeSetStorage(STORAGE_KEYS.favorites, JSON.stringify([...state.favorites]));
  }

  function toggleFavorite(gameId) {
    if (state.favorites.has(gameId)) {
      state.favorites.delete(gameId);
    } else {
      state.favorites.add(gameId);
    }
    saveFavorites();
    updateStats();
    renderGames();
    syncModalFavoriteButton();
  }

  /* ---------- 統計 ---------- */
  function updateStats() {
    if (el.totalGamesCount) {
      el.totalGamesCount.textContent = String(games.length);
    }
    if (el.favoriteGamesCount) {
      el.favoriteGamesCount.textContent = String(state.favorites.size);
    }
  }

  /* ---------- カテゴリタブ ---------- */
  function getCategories() {
    const unique = new Set(games.map((g) => g.category).filter(Boolean));
    return ["すべて", ...unique, "お気に入り"];
  }

  function renderCategoryTabs() {
    const categories = getCategories();
    el.categoryTabs.innerHTML = "";

    categories.forEach((cat) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tab-btn" + (state.category === cat ? " is-active" : "");
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", String(state.category === cat));
      btn.textContent = cat === "お気に入り" ? "♥ お気に入り" : cat;
      btn.addEventListener("click", () => {
        state.category = cat;
        renderCategoryTabs();
        renderGames();
      });
      el.categoryTabs.appendChild(btn);
    });
  }

  /* ---------- フィルタリング & カード描画 ---------- */
  function getFilteredGames() {
    const q = state.query.trim().toLowerCase();

    return games.filter((game) => {
      if (state.category === "お気に入り") {
        if (!state.favorites.has(game.id)) return false;
      } else if (state.category !== "すべて") {
        if (game.category !== state.category) return false;
      }

      if (!q) return true;

      const haystack = [
        game.title,
        game.description,
        game.category,
        ...(game.tags || []),
      ]
        .join(" ")
        .toLowerCase();

      return haystack.includes(q);
    });
  }

  function renderGames() {
    const list = getFilteredGames();
    el.gamesGrid.innerHTML = "";

    el.resultsCount.textContent =
      list.length === games.length
        ? `全 ${games.length} 件のミニゲーム`
        : `${games.length} 件中 ${list.length} 件を表示中`;

    el.emptyState.hidden = list.length > 0;

    list.forEach((game) => {
      const isFav = state.favorites.has(game.id);
      const card = document.createElement("article");
      card.className = "game-card";

      const thumbHtml = game.thumbnail
        ? `<img src="${escapeHtml(game.thumbnail)}" alt="${escapeHtml(game.title)}" loading="lazy" />`
        : `<div class="thumb-placeholder" style="background: ${escapeHtml(game.gradient || "linear-gradient(135deg, #4f5ef5, #9333ea)")}">
             <span class="thumb-emoji" aria-hidden="true">${escapeHtml(game.icon || "🎮")}</span>
           </div>`;

      const tagsHtml = (game.tags || [])
        .slice(0, 3)
        .map((t) => `<span class="meta-chip">#${escapeHtml(t)}</span>`)
        .join("");

      card.innerHTML = `
        <div class="card-thumb" role="button" tabindex="0" aria-label="${escapeHtml(game.title)}をプレイ">
          ${thumbHtml}
          <div class="card-badges">
            <span class="badge">${escapeHtml(game.category)}</span>
            ${game.isNew ? '<span class="badge badge-new">NEW</span>' : ""}
          </div>
          <button
            type="button"
            class="fav-toggle ${isFav ? "is-favorite" : ""}"
            aria-label="${isFav ? "お気に入りから外す" : "お気に入りに追加"}"
            aria-pressed="${isFav}"
            title="${isFav ? "お気に入り解除" : "お気に入り登録"}"
          >
            ${heartSvg(isFav)}
          </button>
        </div>
        <div class="card-body">
          <h3 class="card-title">${escapeHtml(game.title)}</h3>
          <p class="card-desc">${escapeHtml(game.description)}</p>
          <div class="card-meta">
            ${game.playTime ? `<span class="meta-chip">⏱ ${escapeHtml(game.playTime)}</span>` : ""}
            ${tagsHtml}
          </div>
          <div class="card-actions">
            <a
              href="${escapeHtml(game.path)}"
              target="_blank"
              rel="noopener noreferrer"
              class="btn btn-primary card-play-btn"
            >プレイする</a>
          </div>
        </div>
      `;

      const thumb = card.querySelector(".card-thumb");
      const favBtn = card.querySelector(".fav-toggle");

      thumb.addEventListener("click", (e) => {
        if (e.target.closest(".fav-toggle")) return;
        openGameInNewTab(game);
      });
      thumb.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openGameInNewTab(game);
        }
      });
      favBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleFavorite(game.id);
      });

      el.gamesGrid.appendChild(card);
    });
  }

  /* ---------- ゲームプレイモーダル ---------- */
  function openGameInNewTab(game) {
    if (!game?.path) return;
    window.open(game.path, "_blank", "noopener,noreferrer");
  }

  function openGameModal(game) {
    state.activeGame = game;
    el.modalCategory.textContent = game.category || "ゲーム";
    el.modalTitle.textContent = game.title;
    el.modalDesc.textContent = game.description || "";
    el.modalControls.textContent = game.controls || "画面の案内に従って操作してください";
    el.openNewTabBtn.href = game.path;
    el.gameFrame.src = game.path;

    syncModalFavoriteButton();

    el.gameModal.hidden = false;
    document.body.style.overflow = "hidden";
    updateHash(game.id);

    // ゲーム側でキーボード操作しやすいようフレームにフォーカス
    el.gameFrame.addEventListener(
      "load",
      () => {
        try {
          el.gameFrame.contentWindow?.focus();
        } catch {
          // クロスオリジン時などは無視
        }
      },
      { once: true }
    );
  }

  function closeGameModal() {
    if (el.gameModal.hidden) return;
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
    el.gameModal.hidden = true;
    el.gameFrame.src = "about:blank";
    document.body.style.overflow = "";
    state.activeGame = null;
    clearHash();
  }

  function reloadActiveGame() {
    if (!state.activeGame) return;
    el.gameFrame.src = "about:blank";
    requestAnimationFrame(() => {
      if (state.activeGame) {
        el.gameFrame.src = state.activeGame.path;
      }
    });
  }

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      el.modalStage.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  function syncModalFavoriteButton() {
    if (!state.activeGame) return;
    const isFav = state.favorites.has(state.activeGame.id);
    el.modalFavoriteBtn.textContent = isFav ? "♥ お気に入り済み" : "♡ お気に入りに追加";
  }

  /* ---------- URL ハッシュ連携 (#play=game-id) ---------- */
  function updateHash(gameId) {
    try {
      history.replaceState(null, "", `#play=${encodeURIComponent(gameId)}`);
    } catch {
      // ignore
    }
  }

  function clearHash() {
    try {
      if (location.hash.startsWith("#play=")) {
        history.replaceState(null, "", location.pathname + location.search);
      }
    } catch {
      // ignore
    }
  }

  function openFromHashIfNeeded() {
    const match = location.hash.match(/^#play=(.+)$/);
    if (!match) return;
    const id = decodeURIComponent(match[1]);
    const target = games.find((g) => g.id === id);
    if (target) {
      openGameModal(target);
    }
  }

  /* ---------- イベント登録 ---------- */
  function bindEvents() {
    el.themeToggle.addEventListener("click", toggleTheme);

    el.searchInput.addEventListener("input", (e) => {
      state.query = e.target.value;
      renderGames();
    });

    el.resetFilterBtn.addEventListener("click", () => {
      state.category = "すべて";
      state.query = "";
      el.searchInput.value = "";
      renderCategoryTabs();
      renderGames();
    });

    el.playRandomBtn.addEventListener("click", () => {
      if (games.length === 0) return;
      const randomGame = games[Math.floor(Math.random() * games.length)];
      openGameInNewTab(randomGame);
    });

    el.closeModalBtn.addEventListener("click", closeGameModal);
    el.reloadGameBtn.addEventListener("click", reloadActiveGame);
    el.fullscreenBtn.addEventListener("click", toggleFullscreen);

    el.modalFavoriteBtn.addEventListener("click", () => {
      if (state.activeGame) {
        toggleFavorite(state.activeGame.id);
      }
    });

    el.gameModal.addEventListener("click", (e) => {
      if (e.target === el.gameModal) {
        closeGameModal();
      }
    });

    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !el.gameModal.hidden) {
        closeGameModal();
      }
    });
  }

  /* ---------- ユーティリティ ---------- */
  function heartSvg(filled) {
    return `<svg width="17" height="17" viewBox="0 0 24 24" fill="${filled ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
    </svg>`;
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function safeGetStorage(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  function safeSetStorage(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      // ignore
    }
  }

  init();
})();
