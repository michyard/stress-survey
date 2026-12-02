/* =============================================================================
 * app.js: survey form, saving, classification, and the results pages
 * ========================================================================== */
(function () {
  const CFG = window.SURVEY_CONFIG || {};
  const Q = window.Q, A = window.Analysis, S = window.Stats, C = window.Charts;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = (v, d = 2) => (v == null || isNaN(v) ? "—" : Number(v).toFixed(d));
  const pct = (v, d = 0) => (v == null || isNaN(v) ? "—" : `${(100 * v).toFixed(d)}%`);
  const { fmtP, pEq, ALPHA } = A;

  const SCRIPT_URL = (CFG.SCRIPT_URL || "").trim();
  const connected = /^https:\/\/script\.google(usercontent)?\.com\//.test(SCRIPT_URL);
  const state = { rows: [], an: A.analyze([]), loaded: false, loading: false, error: null, updated: null, rq: "rq1", drawn: {}, slope: "q8" };

  /* ---------------- header & banner ---------------- */
  if (CFG.TITLE) { $("site-title").textContent = CFG.TITLE; document.title = CFG.TITLE; }
  $("site-subtitle").textContent = CFG.SUBTITLE || "";
  function banner(msg, isError) {
    const b = $("banner");
    if (!msg) { b.hidden = true; return; }
    b.innerHTML = msg; b.hidden = false; b.classList.toggle("error", !!isError);
  }
  if (!connected) banner("<strong>Setup needed:</strong> this site is not connected to its Google Sheet yet, so answers are scored but <strong>not saved</strong>. Paste your Apps Script URL into <code>js/config.js</code> (README, step 2).");

  /* ---------------- routing ---------------- */
  const PAGES = ["survey", "results", "data", "method"];
  function route() {
    const page = PAGES.includes(location.hash.slice(1)) ? location.hash.slice(1) : "survey";
    PAGES.forEach((p) => ($("page-" + p).hidden = p !== page));
    document.querySelectorAll(".main-nav a").forEach((a) => a.classList.toggle("active", a.dataset.page === page));
    if (page === "results") { if (!state.loaded && !state.loading) loadData(); else showRQ(state.rq); }
    if (page === "data") { if (!state.loaded && !state.loading) loadData(); renderDataTable(); }
    window.scrollTo(0, 0);
  }
  window.addEventListener("hashchange", route);

  /* ---------------- survey form ---------------- */
  function buildForm() {
    $("department").innerHTML = `<option value="">Select your department…</option>` + Q.DEPARTMENTS.map((d) => `<option>${esc(d)}</option>`).join("");
    const html = (q, i) => {
      const n = `<span class="q-num">${i + 1}.</span>`;
      if (q.type === "likert") {
        return `<fieldset class="question" id="wrap-${q.id}"><legend class="q-label">${n} ${esc(q.text)}</legend><div class="options">` +
          q.options.map((o, k) => `<label class="opt"><input type="radio" name="${q.id}" value="${k + 1}"><span>${esc(o)}</span></label>`).join("") + `</div></fieldset>`;
      }
      return `<div class="question" id="wrap-${q.id}"><label class="q-label" for="${q.id}">${n} ${esc(q.text)} <span class="q-unit">(${esc(q.unit)})</span></label>
        <div class="slider-row"><input type="range" id="${q.id}" name="${q.id}" min="${q.min}" max="${q.max}" step="${q.step}" value="${q.value}">
        <output class="slider-val" id="${q.id}-val">${q.value}</output></div>
        <div class="slider-ends"><span>${q.min}</span><span>${q.max}${q.id === "q6" ? "+" : ""}</span></div></div>`;
    };
    $("part-a").innerHTML = Q.QUESTIONS.slice(0, 3).map((q, i) => html(q, i)).join("");
    $("part-b").innerHTML = Q.QUESTIONS.slice(3).map((q, i) => html(q, i + 3)).join("");
    Q.QUESTIONS.filter((q) => q.type === "number").forEach((q) => {
      $(q.id).addEventListener("input", (e) => ($(q.id + "-val").textContent = e.target.value));
    });
    $("survey-form").addEventListener("change", (e) => {
      const w = e.target.closest(".question"); if (w) w.classList.remove("missing");
    });
  }

  function readForm() {
    const v = { department: $("department").value }, missing = [];
    if (!v.department) missing.push("department");
    Q.QUESTIONS.forEach((q, i) => {
      if (q.type === "likert") {
        const c = document.querySelector(`input[name="${q.id}"]:checked`);
        if (c) v[q.id] = Number(c.value); else missing.push(q.id);
      } else v[q.id] = Number($(q.id).value);
    });
    return { v, missing };
  }

  async function onSubmit(e) {
    e.preventDefault();
    const { v, missing } = readForm(), err = $("form-error");
    document.querySelectorAll(".question.missing").forEach((x) => x.classList.remove("missing"));
    if (missing.length) {
      const names = missing.map((m) => (m === "department" ? "department" : "question " + m.slice(1)));
      err.textContent = "Please answer: " + names.join(", ") + ".";
      err.hidden = false;
      missing.forEach((m) => { const w = $("wrap-" + m); if (w) w.classList.add("missing"); });
      const first = missing[0] === "department" ? $("department") : $("wrap-" + missing[0]);
      first.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    err.hidden = true;
    const si = Q.stressIndex(v.q1, v.q2, v.q3);
    let row = { ...v, stress_index: Math.round(si * 100) / 100, category: Q.classify(si) }, saved = false;
    if (connected) {
      const btn = $("submit-btn");
      btn.disabled = true; btn.textContent = "Submitting…";
      try {
        // text/plain keeps this a "simple" request, which Google Apps Script accepts from any site
        const res = await fetch(SCRIPT_URL, { method: "POST", body: JSON.stringify({ action: "submit", ...v }) });
        const j = await res.json();
        if (!j.ok) throw new Error(j.error || "The server rejected the response.");
        row = { ...row, ...j.row };
        saved = true;
      } catch (ex) {
        err.innerHTML = `Sorry, your answers could not be saved (${esc(ex.message)}). Check your connection and press Submit again.`;
        err.hidden = false;
        btn.disabled = false; btn.textContent = "Submit my responses";
        return;
      }
      btn.disabled = false; btn.textContent = "Submit my responses";
      state.rows.push(row);
      analyze();
      try { localStorage.setItem("stressSurveySubmitted", new Date().toISOString()); } catch (_) {}
    }
    showResult(row, saved);
  }

  function showResult(r, saved) {
    const under = r.category === "Under Stress", si = Number(r.stress_index), total = r.q1 + r.q2 + r.q3;
    const d = state.an.d;
    const pctile = d.length >= 5 ? Math.round((100 * d.filter((x) => x.stress_index <= si).length) / d.length) : null;
    const flags = Q.riskFlags(r);
    $("survey-result").innerHTML = `
      <h1>Your stress assessment</h1>
      <div class="verdict ${under ? "under" : "free"}">
        <div class="verdict-label">${under ? "⚠ Under Stress" : "✓ Stress-Free"}</div>
        <div class="verdict-score">Your Stress Index: <strong>${si.toFixed(1)}</strong> / 100</div>
        <div class="gauge" aria-hidden="true"><div class="gauge-mark" style="left:${Math.min(100, Math.max(0, si))}%"></div></div>
        <div class="gauge-labels"><span>0 · Stress-Free</span><span>cut-off 50</span><span>Under Stress · 100</span></div>
        ${pctile != null ? `<p class="muted">Your score is higher than or equal to ${pctile}% of all responses so far.</p>` : ""}
      </div>
      <p><strong>How this was decided:</strong> your answers to questions 1–3 add up to ${total} out of 15. A total of 10 or more (an average answer above “Sometimes”) is classified <em>Under Stress</em>; 9 or less is <em>Stress-Free</em>.</p>
      ${flags.length ? `<p><strong>Answers linked to higher stress:</strong></p><ul>${flags.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>` : `<p><strong>None of your factor answers stood out as a stress risk.</strong></p>`}
      ${under && CFG.SUPPORT_TEXT ? `<div class="alert alert-warn">${esc(CFG.SUPPORT_TEXT)}</div>` : ""}
      <p class="muted small">${saved ? `Your response was saved (ID ${esc(r.response_id)}). Thank you for participating!` : "Not saved: the site is not connected to its database yet (see the banner at the top)."}</p>
      <div class="btn-row"><button class="btn btn-ghost" id="again-btn" type="button">Submit another response</button>
      <a class="btn btn-primary" href="#results" style="text-decoration:none">See the survey results</a></div>`;
    $("survey-form-card").hidden = true;
    $("survey-result").hidden = false;
    $("again-btn").addEventListener("click", resetForm);
    window.scrollTo(0, 0);
  }

  function resetForm() {
    $("survey-form").reset();
    Q.QUESTIONS.filter((q) => q.type === "number").forEach((q) => ($(q.id + "-val").textContent = q.value));
    $("survey-result").hidden = true;
    $("survey-form-card").hidden = false;
    window.scrollTo(0, 0);
  }

  /* ---------------- data ---------------- */
  async function loadData() {
    if (!connected) { state.loaded = true; analyze(); return; }
    state.loading = true; updateStatus();
    try {
      const res = await fetch(`${SCRIPT_URL}?action=list&t=${Date.now()}`);
      const j = await res.json();
      if (!j.ok) throw new Error(j.error || "unknown error");
      state.rows = j.rows || [];
      state.error = null;
      state.updated = new Date();
    } catch (ex) {
      state.error = ex.message;
    }
    state.loading = false; state.loaded = true;
    analyze();
  }

  function analyze() {
    state.an = A.analyze(state.rows);
    state.drawn = {};
    updateStatus();
    if (!$("page-results").hidden) showRQ(state.rq);
    if (!$("page-data").hidden) renderDataTable();
  }

  function updateStatus() {
    const el = $("data-status");
    if (state.loading) { el.textContent = "Loading responses…"; return; }
    if (!connected) { el.innerHTML = "<strong>Not connected to the database.</strong> Results will appear here once the site is set up and responses arrive."; return; }
    if (state.error) { el.innerHTML = `<span style="color:#8a1c1c"><strong>Could not load responses:</strong> ${esc(state.error)}</span>`; return; }
    const n = state.an.d.length, bad = state.rows.length - n;
    el.innerHTML = `<strong>${n}</strong> valid response${n === 1 ? "" : "s"}${bad ? ` (${bad} incomplete row${bad === 1 ? "" : "s"} skipped)` : ""} · updated ${state.updated ? state.updated.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "just now"}`;
  }

  /* ---------------- small HTML helpers ---------------- */
  const tiles = (arr) => `<div class="tiles">${arr.map((t) => `<div class="tile ${t.cls || ""}"><div class="tile-label">${t.label}</div><div class="tile-value">${t.value}</div><div class="tile-sub">${t.sub || ""}</div></div>`).join("")}</div>`;
  const method = (why, how) => `<details class="method"><summary>Why this method was selected</summary><p>${why}</p></details><details class="method"><summary>How it was applied</summary><p>${how}</p></details>`;
  const interp = (t) => `<div class="interp"><strong>Interpretation:</strong> ${t}</div>`;
  const table = (head, rows, numCols = [], rowClass = () => "") =>
    `<div class="table-scroll"><table><thead><tr>${head.map((h, i) => `<th class="${numCols.includes(i) ? "num" : ""}">${h}</th>`).join("")}</tr></thead><tbody>` +
    rows.map((r, k) => `<tr class="${rowClass(k)}">${r.map((c, i) => `<td class="${numCols.includes(i) ? "num" : ""}">${c}</td>`).join("")}</tr>`).join("") + `</tbody></table></div>`;
  const chart = (id) => `<div class="chart" id="${id}"></div>`;
  function empty(title, have, need, extra = "") {
    const w = Math.min(100, (100 * have) / need);
    return `<div class="empty"><strong>${title}</strong>${extra || `This analysis needs at least ${need} responses; there ${have === 1 ? "is" : "are"} ${have} so far.`}
      <div class="progress"><div style="width:${w}%"></div></div><p class="small">It will appear here automatically as students submit the survey.</p></div>`;
  }
  const deptNeed = (r) => `This comparison needs at least two departments with ${A.MIN_PER_DEPT}+ responses each.` +
    (r.kept && r.kept.length ? ` Ready so far: ${r.kept.map(esc).join(", ")}.` : " No department has reached that yet.");

  /* ---------------- results tabs ---------------- */
  document.querySelectorAll(".subtabs button").forEach((b) => b.addEventListener("click", () => showRQ(b.dataset.rq)));
  $("refresh-btn").addEventListener("click", loadData);

  function showRQ(id) {
    state.rq = id;
    document.querySelectorAll(".subtabs button").forEach((b) => b.classList.toggle("active", b.dataset.rq === id));
    document.querySelectorAll(".rq-panel").forEach((p) => (p.hidden = p.id !== id));
    if (!state.drawn[id]) { RENDER[id]($(id)); state.drawn[id] = true; }
    else $(id).querySelectorAll(".js-plotly-plot").forEach((el) => C.resize(el));
  }

  const RENDER = {
    rq1(el) {
      const r = state.an.r1;
      let h = `<h2 class="rq-title">RQ1. What is the overall stress level of the students surveyed?</h2>`;
      if (!r.ok) { el.innerHTML = h + empty("Waiting for responses", r.n, r.need); return; }
      const tt = r.ttest;
      h += tiles([
        { label: "Mean Stress Index (0–100)", value: num(r.mean, 1), sub: `95% CI ${num(r.ci[0], 1)} – ${num(r.ci[1], 1)}` },
        { label: "Classified Under Stress", value: pct(r.pHat), sub: `95% CI ${pct(r.prop.ci[0])} – ${pct(r.prop.ci[1])} (${r.k} of ${r.n})`, cls: "warm" },
        { label: "Responses analysed", value: r.n, sub: `Median ${num(r.median, 1)} · SD ${num(r.sd, 1)}`, cls: "gray" },
      ]);
      h += method(
        "The Stress Index is a numeric score, so the population mean is estimated with a <b>point estimate and a 95% t confidence interval</b> (σ unknown). A <b>one-sample t-test</b> checks whether the mean differs from 50, the scale midpoint (an average answer of “Sometimes”). Because every student is also classified, the <b>proportion Under Stress</b> is estimated with a 95% confidence interval and tested against 0.50 with a one-sample proportion test.",
        "x̄ ± t<sub>0.025, n−1</sub>·s/√n gives the confidence interval; t = (x̄ − 50)/(s/√n) with n − 1 degrees of freedom. For the proportion, p̂ = (number Under Stress)/n with a Wilson score interval and continuity correction (identical to R’s <code>prop.test</code>). The same t-interval is computed for each of the three stress questions.");
      h += table(["Quantity", "Value"], [
        ["Sample size n", r.n], ["Sample mean x̄ (point estimate of μ)", num(r.mean)], ["Sample standard deviation s", num(r.sd)],
        ["Standard error s/√n", num(r.se)], ["95% CI for μ", `(${num(r.ci[0])}, ${num(r.ci[1])})`],
        ["One-sample t-test, H0: μ = 50", tt ? `t = ${num(tt.t, 3)}, df = ${tt.df}, ${pEq(tt.p)}` : "— (all scores identical)"],
        ["Proportion Under Stress p̂", `${num(r.pHat, 3)} (${r.k} of ${r.n})`], ["95% CI for p", `(${num(r.prop.ci[0], 3)}, ${num(r.prop.ci[1], 3)})`],
        ["Proportion test, H0: p = 0.50", `χ² = ${num(r.prop.stat, 3)}, df = 1, ${pEq(r.prop.p)}`],
      ]);
      h += interp(`We are 95% confident that the true mean Stress Index of the student population is between ${num(r.ci[0], 1)} and ${num(r.ci[1], 1)}. ` +
        (tt ? (tt.p < ALPHA ? `Since ${pEq(tt.p)} < 0.05, we reject H0: average stress is significantly ${r.mean > 50 ? "above" : "below"} the midpoint of 50. ` : `Since ${pEq(tt.p)} ≥ 0.05, we fail to reject H0: average stress is not significantly different from the midpoint of 50. `) : "") +
        `An estimated ${pct(r.pHat)} of students are Under Stress (95% CI ${pct(r.prop.ci[0])}–${pct(r.prop.ci[1])}); ` +
        (r.prop.p < ALPHA ? `this differs significantly from one-half (${pEq(r.prop.p)}).` : `this is not significantly different from one-half (${pEq(r.prop.p)}).`));
      h += chart("c-hist") + chart("c-items");
      el.innerHTML = h;
      C.siDistribution($("c-hist"), r);
      C.itemMeans($("c-items"), r);
    },

    rq2(el) {
      const r = state.an.r2;
      let h = `<h2 class="rq-title">RQ2. Do stress levels differ among academic departments?</h2>`;
      h += method(
        "Comparing a numeric outcome across more than two independent groups calls for <b>one-way ANOVA</b>; running many separate t-tests would inflate the Type I error rate. Its assumptions are checked with the <b>Brown–Forsythe test</b> (equal variances) and the <b>Shapiro–Wilk test</b> on the residuals (normality). Because scores built from 1–5 answers may not be normal, the <b>Welch ANOVA</b> (robust to unequal variances) and the <b>Kruskal–Wallis test</b> (nonparametric) are reported as checks. When ANOVA is significant, <b>Tukey’s HSD</b> shows which pairs of departments differ while controlling the family-wise error rate. A <b>χ² test of independence</b> asks the same question for the Under Stress / Stress-Free category.",
        "H0: μ<sub>1</sub> = μ<sub>2</sub> = … = μ<sub>k</sub>. F = MS<sub>between</sub>/MS<sub>within</sub> with (k − 1, n − k) degrees of freedom; effect size η² = SS<sub>between</sub>/SS<sub>total</sub>. Tukey intervals use the studentized range distribution. For the χ² test, a Monte Carlo p-value (5,000 random tables) is used automatically when any expected count is below 5. Departments with fewer than " + A.MIN_PER_DEPT + " responses are left out of these tests.");
      if (r.summary.length) {
        h += `<h3>Stress Index by department</h3>` + table(["Department", "n", "Mean", "SD", "95% CI lower", "95% CI upper", "% Under Stress"],
          r.summary.map((s) => [esc(s.department), s.n, num(s.mean), num(s.sd), num(s.lo), num(s.hi), num(s.pctUnder, 1)]), [1, 2, 3, 4, 5, 6]);
      }
      if (!r.ok) { el.innerHTML = h + empty("Not enough department data yet", 0, 1, deptNeed(r)); return; }
      const a = r.anova;
      h += chart("c-box") + chart("c-share");
      h += `<h3>One-way ANOVA table</h3>` + table(["Source", "df", "Sum of squares", "Mean square", "F", "p"], [
        ["Department", a.df1, num(a.ssb), num(a.msb), num(a.F, 3), fmtP(a.p)], ["Residual (error)", a.df2, num(a.ssw), num(a.msw), "", ""], ["Total", a.df1 + a.df2, num(a.ssb + a.ssw), "", "", ""]], [1, 2, 3, 4, 5]);
      const sw = r.shapiro;
      h += interp(`ANOVA: F(${a.df1}, ${a.df2}) = ${num(a.F)}, ${pEq(a.p)}. ` +
        (a.p < ALPHA ? `We reject H0: mean stress is not the same in all departments. Department explains ${pct(a.eta2)} of the variation in stress (η² = ${num(a.eta2)}). ` : "We fail to reject H0: there is not enough evidence that mean stress differs between departments. ") +
        `Assumption checks: Brown–Forsythe ${pEq(r.bf.p)} (${r.bf.p >= ALPHA ? "equal variances are reasonable" : "variances differ, so rely on the Welch test"}); Shapiro–Wilk ${sw ? pEq(sw.p) : "not computed"} (${!sw ? "" : sw.p >= ALPHA ? "residuals are consistent with normality" : "residuals depart from normality, so rely more on Kruskal–Wallis"}). ` +
        `Robustness: Welch ANOVA ${r.welch ? pEq(r.welch.p) : "not computed"}, Kruskal–Wallis ${pEq(r.kruskal.p)}. ` +
        `χ² test of stress category vs department: ${pEq(r.chisq.p)} (${r.chisq.p < ALPHA ? "the share Under Stress depends on department" : "no significant association"}).` +
        (r.dropped.length ? ` Left out (fewer than ${A.MIN_PER_DEPT} responses): ${r.dropped.map(esc).join(", ")}.` : ""));
      h += `<h3>Tukey HSD pairwise comparisons</h3>` + chart("c-tukey") +
        table(["Comparison", "Mean difference", "95% CI lower", "95% CI upper", "Adjusted p", "Significant?"],
          r.tukey.map((t) => [esc(t.comparison), num(t.diff), num(t.lo), num(t.hi), fmtP(t.p), t.p < ALPHA ? "Yes" : "No"]), [1, 2, 3, 4]);
      const x = r.chisq;
      h += `<h3>Department × stress category (χ² test of independence)</h3>` +
        table(["Department", "Stress-Free", "Under Stress"], x.rows.map((dep, i) => [esc(dep), x.table[i][x.cols.indexOf("Stress-Free")] ?? 0, x.table[i][x.cols.indexOf("Under Stress")] ?? 0]), [1, 2]) +
        `<p class="small muted">χ² = ${num(x.X2)}, df = ${x.df}, ${pEq(x.p)}${x.simulated ? " (Monte Carlo p-value because some expected counts are below 5)" : ""}.</p>`;
      el.innerHTML = h;
      C.deptBox($("c-box"), r); C.deptShare($("c-share"), r); C.tukey($("c-tukey"), r);
    },

    rq3(el) {
      const r = state.an.r3;
      let h = `<h2 class="rq-title">RQ3. What factors appear to contribute most strongly to student stress?</h2>`;
      h += method(
        "<b>Pearson correlation tests</b> show how each factor alone relates to stress. Because the factors are related to each other (for example sleep hours and sleep quality), <b>multiple linear regression</b> estimates each factor’s effect <i>while holding the others constant</i>. Standardizing every variable gives <b>standardized coefficients (β)</b> on a common scale, so the factors can be ranked by strength. Each coefficient has a t-test and a 95% confidence interval, and the overall F-test checks whether the model explains stress at all. <b>Variance inflation factors</b> check multicollinearity and residual plots check the regression assumptions. A <b>logistic regression</b> on the Under Stress / Stress-Free outcome confirms which factors change the odds of being Under Stress.",
        "Model: SI = β<sub>0</sub> + β<sub>1</sub>·Sleep hours + β<sub>2</sub>·Sleep quality + β<sub>3</sub>·Work hours + β<sub>4</sub>·Exercise days + β<sub>5</sub>·Workload + β<sub>6</sub>·Financial worry + β<sub>7</sub>·Social support + ε, fitted by least squares. t = b/SE(b); CI = b ± t<sub>0.025, n−p−1</sub>·SE(b). Holm-adjusted p-values control for testing seven coefficients. Logistic model: log-odds(Under Stress) with the same predictors, fitted by iteratively reweighted least squares; odds ratio = e<sup>b</sup>.");
      if (!r.ok) { el.innerHTML = h + empty("Waiting for responses", r.n, Math.max(A.MIN_N.rq3, r.need)); return; }
      const f = r.fit, sig = r.coefs.slice(1).filter((c) => !c.aliased && c.p < ALPHA).sort((a, b) => Math.abs(b.beta) - Math.abs(a.beta));
      const top = r.coefs.slice(1).filter((c) => !c.aliased).sort((a, b) => Math.abs(b.beta) - Math.abs(a.beta))[0];
      h += tiles([
        { label: "R² (variance explained)", value: num(f.r2), sub: `Adjusted R² ${num(f.adjR2)}` },
        { label: "Overall F-test", value: `F = ${num(f.F)}`, sub: `df = (${f.df1}, ${f.df}), ${pEq(f.pF)}`, cls: "gray" },
        { label: "Strongest factor", value: esc(top.term), sub: `β = ${num(top.beta)}, ${pEq(top.p)}`, cls: "warm" },
      ]);
      h += chart("c-coef");
      const ns = r.coefs.slice(1).filter((c) => !c.aliased && c.p >= ALPHA).map((c) => c.term);
      h += interp(`The factors jointly explain ${pct(f.r2)} of the variation in the Stress Index (R² = ${num(f.r2)}; overall F-test ${pEq(f.pF)}). ` +
        (sig.length ? `Holding the other factors constant, the significant contributors (strongest first) are: ${sig.map((c) => `${esc(c.term)} (b = ${c.b > 0 ? "+" : ""}${num(c.b)} points per unit, β = ${num(c.beta)})`).join("; ")}. ` : "No individual factor is significant once the others are controlled for. ") +
        (ns.length ? `Not significant: ${ns.map(esc).join(", ")}. ` : "") +
        `The largest variance inflation factor is ${num(Math.max(...r.vif.map((v) => v.vif)))} (values under 5 suggest multicollinearity is not a concern).`);
      h += `<h3>Multiple regression coefficients (outcome: Stress Index)</h3>` + table(["Term", "b (points per unit)", "SE", "t", "p", "95% CI lower", "95% CI upper", "Std. β", "Holm-adj. p"],
        r.coefs.map((c) => [esc(c.term), num(c.b, 3), num(c.se, 3), num(c.t, 3), fmtP(c.p), num(c.lo, 3), num(c.hi, 3), num(c.beta, 3), fmtP(c.pHolm)]), [1, 2, 3, 4, 5, 6, 7, 8]) +
        `<p class="small muted">Residual standard error ${num(f.sigma)} on ${f.df} degrees of freedom.${r.coefs.some((c) => c.aliased) ? " Some factors were dropped because they are perfectly collinear with others." : ""}</p>`;
      h += `<h3>Correlation of each factor with the Stress Index</h3>` + table(["Factor", "Pearson r", "95% CI lower", "95% CI upper", "p", "Direction"],
        r.cors.map((c) => [esc(c.factor), num(c.r, 3), num(c.lo, 3), num(c.hi, 3), fmtP(c.p), isNaN(c.r) ? "—" : c.r > 0 ? "Higher factor → more stress" : "Higher factor → less stress"]), [1, 2, 3, 4]);
      h += chart("c-scatter");
      const L = r.logit;
      h += `<h3>Logistic regression (outcome: Under Stress = 1)</h3>` + table(["Term", "Odds ratio", "95% CI lower", "95% CI upper", "z", "p"],
        L.coefs.map((c, j) => [esc(r.coefs[j].term), num(c.OR, 3), num(c.lo, 3), num(c.hi, 3), num(c.z, 3), fmtP(c.p)]), [1, 2, 3, 4, 5]) +
        `<p class="small muted">An odds ratio above 1 means the factor increases the odds of being Under Stress (per one-unit increase); below 1 decreases them. The model correctly classifies ${pct(L.accuracy)} of students (AIC = ${num(L.aic, 1)}).${L.separation ? " <strong>Warning:</strong> the model did not converge cleanly (often caused by too few responses or perfect separation), so treat these odds ratios with caution." : ""}</p>`;
      h += `<h3>Assumption checks</h3>` + chart("c-diag") + table(["Factor", "VIF"], r.vif.map((v) => [esc(v.factor), num(v.vif)]), [1]);
      el.innerHTML = h;
      C.coefficients($("c-coef"), r); C.factorScatter($("c-scatter"), state.an.d); C.diagnostics($("c-diag"), r);
    },

    rq4(el) {
      const r = state.an.r4;
      let h = `<h2 class="rq-title">RQ4. Do the factors influencing stress differ among departments?</h2>`;
      h += method(
        "If a factor affects stress differently in different departments, its regression slope changes by department: an <b>interaction</b>. For each factor, a model with a separate slope for every department (factor × department) is compared with a model with one common slope using a <b>partial (nested-model) F-test</b>. A heatmap of <b>within-department correlations</b> shows which factor matters most in each department. Holm-adjusted p-values control for running seven interaction tests.",
        "Reduced model: SI = β<sub>0</sub> + β<sub>1</sub>·X + department effects. Full model: adds X × department terms. F = [(SSE<sub>reduced</sub> − SSE<sub>full</sub>)/(df<sub>reduced</sub> − df<sub>full</sub>)] / MSE<sub>full</sub>. H0: the slope of X is the same in every department.");
      if (!r.ok) { el.innerHTML = h + empty("Not enough department data yet", 0, 1, deptNeed(r)); return; }
      h += chart("c-heat");
      h += `<h3>Strongest single factor within each department</h3>` + table(["Department", "n", "Strongest factor", "Correlation r"], r.top.map((t) => [esc(t.department), t.n, esc(t.factor), num(t.r)]), [1, 3]);
      h += `<h3>Interaction F-tests (does the factor’s effect differ by department?)</h3>` + table(["Factor", "F", "df1", "df2", "p", "Holm-adj. p", "Decision"],
        r.interactions.map((t) => [esc(t.factor), num(t.F, 3), t.df1, t.df2, fmtP(t.p), fmtP(t.pHolm), A.decision(t.p)]), [1, 2, 3, 4, 5]);
      const s = r.interactions.filter((t) => t.p < ALPHA);
      h += interp((s.length ? `The effect of ${s.map((t) => esc(t.factor)).join(", ")} differs significantly between departments (p < 0.05${s.some((t) => t.pHolm < ALPHA) ? ", and remains significant after Holm adjustment" : ", though not after Holm adjustment, so treat this as tentative"}). `
        : "No interaction is significant at α = 0.05: the data do not show that any factor affects stress differently across departments, so the overall regression in RQ3 describes all departments reasonably well. ") +
        `Descriptively, the strongest single factor is ${r.top.map((t) => `${esc(t.factor)} in ${esc(t.department)}`).join("; ")}.` +
        (r.top.some((t) => t.n < 10) ? " Departments with fewer than 10 responses give unstable correlations." : ""));
      h += `<p><label class="inline" for="slope-factor">Show department slopes for:</label><select id="slope-factor">${Q.FACTORS.map((f) => `<option value="${f.id}" ${f.id === state.slope ? "selected" : ""}>${esc(f.short)}</option>`).join("")}</select></p>` + chart("c-slopes");
      el.innerHTML = h;
      C.heatmap($("c-heat"), r);
      C.slopes($("c-slopes"), r, state.slope);
      $("slope-factor").addEventListener("change", (e) => { state.slope = e.target.value; C.slopes($("c-slopes"), r, state.slope); });
    },

    rq5(el) {
      const rows = state.an.r5;
      let h = `<h2 class="rq-title">RQ5. Are observed differences in stress levels statistically significant?</h2>
        <p>Every hypothesis test run on the current data, with its null hypothesis, test statistic, p-value, and decision at α = ${ALPHA}. Rows marked “assumption check” are diagnostics: for those, failing to reject H0 is the desired outcome.</p>`;
      if (!rows.length) { el.innerHTML = h + empty("No tests can be run yet", state.an.d.length, A.MIN_N.rq1); return; }
      const main = rows.filter((x) => !x.check), r2 = state.an.r2;
      h += interp(`${main.filter((x) => x.p < ALPHA).length} of ${main.length} substantive tests reject H0 at α = 0.05. ` +
        (r2.ok ? (r2.anova.p < ALPHA ? "The department tests (RQ2) answer RQ5 directly: the differences in stress between departments are statistically significant." : "The department tests (RQ2) answer RQ5 directly: the observed differences between departments are not statistically significant and could be due to sampling variation.")
          : "The department comparisons will appear once at least two departments each have enough responses."));
      h += table(["RQ", "Test", "H0", "Statistic", "p", "Decision"],
        rows.map((x) => [x.rq, esc(x.test), esc(x.h0), x.stat, fmtP(x.p), `<span class="${x.p < ALPHA ? "reject" : "keep"}">${x.decision}</span>`]), [3, 4], (k) => (rows[k].check ? "check-row" : ""));
      el.innerHTML = h;
    },

    rq6(el) {
      const an = state.an;
      let h = `<h2 class="rq-title">RQ6. What conclusions can be drawn, and what are the limitations?</h2>`;
      h += `<h3>Conclusions (generated from the current data, n = ${an.d.length})</h3>`;
      h += an.conclusions.length ? `<ol>${an.conclusions.map((c) => `<li>${esc(c)}</li>`).join("")}</ol>` : `<p class="muted">Conclusions will be written here automatically once enough responses have been collected.</p>`;
      h += `<h3>Limitations of the study</h3><ul>${A.LIMITATIONS.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>`;
      el.innerHTML = h;
    },
  };

  /* ---------------- dataset page ---------------- */
  const COLS = ["response_id", "timestamp", "department", ...Q.QUESTIONS.map((q) => q.id), "stress_index", "category"];
  function renderDataTable() {
    const d = state.an.d;
    if (!d.length) { $("data-table").innerHTML = `<div class="empty"><strong>No responses yet.</strong>${connected ? "Responses will appear here as students submit the survey." : "Connect the site to its Google Sheet to start collecting data."}</div>`; return; }
    const rows = [...d].reverse().map((r) => COLS.map((c) => (c === "stress_index" ? num(r[c]) : esc(r[c]))));
    $("data-table").innerHTML = table(COLS, rows, [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
  }
  $("download-btn").addEventListener("click", () => {
    const d = state.an.d;
    const q = (v) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const csv = [COLS.join(","), ...d.map((r) => COLS.map((c) => q(c === "stress_index" ? r[c].toFixed(2) : r[c])).join(","))].join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `stress_survey_responses_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  });

  /* ---------------- method page ---------------- */
  function renderMethod() {
    const code = Q.QUESTIONS.map((q) => [q.id, esc(q.text), q.role === "stress" ? "Stress item (Stress Index)" : "Contributing factor",
      q.type === "likert" ? q.options.map((o, k) => `${k + 1} = ${esc(o)}`).join(", ") : `Number, ${q.min}–${q.max} ${esc(q.unit)}`]);
    const methods = [
      ["RQ1 Overall stress", "Point estimate, 95% t confidence interval, one-sample t-test (H0: μ = 50), proportion confidence interval and one-sample proportion test"],
      ["RQ2 Departments", "One-way ANOVA with Brown–Forsythe and Shapiro–Wilk checks, Welch ANOVA, Kruskal–Wallis, Tukey HSD, χ² test of independence"],
      ["RQ3 Factors", "Pearson correlation tests, multiple linear regression with standardized coefficients and confidence intervals, VIF, residual diagnostics, logistic regression"],
      ["RQ4 Factors by department", "Nested-model (partial) F-tests of factor × department interactions with Holm adjustment, within-department correlations"],
      ["RQ5 Significance", "Summary of every hypothesis test, with decisions at α = 0.05"],
      ["RQ6 Conclusions", "Conclusions generated from the test results; list of study limitations"],
    ];
    $("method-content").innerHTML = `
      <div class="card"><h2 style="margin-top:0">Classification criterion: Under Stress vs Stress-Free</h2>
        <p>Questions 1–3 measure perceived stress over the past two weeks on a 1–5 frequency scale (Never = 1 … Very often = 5). They are combined into a <strong>Stress Index</strong>:</p>
        <div class="formula">Stress Index = ((Q1 + Q2 + Q3) − 3) / 12 × 100 &nbsp; (range 0–100)</div>
        <ul><li><strong>Under Stress</strong>: Stress Index <strong>&gt; 50</strong> (equivalently Q1 + Q2 + Q3 ≥ 10). The student’s average answer is above “Sometimes”, leaning toward “Often”.</li>
        <li><strong>Stress-Free</strong>: Stress Index <strong>≤ 50</strong> (Q1 + Q2 + Q3 ≤ 9). The average answer is “Sometimes” or less often.</li></ul>
        <p><strong>Rationale:</strong> 50 is the midpoint of the scale, where a student reports stress symptoms “Sometimes” on average. Classifying only on the stress questions (not on the factor questions) keeps the outcome separate from the predictors, so the regression in RQ3 is not circular. The classification is a defined research criterion, not a clinical diagnosis.</p></div>
      <div class="card"><h2 style="margin-top:0">Questionnaire and codebook</h2>
        <p>Every participant answers the same 10 questions and selects an academic department (${Q.DEPARTMENTS.map(esc).join(", ")}).</p>
        ${table(["Column", "Question", "Role", "Answer coding"], code)}</div>
      <div class="card"><h2 style="margin-top:0">Data collection</h2>
        <p>Students complete the survey on this website. Each submission is checked and appended as one row to a Google Sheet, together with a random response ID and a timestamp. No names, e-mail addresses or other identifying information are collected. Each time the Results page loads, it reads the full dataset and re-runs every analysis in the browser.</p></div>
      <div class="card"><h2 style="margin-top:0">Statistical methods by research question</h2>${table(["Research question", "Methods"], methods)}
        <p class="small muted">All tests use α = ${ALPHA}. Departments with fewer than ${A.MIN_PER_DEPT} responses are excluded from department comparisons. Calculations were checked against R 4.3.</p></div>`;
  }

  /* ---------------- start ---------------- */
  buildForm();
  renderMethod();
  $("survey-form").addEventListener("submit", onSubmit);
  try {
    const prev = localStorage.getItem("stressSurveySubmitted");
    if (prev && connected) {
      const note = document.createElement("div");
      note.className = "alert alert-info";
      note.textContent = "This device has already submitted a response. Please take the survey only once, unless you are sharing this device with another student.";
      $("survey-form").prepend(note);
    }
  } catch (_) {}
  route();
  loadData();
})();
