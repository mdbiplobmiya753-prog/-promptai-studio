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
    // ignore storage errors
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

// index.html-এর ইনলাইন স্ক্রিপ্ট থেকে তৈরি হওয়া বইয়ের ও একাদশ শ্রেণির পৃষ্ঠাগুলো সংগ্রহ
function getEmbeddedPagePrompts() {
  const extra = [];
  const pageCards = document.querySelectorAll(".pdf-prompt-page, .mentor-prompt-page");
  pageCards.forEach((card, index) => {
    const titleEl = card.querySelector("h3");
    const badges = card.querySelectorAll("span");
    const divs = card.querySelectorAll("div");
    const title = titleEl ? titleEl.textContent.trim() : `Prompt ${index + 1}`;
    const category = badges[1] ? badges[1].textContent.trim() : "Master Guide";
    const meta = badges[0] ? badges[0].textContent.trim() : "";
    let promptText = "";

    for (const d of divs) {
      if (d.style && d.style.whiteSpace === "pre-line") {
        promptText = d.textContent.trim();
        break;
      }
    }

    if (title && promptText) {
      extra.push({
        id: `embedded_page_${index}`,
        title,
        category,
        tags: meta ? [meta] : [],
        template: promptText
      });
    }
  });
  return extra;
}

function getAllPrompts() {
  const base = Array.isArray(window.PROMPTS_DATA) ? window.PROMPTS_DATA : [];
  const embedded = getEmbeddedPagePrompts();
  return [...state.customPrompts, ...base, ...embedded];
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
    // ignore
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
    btn.classList.toggle("active", btn.dataset.target === nextTab);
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

  const q = state.searchQuery.trim();
  const clearBtn = document.getElementById("clearSearchBtn");
  if (clearBtn) {
    clearBtn.classList.toggle("hidden", q.length === 0);
  }

  // সার্চ চলার সময় নিচের অতিরিক্ত স্ট্যাটিক সেকশন লুকিয়ে রাখা যাতে ম্যাচ হওয়া প্রম্পট ওপরে থাকে
  const pdfSection = document.getElementById("pdfPromptPagesSection");
  const mentorSection = document.getElementById("class11MentorPagesSection");
  const hideStaticSections = q.length > 0 || state.selectedCategory !== "All";
  if (pdfSection) pdfSection.style.display = hideStaticSections ? "none" : "flex";
  if (mentorSection) mentorSection.style.display = hideStaticSections ? "none" : "flex";

  // শুধু সার্চ বা ক্যাটাগরি ফিল্টার চালু থাকলে #promptList-এ ম্যাচ হওয়া কার্ডগুলো দেখাবে
  list.innerHTML = "";
  if (!hideStaticSections) {
    const baseOnly = [...state.customPrompts, ...(Array.isArray(window.PROMPTS_DATA) ? window.PROMPTS_DATA : [])];
    baseOnly.forEach((item) => list.appendChild(createPromptCard(item)));
    return;
  }

  const items = filterPrompts();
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

function updateModalOutput() {
  if (!state.modalPrompt) return;
  const outputEl = document.getElementById("formattedOutput");
  const charLabel = document.getElementById("charCountLabel");
  const finalText = formatTemplateText(state.modalPrompt.template || "", state.modalVars);
  if (outputEl) outputEl.textContent = finalText;
  if (charLabel) charLabel.textContent = `${finalText.length} chars`;
}

function openFormatterModal(promptItem) {
  state.modalPrompt = promptItem;
  state.modalVars = {};

  const modal = document.getElementById("formatterModal");
  const catEl = document.getElementById("modalCategory");
  const titleEl = document.getElementById("modalTitle");
  const fieldsEl = document.getElementById("variableInputsContainer");

  if (!modal) {
    copyText(promptItem.template || "", "Prompt copied!");
    return;
  }

  if (catEl) catEl.textContent = promptItem.category || "Template";
  if (titleEl) titleEl.textContent = promptItem.title || "Use Template";

  const vars = extractVariables(promptItem.template || "");
  if (fieldsEl) {
    fieldsEl.innerHTML = "";
    vars.forEach((v) => {
      const wrap = document.createElement("div");
      wrap.className = "modal-field";
      const label = document.createElement("label");
      label.className = "field-label";
      label.textContent = v;
      const input = document.createElement("input");
      input.className = "field-input";
      input.type = "text";
      input.placeholder = v;
      input.addEventListener("input", () => {
        state.modalVars[v] = input.value;
        updateModalOutput();
      });
      wrap.appendChild(label);
      wrap.appendChild(input);
      fieldsEl.appendChild(wrap);
    });
  }

  updateModalOutput();
  modal.classList.remove("hidden");
}

function closeFormatterModal() {
  const modal = document.getElementById("formatterModal");
  if (modal) modal.classList.add("hidden");
  state.modalPrompt = null;
  state.modalVars = {};
}

function bindEvents() {
  const searchInput = document.getElementById("searchInput");
  const clearSearchBtn = document.getElementById("clearSearchBtn");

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

  if (clearSearchBtn && searchInput) {
    clearSearchBtn.addEventListener("click", () => {
      searchInput.value = "";
      state.searchQuery = "";
      renderPromptLibrary();
      searchInput.focus();
    });
  }

  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      switchTab(btn.dataset.target || "view-library");
    });
  });

  const themeBtn = document.getElementById("themeToggleBtn");
  if (themeBtn) {
    themeBtn.addEventListener("click", () => {
      applyTheme(state.theme === "dark" ? "light" : "dark");
    });
  }

  const saveCustomBtn = document.getElementById("saveCustomBtn");
  if (saveCustomBtn) {
    saveCustomBtn.addEventListener("click", () => {
      const titleInput = document.getElementById("customTitle");
      const catInput = document.getElementById("customCategory");
      const tplInput = document.getElementById("customTemplate");

      const title = titleInput ? titleInput.value.trim() : "";
      const category = catInput && catInput.value.trim() ? catInput.value.trim() : "Custom";
      const template = tplInput ? tplInput.value.trim() : "";

      if (!title || !template) {
        showToast("শিরোনাম ও প্রম্পট লিখুন");
        return;
      }

      const newPrompt = {
        id: `custom_${Date.now()}`,
        title,
        category,
        tags: [],
        template
      };

      state.customPrompts.unshift(newPrompt);
      saveJson(STORAGE_KEYS.CUSTOM_PROMPTS, state.customPrompts);
      if (titleInput) titleInput.value = "";
      if (tplInput) tplInput.value = "";
      showToast("টেমপ্লেট সেভ হয়েছে!");
      renderCreateView();
    });
  }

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

  const shareFormattedBtn = document.getElementById("shareFormattedBtn");
  if (shareFormattedBtn) {
    shareFormattedBtn.addEventListener("click", async () => {
      if (!state.modalPrompt) return;
      const finalText = formatTemplateText(state.modalPrompt.template || "", state.modalVars);
      if (navigator.share) {
        try {
          await navigator.share({ title: state.modalPrompt.title || "PromptAI", text: finalText });
          return;
        } catch {
          // fallback to copy
        }
      }
      copyText(finalText, "Copied to share!");
    });
  }
}

document.addEventListener("DOMContentLoaded", () => {
  applyTheme(state.theme);
  bindEvents();
  // ইনলাইন স্ক্রিপ্টগুলো DOM-এ কার্ড বসানোর পর প্রাথমিক ভিউ রেন্ডার
  setTimeout(() => {
    switchTab(state.activeTab);
  }, 0);
});
