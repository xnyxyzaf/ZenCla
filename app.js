(function () {
  "use strict";

  const data = window.OFFICIAL_DATA;
  if (!data) {
    console.error("未找到 window.OFFICIAL_DATA，请检查 data.js 是否先于 app.js 加载。");
    return;
  }

  // =========================================================
  // 1. 配置区
  // =========================================================
  // 本地/首次调试可用官方永远通过的测试 Sitekey：
  // 1x00000000000000000000AA
  // 正式上线后替换成 Cloudflare Turnstile 控制台里的真实 Sitekey。
  const TURNSTILE_SITEKEY = "0x4AAAAAAHHppvmggGx3W8Ye";

  // =========================================================
  // 2. DOM 与状态
  // =========================================================
  const gatePanel = document.getElementById("gatePanel");
  const gateStatus = document.getElementById("gateStatus");
  const turnstileContainer = document.getElementById("turnstile-container");
  const dashboardContent = document.getElementById("dashboardContent");

  let activeFilter = "全部";
  let turnstileWidgetId = null;
  let isUnlocked = false;

  // =========================================================
  // 3. 基础工具
  // =========================================================
  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // =========================================================
  // 4. 动态渲染
  // =========================================================
  function renderOverview() {
    const lastSyncEl = document.getElementById("lastSync");
    const overviewEl = document.getElementById("overview");

    if (lastSyncEl) {
      lastSyncEl.textContent = data.lastSync || "--";
    }

    if (!overviewEl) return;

    overviewEl.innerHTML = (data.overview || [])
      .map(
        (item) => `
          <div class="stat-card">
            <div class="label">${escapeHtml(item.label)}</div>
            <div class="value">${escapeHtml(item.value)}</div>
            <div class="note">${escapeHtml(item.note || "")}</div>
          </div>
        `
      )
      .join("");
  }

  function renderProducts() {
    const productEl = document.getElementById("productList");
    if (!productEl) return;

    productEl.innerHTML = (data.products || [])
      .map(
        (p) => `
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
        `
      )
      .join("");
  }

  function renderChart() {
    const chartEl = document.getElementById("annualChart");
    const highlightsEl = document.getElementById("annualHighlights");
    if (!chartEl || !highlightsEl) return;

    const months = (data.annualReport && data.annualReport.months) || [];
    const maxUsers = Math.max(1, ...months.map((m) => Number(m.users) || 0));

    chartEl.innerHTML = months
      .map((m) => {
        const users = Number(m.users) || 0;
        const heightPct = Math.max(4, Math.round((users / maxUsers) * 100));
        return `
          <div class="bar-wrap" title="${escapeHtml(m.month)}: ${users}">
            <span class="bar-val">${users}</span>
            <div class="bar" style="height:${heightPct}%"></div>
            <span class="bar-label">${escapeHtml(m.month)}</span>
          </div>
        `;
      })
      .join("");

    highlightsEl.innerHTML = ((data.annualReport && data.annualReport.highlights) || [])
      .map((h) => `<li>${escapeHtml(h)}</li>`)
      .join("");
  }

  function renderFeedbacks() {
    const listEl = document.getElementById("feedbackList");
    if (!listEl) return;

    const all = data.feedbacks || [];
    const list =
      activeFilter === "全部"
        ? all
        : all.filter((f) => f.product === activeFilter);

    listEl.innerHTML = list
      .map((f) => {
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
              ${(f.tags || [])
                .map((t) => `<span class="tag">${escapeHtml(t)}</span>`)
                .join("")}
            </div>
          </div>
        `;
      })
      .join("");
  }

  function renderFilters() {
    const filtersEl = document.getElementById("feedbackFilters");
    if (!filtersEl) return;

    const products = [
      "全部",
      ...new Set((data.feedbacks || []).map((f) => f.product))
    ];

    filtersEl.innerHTML = products
      .map(
        (p) => `
          <button
            type="button"
            class="filter-btn ${p === activeFilter ? "active" : ""}"
            data-filter="${escapeHtml(p)}"
          >
            ${escapeHtml(p)}
          </button>
        `
      )
      .join("");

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

  // =========================================================
  // 5. 验证状态控制
  // =========================================================
  function lockDashboard(message) {
    isUnlocked = false;
    if (gatePanel) gatePanel.style.display = "";
    if (dashboardContent) dashboardContent.classList.add("dashboard-locked");
    if (gateStatus) gateStatus.textContent = message || "等待安全验证...";
  }

  function unlockDashboard() {
    if (isUnlocked) return;
    isUnlocked = true;

    if (gateStatus) {
      gateStatus.textContent = "验证通过，正在加载官方数据...";
    }

    if (gatePanel) {
      gatePanel.style.display = "none";
    }

    if (dashboardContent) {
      dashboardContent.classList.remove("dashboard-locked");
    }

    renderAll();
  }

  // =========================================================
  // 6. Turnstile 显式渲染
  // =========================================================
  function onTurnstileSuccess(token) {
    console.log("Turnstile token:", token);

    // 说明：
    // 纯静态 GitHub Pages 只能在前端判断回调成功并解锁展示。
    // 如果要真正保护敏感数据，需要把 token 发给后端/Cloudflare Worker，
    // 用 Secret Key 调 Siteverify 校验，再由后端返回数据。
    unlockDashboard();
  }

  function onTurnstileError(errorCode) {
    console.error("Turnstile error:", errorCode);
    if (gateStatus) {
      gateStatus.textContent = "安全验证失败，请刷新页面重试。";
    }
  }

  function onTurnstileExpired() {
    if (gateStatus) {
      gateStatus.textContent = "验证已过期，请重新完成验证。";
    }
    lockDashboard("验证已过期，请重新验证...");

    if (window.turnstile && turnstileWidgetId !== null) {
      try {
        window.turnstile.reset(turnstileWidgetId);
      } catch (err) {
        console.warn("Turnstile reset failed:", err);
      }
    }
  }

  function initTurnstile() {
    if (!window.turnstile || !turnstileContainer) {
      return false;
    }

    // 防止重复渲染
    if (turnstileWidgetId !== null) {
      return true;
    }

    try {
      turnstileWidgetId = window.turnstile.render(turnstileContainer, {
        sitekey: TURNSTILE_SITEKEY,
        theme: "light",
        callback: onTurnstileSuccess,
        "error-callback": onTurnstileError,
        "expired-callback": onTurnstileExpired
      });

      if (gateStatus) {
        gateStatus.textContent = "请完成上方安全验证。";
      }
      return true;
    } catch (err) {
      console.error("Turnstile render failed:", err);
      if (gateStatus) {
        gateStatus.textContent = "验证组件渲染失败，请检查 Sitekey 与网络。";
      }
      return false;
    }
  }

  // 暴露给 index.html 中 Turnstile 脚本的 onload 回调
  window.onTurnstileReady = function () {
    initTurnstile();
  };

  // =========================================================
  // 7. 启动
  // =========================================================
  function boot() {
    lockDashboard("等待安全验证...");

    if (window.turnstile) {
      initTurnstile();
      return;
    }

    // 兜底：如果 defer/onload 因缓存或网络时序没触发，轮询等待
    let attempts = 0;
    const timer = setInterval(() => {
      attempts += 1;

      if (window.turnstile) {
        clearInterval(timer);
        initTurnstile();
        return;
      }

      if (attempts >= 30) {
        clearInterval(timer);
        if (gateStatus) {
          gateStatus.textContent =
            "验证组件加载超时，请检查网络（challenges.cloudflare.com）后刷新。";
        }
      }
    }, 300);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
