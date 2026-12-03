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
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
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
    return val && String(val).trim() ? String(val).trim() : fullMatch;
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
  try {
    localStorage.setItem(STORAGE_KEYS.THEME, state.theme);
  } catch {
    // ignore storage errors
  }
  const btn = document.getElementById("themeToggleBtn");
  if (btn) {
    btn.textContent = state.theme === "light" ? "🌙" : "☀️";
  }
}

function switchTab(targetId) {
  const validTabs = ["view-library", "view-create", "view-favorites"];
  const nextTab = validTabs.includes(targetId) ? targetId : "view-library";
  state.activeTab = nextTab;

  document.querySelectorAll(".tab-view").forEach((sec) => {
    sec.classList.toggle("active", sec.id === nextTab);
  });

  document.querySelectorAll(".nav-btn").forEach((btn) => {
    const btnTarget = btn.dataset.target || btn.getAttribute("data-target");
    btn.classList.toggle("active", btnTarget === nextTab);
  });

  window.scrollTo({ top: 0, behavior: "smooth" });
  renderCurrentView();
}

function getCategories() {
  const all = getAllPrompts();
  const cats = new Set(["All"]);
  all.forEach((p) => {
    if (p && p.category) cats.add(String(p.category).trim());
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
  const list = getAllPrompts().filter((item) => {
    if (!item) return false;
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

  if (!q) return list;

  // সার্চ কুয়েরি মিললে যেগুলোতে কুয়েরি বেশি সামঞ্জস্যপূর্ণ সেগুলোকে ওপরে সাজানো
  return [...list].sort((a, b) => {
    const aTitle = String(a.title || "").toLowerCase().includes(q) ? 0 : 1;
    const bTitle = String(b.title || "").toLowerCase().includes(q) ? 0 : 1;
    return aTitle - bTitle;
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
  const favItems = getAllPrompts().filter((p) => state.favorites.includes(p.id));
  const customBadge = document.getElementById("customCountBadge");
  const favBadge = document.getElementById("favCountBadge");
  if (customBadge) customBadge.textContent = String(state.customPrompts.length);
  if (favBadge) favBadge.textContent = String(favItems.length);

  renderCategoryChips();
  if (state.activeTab === "view-library") {
    renderPromptLibrary();
  } else if (state.activeTab === "view-create") {
    renderCreateView();
  } else if (state.activeTab === "view-favorites") {
    renderFavoritesView();
  }
}

function openFormatterModal(promptItem) {
  state.modalPrompt = promptItem;
  state.modalVars = {};

  const modal = document.getElementById("formatterModal");
  const titleEl = document.getElementById("modalTitle");
  const fieldsEl = document.getElementById("modalFields");
  const previewEl = document.getElementById("modalPreview");

  if (!modal) {
    copyText(promptItem.template || "", "Prompt copied!");
    return;
  }

  if (titleEl) titleEl.textContent = promptItem.title || "Format Prompt";
  const vars = extractVariables(promptItem.template || "");

  if (fieldsEl) {
    fieldsEl.innerHTML = "";
    vars.forEach((v) => {
      const wrap = document.createElement("div");
      wrap.className = "modal-field";
      const label = document.createElement("label");
      label.textContent = v;
      const input = document.createElement("input");
      input.type = "text";
      input.placeholder = v;
      input.addEventListener("input", () => {
        state.modalVars[v] = input.value;
        if (previewEl) {
          previewEl.textContent = formatTemplateText(promptItem.template || "", state.modalVars);
        }
      });
      wrap.appendChild(label);
      wrap.appendChild(input);
      fieldsEl.appendChild(wrap);
    });
  }

  if (previewEl) {
    previewEl.textContent = formatTemplateText(promptItem.template || "", state.modalVars);
  }

  modal.classList.remove("hidden");
}

function closeFormatterModal() {
  const modal = document.getElementById("formatterModal");
  if (modal) modal.classList.add("hidden");
  state.modalPrompt = null;
  state.modalVars = {};
}

function bindEvents() {
  // সার্চ ইনপুট (সাধারণ ID ও fallback সাপোর্টসহ)
  const searchInput =
    document.getElementById("searchInput") ||
    document.querySelector('input[type="search"]') ||
    document.querySelector('input[placeholder*="খুঁজুন"]') ||
    document.querySelector('input[placeholder*="Search"]');

  if (searchInput) {
    const handleSearch = () => {
      state.searchQuery = searchInput.value || "";
      if (state.activeTab !== "view-library") {
        switchTab("view-library");
      } else {
        renderPromptLibrary();
      }
    };
    searchInput.addEventListener("input", handleSearch);
    searchInput.addEventListener("keyup", handleSearch);
    searchInput.addEventListener("search", handleSearch);
  }

  // বটম নেভিগেশন বাটনসমূহ (Library, Create, Favorites)
  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      let target = btn.dataset.target || btn.getAttribute("data-target");
      if (!target) {
        const txt = (btn.textContent || "").toLowerCase();
        if (txt.includes("create")) target = "view-create";
        else if (txt.includes("favorite") || txt.includes("ফেভারিট")) target = "view-favorites";
        else target = "view-library";
      }
      switchTab(target);
    });
  });

  // কার্ড বা হিরো সেকশনের ভেতরে Library / Create / Favorites শর্টকাট বাটন থাকলে
  document.querySelectorAll("[data-go-tab]").forEach((el) => {
    el.addEventListener("click", (e) => {
      e.preventDefault();
      const target = el.getAttribute("data-go-tab");
      if (target) switchTab(target);
    });
  });

  // থিম টগল বাটন
  const themeBtn = document.getElementById("themeToggleBtn");
  if (themeBtn) {
    themeBtn.addEventListener("click", () => {
      applyTheme(state.theme === "dark" ? "light" : "dark");
    });
  }

  // কাস্টম প্রম্পট তৈরির ফর্ম
  const createForm = document.getElementById("createPromptForm");
  if (createForm) {
    createForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const titleInput = document.getElementById("customTitle");
      const catInput = document.getElementById("customCategory");
      const tagsInput = document.getElementById("customTags");
      const tplInput = document.getElementById("customTemplate");

      const title = titleInput ? titleInput.value.trim() : "";
      const category = catInput && catInput.value.trim() ? catInput.value.trim() : "Custom";
      const template = tplInput ? tplInput.value.trim() : "";
      const tags = tagsInput
        ? tagsInput.value
            .split(",")
            .map((t) => t.replace(/^#/, "").trim())
            .filter(Boolean)
        : [];

      if (!title || !template) {
        showToast("শিরোনাম ও প্রম্পট লিখুন");
        return;
      }

      const newPrompt = {
        id: `custom_${Date.now()}`,
        title,
        category,
        tags,
        template
      };

      state.customPrompts.unshift(newPrompt);
      saveJson(STORAGE_KEYS.CUSTOM_PROMPTS, state.customPrompts);
      createForm.reset();
      showToast("টেমপ্লেট সেভ হয়েছে!");
      renderCreateView();
    });
  }

  // ফরম্যাটার মোডাল বাটনসমূহ
  const closeModalBtn = document.getElementById("closeModalBtn");
  if (closeModalBtn) {
    closeModalBtn.addEventListener("click", closeFormatterModal);
  }

  const copyFormattedBtn = document.getElementById("copyFormattedBtn");
  if (copyFormattedBtn) {
    copyFormattedBtn.addEventListener("click", () => {
      if (!state.modalPrompt) return;
      const finalText = formatTemplateText(state.modalPrompt.template || "", state.modalVars);
      copyText(finalText, "Formatted prompt copied!");
    });
  }
}

document.addEventListener("DOMContentLoaded", () => {
  applyTheme(state.theme);
  bindEvents();
  switchTab(state.activeTab);
});
