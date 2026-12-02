/* =============================================================================
 * analysis.js: answers research questions RQ1–RQ6 from the collected data
 * ========================================================================== */
(function (root) {
  const isNode = typeof module !== "undefined" && module.exports;
  const S = isNode ? require("./stats.js") : root.Stats;
  const Q = isNode ? require("./questionnaire.js") : root.Q;

  const ALPHA = 0.05;
  const MIN_PER_DEPT = 3;   // departments with fewer responses are left out of group comparisons
  const MIN_N = { rq1: 5, rq3: 12 };

  const fmtP = (p) => (p == null || isNaN(p) ? "—" : p < 0.001 ? "< 0.001" : p.toFixed(3));
  const pEq = (p) => (p < 0.001 ? "p < 0.001" : `p = ${fmtP(p)}`);
  const decision = (p) => (p == null || isNaN(p) ? "—" : p < ALPHA ? "Reject H0" : "Fail to reject H0");

  // ---------- data preparation ----------
  function prep(rows) {
    const out = [];
    (rows || []).forEach((r) => {
      const o = { response_id: r.response_id, timestamp: r.timestamp, department: String(r.department || "") };
      let ok = Q.DEPARTMENTS.includes(o.department);
      Q.QUESTIONS.forEach((q) => { const v = Number(r[q.id]); o[q.id] = v; if (r[q.id] === "" || r[q.id] == null || !isFinite(v)) ok = false; });
      if (!ok) return;
      o.stress_index = Q.stressIndex(o.q1, o.q2, o.q3);
      o.category = Q.classify(o.stress_index);
      o.under = o.category === "Under Stress" ? 1 : 0;
      out.push(o);
    });
    return out;
  }

  function deptGroups(d) {
    const counts = {};
    d.forEach((r) => (counts[r.department] = (counts[r.department] || 0) + 1));
    const present = Q.DEPARTMENTS.filter((x) => counts[x]);
    const kept = present.filter((x) => counts[x] >= MIN_PER_DEPT);
    return { counts, present, kept, dropped: present.filter((x) => !kept.includes(x)), data: d.filter((r) => kept.includes(r.department)) };
  }

  // ---------- RQ1: overall stress level ----------
  function rq1(d) {
    const n = d.length;
    if (n < MIN_N.rq1) return { ok: false, n, need: MIN_N.rq1 };
    const si = d.map((r) => r.stress_index);
    const tt = S.isConstant(si) ? null : S.tTest(si, Q.SI_THRESHOLD);
    const k = S.sum(d.map((r) => r.under));
    const pt = S.propTest(k, n, 0.5);
    const items = Q.QUESTIONS.filter((q) => q.role === "stress").map((q) => {
      const x = d.map((r) => r[q.id]);
      const t = S.isConstant(x) ? null : S.tTest(x);
      return { id: q.id, label: `${q.id.toUpperCase()}: ${q.short}`, mean: S.mean(x), lo: t ? t.ci[0] : NaN, hi: t ? t.ci[1] : NaN };
    });
    return { ok: true, n, si, mean: S.mean(si), median: S.median(si), sd: S.sd(si), se: S.sd(si) / Math.sqrt(n),
      ci: tt ? tt.ci : [NaN, NaN], ttest: tt, k, pHat: k / n, prop: pt, items };
  }

  // ---------- RQ2: differences among departments ----------
  function rq2(d) {
    const g = deptGroups(d);
    const summary = g.present.map((dep) => {
      const x = d.filter((r) => r.department === dep);
      const v = x.map((r) => r.stress_index), n = v.length;
      const t = n >= 2 && !S.isConstant(v) ? S.tTest(v) : null;
      return { department: dep, n, mean: S.mean(v), sd: n > 1 ? S.sd(v) : NaN, lo: t ? t.ci[0] : NaN, hi: t ? t.ci[1] : NaN,
        pctUnder: 100 * S.mean(x.map((r) => r.under)) };
    }).sort((a, b) => b.mean - a.mean);
    const res = { ok: false, summary, kept: g.kept, dropped: g.dropped };
    if (g.kept.length < 2 || g.data.length <= g.kept.length + 1) return res;

    const groups = g.kept.map((dep) => ({ name: dep, values: g.data.filter((r) => r.department === dep).map((r) => r.stress_index) }));
    const a = S.anova(groups);
    if (!(a.msw > 0)) return res;
    res.ok = true;
    res.data = g.data;
    res.groups = groups;
    res.anova = a;
    res.welch = S.welchAnova(groups);
    res.bf = S.brownForsythe(groups);
    res.shapiro = S.shapiroWilk(a.residuals);
    res.kruskal = S.kruskal(groups);
    res.tukey = S.tukeyHSD(groups, a.msw, a.df2).sort((x, y) => x.p - y.p);
    res.chisq = S.chisqIndependence(g.data.map((r) => r.department), g.data.map((r) => r.category));
    return res;
  }

  // ---------- RQ3: which factors contribute most ----------
  function rq3(d) {
    const n = d.length, y = d.map((r) => r.stress_index);
    const cors = Q.FACTORS.map((f) => {
      const x = d.map((r) => r[f.id]);
      if (n < 4 || S.isConstant(x) || S.isConstant(y)) return { id: f.id, factor: f.short, r: NaN, lo: NaN, hi: NaN, p: NaN };
      const c = S.corTest(x, y);
      return { id: f.id, factor: f.short, r: c.r, lo: c.ci[0], hi: c.ci[1], p: c.p };
    });
    const usable = Q.FACTORS.filter((f) => !S.isConstant(d.map((r) => r[f.id])));
    const res = { ok: false, n, cors, need: usable.length + 5 };
    if (n < Math.max(MIN_N.rq3, usable.length + 5) || S.isConstant(y)) return res;

    const names = ["(Intercept)", ...usable.map((f) => f.short)];
    const X = d.map((r) => [1, ...usable.map((f) => r[f.id])]);
    const fit = S.ols(X, y, names);
    // standardized coefficients: refit on z-scores
    const z = (arr) => { const m = S.mean(arr), s = S.sd(arr); return arr.map((v) => (v - m) / s); };
    const zcols = usable.map((f) => z(d.map((r) => r[f.id])));
    const Xz = d.map((_, i) => [1, ...zcols.map((c) => c[i])]);
    const fitz = S.ols(Xz, z(y), names);
    const holm = S.holm(fit.coefs.slice(1).map((c) => c.p));
    const coefs = fit.coefs.map((c, j) => ({ ...c, term: names[j],
      beta: j ? fitz.coefs[j].b : NaN, betaLo: j ? fitz.coefs[j].lo : NaN, betaHi: j ? fitz.coefs[j].hi : NaN, pHolm: j ? holm[j - 1] : NaN }));
    // variance inflation factors
    const vif = usable.map((f, j) => {
      if (usable.length < 2) return { factor: f.short, vif: 1 };
      const others = usable.filter((_, k) => k !== j);
      const m = S.ols(d.map((r) => [1, ...others.map((o) => r[o.id])]), d.map((r) => r[f.id]));
      return { factor: f.short, vif: 1 / (1 - m.r2) };
    });
    const logit = S.logistic(X, d.map((r) => r.under), names);
    return { ...res, ok: true, fit, coefs, vif, logit, usable };
  }

  // ---------- RQ4: do factors act differently in different departments? ----------
  function rq4(d) {
    const g = deptGroups(d), res = { ok: false, kept: g.kept, dropped: g.dropped };
    if (g.kept.length < 2) return res;
    const data = g.data, levels = g.kept, y = data.map((r) => r.stress_index);
    const dummies = (r) => levels.slice(1).map((l) => (r.department === l ? 1 : 0));
    const interactions = [];
    Q.FACTORS.forEach((f) => {
      const x = data.map((r) => r[f.id]);
      if (S.isConstant(x)) return;
      const Xr = data.map((r) => [1, r[f.id], ...dummies(r)]);
      const Xf = data.map((r) => { const dm = dummies(r); return [1, r[f.id], ...dm, ...dm.map((v) => v * r[f.id])]; });
      const red = S.ols(Xr, y), full = S.ols(Xf, y), t = S.nestedF(red, full);
      if (t) interactions.push({ id: f.id, factor: f.short, ...t });
    });
    if (!interactions.length) return res;
    const holm = S.holm(interactions.map((t) => t.p));
    interactions.forEach((t, i) => (t.pHolm = holm[i]));

    const within = [];
    levels.forEach((dep) => {
      const xd = data.filter((r) => r.department === dep), yd = xd.map((r) => r.stress_index);
      Q.FACTORS.forEach((f) => {
        const x = xd.map((r) => r[f.id]);
        const ok = xd.length >= 4 && !S.isConstant(x) && !S.isConstant(yd);
        const c = ok ? S.corTest(x, yd) : null;
        within.push({ department: dep, id: f.id, factor: f.short, n: xd.length, r: c ? c.r : NaN });
      });
    });
    const top = levels.map((dep) => {
      const w = within.filter((v) => v.department === dep && !isNaN(v.r));
      if (!w.length) return null;
      return w.reduce((a, b) => (Math.abs(b.r) > Math.abs(a.r) ? b : a));
    }).filter(Boolean);
    return { ...res, ok: true, data, levels, interactions, within, top };
  }

  // ---------- RQ5: summary of every hypothesis test ----------
  function rq5(r1, r2, r3, r4) {
    const rows = [];
    const add = (rq, test, h0, stat, p, check) => rows.push({ rq, test, h0, stat, p, check: !!check, decision: decision(p) });
    if (r1.ok) {
      if (r1.ttest) add("RQ1", "One-sample t-test", "Mean Stress Index = 50 (scale midpoint)", `t(${r1.ttest.df}) = ${r1.ttest.t.toFixed(2)}`, r1.ttest.p);
      add("RQ1", "One-sample proportion test", "Proportion Under Stress = 0.50", `χ²(1) = ${r1.prop.stat.toFixed(2)}`, r1.prop.p);
    }
    if (r2.ok) {
      const a = r2.anova;
      add("RQ2", "One-way ANOVA", "All department mean Stress Indices are equal", `F(${a.df1}, ${a.df2}) = ${a.F.toFixed(2)}`, a.p);
      if (r2.welch) add("RQ2", "Welch ANOVA (unequal variances)", "All department means are equal", `F(${r2.welch.df1}, ${r2.welch.df2.toFixed(1)}) = ${r2.welch.F.toFixed(2)}`, r2.welch.p);
      add("RQ2", "Kruskal–Wallis (nonparametric)", "Stress distributions are identical across departments", `H(${r2.kruskal.df}) = ${r2.kruskal.H.toFixed(2)}`, r2.kruskal.p);
      add("RQ2", r2.chisq.simulated ? "Chi-square test of independence (Monte Carlo p)" : "Chi-square test of independence",
        "Stress category is independent of department", `χ² = ${r2.chisq.X2.toFixed(2)}`, r2.chisq.p);
      add("RQ2", "Brown–Forsythe (assumption check)", "Department variances are equal", `F = ${r2.bf.F.toFixed(2)}`, r2.bf.p, true);
      if (r2.shapiro) add("RQ2", "Shapiro–Wilk on ANOVA residuals (assumption check)", "Residuals are normally distributed", `W = ${r2.shapiro.W.toFixed(3)}`, r2.shapiro.p, true);
    }
    if (r3.ok) {
      const f = r3.fit;
      add("RQ3", "Overall regression F-test", "All factor coefficients = 0", `F(${f.df1}, ${f.df}) = ${f.F.toFixed(2)}`, f.pF);
      r3.coefs.slice(1).forEach((c) => { if (!c.aliased) add("RQ3", `Regression t-test: ${c.term}`, `β(${c.term}) = 0`, `t = ${c.t.toFixed(2)}`, c.p); });
    }
    if (r4.ok) r4.interactions.forEach((t) =>
      add("RQ4", `Interaction F-test: ${t.factor} × Department`, `Effect of ${t.factor} is the same in every department`, `F(${t.df1}, ${t.df2}) = ${t.F.toFixed(2)}`, t.p));
    return rows;
  }

  // ---------- RQ6: conclusions ----------
  function conclusions(r1, r2, r3, r4) {
    const out = [];
    if (r1.ok) out.push(`Overall stress (RQ1): the mean Stress Index is ${r1.mean.toFixed(1)} out of 100 (95% CI ${r1.ci[0].toFixed(1)} to ${r1.ci[1].toFixed(1)}, n = ${r1.n}). ` +
      (r1.ttest && r1.ttest.p < ALPHA ? `This is significantly ${r1.mean > 50 ? "above" : "below"} the scale midpoint of 50 (${pEq(r1.ttest.p)}). ` : "This is not significantly different from the scale midpoint of 50. ") +
      `${(100 * r1.pHat).toFixed(0)}% of students are classified Under Stress (95% CI ${(100 * r1.prop.ci[0]).toFixed(0)}% to ${(100 * r1.prop.ci[1]).toFixed(0)}%).`);
    if (r2.ok) {
      const s = r2.summary.filter((x) => r2.kept.includes(x.department)), a = r2.anova;
      out.push(`Departments (RQ2, RQ5): ${s[0].department} reports the highest mean stress (${s[0].mean.toFixed(1)}) and ${s[s.length - 1].department} the lowest (${s[s.length - 1].mean.toFixed(1)}). ` +
        `The one-way ANOVA ${a.p < ALPHA ? "finds a statistically significant difference" : "does not find a statistically significant difference"} between departments (F = ${a.F.toFixed(2)}, ${pEq(a.p)}, η² = ${a.eta2.toFixed(2)}), ` +
        `and the Kruskal–Wallis test ${r2.kruskal.p < ALPHA ? "agrees" : "does not find a significant difference"} (${pEq(r2.kruskal.p)}). ${r2.tukey.filter((t) => t.p < ALPHA).length} Tukey pairwise comparison(s) are significant.`);
    }
    if (r3.ok) {
      const sig = r3.coefs.slice(1).filter((c) => c.p < ALPHA).sort((a, b) => Math.abs(b.beta) - Math.abs(a.beta));
      out.push(`Contributing factors (RQ3): together the factors explain ${(100 * r3.fit.r2).toFixed(0)}% of the variation in stress (R² = ${r3.fit.r2.toFixed(2)}, F-test ${pEq(r3.fit.pF)}). ` +
        (sig.length ? `Significant predictors, strongest first (standardized β): ${sig.map((c) => `${c.term} (β = ${c.beta.toFixed(2)}, ${c.beta > 0 ? "raises" : "lowers"} stress)`).join("; ")}.`
          : "No single factor is a statistically significant predictor once the others are controlled for."));
    }
    if (r4.ok) {
      const s = r4.interactions.filter((t) => t.p < ALPHA);
      out.push(s.length
        ? `Department differences in factors (RQ4): the effect of ${s.map((t) => t.factor).join(", ")} on stress differs significantly between departments (p < 0.05, unadjusted${s.some((t) => t.pHolm < ALPHA) ? "; some remain significant after Holm adjustment" : "; none remain significant after Holm adjustment"}).`
        : "Department differences in factors (RQ4): no factor × department interaction is significant, so there is no statistical evidence that the factors act differently across departments.");
    }
    return out;
  }

  const LIMITATIONS = [
    "Convenience / self-selected sample: students who chose to respond may not represent all students, so results may not generalize.",
    "Self-reported data: answers can be affected by recall error, mood on the day, and social-desirability bias.",
    "Cross-sectional design: the survey captures one point in time, so regression results show association, not causation (for example, stress may cause poor sleep rather than the reverse).",
    "Small or unequal department sample sizes reduce statistical power and make department-level estimates and interaction tests less reliable.",
    "The Stress Index uses three short items rather than a fully validated instrument (such as the 10-item Perceived Stress Scale), and Likert responses are treated as interval data.",
    "The Under Stress / Stress-Free cut-off (Stress Index > 50) is a defined criterion, not a clinical diagnosis.",
    "Many tests are run at once; Holm-adjusted p-values are reported to limit false positives, but some significant results may still occur by chance.",
    "The survey link is public, so duplicate or non-student submissions cannot be fully ruled out.",
  ];

  function analyze(rows) {
    const d = prep(rows);
    const r1 = rq1(d), r2 = rq2(d), r3 = rq3(d), r4 = rq4(d);
    return { d, r1, r2, r3, r4, r5: rq5(r1, r2, r3, r4), conclusions: conclusions(r1, r2, r3, r4) };
  }

  const A = { ALPHA, MIN_PER_DEPT, MIN_N, fmtP, pEq, decision, prep, rq1, rq2, rq3, rq4, rq5, conclusions, analyze, LIMITATIONS };
  if (isNode) module.exports = A;
  else root.Analysis = A;
})(typeof window !== "undefined" ? window : globalThis);
