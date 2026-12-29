(function () {
  const data = window.OFFICIAL_DATA;
  if (!data) return;

  const SITEKEY = "1x00000000000000000000AA"; // 先测试，上线换正式 Sitekey
  const gatePanel = document.getElementById("gatePanel");
  const dashboardContent = document.getElementById("dashboardContent");
  const gateStatus = document.getElementById("gateStatus");
  let activeFilter = "全部";

  function renderOverview() {
    document.getElementById("lastSync").textContent = data.lastSync || "--";
    document.getElementById("overview").innerHTML = (data.overview || []).map(item => `
      <div class="stat-card">
        <div class="label">${item.label}</div>
        <div class="value">${item.value}</div>
        <div class="note">${item.note || ""}</div>
      </div>
    `).join("");
  }

  function renderProducts() {
    document.getElementById("productList").innerHTML = (data.products || []).map(p => `
      <article class="product-card">
        <h3>${p.name} <span class="badge">${p.version}</span></h3>
        <p class="meta">最后更新：${p.updated}</p>
        <p class="meta">状态：${p.status}</p>
        <ul class="spec-list">
          ${(p.specs || []).map(s => `<li>${s}</li>`).join("")}
        </ul>
      </article>
    `).join("");
  }

  function renderChart() {
    const months = (data.annualReport && data.annualReport.months) || [];
    const maxUsers = Math.max(1, ...months.map(m => m.users));

    document.getElementById("annualChart").innerHTML = months.map(m => {
      const heightPct = Math.max(4, Math.round((m.users / maxUsers) * 100));
      return `
        <div class="bar-wrap" title="${m.month}: ${m.users}">
          <span class="bar-val">${m.users}</span>
          <div class="bar" style="height:${heightPct}%"></div>
          <span class="bar-label">${m.month}</span>
        </div>
      `;
    }).join("");

    document.getElementById("annualHighlights").innerHTML =
      ((data.annualReport && data.annualReport.highlights) || [])
        .map(h => `<li>${h}</li>`).join("");
  }

  function renderFeedbacks() {
    const all = data.feedbacks || [];
    const list = activeFilter === "全部"
      ? all
      : all.filter(f => f.product === activeFilter);

    document.getElementById("feedbackList").innerHTML = list.map(f => `
      <div class="feedback-item">
        <div class="feedback-top">
          <span>${f.date} · ${f.product}</span>
          <span>评分：${"★".repeat(f.rating)}${"☆".repeat(5 - f.rating)}</span>
        </div>
        <div class="feedback-content">${f.content}</div>
        <div class="feedback-tags">
          ${(f.tags || []).map(t => `<span class="tag">${t}</span>`).join("")}
        </div>
      </div>
    `).join("");
  }

  function renderFilters() {
    const products = ["全部", ...new Set((data.feedbacks || []).map(f => f.product))];
    const filtersEl = document.getElementById("feedbackFilters");
    filtersEl.innerHTML = products.map(p => `
      <button class="filter-btn ${p === activeFilter ? "active" : ""}" data-filter="${p}">${p}</button>
    `).join("");

    filtersEl.querySelectorAll("button").forEach(btn => {
      btn.addEventListener("click", () => {
        activeFilter = btn.dataset.filter;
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

  function unlockDashboard() {
    gateStatus.textContent = "验证通过，动态数据已加载。";
    gatePanel.style.display = "none";
    dashboardContent.classList.remove("dashboard-locked");
    renderAll();
  }

  function initTurnstile() {
    if (!window.turnstile || !document.getElementById("turnstile-container")) return;

    window.turnstile.render("#turnstile-container", {
      sitekey: SITEKEY,
      theme: "light",
      callback: (token) => {
        console.log("Turnstile token:", token);
        unlockDashboard();
      },
      "error-callback": () => {
        gateStatus.textContent = "验证失败，请刷新重试。";
      },
      "expired-callback": () => {
        gateStatus.textContent = "验证已过期，请重新验证。";
        gatePanel.style.display = "";
        dashboardContent.classList.add("dashboard-locked");
      }
    });
  }

  window.addEventListener("load", () => {
    // 如果 Turnstile 已加载则立刻渲染，否则等脚本 defer 加载完
    if (window.turnstile) {
      initTurnstile();
    } else {
      setTimeout(initTurnstile, 1200);
    }
  });
})();