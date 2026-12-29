(function () {
  "use strict";

  const data = window.OFFICIAL_DATA;
  if (!data) {
    console.error("未找到 window.OFFICIAL_DATA，请检查 data.js。");
    return;
  }

  // 正式上线换成你的真实 Sitekey；本地调试可用 1x00000000000000000000AA
  const TURNSTILE_SITEKEY = "0x4AAAAAAHHppvmggGx3W8Ye";

  const gateOverlay = document.getElementById("securityGate");
  const gateDomain = document.getElementById("gateDomain");
  const gatePath = document.getElementById("gatePath");
  const gateLead = document.getElementById("gateLead");
  const gateStatus = document.getElementById("gateStatus");
  const gateDot = document.getElementById("gateDot");
  const gateProgress = document.getElementById("gateProgress");
  const gateTime = document.getElementById("gateTime");
  const turnstileContainer = document.getElementById("turnstile-container");
  const appRoot = document.getElementById("appRoot");

  let activeFilter = "全部";
  let turnstileWidgetId = null;
  let isUnlocked = false;

  // 显示当前域名与路径
  if (gateDomain) gateDomain.textContent = location.hostname || "localhost";
  if (gatePath) gatePath.textContent = location.pathname || "/";

  // 顶部小时间
  function updateClock() {
    if (!gateTime) return;
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    gateTime.textContent = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }
  updateClock();
  setInterval(updateClock, 1000);

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // ================= 渲染逻辑 =================
  function renderOverview() {
    const lastSyncEl = document.getElementById("lastSync");
    const overviewEl = document.getElementById("overview");
    if (lastSyncEl) lastSyncEl.textContent = data.lastSync || "--";
    if (!overviewEl) return;

    overviewEl.innerHTML = (data.overview || []).map((item) => `
      <div class="stat-card">
        <div class="label">${escapeHtml(item.label)}</div>
        <div class="value">${escapeHtml(item.value)}</div>
        <div class="note">${escapeHtml(item.note || "")}</div>
      </div>
    `).join("");
  }

  function renderProducts() {
    const productEl = document.getElementById("productList");
    if (!productEl) return;

    productEl.innerHTML = (data.products || []).map((p) => `
      <article class="product-card">
        <h3>
          ${escapeHtml(p.name)}
          <span class="badge">${escapeHtml(p.version)}</span>
        </h3>
        <p class="meta">最后更新：${escapeHtml(p.updated)}</p>
        <p class="meta">状态：${escapeHtml(p.status)}</p>
        <ul class="spec-list">
          ${(p.specs || []).map((s) => `<li>${escapeHtml(s)}</li>`).join("")}
        </ul>
      </article>
    `).join("");
  }

  function renderChart() {
    const chartEl = document.getElementById("annualChart");
    const highlightsEl = document.getElementById("annualHighlights");
    if (!chartEl || !highlightsEl) return;

    const months = (data.annualReport && data.annualReport.months) || [];
    const maxUsers = Math.max(1, ...months.map((m) => Number(m.users) || 0));

    chartEl.innerHTML = months.map((m) => {
      const users = Number(m.users) || 0;
      const heightPct = Math.max(4, Math.round((users / maxUsers) * 100));
      return `
        <div class="bar-wrap" title="${escapeHtml(m.month)}: ${users}">
          <span class="bar-val">${users}</span>
          <div class="bar" style="height:${heightPct}%"></div>
          <span class="bar-label">${escapeHtml(m.month)}</span>
        </div>
      `;
    }).join("");

    highlightsEl.innerHTML =
      ((data.annualReport && data.annualReport.highlights) || [])
        .map((h) => `<li>${escapeHtml(h)}</li>`)
        .join("");
  }

  function renderFeedbacks() {
    const listEl = document.getElementById("feedbackList");
    if (!listEl) return;

    const all = data.feedbacks || [];
    const list = activeFilter === "全部"
      ? all
      : all.filter((f) => f.product === activeFilter);

    listEl.innerHTML = list.map((f) => {
      const rating = Math.max(0, Math.min(5, Number(f.rating) || 0));
      const stars = "★".repeat(rating) + "☆".repeat(5 - rating);
      return `
        <div class="feedback-item">
          <div class="feedback-top">
            <span>${escapeHtml(f.date)} · ${escapeHtml(f.product)}</span>
            <span>评分：${stars}</span>
          </div>
          <div class="feedback-content">${escapeHtml(f.content)}</div>
          <div class="feedback-tags">
            ${(f.tags || []).map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join("")}
          </div>
        </div>
      `;
    }).join("");
  }

  function renderFilters() {
    const filtersEl = document.getElementById("feedbackFilters");
    if (!filtersEl) return;

    const products = ["全部", ...new Set((data.feedbacks || []).map((f) => f.product))];
    filtersEl.innerHTML = products.map((p) => `
      <button type="button" class="filter-btn ${p === activeFilter ? "active" : ""}" data-filter="${escapeHtml(p)}">
        ${escapeHtml(p)}
      </button>
    `).join("");

    filtersEl.querySelectorAll("button").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeFilter = btn.dataset.filter || "全部";
        renderFilters();
        renderFeedbacks();
      });
    });
  }

  function renderAll() {
    renderOverview();
    renderProducts();
    renderChart();
    renderFilters();
    renderFeedbacks();
  }

  // ================= 门卫状态 =================
  function setGateStatus(text, state) {
    if (gateStatus) gateStatus.textContent = text;
    if (!gateDot) return;

    gateDot.classList.remove("is-ok", "is-wait", "is-error");
    if (state === "ok") gateDot.classList.add("is-ok");
    else if (state === "wait") gateDot.classList.add("is-wait");
    else if (state === "error") gateDot.classList.add("is-error");
  }

  function showGate(message) {
    isUnlocked = false;
    if (!gateOverlay) return;
    gateOverlay.classList.remove("is-leaving");
    if (appRoot) appRoot.classList.add("app-hidden");
    if (gateProgress) gateProgress.hidden = true;
    setGateStatus(message || "等待验证...", "wait");
  }

  function passGate() {
    if (isUnlocked) return;
    isUnlocked = true;

    const host = location.hostname || "localhost";
    setGateStatus(`验证成功。等待 ${host} 响应...`, "ok");
    if (gateLead) gateLead.textContent = "访问凭证已签发，正在获取官方数据。";
    if (gateProgress) gateProgress.hidden = false;

    // 模拟“等待源站响应”的短延迟，更像门卫放行
    setTimeout(() => {
      renderAll();
      if (gateOverlay) gateOverlay.classList.add("is-leaving");
      if (appRoot) appRoot.classList.remove("app-hidden");
    }, 780);
  }

  // ================= Turnstile =================
  function onTurnstileSuccess(token) {
    console.log("Turnstile token:", token);
    passGate();
  }

  function onTurnstileError(errorCode) {
    console.error("Turnstile error:", errorCode);
    setGateStatus("环境校验失败，请刷新重试。", "error");
  }

  function onTurnstileExpired() {
    setGateStatus("验证已过期，请重新验证。", "wait");
    if (window.turnstile && turnstileWidgetId !== null) {
      try {
        window.turnstile.reset(turnstileWidgetId);
      } catch (err) {
        console.warn("Turnstile reset failed:", err);
      }
    }
  }

  function initTurnstile() {
    if (!window.turnstile || !turnstileContainer) return false;
    if (turnstileWidgetId !== null) return true;

    try {
      turnstileWidgetId = window.turnstile.render(turnstileContainer, {
        sitekey: TURNSTILE_SITEKEY,
        theme: "dark",          // 暗色门卫里更协调
        language: "zh-cn",
        callback: onTurnstileSuccess,
        "error-callback": onTurnstileError,
        "expired-callback": onTurnstileExpired
      });

      setGateStatus("等待完成人机验证...", "wait");
      return true;
    } catch (err) {
      console.error("Turnstile render failed:", err);
      setGateStatus("验证组件渲染失败，请检查 Sitekey 或网络。", "error");
      return false;
    }
  }

  window.onTurnstileReady = function () {
    initTurnstile();
  };

  // ================= 启动 =================
  function boot() {
    showGate("等待完成人机验证...");

    if (window.turnstile) {
      initTurnstile();
      return;
    }

    let attempts = 0;
    const timer = setInterval(() => {
      attempts += 1;
      if (window.turnstile) {
        clearInterval(timer);
        initTurnstile();
      } else if (attempts >= 30) {
        clearInterval(timer);
        setGateStatus("验证组件加载超时，请检查网络后刷新。", "error");
      }
    }, 300);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
