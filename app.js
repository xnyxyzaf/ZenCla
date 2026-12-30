(function () {
  "use strict";

  const data = window.OFFICIAL_DATA;
  if (!data) {
    console.error("未找到 window.OFFICIAL_DATA，请检查 data.js。");
    return;
  }

  // 正式上线换成 Cloudflare Turnstile 后台给 xnyxyzaf.github.io 的 Sitekey
  const TURNSTILE_SITEKEY = "1x00000000000000000000AA";

  const turnstileContainer = document.getElementById("turnstile-container");
  const gateStatus = document.getElementById("gateStatus");
  const gateDot = document.getElementById("gateDot");
  const dashboardContent = document.getElementById("dashboardContent");
  const lastSyncEl = document.getElementById("lastSync");

  let activeFilter = "全部";
  let turnstileWidgetId = null;
  let isUnlocked = false;

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function setStatus(text, state) {
    if (gateStatus) gateStatus.textContent = text;
    if (!gateDot) return;
    gateDot.className = "dot" + (state ? " " + state : "");
  }

  // ===== 顶部三栏卡片 =====
  function renderFeatureCards() {
    const wrap = document.getElementById("overviewCards");
    if (!wrap) return;

    const products = data.products || [];
    const latest = products[0] || { version: "v0.0", updated: "--" };
    const feedbacks = data.feedbacks || [];
    const avgRating = feedbacks.length
      ? (feedbacks.reduce((s, f) => s + (Number(f.rating) || 0), 0) / feedbacks.length).toFixed(1)
      : "--";
    const totalUsers = (data.overview && data.overview[0] && data.overview[0].value) || "--";

    wrap.innerHTML = `
      <article class="f-card">
        <div class="f-cover c1"><span class="big">2026</span></div>
        <div class="f-body">
          <h3>近一年年度报告</h3>
          <p>累计用户基数：${escapeHtml(totalUsers)}。记录发布节奏与训练进度。</p>
          <a class="f-link" href="#annual">查看年度报告 →</a>
        </div>
      </article>

      <article class="f-card">
        <div class="f-cover c2"><span class="big">${escapeHtml(latest.version)}</span></div>
        <div class="f-body">
          <h3>产品规格与版本</h3>
          <p>NesTim · Zode · RoZen 当前版本与最后更新时间。</p>
          <a class="f-link" href="#products">查看产品规格 →</a>
        </div>
      </article>

      <article class="f-card">
        <div class="f-cover c3"><span class="big">${escapeHtml(avgRating)}★</span></div>
        <div class="f-body">
          <h3>近一年用户反馈</h3>
          <p>共 ${feedbacks.length} 条公开反馈，平均评分 ${escapeHtml(avgRating)}。</p>
          <a class="f-link" href="#feedback">查看用户反馈 →</a>
        </div>
      </article>
    `;
  }

  // ===== 数据区渲染 =====
  function renderOverview() {
    if (lastSyncEl) lastSyncEl.textContent = data.lastSync || "--";
    const grid = document.getElementById("overviewGrid");
    if (!grid) return;

    grid.innerHTML = (data.overview || []).map((item) => `
      <div class="stat-card">
        <div class="label">${escapeHtml(item.label)}</div>
        <div class="value">${escapeHtml(item.value)}</div>
        <div class="note">${escapeHtml(item.note || "")}</div>
      </div>
    `).join("");
  }

  function renderProducts() {
    const el = document.getElementById("productList");
    if (!el) return;

    el.innerHTML = (data.products || []).map((p) => `
      <article class="product-card">
        <h3>${escapeHtml(p.name)} <span class="badge">${escapeHtml(p.version)}</span></h3>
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

  // ===== Turnstile =====
  function unlockDashboard() {
    if (isUnlocked) return;
    isUnlocked = true;

    setStatus("验证成功，正在加载官方数据...", "ok");
    dashboardContent.classList.remove("dashboard-locked");
    renderAll();
  }

  function onTurnstileSuccess(token) {
    console.log("Turnstile token:", token);
    unlockDashboard();
  }

  function onTurnstileError(code) {
    console.error("Turnstile error:", code);
    setStatus("验证失败，请刷新重试。", "error");
  }

  function onTurnstileExpired() {
    setStatus("验证已过期，请重新验证。", "wait");
    if (window.turnstile && turnstileWidgetId !== null) {
      try {
        window.turnstile.reset(turnstileWidgetId);
      } catch (e) {
        console.warn(e);
      }
    }
  }

  function initTurnstile() {
    if (!window.turnstile || !turnstileContainer) return false;
    if (turnstileWidgetId !== null) return true;

    try {
      turnstileWidgetId = window.turnstile.render(turnstileContainer, {
        sitekey: TURNSTILE_SITEKEY,
        theme: "light",
        language: "zh-cn",
        callback: onTurnstileSuccess,
        "error-callback": onTurnstileError,
        "expired-callback": onTurnstileExpired
      });
      setStatus("等待完成人机验证...", "wait");
      return true;
    } catch (err) {
      console.error(err);
      setStatus("验证组件渲染失败，请检查 Sitekey 或网络。", "error");
      return false;
    }
  }

  window.onTurnstileReady = function () {
    initTurnstile();
  };

  function boot() {
    renderFeatureCards();
    renderOverview();
    renderProducts();
    renderChart();
    renderFilters();
    renderFeedbacks();
    setStatus("等待完成人机验证...", "wait");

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
        setStatus("验证组件加载超时，请检查网络后刷新。", "error");
      }
    }, 300);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
