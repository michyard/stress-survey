/* =============================================================================
 * stats.js: statistical methods (results checked against R 4.3)
 * -----------------------------------------------------------------------------
 * Probability distributions come from jStat. Everything else is implemented
 * here: t-tests, proportion test, one-way ANOVA, Welch ANOVA, Brown–Forsythe,
 * Shapiro–Wilk, Kruskal–Wallis, Tukey HSD, chi-square, correlation, multiple
 * linear regression, logistic regression, and Holm adjustment.
 * ========================================================================== */
(function (root) {
  const J = root.jStat || (typeof require !== "undefined" ? require("../vendor/jstat.min.js") : null);
  const S = {};

  // ---------- basics ----------
  S.sum = (a) => a.reduce((s, x) => s + x, 0);
  S.mean = (a) => S.sum(a) / a.length;
  S.variance = (a) => { const m = S.mean(a); return a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1); };
  S.sd = (a) => Math.sqrt(S.variance(a));
  S.median = (a) => { const b = [...a].sort((x, y) => x - y), n = b.length; return n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2; };
  S.isConstant = (a) => a.every((x) => x === a[0]);

  // ---------- distributions ----------
  S.qnorm = (p) => J.normal.inv(p, 0, 1);
  S.pnorm = (x) => J.normal.cdf(x, 0, 1);
  S.qt = (p, df) => J.studentt.inv(p, df);
  S.pt2 = (t, df) => J.ibeta(df / (df + t * t), df / 2, 0.5);                 // two-sided p
  S.pFupper = (f, d1, d2) => (f <= 0 ? 1 : J.ibeta(d2 / (d2 + d1 * f), d2 / 2, d1 / 2));
  S.pChisqUpper = (x, df) => (x <= 0 ? 1 : 1 - J.lowRegGamma(df / 2, x / 2));
  S.pNorm2 = (z) => 2 * (1 - J.normal.cdf(Math.abs(z), 0, 1));
  S.qtukey = (p, k, df) => J.tukey.inv(p, k, df);
  S.ptukeyUpper = (q, k, df) => Math.max(0, 1 - J.tukey.cdf(q, k, df));

  // ---------- one sample ----------
  S.tTest = function (x, mu = 0, conf = 0.95) {
    const n = x.length, m = S.mean(x), sd = S.sd(x), se = sd / Math.sqrt(n), df = n - 1;
    const tc = S.qt(1 - (1 - conf) / 2, df), t = (m - mu) / se;
    return { n, mean: m, sd, se, df, t, p: S.pt2(t, df), ci: [m - tc * se, m + tc * se] };
  };

  // Same as R prop.test(x, n, p0) with continuity correction (Wilson score interval)
  S.propTest = function (x, n, p0 = 0.5, conf = 0.95) {
    const est = x / n, yates = Math.min(0.5, Math.abs(x - n * p0));
    const stat = (Math.abs(x - n * p0) - yates) ** 2 / (n * p0 * (1 - p0));
    const z = S.qnorm(1 - (1 - conf) / 2), z22n = (z * z) / (2 * n);
    let pc = est + yates / n;
    const hi = pc >= 1 ? 1 : (pc + z22n + z * Math.sqrt(pc * (1 - pc) / n + z22n / (2 * n))) / (1 + 2 * z22n);
    pc = est - yates / n;
    const lo = pc <= 0 ? 0 : (pc + z22n - z * Math.sqrt(pc * (1 - pc) / n + z22n / (2 * n))) / (1 + 2 * z22n);
    return { x, n, est, stat, df: 1, p: S.pChisqUpper(stat, 1), ci: [lo, hi] };
  };

  // ---------- k groups ----------
  // groups: array of {name, values}
  S.anova = function (groups) {
    const all = groups.flatMap((g) => g.values), N = all.length, k = groups.length, gm = S.mean(all);
    let ssb = 0, ssw = 0;
    const residuals = [];
    groups.forEach((g) => {
      const m = S.mean(g.values);
      ssb += g.values.length * (m - gm) ** 2;
      g.values.forEach((v) => { ssw += (v - m) ** 2; residuals.push(v - m); });
    });
    const df1 = k - 1, df2 = N - k, msb = ssb / df1, msw = ssw / df2, F = msb / msw;
    return { df1, df2, ssb, ssw, msb, msw, F, p: S.pFupper(F, df1, df2), eta2: ssb / (ssb + ssw), residuals };
  };

  // R oneway.test(var.equal = FALSE)
  S.welchAnova = function (groups) {
    const k = groups.length;
    const n = groups.map((g) => g.values.length), m = groups.map((g) => S.mean(g.values)), v = groups.map((g) => S.variance(g.values));
    if (v.some((x) => !(x > 0))) return null;
    const w = n.map((ni, i) => ni / v[i]), sw = S.sum(w);
    const mw = S.sum(w.map((wi, i) => wi * m[i])) / sw;
    const tmp = S.sum(w.map((wi, i) => (1 - wi / sw) ** 2 / (n[i] - 1))) / (k * k - 1);
    const F = S.sum(w.map((wi, i) => wi * (m[i] - mw) ** 2)) / ((k - 1) * (1 + 2 * (k - 2) * tmp));
    const df1 = k - 1, df2 = 1 / (3 * tmp);
    return { F, df1, df2, p: S.pFupper(F, df1, df2) };
  };

  // Brown–Forsythe (Levene with medians): ANOVA on |x - group median|
  S.brownForsythe = function (groups) {
    const dev = groups.map((g) => { const md = S.median(g.values); return { name: g.name, values: g.values.map((x) => Math.abs(x - md)) }; });
    const a = S.anova(dev);
    return { F: a.F, df1: a.df1, df2: a.df2, p: a.p };
  };

  S.rank = function (a) {
    const idx = a.map((v, i) => [v, i]).sort((x, y) => x[0] - y[0]);
    const r = new Array(a.length), ties = [];
    for (let i = 0; i < idx.length;) {
      let j = i;
      while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
      const avg = (i + j) / 2 + 1;
      for (let t = i; t <= j; t++) r[idx[t][1]] = avg;
      ties.push(j - i + 1);
      i = j + 1;
    }
    return { ranks: r, ties };
  };

  S.kruskal = function (groups) {
    const all = groups.flatMap((g) => g.values), n = all.length, { ranks, ties } = S.rank(all);
    let pos = 0, stat = 0;
    groups.forEach((g) => { const rs = ranks.slice(pos, pos + g.values.length); pos += g.values.length; stat += S.sum(rs) ** 2 / rs.length; });
    const tieCorr = 1 - S.sum(ties.map((t) => t ** 3 - t)) / (n ** 3 - n);
    const H = ((12 * stat) / (n * (n + 1)) - 3 * (n + 1)) / tieCorr, df = groups.length - 1;
    return { H, df, p: S.pChisqUpper(H, df) };
  };

  // Tukey HSD (same pair order and sign as R: later level minus earlier level)
  S.tukeyHSD = function (groups, msw, dfE, conf = 0.95) {
    const k = groups.length, q = S.qtukey(conf, k, dfE), out = [];
    for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) {
      const a = groups[i], b = groups[j];
      const diff = S.mean(b.values) - S.mean(a.values);
      const se = Math.sqrt((msw / 2) * (1 / a.values.length + 1 / b.values.length));
      out.push({ comparison: `${b.name} vs ${a.name}`, diff, lo: diff - q * se, hi: diff + q * se, p: S.ptukeyUpper(Math.abs(diff) / se, k, dfE) });
    }
    return out;
  };

  // Shapiro–Wilk normality test (Royston 1995, algorithm AS R94, as used by R)
  S.shapiroWilk = function (xIn) {
    const x = [...xIn].sort((a, b) => a - b), n = x.length;
    if (n < 3 || n > 5000 || x[n - 1] - x[0] < 1e-12) return null;
    const poly = (c, v) => c.reduce((s, ci, i) => s + ci * v ** i, 0);
    const nn2 = Math.floor(n / 2), a = new Array(nn2 + 1).fill(0);
    if (n === 3) a[1] = Math.SQRT1_2;
    else {
      const m = [0]; let summ2 = 0;
      for (let i = 1; i <= nn2; i++) { m[i] = S.qnorm((i - 0.375) / (n + 0.25)); summ2 += m[i] ** 2; }
      summ2 *= 2;
      const ssumm2 = Math.sqrt(summ2), rsn = 1 / Math.sqrt(n);
      const c1 = [0, 0.221157, -0.147981, -2.07119, 4.434685, -2.706056];
      const c2 = [0, 0.042981, -0.293762, -1.752461, 5.682633, -3.582633];
      const a1 = poly(c1, rsn) - m[1] / ssumm2;
      let i1, fac;
      if (n > 5) {
        i1 = 3;
        const a2 = -m[2] / ssumm2 + poly(c2, rsn);
        fac = Math.sqrt((summ2 - 2 * m[1] ** 2 - 2 * m[2] ** 2) / (1 - 2 * a1 ** 2 - 2 * a2 ** 2));
        a[2] = a2;
      } else {
        i1 = 2;
        fac = Math.sqrt((summ2 - 2 * m[1] ** 2) / (1 - 2 * a1 ** 2));
      }
      a[1] = a1;
      for (let i = i1; i <= nn2; i++) a[i] = -m[i] / fac;
    }
    // full coefficient vector (antisymmetric), W = (sum A_i x_(i))^2 / SS
    const A = new Array(n).fill(0);
    for (let i = 1; i <= nn2; i++) { A[i - 1] = -a[i]; A[n - i] = a[i]; }
    const xm = S.mean(x), ss = S.sum(x.map((v) => (v - xm) ** 2));
    const W = Math.min(1, S.sum(A.map((ai, i) => ai * x[i])) ** 2 / ss);
    let p;
    if (n === 3) p = Math.max(0, (6 / Math.PI) * (Math.asin(Math.sqrt(W)) - Math.PI / 3));
    else {
      const w1 = Math.log(1 - W), lnn = Math.log(n);
      let mu, sig, y = w1;
      if (n <= 11) {
        const gamma = poly([-2.273, 0.459], n);
        if (y >= gamma) return { W, p: 1e-99 };
        y = -Math.log(gamma - y);
        mu = poly([0.544, -0.39978, 0.025054, -6.714e-4], n);
        sig = Math.exp(poly([1.3822, -0.77857, 0.062767, -0.0020322], n));
      } else {
        mu = poly([-1.5861, -0.31082, -0.083751, 0.0038915], lnn);
        sig = Math.exp(poly([-0.4803, -0.082676, 0.0030302], lnn));
      }
      p = 1 - S.pnorm((y - mu) / sig);
    }
    return { W, p };
  };

  // ---------- chi-square test of independence ----------
  // rowsLab, colsLab: per-observation labels. Monte Carlo p-value (like R's
  // simulate.p.value) when any expected count is below 5.
  function rng(seed) { return function () { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  S.chisqIndependence = function (rowsLab, colsLab, B = 5000) {
    const rl = [...new Set(rowsLab)], cl = [...new Set(colsLab)];
    const tab = (cols) => { const t = rl.map(() => cl.map(() => 0)); rowsLab.forEach((r, i) => { t[rl.indexOf(r)][cl.indexOf(cols[i])]++; }); return t; };
    const obs = tab(colsLab), n = rowsLab.length;
    const rs = obs.map((r) => S.sum(r)), cs = cl.map((_, j) => S.sum(obs.map((r) => r[j])));
    const E = rs.map((r) => cs.map((c) => (r * c) / n));
    const stat = (t) => { let s = 0; t.forEach((row, i) => row.forEach((o, j) => { if (E[i][j] > 0) s += (o - E[i][j]) ** 2 / E[i][j]; })); return s; };
    const X2 = stat(obs), df = (rl.length - 1) * (cl.length - 1);
    const small = E.some((r) => r.some((e) => e < 5));
    let p;
    if (!small) p = S.pChisqUpper(X2, df);
    else {
      const rand = rng(20261130), perm = [...colsLab];
      let ge = 0;
      for (let b = 0; b < B; b++) {
        for (let i = perm.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
        if (stat(tab(perm)) >= X2 - 1e-9) ge++;
      }
      p = (1 + ge) / (B + 1);
    }
    return { rows: rl, cols: cl, table: obs, expected: E, X2, df, p, simulated: small, B };
  };

  // ---------- correlation ----------
  S.corTest = function (x, y) {
    const n = x.length, mx = S.mean(x), my = S.mean(y);
    let sxy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; }
    const r = sxy / Math.sqrt(sxx * syy), df = n - 2, t = r * Math.sqrt(df / (1 - r * r));
    const z = Math.atanh(r), se = 1 / Math.sqrt(n - 3), zc = S.qnorm(0.975);
    return { r, t, df, p: S.pt2(t, df), ci: n > 3 ? [Math.tanh(z - zc * se), Math.tanh(z + zc * se)] : [NaN, NaN] };
  };

  // ---------- linear models ----------
  // Sweep operator on [X'WX X'Wy; y'WX y'Wy]. Columns that are (nearly) linear
  // combinations of earlier ones are left out ("aliased"), as R's lm() does.
  function sweepFit(X, y, w) {
    const n = X.length, p = X[0].length, A = [];
    for (let i = 0; i <= p; i++) A.push(new Array(p + 1).fill(0));
    for (let r = 0; r < n; r++) {
      const row = X[r].concat([y[r]]), wr = w ? w[r] : 1;
      for (let i = 0; i <= p; i++) for (let j = i; j <= p; j++) A[i][j] += wr * row[i] * row[j];
    }
    for (let i = 0; i <= p; i++) for (let j = 0; j < i; j++) A[i][j] = A[j][i];
    const diag0 = A.map((r, i) => r[i]), swept = new Array(p).fill(false);
    for (let k = 0; k < p; k++) {
      if (!(A[k][k] > 1e-9 * Math.max(diag0[k], 1e-300))) continue;
      const d = A[k][k];
      for (let j = 0; j <= p; j++) A[k][j] /= d;
      for (let i = 0; i <= p; i++) {
        if (i === k) continue;
        const b = A[i][k];
        for (let j = 0; j <= p; j++) A[i][j] -= b * A[k][j];
        A[i][k] = -b / d;
      }
      A[k][k] = 1 / d;
      swept[k] = true;
    }
    const coef = swept.map((s, k) => (s ? A[k][p] : NaN));
    return { coef, swept, rank: swept.filter(Boolean).length, inv: A, rss: A[p][p] };
  }

  S.ols = function (X, y, names) {
    const n = X.length, f = sweepFit(X, y), p = f.rank, df = n - p;
    const fitted = X.map((row) => row.reduce((s, xij, j) => s + (f.swept[j] ? xij * f.coef[j] : 0), 0));
    const residuals = y.map((yi, i) => yi - fitted[i]);
    const rss = S.sum(residuals.map((r) => r * r));
    const sigma = Math.sqrt(rss / df), tc = S.qt(0.975, df), ym = S.mean(y);
    const tss = S.sum(y.map((v) => (v - ym) ** 2)), r2 = 1 - rss / tss;
    const coefs = f.coef.map((b, j) => {
      if (!f.swept[j]) return { name: names ? names[j] : j, b: NaN, se: NaN, t: NaN, p: NaN, lo: NaN, hi: NaN, aliased: true };
      const se = sigma * Math.sqrt(f.inv[j][j]), t = b / se;
      return { name: names ? names[j] : j, b, se, t, p: S.pt2(t, df), lo: b - tc * se, hi: b + tc * se };
    });
    const df1 = p - 1, F = (tss - rss) / df1 / (rss / df);
    return { n, rank: p, df, rss, sigma, r2, adjR2: 1 - (1 - r2) * (n - 1) / df, F, df1, pF: S.pFupper(F, df1, df), coefs, fitted, residuals };
  };

  // Partial F-test comparing nested models (R: anova(reduced, full))
  S.nestedF = function (reduced, full) {
    const ddf = reduced.df - full.df;
    if (ddf <= 0 || full.df <= 0) return null;
    const F = ((reduced.rss - full.rss) / ddf) / (full.rss / full.df);
    return { F, df1: ddf, df2: full.df, p: S.pFupper(F, ddf, full.df) };
  };

  // Logistic regression by iteratively reweighted least squares (R: glm binomial)
  S.logistic = function (X, y, names) {
    const n = X.length, p = X[0].length;
    let b = new Array(p).fill(0), dev = Infinity, converged = false, f = null, it;
    for (it = 0; it < 50; it++) {
      const eta = X.map((row) => row.reduce((s, x, j) => s + x * (b[j] || 0), 0));
      const mu = eta.map((e) => Math.min(1 - 1e-10, Math.max(1e-10, 1 / (1 + Math.exp(-e)))));
      const w = mu.map((m) => m * (1 - m)), z = eta.map((e, i) => e + (y[i] - mu[i]) / w[i]);
      f = sweepFit(X, z, w);
      b = f.coef.map((c) => (isNaN(c) ? 0 : c));
      const eta2 = X.map((row) => row.reduce((s, x, j) => s + x * b[j], 0));
      const newDev = -2 * S.sum(eta2.map((e, i) => { const m = Math.min(1 - 1e-12, Math.max(1e-12, 1 / (1 + Math.exp(-e)))); return y[i] * Math.log(m) + (1 - y[i]) * Math.log(1 - m); }));
      if (Math.abs(newDev - dev) / (Math.abs(newDev) + 0.1) < 1e-10) { dev = newDev; converged = true; break; }
      dev = newDev;
    }
    const zc = S.qnorm(0.975);
    const coefs = b.map((bj, j) => {
      if (!f.swept[j]) return { name: names ? names[j] : j, b: NaN, aliased: true };
      const se = Math.sqrt(f.inv[j][j]), z = bj / se;
      return { name: names ? names[j] : j, b: bj, se, z, p: S.pNorm2(z), OR: Math.exp(bj), lo: Math.exp(bj - zc * se), hi: Math.exp(bj + zc * se) };
    });
    const eta = X.map((row) => row.reduce((s, x, j) => s + x * b[j], 0));
    const accuracy = S.mean(eta.map((e, i) => ((e > 0 ? 1 : 0) === y[i] ? 1 : 0)));
    const separation = !converged || b.some((bj) => Math.abs(bj) > 15);
    return { coefs, deviance: dev, aic: dev + 2 * f.rank, accuracy, converged, separation, iterations: it + 1 };
  };

  // Holm step-down adjustment (R: p.adjust(method = "holm"))
  S.holm = function (p) {
    const m = p.length, order = p.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]), out = new Array(m);
    let run = 0;
    order.forEach(([v, i], k) => { run = Math.max(run, Math.min(1, (m - k) * v)); out[i] = run; });
    return out;
  };

  if (typeof module !== "undefined" && module.exports) module.exports = S;
  else root.Stats = S;
})(typeof window !== "undefined" ? window : globalThis);
