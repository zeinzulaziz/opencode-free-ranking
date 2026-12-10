(function () {
  "use strict";
  var state = { models: [], maxScore: 0, selectedId: null };
  var $ = function (id) { return document.getElementById(id); };
  var els = {
    tbody: $("tbody"), wrap: $("tableWrap"), loading: $("stateLoading"),
    error: $("stateError"), errorText: $("errorText"), empty: $("stateEmpty"),
    q: $("q"), onlyRated: $("onlyRated"), provider: $("providerFilter"), visibleCount: $("visibleCount"),
    updatedAt: $("updatedAt"), sortStatus: $("sortStatus"),
  };
  var collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

  function fmtNum(n) { return n ? n.toLocaleString("en-US") : "–"; }
  function fmtDate(iso) {
    if (!iso) return "–";
    var d = new Date(iso.length === 10 ? iso + "T00:00:00" : iso);
    if (isNaN(d)) return iso;
    return new Intl.DateTimeFormat("en-US", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Jakarta" }).format(d);
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function scoreOf(m) { return m.aa && typeof m.aa.intelligence === "number" ? m.aa.intelligence : null; }

  function capBadges(m) {
    var caps = [];
    caps.push({ label: "reasoning", on: m.reasoning });
    caps.push({ label: "tools", on: m.tools });
    caps.push({ label: "vision", on: (m.inputModalities || []).some(function (x) { return x.indexOf("image") >= 0; }) });
    caps.push({ label: "audio", on: (m.inputModalities || []).some(function (x) { return x.indexOf("audio") >= 0; }) });
    caps.push({ label: "structured", on: m.structuredOutput });
    return caps.map(function (c) {
      return '<span class="cap' + (c.on ? " on" : "") + '">' + (c.on ? "✓ " : "") + esc(c.label) + "</span>";
    }).join("");
  }

  function rowHtml(m) {
    var score = scoreOf(m);
    var rated = score !== null;
    var pct = rated && state.maxScore ? Math.max(4, Math.round((score / state.maxScore) * 100)) : 0;
    var rank = rated && m.aa.rankAmongFree ? "#" + m.aa.rankAmongFree : "–";
    var scoreCell = rated
      ? '<span class="score-num">' + score.toFixed(1) + '</span><span class="score-bar" aria-hidden="true"><span class="score-fill" style="display:block;width:' + pct + '%"></span></span><span class="score-sub">effort ' + esc(m.aa.effort || "default") + "</span>"
      : '<span class="score-num none">Not rated yet</span>';
    var aaCell = rated
      ? '<a class="aa-link" href="' + esc(m.aa.url) + '" target="_blank" rel="noopener">AA ↗</a>'
      : '<span class="score-sub">No AA entry</span>';
    var providerChip = '<span class="chip">' + (m.provider === "openrouter" ? "OpenRouter" : "Zen") + '</span>';
    var newChip = m.isNew ? '<span class="chip chip-new">new</span>' : "";
    var delta = "";
    if (typeof m.deltaIntelligence === "number" && m.deltaIntelligence !== 0) {
      delta = '<span class="score-sub">' + (m.deltaIntelligence > 0 ? "▲ +" : "▼ ") + m.deltaIntelligence.toFixed(1).replace(".", ".") + " vs yesterday</span>";
    }
    return '<tr data-id="' + esc(m.id) + '" data-name="' + esc((m.name + " " + m.id + " " + (m.displayId || "")).toLowerCase()) + '" data-provider="' + esc(m.provider || "zen") + '" data-rated="' + (rated ? "1" : "0") + '" class="' + (rated ? "" : "is-unrated") + '">' +
      '<td class="rank-cell" data-value="' + (rated && m.aa.rankAmongFree ? m.aa.rankAmongFree : 9999) + '">' + esc(rank) + "</td>" +
      '<td data-value="' + esc(m.name) + '"><button type="button" class="model-btn" data-select="' + esc(m.id) + '"><span class="model-name">' + esc(m.name) + '</span><span class="model-id">' + esc(m.displayId || ("opencode/" + m.id)) + "</span></button> " + providerChip + newChip + delta + "</td>" +
      '<td class="score-cell" data-value="' + (rated ? score : -1) + '">' + scoreCell + '<span style="display:block;margin-top:4px">' + aaCell + "</span></td>" +
      '<td class="num" data-value="' + (m.context || 0) + '">' + fmtNum(m.context) + "</td>" +
      '<td class="date-cell" data-value="' + esc(m.releaseDate || "") + '">' + fmtDate(m.releaseDate) + "</td>" +
      '<td>' + capBadges(m) + "</td></tr>";
  }

  function render() {
    els.tbody.innerHTML = state.models.map(rowHtml).join("");
    applyFilter();
  }

  function applyFilter() {
    var q = (els.q.value || "").trim().toLowerCase();
    var mode = els.onlyRated.value;
    var providerMode = els.provider ? els.provider.value : "all";
    var visible = 0;
    Array.prototype.forEach.call(els.tbody.rows, function (tr) {
      var okQ = !q || tr.dataset.name.indexOf(q) >= 0;
      var okMode = mode === "all" || (mode === "rated" ? tr.dataset.rated === "1" : tr.dataset.rated === "0");
      var okProvider = providerMode === "all" || tr.dataset.provider === providerMode;
      var show = okQ && okMode && okProvider;
      tr.hidden = !show;
      if (show) visible++;
    });
    els.visibleCount.textContent = visible + " of " + state.models.length + " models shown";
  }

  function selectModel(id, scroll) {
    var m = state.models.filter(function (x) { return x.id === id; })[0];
    if (!m) return;
    state.selectedId = id;
    $("detailEmpty").hidden = true;
    $("detailBody").hidden = false;
    $("dName").textContent = m.name;
    $("dId").textContent = m.displayId || ("opencode/" + m.id);
    $("dDesc").textContent = m.description || "No description from the provider.";
    var score = scoreOf(m);
    $("dScore").textContent = score !== null ? score.toFixed(1) : "–";
    var deltaEl = $("dDelta");
    if (m.isNew) { deltaEl.textContent = "New to the list in the latest sync."; deltaEl.className = "d-delta flat"; }
    else if (typeof m.deltaIntelligence === "number" && m.deltaIntelligence !== 0) {
      deltaEl.textContent = (m.deltaIntelligence > 0 ? "Up " : "Down ") + Math.abs(m.deltaIntelligence).toFixed(1) + " points since the previous snapshot.";
      deltaEl.className = "d-delta" + (m.deltaIntelligence < 0 ? " down" : "");
    } else if (score !== null) { deltaEl.textContent = "Score unchanged since the previous snapshot."; deltaEl.className = "d-delta flat"; }
    else { deltaEl.textContent = "No Artificial Analysis score for this model yet."; deltaEl.className = "d-delta flat"; }
    $("dCanonical").textContent = m.canonicalId || "– (not published by the provider)";
    $("dContext").textContent = fmtNum(m.context) + " token";
    $("dOutput").textContent = m.outputLimit ? fmtNum(m.outputLimit) + " token" : "–";
    $("dIn").textContent = (m.inputModalities || []).join(", ") || "–";
    $("dRelease").textContent = fmtDate(m.releaseDate);
    $("dUpdated").textContent = fmtDate(m.lastUpdated);
    $("dOpen").textContent = m.openWeights ? "Yes" : "No";
    $("dAa").textContent = score !== null
      ? m.aa.name + " · rank " + m.aa.rankAmongFree + (m.provider === "openrouter" ? " among scored OpenRouter models" : " among scored Zen models")
      : "Not yet rated by AA";
    $("dAaLink").href = score !== null ? m.aa.url : "https://artificialanalysis.ai/models";
    var providerLink = $("dProviderLink");
    if (providerLink) {
      if (m.provider === "openrouter") {
        providerLink.href = "https://openrouter.ai/" + (m.providerId || m.id);
        providerLink.textContent = "View on OpenRouter";
      } else {
        providerLink.href = "https://opencode.ai/docs/zen/";
        providerLink.textContent = "OpenCode Zen docs";
      }
    }
    $("copyNote").textContent = "";
    Array.prototype.forEach.call(els.tbody.rows, function (tr) {
      tr.classList.toggle("is-selected", tr.dataset.id === id);
    });
    if (scroll) document.getElementById("detail").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function sortBy(button) {
    var th = button.closest("th");
    var key = button.dataset.key;
    var direction = th.getAttribute("aria-sort") === "ascending" ? "descending" : "ascending";
    Array.prototype.forEach.call(document.querySelectorAll("#planets thead th"), function (h) { h.removeAttribute("aria-sort"); });
    th.setAttribute("aria-sort", direction);
    var colIndex = th.cellIndex;
    var type = th.dataset.type;
    var rows = Array.prototype.slice.call(els.tbody.rows);
    function val(row) {
      var cell = row.cells[colIndex];
      if (!cell) return "";
      if (key === "rank") return Number(cell.dataset.value || 9999);
      if (key === "intelligence") return Number(cell.dataset.value || -1);
      if (key === "context") return Number(cell.dataset.value || 0);
      if (key === "release") return cell.dataset.value || "";
      return cell.dataset.value || cell.textContent.trim();
    }
    rows.sort(function (a, b) {
      var va = val(a), vb = val(b), c;
      if (type === "number") c = va - vb;
      else c = collator.compare(String(va), String(vb));
      return direction === "ascending" ? c : -c;
    });
    rows.forEach(function (r) {
      if (typeof els.tbody.moveBefore === "function") els.tbody.moveBefore(r, null);
      else els.tbody.appendChild(r);
    });
    els.sortStatus.textContent = "Table sorted by " + button.textContent.trim() + ", " + (direction === "ascending" ? "ascending" : "descending") + ", " + rows.length + " rows";
  }

  function load() {
    els.loading.hidden = false; els.error.hidden = true; els.wrap.hidden = true; els.empty.hidden = true;
    fetch("data/data.json", { cache: "no-cache" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (data) {
        state.models = Array.isArray(data.models) ? data.models : [];
        state.maxScore = state.models.reduce(function (mx, m) { var s = scoreOf(m); return s !== null && s > mx ? s : mx; }, 0);
        var s = data.summary || {};
        $("statTotal").textContent = s.total != null ? s.total : state.models.length;
        $("statRated").textContent = s.rated != null ? s.rated : "–";
        $("statUnrated").textContent = s.unrated != null ? s.unrated : "–";
        var top = state.models.filter(function (m) { return scoreOf(m) !== null; })[0];
        $("statTop").textContent = top ? top.name : "–";
        if (data.generatedAt) {
          els.updatedAt.textContent = "Updated " + new Intl.DateTimeFormat("en-US", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }).format(new Date(data.generatedAt)) + " (Jakarta time)";
        }
        els.loading.hidden = true;
        if (!state.models.length) { els.empty.hidden = false; return; }
        els.wrap.hidden = false;
        render();
        if (top) selectModel(top.id, false);
      })
      .catch(function (e) {
        els.loading.hidden = true; els.error.hidden = false;
        els.errorText.textContent = "Could not read data/data.json (" + e.message + "). Reload the page or run npm run sync.";
        els.visibleCount.textContent = "Failed to load data";
      });
  }

  document.getElementById("planets").addEventListener("command", function (event) {
    if (event.command === "--sort") sortBy(event.source);
  });
  if (!("commandForElement" in HTMLButtonElement.prototype)) {
    document.querySelectorAll('#planets thead th button[command="--sort"]').forEach(function (btn) {
      btn.addEventListener("click", function () { sortBy(btn); });
    });
  }
  els.q.addEventListener("input", applyFilter);
  els.onlyRated.addEventListener("change", applyFilter);
  if (els.provider) els.provider.addEventListener("change", applyFilter);
  $("retryBtn").addEventListener("click", load);
  els.tbody.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-select]");
    if (btn) selectModel(btn.dataset.select, true);
  });
  $("copyBtn").addEventListener("click", function () {
    if (!state.selectedId) return;
    var sel = state.models.filter(function (x) { return x.id === state.selectedId; })[0];
    var text = sel && sel.displayId ? sel.displayId : "opencode/" + state.selectedId;
    function done() { $("copyNote").textContent = "Copied: " + text; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { $("copyNote").textContent = text; });
    } else { $("copyNote").textContent = text; }
  });

  load();
})();
