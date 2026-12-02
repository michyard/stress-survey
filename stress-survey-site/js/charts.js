/* =============================================================================
 * charts.js: Plotly figures for the results pages
 * ========================================================================== */
(function (root) {
  const S = root.Stats, Q = root.Q;
  const INK = "#191919", INK2 = "#5b6470", GRID = "#eceff3";
  const C_FREE = "#257de0", C_UNDER = "#f47230", C_NEG = "#257de0", C_POS = "#ec4647", C_NS = "#9c9c9c";
  // categorical slots in fixed order (one colour per department, never re-ordered)
  const DEPT_COLORS = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17"];
  const deptColor = (dep) => DEPT_COLORS[Q.DEPARTMENTS.indexOf(dep) % DEPT_COLORS.length];
  const wrap = (s) => s.replace(" & ", " &<br>");

  const baseLayout = (title, extra = {}) => Object.assign({
    title: { text: title, x: 0, xanchor: "left", y: 0.985, yref: "container", yanchor: "top", font: { size: 16, color: INK } },
    font: { family: "-apple-system, Segoe UI, Roboto, Arial, sans-serif", size: 13, color: INK2 },
    paper_bgcolor: "#fff", plot_bgcolor: "#fff",
    margin: { l: 60, r: 20, t: 80, b: 55 },
    legend: { orientation: "h", x: 0, xanchor: "left", y: 1.01, yanchor: "bottom", font: { color: INK } },
    hoverlabel: { bgcolor: "#fff", bordercolor: "#c9d1db", font: { color: INK } },
  }, extra);
  const axis = (title, extra = {}) => Object.assign({ title: { text: title, font: { color: INK2 } }, gridcolor: GRID, zerolinecolor: "#cfd5dc", linecolor: "#cfd5dc" }, extra);
  // camera button (top-right of each chart) downloads a high-resolution PNG for the report
  const cfg = { responsive: true, displaylogo: false, modeBarButtons: [["toImage"]], toImageButtonOptions: { format: "png", scale: 2 } };
  const draw = (el, traces, layout) => root.Plotly.react(el, traces, layout, cfg);

  // deterministic jitter so points don't move on every redraw
  const jit = (i, amt) => (((Math.sin(i * 12.9898) * 43758.5453) % 1) - 0.5) * 2 * amt;

  function siDistribution(el, r1) {
    const levels = [...Array(13)].map((_, k) => (k * 100) / 12);
    const counts = levels.map((L) => r1.si.filter((v) => Math.abs(v - L) < 1e-6).length);
    const traces = [
      { type: "bar", name: "Stress-Free", x: levels.filter((L) => L <= 50), y: counts.filter((_, k) => levels[k] <= 50), marker: { color: C_FREE }, hovertemplate: "Stress Index %{x:.1f}<br>%{y} students<extra>Stress-Free</extra>" },
      { type: "bar", name: "Under Stress", x: levels.filter((L) => L > 50), y: counts.filter((_, k) => levels[k] > 50), marker: { color: C_UNDER }, hovertemplate: "Stress Index %{x:.1f}<br>%{y} students<extra>Under Stress</extra>" },
      { type: "scatter", mode: "lines", name: `Mean ${r1.mean.toFixed(1)} (95% CI shaded)`, x: [null], y: [null], line: { color: INK, width: 2 } },
      { type: "scatter", mode: "lines", name: "Cut-off (above 50 = Under Stress)", x: [null], y: [null], line: { color: INK2, width: 1.5, dash: "dash" } },
    ];
    const ymax = Math.max(...counts) * 1.25 + 1;
    draw(el, traces, baseLayout("Distribution of the Stress Index", {
      bargap: 0.08,
      xaxis: axis("Stress Index (0–100)", { range: [-6, 106], tickvals: [0, 25, 50, 75, 100] }),
      yaxis: axis("Number of students", { range: [0, ymax], rangemode: "tozero" }),
      shapes: [
        { type: "rect", x0: r1.ci[0], x1: r1.ci[1], y0: 0, y1: 1, yref: "paper", fillcolor: "rgba(25,25,25,.08)", line: { width: 0 } },
        { type: "line", x0: r1.mean, x1: r1.mean, y0: 0, y1: 1, yref: "paper", line: { color: INK, width: 2 } },
        { type: "line", x0: 54.17, x1: 54.17, y0: 0, y1: 1, yref: "paper", line: { color: INK2, width: 1.5, dash: "dash" } },
      ],
    }));
  }

  function itemMeans(el, r1) {
    const it = [...r1.items].reverse();
    draw(el, [{
      type: "scatter", mode: "markers+text", x: it.map((d) => d.mean), y: it.map((d) => d.label),
      text: it.map((d) => d.mean.toFixed(2)), textposition: "top center", textfont: { color: INK },
      marker: { size: 11, color: C_FREE },
      error_x: { type: "data", symmetric: false, array: it.map((d) => d.hi - d.mean), arrayminus: it.map((d) => d.mean - d.lo), color: C_FREE, thickness: 2, width: 6 },
      hovertemplate: "%{y}<br>Mean %{x:.2f}<extra></extra>",
    }], baseLayout("Mean answer to each stress question (95% CI)", {
      margin: { l: 220, r: 20, t: 60, b: 50 }, showlegend: false, height: 320,
      xaxis: axis("", { range: [0.8, 5.2], tickvals: [1, 2, 3, 4, 5], ticktext: ["1 Never", "2 Rarely", "3 Sometimes", "4 Often", "5 Very often"] }),
      yaxis: axis("", { gridcolor: GRID, range: [-0.5, it.length - 0.3] }),
      shapes: [{ type: "line", x0: 3, x1: 3, y0: 0, y1: 1, yref: "paper", line: { color: INK2, dash: "dash", width: 1 } }],
    }));
  }

  function deptBox(el, r2) {
    const traces = r2.groups.map((g) => ({
      type: "box", name: wrap(g.name), y: g.values, boxpoints: "all", jitter: 0.35, pointpos: 0,
      marker: { color: deptColor(g.name), size: 6, opacity: 0.65 }, line: { color: deptColor(g.name), width: 1.5 },
      fillcolor: "rgba(0,0,0,0.03)", hoverinfo: "y", showlegend: false,
    }));
    const s = r2.summary.filter((x) => r2.kept.includes(x.department));
    const order = r2.groups.map((g) => g.name);
    s.sort((a, b) => order.indexOf(a.department) - order.indexOf(b.department));
    traces.push({
      type: "scatter", mode: "markers", name: "Mean with 95% CI", x: s.map((x) => wrap(x.department)), y: s.map((x) => x.mean),
      marker: { symbol: "diamond", size: 12, color: "#fff", line: { color: INK, width: 2 } },
      error_y: { type: "data", symmetric: false, array: s.map((x) => x.hi - x.mean), arrayminus: s.map((x) => x.mean - x.lo), color: INK, thickness: 2, width: 8 },
      hovertemplate: "Mean %{y:.1f}<extra></extra>",
    });
    draw(el, traces, baseLayout("Stress Index by department", {
      xaxis: axis(""), yaxis: axis("Stress Index", { range: [-5, 105] }),
      shapes: [{ type: "line", x0: 0, x1: 1, xref: "paper", y0: 50, y1: 50, line: { color: INK2, dash: "dash", width: 1 } }],
    }));
  }

  function deptShare(el, r2) {
    const deps = r2.groups.map((g) => g.name);
    const share = (cat) => deps.map((dep) => { const x = r2.data.filter((r) => r.department === dep); return x.filter((r) => r.category === cat).length / x.length; });
    const under = share("Under Stress");
    draw(el, [
      { type: "bar", name: "Under Stress", x: deps.map(wrap), y: under, marker: { color: C_UNDER, line: { color: "#fff", width: 2 } }, text: under.map((v) => `${Math.round(100 * v)}%`), textposition: "inside", insidetextanchor: "end", textfont: { color: INK }, hovertemplate: "%{y:.0%} Under Stress<extra></extra>" },
      { type: "bar", name: "Stress-Free", x: deps.map(wrap), y: under.map((v) => 1 - v), marker: { color: C_FREE, line: { color: "#fff", width: 2 } }, hovertemplate: "%{y:.0%} Stress-Free<extra></extra>" },
    ], baseLayout("Share of students Under Stress by department", { barmode: "stack", xaxis: axis(""), yaxis: axis("Share of students", { tickformat: ".0%", range: [0, 1] }) }));
  }

  function tukey(el, r2) {
    const t = [...r2.tukey].sort((a, b) => a.diff - b.diff);
    const sig = t.map((x) => x.p < 0.05);
    const mk = (flag, name, color) => {
      const s = t.filter((_, i) => sig[i] === flag);
      return { type: "scatter", mode: "markers", name, x: s.map((x) => x.diff), y: s.map((x) => x.comparison), marker: { color, size: 9 },
        error_x: { type: "data", symmetric: false, array: s.map((x) => x.hi - x.diff), arrayminus: s.map((x) => x.diff - x.lo), color, thickness: 2, width: 4 },
        hovertemplate: "%{y}<br>Difference %{x:.1f}<extra></extra>" };
    };
    draw(el, [mk(false, "Not significant", C_NS), mk(true, "Significant (adjusted p < 0.05)", C_UNDER)],
      baseLayout("Tukey HSD: pairwise differences in mean Stress Index (95% family-wise CI)", {
        height: Math.max(300, 110 + 28 * t.length), margin: { l: 330, r: 20, t: 80, b: 50 },
        xaxis: axis("Difference in mean Stress Index"), yaxis: axis("", { categoryorder: "array", categoryarray: t.map((x) => x.comparison), automargin: true }),
        shapes: [{ type: "line", x0: 0, x1: 0, y0: 0, y1: 1, yref: "paper", line: { color: INK2, width: 1 } }],
      }));
  }

  function coefficients(el, r3) {
    const c = r3.coefs.slice(1).filter((x) => !x.aliased).sort((a, b) => Math.abs(a.beta) - Math.abs(b.beta));
    const group = (x) => (x.p >= 0.05 ? "Not significant" : x.beta > 0 ? "Raises stress (p < 0.05)" : "Lowers stress (p < 0.05)");
    const colors = { "Raises stress (p < 0.05)": C_POS, "Lowers stress (p < 0.05)": C_NEG, "Not significant": C_NS };
    const traces = Object.keys(colors).map((g) => {
      const s = c.filter((x) => group(x) === g);
      return { type: "scatter", mode: "markers+text", name: g, x: s.map((x) => x.beta), y: s.map((x) => x.term), text: s.map((x) => x.beta.toFixed(2)), textposition: "top center", textfont: { color: INK },
        marker: { color: colors[g], size: 11 }, error_x: { type: "data", symmetric: false, array: s.map((x) => x.betaHi - x.beta), arrayminus: s.map((x) => x.beta - x.betaLo), color: colors[g], thickness: 2, width: 5 },
        hovertemplate: "%{y}<br>β = %{x:.3f}<extra></extra>" };
    });
    draw(el, traces, baseLayout("Standardized regression coefficients (β) with 95% CI, ranked by strength", {
      height: 130 + 48 * c.length, margin: { l: 150, r: 20, t: 85, b: 55 },
      xaxis: axis("Standardized β (change in Stress Index, in SDs, per 1 SD of the factor)"),
      yaxis: axis("", { categoryorder: "array", categoryarray: c.map((x) => x.term) }),
      shapes: [{ type: "line", x0: 0, x1: 0, y0: 0, y1: 1, yref: "paper", line: { color: INK2, width: 1 } }],
    }));
  }

  function lineFit(x, y) {
    const mx = S.mean(x), my = S.mean(y);
    let sxy = 0, sxx = 0;
    x.forEach((v, i) => { sxy += (v - mx) * (y[i] - my); sxx += (v - mx) ** 2; });
    const b = sxx ? sxy / sxx : 0;
    return { a: my - b * mx, b };
  }

  function factorScatter(el, d) {
    const fs = Q.FACTORS, traces = [], annotations = [], layout = baseLayout("Stress Index against each factor (least-squares line)", {
      grid: { rows: 2, columns: 4, pattern: "independent", xgap: 0.08, ygap: 0.28 }, showlegend: false, height: 560, margin: { l: 55, r: 15, t: 70, b: 40 } });
    const y = d.map((r) => r.stress_index);
    fs.forEach((f, k) => {
      const ax = k ? k + 1 : "", x = d.map((r) => r[f.id]);
      traces.push({ type: "scatter", mode: "markers", x: x.map((v, i) => v + jit(i + k * 1000, f.type === "number" && f.max > 10 ? 0.4 : 0.12)), y: y.map((v, i) => v + jit(i * 7 + k, 1.2)),
        xaxis: "x" + ax, yaxis: "y" + ax, marker: { color: C_FREE, size: 5, opacity: 0.45 }, hovertemplate: `${f.short}: %{x:.1f}<br>Stress Index: %{y:.0f}<extra></extra>` });
      if (!S.isConstant(x)) {
        const { a, b } = lineFit(x, y), x0 = Math.min(...x), x1 = Math.max(...x);
        traces.push({ type: "scatter", mode: "lines", x: [x0, x1], y: [a + b * x0, a + b * x1], xaxis: "x" + ax, yaxis: "y" + ax, line: { color: INK, width: 2 }, hoverinfo: "skip" });
      }
      layout["xaxis" + ax] = axis("", { title: { text: "" } });
      layout["yaxis" + ax] = axis(k % 4 === 0 ? "Stress Index" : "", { range: [-8, 108] });
      annotations.push({ text: `<b>${f.short}</b>`, xref: `x${ax} domain`, yref: `y${ax} domain`, x: 0.5, y: 1.13, showarrow: false, font: { color: INK, size: 12 } });
    });
    layout.annotations = annotations;
    draw(el, traces, layout);
  }

  function diagnostics(el, r3) {
    const res = r3.fit.residuals, fit = r3.fit.fitted, n = res.length;
    const sorted = [...res].sort((a, b) => a - b), theo = sorted.map((_, i) => S.qnorm((i + 1 - 0.5) / n));
    const sd = S.sd(res), m = S.mean(res), lo = Math.min(...theo), hi = Math.max(...theo);
    draw(el, [
      { type: "scatter", mode: "markers", x: fit, y: res, marker: { color: C_FREE, size: 6, opacity: 0.6 }, hovertemplate: "Fitted %{x:.1f}<br>Residual %{y:.1f}<extra></extra>" },
      { type: "scatter", mode: "markers", x: theo, y: sorted, xaxis: "x2", yaxis: "y2", marker: { color: C_FREE, size: 6, opacity: 0.6 }, hovertemplate: "Theoretical %{x:.2f}<br>Residual %{y:.1f}<extra></extra>" },
      { type: "scatter", mode: "lines", x: [lo, hi], y: [m + sd * lo, m + sd * hi], xaxis: "x2", yaxis: "y2", line: { color: INK2, width: 1.5 }, hoverinfo: "skip" },
    ], baseLayout("Regression assumption checks", {
      grid: { rows: 1, columns: 2, pattern: "independent", xgap: 0.12 }, showlegend: false, height: 360,
      xaxis: axis("Fitted Stress Index"), yaxis: axis("Residual"), xaxis2: axis("Theoretical normal quantile"), yaxis2: axis("Residual (sorted)"),
      shapes: [{ type: "line", x0: 0, x1: 1, xref: "x domain", y0: 0, y1: 0, yref: "y", line: { color: INK2, width: 1 } }],
      annotations: [
        { text: "<b>Residuals vs fitted</b> (look for no pattern)", xref: "x domain", yref: "y domain", x: 0, y: 1.1, xanchor: "left", showarrow: false, font: { color: INK, size: 12 } },
        { text: "<b>Normal Q–Q plot</b> (points near the line)", xref: "x2 domain", yref: "y2 domain", x: 0, y: 1.1, xanchor: "left", showarrow: false, font: { color: INK, size: 12 } },
      ],
    }));
  }

  function heatmap(el, r4) {
    const deps = r4.levels, fs = [...Q.FACTORS].reverse();
    const z = fs.map((f) => deps.map((dep) => { const w = r4.within.find((v) => v.department === dep && v.id === f.id); return w && !isNaN(w.r) ? w.r : null; }));
    draw(el, [{
      type: "heatmap", x: deps.map(wrap), y: fs.map((f) => f.short), z, zmin: -1, zmax: 1, xgap: 3, ygap: 3,
      colorscale: [[0, "#1757ac"], [0.25, "#84b9f3"], [0.5, "#efefef"], [0.75, "#f5a3a3"], [1, "#c62828"]],
      texttemplate: "%{z:.2f}", textfont: { color: INK }, hovertemplate: "%{y} in %{x}<br>r = %{z:.2f}<extra></extra>",
      colorbar: { title: { text: "r" }, thickness: 12 },
    }], baseLayout("Correlation of each factor with the Stress Index, within each department", {
      height: 440, margin: { l: 140, r: 20, t: 60, b: 70 }, xaxis: axis("", { gridcolor: "rgba(0,0,0,0)" }), yaxis: axis("", { gridcolor: "rgba(0,0,0,0)" }),
    }));
  }

  function slopes(el, r4, factorId) {
    const f = Q.FACTORS.find((x) => x.id === factorId), traces = [];
    r4.levels.forEach((dep) => {
      const xd = r4.data.filter((r) => r.department === dep), x = xd.map((r) => r[f.id]), y = xd.map((r) => r.stress_index), col = deptColor(dep);
      traces.push({ type: "scatter", mode: "markers", name: dep, legendgroup: dep, x: x.map((v, i) => v + jit(i + dep.length * 31, f.type === "number" && f.max > 10 ? 0.4 : 0.1)), y,
        marker: { color: col, size: 6, opacity: 0.5 }, hovertemplate: `${dep}<br>${f.short}: %{x:.1f}<br>Stress Index: %{y:.0f}<extra></extra>` });
      if (!S.isConstant(x) && xd.length >= 3) {
        const { a, b } = lineFit(x, y), x0 = Math.min(...x), x1 = Math.max(...x);
        traces.push({ type: "scatter", mode: "lines", name: dep, legendgroup: dep, showlegend: false, x: [x0, x1], y: [a + b * x0, a + b * x1], line: { color: col, width: 3 }, hovertemplate: `${dep}: slope ${b.toFixed(2)}<extra></extra>` });
      }
    });
    draw(el, traces, baseLayout(`One regression line per department: ${f.short}`, {
      height: 470, margin: { l: 60, r: 20, t: 90, b: 55 },
      xaxis: axis(f.short + (f.unit ? ` (${f.unit})` : " (1–5 scale)")), yaxis: axis("Stress Index", { range: [-5, 105] }),
    }));
  }

  root.Charts = { siDistribution, itemMeans, deptBox, deptShare, tukey, coefficients, factorScatter, diagnostics, heatmap, slopes, resize: (el) => root.Plotly.Plots.resize(el) };
})(window);
