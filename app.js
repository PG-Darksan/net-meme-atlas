/* ==========================================================================
   ネットミーム元ネタ大辞典 (Net Meme Atlas) — Interactive Application Logic
   ========================================================================== */

(function () {
  "use strict";

  const MEMES = Array.isArray(window.MEMES_DATA) ? window.MEMES_DATA : [];
  const CATEGORIES = Array.isArray(window.MEME_CATEGORIES) ? window.MEME_CATEGORIES : [];
  const ERAS = Array.isArray(window.MEME_ERAS) ? window.MEME_ERAS : [];
  const TIMELINE = Array.isArray(window.MEME_TIMELINE) ? window.MEME_TIMELINE : [];
  const LINEAGES = Array.isArray(window.MEME_LINEAGES) ? window.MEME_LINEAGES : [];
  const QUIZ_BANK = Array.isArray(window.MEME_QUIZ) ? window.MEME_QUIZ : [];

  const MEME_BY_ID = new Map(MEMES.map((m) => [m.id, m]));
  const CAT_LABEL = new Map(CATEGORIES.map((c) => [c.id, c.label]));
  const ERA_LABEL = new Map(ERAS.map((e) => [e.id, e.label]));

  const STORAGE_BOOKMARKS = "net_meme_atlas_bookmarks_v1";
  const STORAGE_HEE = "net_meme_atlas_hee_v1";
  const STORAGE_THEME = "net_meme_atlas_theme";

  const state = {
    query: "",
    category: "all",
    era: "all",
    sort: "featured",
    activeLineage: LINEAGES[0] ? LINEAGES[0].id : "",
    openMemeId: null,
    bookmarks: new Set(),
    heeCounts: {},
    quiz: {
      mode: 5,
      questions: [],
      index: 0,
      score: 0,
      answered: false,
      selectedIndex: null,
      finished: false
    }
  };

  /* ------------------------------------------------------------------------
     Storage & Utility Helpers
     ------------------------------------------------------------------------ */
  function loadLocalState() {
    try {
      const bm = JSON.parse(localStorage.getItem(STORAGE_BOOKMARKS) || "[]");
      if (Array.isArray(bm)) state.bookmarks = new Set(bm);
    } catch (_) {}
    try {
      const hee = JSON.parse(localStorage.getItem(STORAGE_HEE) || "{}");
      if (hee && typeof hee === "object") state.heeCounts = hee;
    } catch (_) {}
  }

  function saveBookmarks() {
    try {
      localStorage.setItem(STORAGE_BOOKMARKS, JSON.stringify(Array.from(state.bookmarks)));
    } catch (_) {}
  }

  function saveHeeCounts() {
    try {
      localStorage.setItem(STORAGE_HEE, JSON.stringify(state.heeCounts));
    } catch (_) {}
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      el.classList.remove("is-visible");
    }, 2400);
  }

  /* ------------------------------------------------------------------------
     Theme Toggle
     ------------------------------------------------------------------------ */
  function syncThemeIcons() {
    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    const moon = document.getElementById("theme-icon-moon");
    const sun = document.getElementById("theme-icon-sun");
    if (moon) moon.style.display = isDark ? "none" : "block";
    if (sun) sun.style.display = isDark ? "block" : "none";
  }

  function initThemeToggle() {
    syncThemeIcons();
    const btn = document.getElementById("theme-toggle-btn");
    if (!btn) return;
    btn.addEventListener("click", () => {
      const isDark = document.documentElement.getAttribute("data-theme") === "dark";
      const next = isDark ? "light" : "dark";
      if (next === "dark") {
        document.documentElement.setAttribute("data-theme", "dark");
      } else {
        document.documentElement.removeAttribute("data-theme");
      }
      try {
        localStorage.setItem(STORAGE_THEME, next);
      } catch (_) {}
      syncThemeIcons();
    });
  }

  /* ------------------------------------------------------------------------
     Category Tabs & Filtering
     ------------------------------------------------------------------------ */
  function renderCategoryTabs() {
    const container = document.getElementById("category-tabs");
    if (!container) return;

    const counts = { all: MEMES.length };
    MEMES.forEach((m) => {
      counts[m.category] = (counts[m.category] || 0) + 1;
    });

    container.innerHTML = CATEGORIES.map((cat) => {
      const active = state.category === cat.id;
      return `
        <button
          type="button"
          class="cat-tab${active ? " is-active" : ""}"
          role="tab"
          aria-selected="${active ? "true" : "false"}"
          data-cat="${escapeHtml(cat.id)}"
        >
          <span>${escapeHtml(cat.label)}</span>
          <span class="cat-count">${counts[cat.id] || 0}</span>
        </button>
      `;
    }).join("");

    container.querySelectorAll(".cat-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.category = btn.dataset.cat || "all";
        renderCategoryTabs();
        renderMemeGrid();
      });
    });
  }

  function getFilteredMemes() {
    const q = state.query.trim().toLowerCase();
    let list = MEMES.filter((m) => {
      if (state.category !== "all" && m.category !== state.category) return false;
      if (state.era !== "all" && m.era !== state.era) return false;
      if (state.sort === "saved" && !state.bookmarks.has(m.id)) return false;

      if (!q) return true;
      const haystack = [
        m.title,
        m.reading,
        m.alias,
        m.platform,
        m.yearLabel,
        String(m.year),
        m.tagline,
        m.originSummary,
        m.originDetail,
        m.spreadHistory,
        CAT_LABEL.get(m.category) || ""
      ]
        .join(" ")
        .toLowerCase();

      return q.split(/\s+/).every((token) => haystack.includes(token));
    });

    if (state.sort === "newest") {
      list = list.slice().sort((a, b) => b.year - a.year || a.code.localeCompare(b.code));
    } else if (state.sort === "oldest") {
      list = list.slice().sort((a, b) => a.year - b.year || a.code.localeCompare(b.code));
    } else if (state.sort === "kana") {
      list = list.slice().sort((a, b) => a.reading.localeCompare(b.reading, "ja"));
    } else {
      // featured / saved: featured first, then archive order
      list = list.slice().sort((a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)));
    }
    return list;
  }

  function renderMemeGrid() {
    const grid = document.getElementById("meme-grid");
    const emptyEl = document.getElementById("empty-state");
    const summaryEl = document.getElementById("results-summary");
    if (!grid) return;

    const list = getFilteredMemes();

    if (summaryEl) {
      const savedCount = state.bookmarks.size;
      const savedSuffix = savedCount > 0 ? `（ブックマーク ${savedCount} 件）` : "";
      summaryEl.innerHTML = `全 ${MEMES.length} 件中 <strong>${list.length}</strong> 件を表示中${escapeHtml(savedSuffix)}`;
    }

    if (list.length === 0) {
      grid.innerHTML = "";
      if (emptyEl) emptyEl.hidden = false;
      return;
    }

    if (emptyEl) emptyEl.hidden = true;

    grid.innerHTML = list
      .map((m) => {
        const isSaved = state.bookmarks.has(m.id);
        const catName = CAT_LABEL.get(m.category) || "";
        return `
          <article class="meme-card" data-meme-id="${escapeHtml(m.id)}" tabindex="0" role="button" aria-label="${escapeHtml(m.title)} の元ネタ詳細を開く">
            <div class="meme-card-top">
              <div class="meme-meta-left">
                <div class="seal-stamp" aria-hidden="true">${escapeHtml(m.seal)}</div>
                <div>
                  <div class="meme-code-row">
                    <span class="meme-code">${escapeHtml(m.code)}</span>
                    <span class="meme-year-chip">${escapeHtml(String(m.year))}年</span>
                  </div>
                  <div class="meme-cat-label">${escapeHtml(catName)}</div>
                </div>
              </div>

              <button
                type="button"
                class="bookmark-btn${isSaved ? " is-saved" : ""}"
                data-bookmark-id="${escapeHtml(m.id)}"
                aria-label="${escapeHtml(m.title)} をブックマーク${isSaved ? "解除" : "保存"}"
                aria-pressed="${isSaved ? "true" : "false"}"
                title="${isSaved ? "ブックマーク解除" : "ブックマーク保存"}"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="${isSaved ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path>
                </svg>
              </button>
            </div>

            <h3 class="meme-card-title">${escapeHtml(m.title)}</h3>
            <p class="meme-card-reading">${escapeHtml(m.reading)}${m.alias ? ` · ${escapeHtml(m.alias)}` : ""}</p>
            <p class="meme-card-tagline">${escapeHtml(m.tagline)}</p>

            <div class="meme-card-origin">
              <strong>ORIGIN / 元ネタ</strong>
              ${escapeHtml(m.originSummary)}
            </div>

            <div class="meme-card-foot">
              <span class="meme-platform" title="${escapeHtml(m.platform)}">${escapeHtml(m.platform)}</span>
              <span class="meme-read-more">詳細を読む →</span>
            </div>
          </article>
        `;
      })
      .join("");

    grid.querySelectorAll(".meme-card").forEach((card) => {
      card.addEventListener("click", (e) => {
        const bmBtn = e.target.closest(".bookmark-btn");
        if (bmBtn) {
          e.stopPropagation();
          toggleBookmark(bmBtn.dataset.bookmarkId);
          return;
        }
        openMemeModal(card.dataset.memeId);
      });

      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          if (e.target.closest(".bookmark-btn")) return;
          e.preventDefault();
          openMemeModal(card.dataset.memeId);
        }
      });
    });
  }

  function toggleBookmark(id) {
    if (!id || !MEME_BY_ID.has(id)) return;
    if (state.bookmarks.has(id)) {
      state.bookmarks.delete(id);
      showToast("ブックマークを解除しました");
    } else {
      state.bookmarks.add(id);
      showToast("ブックマークに保存しました");
    }
    saveBookmarks();
    renderMemeGrid();
    if (state.openMemeId === id) {
      syncModalBookmarkButton(id);
    }
  }

  /* ------------------------------------------------------------------------
     Evolution Timeline
     ------------------------------------------------------------------------ */
  function renderTimeline() {
    const grid = document.getElementById("timeline-grid");
    if (!grid) return;

    grid.innerHTML = TIMELINE.map((item) => {
      const chips = item.memeIds
        .map((id) => MEME_BY_ID.get(id))
        .filter(Boolean)
        .map(
          (m) => `
            <button type="button" class="meme-jump-chip" data-open-meme="${escapeHtml(m.id)}">
              <span>${escapeHtml(m.title)}</span>
            </button>
          `
        )
        .join("");

      return `
        <article class="timeline-card">
          <div class="timeline-head">
            <span class="timeline-period">${escapeHtml(item.period)}</span>
            <span class="timeline-platform">${escapeHtml(item.platform)}</span>
          </div>
          <h3 class="timeline-title">${escapeHtml(item.title)}</h3>
          <p class="timeline-summary">${escapeHtml(item.summary)}</p>
          <div class="timeline-chips">${chips}</div>
        </article>
      `;
    }).join("");

    grid.querySelectorAll("[data-open-meme]").forEach((btn) => {
      btn.addEventListener("click", () => openMemeModal(btn.dataset.openMeme));
    });
  }

  /* ------------------------------------------------------------------------
     Lineage / Genealogy Map
     ------------------------------------------------------------------------ */
  function renderLineageTabs() {
    const tabsEl = document.getElementById("lineage-tabs");
    if (!tabsEl) return;

    tabsEl.innerHTML = LINEAGES.map((lin) => {
      const active = state.activeLineage === lin.id;
      return `
        <button
          type="button"
          class="lineage-tab${active ? " is-active" : ""}"
          role="tab"
          aria-selected="${active ? "true" : "false"}"
          data-lineage-id="${escapeHtml(lin.id)}"
        >
          ${escapeHtml(lin.title)}
        </button>
      `;
    }).join("");

    tabsEl.querySelectorAll(".lineage-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeLineage = btn.dataset.lineageId;
        renderLineageTabs();
        renderLineageBoard();
      });
    });
  }

  function renderLineageBoard() {
    const board = document.getElementById("lineage-board");
    if (!board) return;
    const lin = LINEAGES.find((l) => l.id === state.activeLineage) || LINEAGES[0];
    if (!lin) return;

    const nodesHtml = lin.steps
      .map((step, idx) => {
        const meme = MEME_BY_ID.get(step.memeId);
        if (!meme) return "";
        return `
          <button type="button" class="lineage-node" data-open-meme="${escapeHtml(meme.id)}">
            <span class="lineage-step-num">STEP 0${idx + 1}</span>
            <span class="lineage-node-year">${escapeHtml(step.year)}</span>
            <span class="lineage-node-title">${escapeHtml(meme.title)}</span>
            <span class="lineage-node-role">${escapeHtml(step.role)}</span>
            <span class="lineage-node-note">${escapeHtml(step.note)}</span>
          </button>
        `;
      })
      .join("");

    board.innerHTML = `
      <div class="lineage-board-head">
        <p class="section-kicker" style="margin-bottom:4px;">${escapeHtml(lin.subtitle)}</p>
        <h3 class="lineage-board-title">${escapeHtml(lin.title)}</h3>
        <p class="lineage-board-desc">${escapeHtml(lin.description)}</p>
      </div>
      <div class="lineage-track">${nodesHtml}</div>
    `;

    board.querySelectorAll("[data-open-meme]").forEach((btn) => {
      btn.addEventListener("click", () => openMemeModal(btn.dataset.openMeme));
    });
  }

  /* ------------------------------------------------------------------------
     Origin Certification Quiz
     ------------------------------------------------------------------------ */
  function shuffleArray(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function prepareQuizQuestion(raw) {
    const indexed = raw.choices.map((text, idx) => ({
      text,
      isCorrect: idx === raw.answerIndex
    }));
    const shuffled = shuffleArray(indexed);
    return {
      id: raw.id,
      question: raw.question,
      choices: shuffled.map((c) => c.text),
      correctIndex: shuffled.findIndex((c) => c.isCorrect),
      memeId: raw.memeId,
      explanation: raw.explanation
    };
  }

  function startQuiz(modeCount) {
    const count = Math.min(modeCount, QUIZ_BANK.length);
    const picked = shuffleArray(QUIZ_BANK).slice(0, count).map(prepareQuizQuestion);
    state.quiz = {
      mode: count,
      questions: picked,
      index: 0,
      score: 0,
      answered: false,
      selectedIndex: null,
      finished: false
    };
    renderQuiz();
  }

  function getQuizRank(score, total) {
    const ratio = total > 0 ? score / total : 0;
    if (ratio >= 0.9) return { title: "ネット文化考古学・特級博士", desc: "2ch黎明期から生成AI時代の最新ミームまで完璧に網羅。デジタル民俗学の生き字引です！" };
    if (ratio >= 0.7) return { title: "インターネット文化・上級キュレーター", desc: "幅広い時代の一次ソースを正確に押さえています。SNSの会話で一目置かれる博識レベル！" };
    if (ratio >= 0.45) return { title: "ミーム探検隊・中級リサーチャー", desc: "定番ネタはバッチリ！ 辞典や系譜マップを少し覗くと、さらに驚きの元ネタに出会えます。" };
    return { title: "新米ネットウォッチャー", desc: "これから元ネタを知る楽しさがたっぷり残っています！ 気になるカードを開いて知識を増やしてみましょう。" };
  }

  function renderQuiz() {
    const shell = document.getElementById("quiz-shell");
    if (!shell) return;
    const qState = state.quiz;
    const total = qState.questions.length;

    if (qState.finished) {
      const rank = getQuizRank(qState.score, total);
      shell.innerHTML = `
        <div class="quiz-progress-row">
          <span>CERTIFICATION RESULT</span>
          <span class="tabular">${qState.score} / ${total} 正解</span>
        </div>
        <div class="quiz-bar-track"><div class="quiz-bar-fill" style="width:100%"></div></div>
        <p style="margin:0;font-size:0.86rem;color:var(--ink-muted);">あなたの認定称号</p>
        <div class="quiz-result-rank">${escapeHtml(rank.title)}</div>
        <p style="margin:0 0 22px;color:var(--ink-secondary);line-height:1.8;">${escapeHtml(rank.desc)}</p>
        <div class="quiz-actions">
          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            <button type="button" class="btn btn-primary" id="quiz-retry-btn">同じモードでもう一度</button>
            <button type="button" class="btn btn-secondary" id="quiz-switch-btn">${total === 5 ? "全12問ガチ検定へ" : "5問サクッと検定へ"}</button>
          </div>
        </div>
      `;

      const retryBtn = document.getElementById("quiz-retry-btn");
      const switchBtn = document.getElementById("quiz-switch-btn");
      if (retryBtn) retryBtn.addEventListener("click", () => startQuiz(total));
      if (switchBtn) switchBtn.addEventListener("click", () => startQuiz(total === 5 ? 12 : 5));
      return;
    }

    const current = qState.questions[qState.index];
    if (!current) return;
    const pct = Math.round(((qState.index + (qState.answered ? 1 : 0)) / total) * 100);
    const letters = ["A", "B", "C", "D"];

    const choicesHtml = current.choices
      .map((choice, idx) => {
        let cls = "quiz-choice-btn";
        if (qState.answered) {
          if (idx === current.correctIndex) cls += " is-correct";
          else if (idx === qState.selectedIndex) cls += " is-wrong";
        }
        return `
          <button
            type="button"
            class="${cls}"
            data-choice-idx="${idx}"
            ${qState.answered ? "disabled" : ""}
          >
            <span class="quiz-choice-letter">${letters[idx]}</span>
            <span>${escapeHtml(choice)}</span>
          </button>
        `;
      })
      .join("");

    const memeRef = MEME_BY_ID.get(current.memeId);
    const isOk = qState.selectedIndex === current.correctIndex;
    const feedbackHtml = qState.answered
      ? `
        <div class="quiz-feedback">
          <div class="quiz-feedback-head ${isOk ? "is-ok" : "is-ng"}">
            ${isOk ? "◎ 正解！" : "✕ 惜しい！ 正解は「" + letters[current.correctIndex] + "」"}
          </div>
          <p>${escapeHtml(current.explanation)}</p>
          ${
            memeRef
              ? `<button type="button" class="meme-jump-chip" id="quiz-open-meme-btn">『${escapeHtml(memeRef.title)}』の詳細解説を開く →</button>`
              : ""
          }
        </div>
      `
      : "";

    shell.innerHTML = `
      <div class="quiz-progress-row">
        <span>Q${qState.index + 1} / ${total}</span>
        <span class="tabular">スコア: ${qState.score}</span>
      </div>
      <div class="quiz-bar-track"><div class="quiz-bar-fill" style="width:${pct}%"></div></div>
      <h3 class="quiz-question">${escapeHtml(current.question)}</h3>
      <div class="quiz-choices">${choicesHtml}</div>
      ${feedbackHtml}
      <div class="quiz-actions">
        <span style="font-size:0.8rem;color:var(--ink-muted);">選択肢をクリックして回答</span>
        ${
          qState.answered
            ? `<button type="button" class="btn btn-primary" id="quiz-next-btn">${qState.index + 1 < total ? "次の問題へ →" : "結果と称号を見る"}</button>`
            : ""
        }
      </div>
    `;

    shell.querySelectorAll("[data-choice-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (qState.answered) return;
        const idx = Number(btn.dataset.choiceIdx);
        qState.answered = true;
        qState.selectedIndex = idx;
        if (idx === current.correctIndex) qState.score += 1;
        renderQuiz();
      });
    });

    const openMemeBtn = document.getElementById("quiz-open-meme-btn");
    if (openMemeBtn && memeRef) {
      openMemeBtn.addEventListener("click", () => openMemeModal(memeRef.id));
    }

    const nextBtn = document.getElementById("quiz-next-btn");
    if (nextBtn) {
      nextBtn.addEventListener("click", () => {
        if (qState.index + 1 < total) {
          qState.index += 1;
          qState.answered = false;
          qState.selectedIndex = null;
        } else {
          qState.finished = true;
        }
        renderQuiz();
      });
    }
  }

  /* ------------------------------------------------------------------------
     Meme Detail Modal + URL Hash Sync
     ------------------------------------------------------------------------ */
  function syncModalBookmarkButton(id) {
    const btn = document.getElementById("modal-bookmark-btn");
    if (!btn) return;
    const saved = state.bookmarks.has(id);
    btn.textContent = saved ? "★ ブックマーク済み" : "☆ ブックマーク保存";
  }

  function syncModalHeeButton(id) {
    const countEl = document.getElementById("modal-hee-count");
    if (!countEl) return;
    countEl.textContent = String(state.heeCounts[id] || 0);
  }

  function openMemeModal(id, updateHash) {
    const meme = MEME_BY_ID.get(id);
    const backdrop = document.getElementById("meme-modal");
    if (!meme || !backdrop) return;

    state.openMemeId = meme.id;

    document.getElementById("modal-meme-seal").textContent = meme.seal;
    document.getElementById("modal-meme-code").textContent = meme.code;
    document.getElementById("modal-meme-year").textContent = `${meme.year}年`;
    document.getElementById("modal-meme-cat").textContent = CAT_LABEL.get(meme.category) || "";
    document.getElementById("modal-meme-title").textContent = meme.title;
    document.getElementById("modal-meme-sub").textContent = `${meme.reading}${meme.alias ? " · " + meme.alias : ""}`;

    document.getElementById("modal-meta-year").textContent = meme.yearLabel;
    document.getElementById("modal-meta-platform").textContent = meme.platform;
    document.getElementById("modal-meta-era").textContent = ERA_LABEL.get(meme.era) || "";

    document.getElementById("modal-tagline").textContent = meme.tagline;
    document.getElementById("modal-origin-summary").textContent = meme.originSummary;
    document.getElementById("modal-origin-detail").textContent = meme.originDetail;
    document.getElementById("modal-spread-history").textContent = meme.spreadHistory;

    const exList = document.getElementById("modal-examples");
    exList.innerHTML = (meme.examples || []).map((ex) => `<li>${escapeHtml(ex)}</li>`).join("");

    document.getElementById("modal-caution").textContent = meme.caution || "";

    const relBlock = document.getElementById("modal-related-block");
    const relList = document.getElementById("modal-related-list");
    const relatedMemes = (meme.related || []).map((rid) => MEME_BY_ID.get(rid)).filter(Boolean);
    if (relatedMemes.length > 0) {
      relBlock.hidden = false;
      relList.innerHTML = relatedMemes
        .map(
          (rm) => `
            <button type="button" class="meme-jump-chip" data-jump-id="${escapeHtml(rm.id)}">
              <span>${escapeHtml(rm.title)}</span>
              <span style="opacity:0.65;font-size:0.74rem;">(${rm.year})</span>
            </button>
          `
        )
        .join("");

      relList.querySelectorAll("[data-jump-id]").forEach((btn) => {
        btn.addEventListener("click", () => {
          openMemeModal(btn.dataset.jumpId, true);
          const dlg = document.getElementById("meme-modal-dialog");
          if (dlg) dlg.scrollTop = 0;
        });
      });
    } else {
      relBlock.hidden = true;
    }

    syncModalBookmarkButton(meme.id);
    syncModalHeeButton(meme.id);

    backdrop.hidden = false;
    document.body.style.overflow = "hidden";

    if (updateHash !== false) {
      try {
        window.history.replaceState(null, "", `#meme=${encodeURIComponent(meme.id)}`);
      } catch (_) {}
    }

    const closeBtn = document.getElementById("modal-close-btn");
    if (closeBtn) closeBtn.focus();
  }

  function closeMemeModal() {
    const backdrop = document.getElementById("meme-modal");
    if (!backdrop || backdrop.hidden) return;
    backdrop.hidden = true;
    document.body.style.overflow = "";
    state.openMemeId = null;

    if (window.location.hash.startsWith("#meme=")) {
      try {
        window.history.replaceState(null, "", window.location.pathname + window.location.search);
      } catch (_) {}
    }
  }

  function initModalEvents() {
    const backdrop = document.getElementById("meme-modal");
    const closeBtn = document.getElementById("modal-close-btn");
    const heeBtn = document.getElementById("modal-hee-btn");
    const bmBtn = document.getElementById("modal-bookmark-btn");
    const copyBtn = document.getElementById("modal-copy-link-btn");

    if (closeBtn) closeBtn.addEventListener("click", closeMemeModal);

    if (backdrop) {
      backdrop.addEventListener("click", (e) => {
        if (e.target === backdrop) closeMemeModal();
      });
    }

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeMemeModal();
    });

    if (heeBtn) {
      heeBtn.addEventListener("click", () => {
        if (!state.openMemeId) return;
        const cur = Number(state.heeCounts[state.openMemeId] || 0) + 1;
        state.heeCounts[state.openMemeId] = cur;
        saveHeeCounts();
        syncModalHeeButton(state.openMemeId);
        showToast(`へぇ〜！ (+1 / 計${cur}回)`);
      });
    }

    if (bmBtn) {
      bmBtn.addEventListener("click", () => {
        if (state.openMemeId) toggleBookmark(state.openMemeId);
      });
    }

    if (copyBtn) {
      copyBtn.addEventListener("click", () => {
        if (!state.openMemeId) return;
        const url = `${window.location.origin}${window.location.pathname}#meme=${encodeURIComponent(state.openMemeId)}`;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard
            .writeText(url)
            .then(() => showToast("解説ページのURLをコピーしました"))
            .catch(() => showToast("URLのコピーに失敗しました"));
        } else {
          showToast(url);
        }
      });
    }
  }

  /* ------------------------------------------------------------------------
     Controls Wiring
     ------------------------------------------------------------------------ */
  function initControls() {
    const searchInput = document.getElementById("search-input");
    const clearBtn = document.getElementById("search-clear-btn");
    const eraSelect = document.getElementById("era-select");
    const sortSelect = document.getElementById("sort-select");
    const resetBtn = document.getElementById("reset-filters-btn");
    const randomBtn = document.getElementById("random-meme-btn");
    const quiz5Btn = document.getElementById("quiz-mode-5");
    const quiz12Btn = document.getElementById("quiz-mode-12");

    function updateSearchUI() {
      if (clearBtn) clearBtn.hidden = !state.query;
    }

    if (searchInput) {
      searchInput.addEventListener("input", () => {
        state.query = searchInput.value;
        updateSearchUI();
        renderMemeGrid();
      });
    }

    if (clearBtn) {
      clearBtn.addEventListener("click", () => {
        state.query = "";
        if (searchInput) {
          searchInput.value = "";
          searchInput.focus();
        }
        updateSearchUI();
        renderMemeGrid();
      });
    }

    if (eraSelect) {
      eraSelect.addEventListener("change", () => {
        state.era = eraSelect.value;
        renderMemeGrid();
      });
    }

    if (sortSelect) {
      sortSelect.addEventListener("change", () => {
        state.sort = sortSelect.value;
        renderMemeGrid();
      });
    }

    document.querySelectorAll(".quick-tag-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const kw = btn.dataset.quick || "";
        state.query = kw;
        state.category = "all";
        state.era = "all";
        if (searchInput) searchInput.value = kw;
        if (eraSelect) eraSelect.value = "all";
        updateSearchUI();
        renderCategoryTabs();
        renderMemeGrid();
      });
    });

    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        state.query = "";
        state.category = "all";
        state.era = "all";
        state.sort = "featured";
        if (searchInput) searchInput.value = "";
        if (eraSelect) eraSelect.value = "all";
        if (sortSelect) sortSelect.value = "featured";
        updateSearchUI();
        renderCategoryTabs();
        renderMemeGrid();
      });
    }

    if (randomBtn) {
      randomBtn.addEventListener("click", () => {
        if (MEMES.length === 0) return;
        const picked = MEMES[Math.floor(Math.random() * MEMES.length)];
        openMemeModal(picked.id, true);
      });
    }

    if (quiz5Btn) quiz5Btn.addEventListener("click", () => startQuiz(5));
    if (quiz12Btn) quiz12Btn.addEventListener("click", () => startQuiz(12));
  }

  function checkInitialHash() {
    const hash = window.location.hash || "";
    if (hash.startsWith("#meme=")) {
      const id = decodeURIComponent(hash.slice("#meme=".length));
      if (MEME_BY_ID.has(id)) {
        openMemeModal(id, false);
      }
    }
  }

  /* ------------------------------------------------------------------------
     Bootstrap
     ------------------------------------------------------------------------ */
  function init() {
    loadLocalState();
    initThemeToggle();
    initControls();
    initModalEvents();

    const metricTotal = document.getElementById("metric-total-memes");
    if (metricTotal) metricTotal.textContent = String(MEMES.length);

    renderCategoryTabs();
    renderMemeGrid();
    renderTimeline();
    renderLineageTabs();
    renderLineageBoard();
    startQuiz(5);
    checkInitialHash();

    if (typeof window.initMemeVisitorCounter === "function") {
      window.initMemeVisitorCounter();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
