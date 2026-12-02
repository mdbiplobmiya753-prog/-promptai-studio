const STORAGE_KEYS = {
  FAVORITES: "promptai_favorites_v1",
  CUSTOM_PROMPTS: "promptai_custom_prompts_v1",
  THEME: "promptai_theme_v1"
};

const state = {
  activeTab: "view-library",
  selectedCategory: "All",
  searchQuery: "",
  favorites: loadJson(STORAGE_KEYS.FAVORITES, []),
  customPrompts: loadJson(STORAGE_KEYS.CUSTOM_PROMPTS, []),
  theme: localStorage.getItem(STORAGE_KEYS.THEME) || "dark",
  modalPrompt: null,
  modalVars: {}
};

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function saveJson(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function showToast(message) {
  const toast = document.getElementById("toast");
  if (!toast) return;
  toast.textContent = message;
  toast.classList.remove("hidden");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    toast.classList.add("hidden");
  }, 1900);
}

function getAllPrompts() {
  const base = Array.isArray(window.PROMPTS_DATA) ? window.PROMPTS_DATA : [];
  return [...state.customPrompts, ...base];
}

function extractVariables(templateText) {
  const matches = [...String(templateText || "").matchAll(/\[([^\[\]]+)\]/g)];
  const seen = new Set();
  const vars = [];
  for (const m of matches) {
    const key = m[1].trim();
    if (key && !seen.has(key)) {
      seen.add(key);
      vars.push(key);
    }
  }
  return vars;
}

function formatTemplateText(templateText, valuesObj) {
  return String(templateText || "").replace(/\[([^\[\]]+)\]/g, (fullMatch, inner) => {
    const key = inner.trim();
    const val = valuesObj[key];
    return val && val.trim() ? val.trim() : fullMatch;
  });
}

function escapeHtml(str) {
  return String(str || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function renderHighlightedPrompt(text) {
  const safe = escapeHtml(text);
  return safe.replace(/\[([^\[\]]+)\]/g, (_, inner) => {
    return `<span class="bracket-pill">[${inner}]</span>`;
  });
}

async function copyText(text, successMsg = "Copied!") {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.focus();
      area.select();
      document.execCommand("copy");
      document.body.removeChild(area);
    }
    showToast(successMsg);
  } catch {
    showToast("Copy failed");
  }
}

function applyTheme(theme) {
  state.theme = theme === "light" ? "light" : "dark";
  document.body.classList.toggle("light-theme", state.theme === "light");
  localStorage.setItem(STORAGE_KEYS.THEME, state.theme);
  const btn = document.getElementById("themeToggleBtn");
  if (btn) {
    btn.textContent = state.theme === "light" ? "🌙" : "☀️";
  }
}

function switchTab(targetId) {
  state.activeTab = targetId;
  document.querySelectorAll(".tab-view").forEach((sec) => {
    sec.classList.toggle("active", sec.id === targetId);
  });
  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.target === targetId);
  });
  window.scrollTo({ top: 0, behavior: "smooth" });
  renderCurrentView();
}

function getCategories() {
  const all = getAllPrompts();
  const cats = new Set(["All"]);
  all.forEach((p) => {
    if (p.category) cats.add(p.category);
  });
  return [...cats];
}

function renderCategoryChips() {
  const container = document.getElementById("categoryChips");
  if (!container) return;
  const categories = getCategories();
  if (!categories.includes(state.selectedCategory)) {
    state.selectedCategory = "All";
  }
  container.innerHTML = "";
  categories.forEach((cat) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `chip${state.selectedCategory === cat ? " active" : ""}`;
    btn.textContent = cat;
    btn.addEventListener("click", () => {
      state.selectedCategory = cat;
      renderCategoryChips();
      renderPromptLibrary();
    });
    container.appendChild(btn);
  });
}

function filterPrompts() {
  const q = state.searchQuery.trim().toLowerCase();
  return getAllPrompts().filter((item) => {
    const catMatch = state.selectedCategory === "All" || item.category === state.selectedCategory;
    if (!catMatch) return false;
    if (!q) return true;
    const hay = [
      item.title || "",
      item.category || "",
      item.template || "",
      Array.isArray(item.tags) ? item.tags.join(" ") : ""
    ]
      .join(" ")
      .toLowerCase();
    return hay.includes(q);
  });
}

function toggleFavorite(id) {
  const idx = state.favorites.indexOf(id);
  if (idx >= 0) {
    state.favorites.splice(idx, 1);
    showToast("Removed from Favorites");
  } else {
    state.favorites.push(id);
    showToast("Saved to Favorites");
  }
  saveJson(STORAGE_KEYS.FAVORITES, state.favorites);
  renderCurrentView();
}

function deleteCustomPrompt(id) {
  state.customPrompts = state.customPrompts.filter((p) => p.id !== id);
  state.favorites = state.favorites.filter((fid) => fid !== id);
  saveJson(STORAGE_KEYS.CUSTOM_PROMPTS, state.customPrompts);
  saveJson(STORAGE_KEYS.FAVORITES, state.favorites);
  showToast("Deleted");
  renderCurrentView();
}

function createPromptCard(item, options = {}) {
  const { showDelete = false } = options;
  const isFav = state.favorites.includes(item.id);
  const tagsLine = Array.isArray(item.tags) && item.tags.length
    ? item.tags.map((t) => `#${t}`).join(" ")
    : "";

  const card = document.createElement("article");
  card.className = "prompt-card";
  card.innerHTML = `
    <div class="card-top">
      <div>
        <span class="mini-tag">${escapeHtml(item.category || "General")}</span>
        <h3 class="prompt-title">${escapeHtml(item.title || "Untitled")}</h3>
      </div>
      <button class="fav-btn${isFav ? " active" : ""}" type="button" aria-label="Favorite">
        ${isFav ? "★" : "☆"}
      </button>
    </div>
    <div class="prompt-preview">${renderHighlightedPrompt(item.template || "")}</div>
    ${tagsLine ? `<span class="tags-text">${escapeHtml(tagsLine)}</span>` : ""}
    <div class="card-footer">
      <div class="card-actions">
        <button class="small-btn primary use-btn" type="button">⚡ Use</button>
        <button class="small-btn copy-btn" type="button">📋 Copy</button>
        ${showDelete ? `<button class="small-btn danger del-btn" type="button">🗑️ Delete</button>` : ""}
      </div>
    </div>
  `;

  card.querySelector(".fav-btn").addEventListener("click", () => toggleFavorite(item.id));
  card.querySelector(".use-btn").addEventListener("click", () => openFormatterModal(item));
  card.querySelector(".copy-btn").addEventListener("click", () => {
    copyText(item.template || "", "Prompt copied!");
  });

  const delBtn = card.querySelector(".del-btn");
  if (delBtn) {
    delBtn.addEventListener("click", () => deleteCustomPrompt(item.id));
  }

  return card;
}

function renderPromptLibrary() {
  const list = document.getElementById("promptList");
  if (!list) return;
  const items = filterPrompts();
  list.innerHTML = "";

  if (!items.length) {
    list.innerHTML = `<div class="empty-state">কোনো প্রম্পট বা ক্যাপশন পাওয়া যায়নি।</div>`;
    return;
  }

  items.forEach((item) => list.appendChild(createPromptCard(item)));
}

function renderCreateView() {
  const list = document.getElementById("customList");
  const badge = document.getElementById("customCountBadge");
  if (badge) badge.textContent = String(state.customPrompts.length);
  if (!list) return;

  list.innerHTML = "";
  if (!state.customPrompts.length) {
    list.innerHTML = `<div class="empty-state">এখনো কোনো কাস্টম টেমপ্লেট তৈরি করা হয়নি।</div>`;
    return;
  }

  state.customPrompts.forEach((item) => {
    list.appendChild(createPromptCard(item, { showDelete: true }));
  });
}

function renderFavoritesView() {
  const list = document.getElementById("favoritesList");
  const badge = document.getElementById("favCountBadge");
  const favItems = getAllPrompts().filter((p) => state.favorites.includes(p.id));
  if (badge) badge.textContent = String(favItems.length);
  if (!list) return;

  list.innerHTML = "";
  if (!favItems.length) {
    list.innerHTML = `<div class="empty-state">ফেভারিটে এখনো কিছু যোগ করা হয়নি। কার্ডের ☆ বাটনে চাপ দিন।</div>`;
    return;
  }

  favItems.forEach((item) => list.appendChild(createPromptCard(item)));
}

function renderCurrentView() {
  renderCategoryChips();
  if (state.activeTab === "view-library") {
    renderPromptLibrary();
  } else if (state.activeTab === "view-create") {
    renderCreateView();
  } else if (state.activeTab ===
