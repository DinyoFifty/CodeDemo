"use strict";

// Presentation playback only. This module never executes Python or contacts boards.
(() => {
  const dialog = document.getElementById("demo-window");
  const mode = {name: "calibration", antenna: 1};
  let active = null;
  let simulatedTrials = null;

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function button(text, action, className = "demo-button") {
    const node = element("button", className, text);
    node.type = "button";
    node.addEventListener("click", action);
    return node;
  }
  function modeLabel() { return mode.name === "normal" ? "Normal · both antennas" : `Calibration · ANT${mode.antenna}`; }
  function stop() { if (active) active.controller.abort(); }
  function close() { stop(); dialog.close(); }
  dialog.addEventListener("cancel", stop);
  dialog.addEventListener("close", () => { if (!dialog.open) stop(); });

  function open(title, layout = "terminal") {
    stop();
    if (dialog.open) dialog.close();
    const run = {controller: new AbortController()};
    active = run;
    dialog.dataset.layout = layout;
    dialog.dataset.state = "running";
    const header = element("header", "demo-window-header");
    const heading = element("h2", "", title);
    heading.id = "demo-title";
    const badge = element("span", "simulation-badge", "Simulation");
    badge.title = "Presentation demo. No Python, firmware, or physical measurements are run.";
    const dismiss = button("×", close, "demo-close");
    dismiss.setAttribute("aria-label", "Close demo");
    header.append(heading, badge, dismiss);
    const body = element("div", "demo-body");
    body.id = "demo-body";
    dialog.replaceChildren(header, body);
    dialog.showModal();
    return {run, body};
  }
  function valid(run) { return active === run && !run.controller.signal.aborted && dialog.open; }
  function pause(run, ms) {
    return new Promise((resolve) => {
      if (!valid(run)) return resolve(false);
      const abort = () => { clearTimeout(timer); resolve(false); };
      const timer = setTimeout(() => { run.controller.signal.removeEventListener("abort", abort); resolve(valid(run)); }, ms);
      run.controller.signal.addEventListener("abort", abort, {once: true});
    });
  }
  function complete(run) {
    if (!valid(run)) return;
    dialog.dataset.state = "complete";
  }
  function terminal(body, script) {
    const log = element("div", "demo-terminal");
    log.id = "demo-terminal";
    log.setAttribute("role", "log");
    log.setAttribute("aria-live", "polite");
    body.append(log);
    const write = (text, type = "") => {
      log.append(element("div", type, text));
      log.scrollTop = log.scrollHeight;
    };
    write(`PS GenieFiles> python ${script}`, "terminal-command");
    write("Browser simulation · local files are unchanged.", "terminal-muted");
    write("");
    return write;
  }
  async function configure(calibration, antenna = mode.antenna) {
    const script = calibration ? "calibration.py" : "normal.py";
    const {run, body} = open(script);
    const write = terminal(body, script);
    if (calibration) write(`Calibration antenna [1 = ANT1, 2 = ANT2, Enter = ANT1]? ${antenna}`);
    if (!await pause(run, 300)) return;
    write("Configuring bt_cs_ncp…");
    if (!await pause(run, 350)) return;
    write("Configuring bt_cs_soc_reflector_studio…");
    if (!await pause(run, 350)) return;
    mode.name = calibration ? "calibration" : "normal";
    mode.antenna = antenna;
    write("");
    write(calibration ? `Calibration mode · ANT${antenna} · 1 available antenna · 0 AoX control pins` : "Normal mode · ANT1 + ANT2 · 2 available antennas · 1 AoX control pin", "terminal-success");
    write("Both firmware project settings simulated. Next: flash.py.");
    write("Process exited (0).", "terminal-muted");
    const actions = element("div", "demo-actions");
    if (calibration) {
      actions.append(button("Use ANT1", () => configure(true, 1)), button("Use ANT2", () => configure(true, 2)));
    }
    actions.append(button("Close", close));
    body.append(actions);
    complete(run);
  }
  async function flash() {
    const {run, body} = open("flash.py");
    const write = terminal(body, "flash.py");
    write(`Settings: ${modeLabel()}`);
    write("Detecting debug probes…");
    if (!await pause(run, 650)) return;
    write("Found: DEMO-REFLECTOR (simulated USB probe)", "terminal-success");
    write("Board role: reflector");
    write("Firmware project: bt_cs_soc_reflector_studio");
    if (!await pause(run, 350)) return;
    write("Building firmware…");
    if (!await pause(run, 550)) return;
    write("Build complete.");
    write("Programming reflector…");
    const progress = element("progress", "flash-progress");
    progress.max = 100;
    progress.value = 0;
    progress.setAttribute("aria-label", "Simulated flash progress");
    body.append(progress);
    for (let count = 10; count <= 100; count += 10) {
      if (!await pause(run, 90)) return;
      progress.value = count;
    }
    write("Verify: OK · Reset: OK", "terminal-success");
    write("Reflector flash simulation complete.", "terminal-success");
    write("Process exited (0).", "terminal-muted");
    body.append(button("Close", close, "demo-button terminal-close"));
    complete(run);
  }
  function median(values) {
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  }
  async function loadTrials() {
    if (simulatedTrials) return simulatedTrials;
    const prefix = "data/live/guided/Batch2_ANT1-ANT1_SIMULATED_0cm/";
    const csvs = state.nodes.filter((node) => node.id.startsWith(prefix) && node.name === "measurements.csv");
    if (!csvs.length) throw new Error("The saved simulated batch is unavailable.");
    const trials = await Promise.all(csvs.map(async (node) => {
      const summaryNode = state.byId.get(node.id.replace("measurements.csv", "summary.json"));
      const [book, summary] = await Promise.all([fetchOK(node.preview, true), fetchOK(summaryNode.url, true)]);
      const [headers, ...rows] = book.sheets[0].rows;
      const column = headers.indexOf("distanceMain");
      if (column < 0) throw new Error("Filtered distance data are unavailable.");
      const values = rows.map((row) => row[column]).filter((v) => v !== null && v !== "" && v !== undefined).map(Number).filter(Number.isFinite);
      if (!values.length || !Number.isFinite(summary.actual_distance_m)) throw new Error("A simulated recording has no usable distance data.");
      const name = node.id.slice(prefix.length).split("/")[0];
      const baseline = summary.firmware.projects;
      return {id: node.id, name, actual: summary.actual_distance_m, median: median(values), values,
        yaw: summary.conditions.reflector_yaw_deg, initiatorYaw: summary.conditions.initiator_yaw_deg,
        old: [baseline.initiator.wireless_offsets_cm[0], baseline.reflector.wireless_offsets_cm[0]]};
    }));
    trials.sort((a, b) => a.actual - b.actual || a.yaw - b.yaw);
    simulatedTrials = trials;
    return trials;
  }
  const NS = "http://www.w3.org/2000/svg";
  function svgNode(tag, attrs = {}, text) {
    const node = document.createElementNS(NS, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function chartFrame(label, bounds, xLabel, yLabel) {
    const svg = svgNode("svg", {viewBox: "0 0 780 420", role: "img", "aria-label": label});
    const left = 74, top = 20, width = 670, height = 332;
    const x = (value) => left + (value - bounds.x0) / (bounds.x1 - bounds.x0) * width;
    const y = (value) => top + height - (value - bounds.y0) / (bounds.y1 - bounds.y0) * height;
    for (let i = 0; i <= 5; i++) {
      const xv = bounds.x0 + (bounds.x1 - bounds.x0) * i / 5;
      const yv = bounds.y0 + (bounds.y1 - bounds.y0) * i / 5;
      const format = (n) => Number(n.toFixed(2)).toString();
      svg.append(svgNode("line", {x1:x(xv), y1:top, x2:x(xv), y2:top+height, class:"chart-grid"}),
        svgNode("line", {x1:left, y1:y(yv), x2:left+width, y2:y(yv), class:"chart-grid"}),
        svgNode("text", {x:x(xv), y:top+height+23, "text-anchor":"middle", class:"chart-tick"}, format(xv)),
        svgNode("text", {x:left-12, y:y(yv)+5, "text-anchor":"end", class:"chart-tick"}, format(yv)));
    }
    svg.append(svgNode("text", {x:left+width/2,y:402,"text-anchor":"middle",class:"chart-label"}, xLabel),
      svgNode("text", {transform:"translate(20 186) rotate(-90)","text-anchor":"middle",class:"chart-label"}, yLabel));
    return {svg, x, y, left, top, width, height};
  }
  async function analyzer() {
    const {run, body} = open("Channel Sounding Analyzer", "analyzer");
    body.append(element("p", "demo-loading", "Opening simulated recording…"));
    const trials = await loadTrials();
    if (!valid(run)) return;
    const sample = trials.find((trial) => trial.actual === 1 && trial.yaw === 0);
    const values = sample.values.slice(0, 100);
    if (values.length !== 100) throw new Error("The demonstration needs 100 saved readings.");
    const shell = element("div", "mock-analyzer");
    const side = element("aside", "analyzer-sidebar");
    side.append(element("div", "analyzer-device", "Demo initiator"), element("div", "terminal-success", "Connected"),
      element("h3", "", "Reflector"), element("div", "analyzer-device", "Demo reflector"),
      element("div", "terminal-success", "Connected"), element("h3", "", "Mode"), element("div", "", modeLabel()),
      element("h3", "", "Reference distance"), element("div", "", "1 m"),
      element("p", "analyzer-replay", "Saved simulated data · ANT1 · 0 cm capture offsets"));
    const content = element("div", "analyzer-content");
    const metrics = element("div", "analyzer-metrics");
    const count = element("strong", "", "0 / 100");
    count.id = "demo-reading-count";
    const reading = element("span", "", "— m");
    reading.id = "demo-current-reading";
    metrics.append(count, element("span", "", "readings"), reading);
    const lo = Math.min(1, ...values) - 0.12, hi = Math.max(1, ...values) + 0.12;
    const frame = chartFrame("Simulated live distance readings", {x0:0,x1:100,y0:Math.floor(lo*10)/10,y1:Math.ceil(hi*10)/10}, "Reading number", "Distance (m)");
    const reference = svgNode("line", {x1:frame.x(0),y1:frame.y(1),x2:frame.x(100),y2:frame.y(1),class:"chart-reference"});
    const line = svgNode("polyline", {fill:"none",class:"chart-live",points:""});
    frame.svg.append(reference, line);
    const progress = element("progress", "analyzer-progress");
    progress.max = 100; progress.value = 0;
    progress.setAttribute("aria-label", "Simulated readings collected");
    const status = element("div", "analyzer-status", "Recording…");
    status.id = "demo-analyzer-status";
    content.append(metrics, frame.svg, progress, status);
    shell.append(side, content);
    body.replaceChildren(shell);
    const points = [];
    for (let i = 0; i < 100; i++) {
      if (!await pause(run, 65)) return;
      points.push(`${frame.x(i + 1)},${frame.y(values[i])}`);
      line.setAttribute("points", points.join(" "));
      count.textContent = `${i + 1} / 100`;
      reading.textContent = `${values[i].toFixed(3)} m`;
      progress.value = i + 1;
    }
    status.textContent = `100 readings complete · median ${median(values).toFixed(3)} m · disconnecting`;
    status.classList.add("terminal-success");
    complete(run);
    if (!await pause(run, 1200)) return;
    $("status").textContent = "Analyzer demo complete · 100 readings · disconnected";
    close();
  }
  function fitTrials(trials) {
    if (!trials.length) throw new Error("Select at least one recording.");
    const distances = new Map();
    for (const trial of trials) {
      if (!distances.has(trial.actual)) distances.set(trial.actual, new Map());
      const angles = distances.get(trial.actual), angle = `${trial.initiatorYaw}/${trial.yaw}`;
      if (!angles.has(angle)) angles.set(angle, []);
      angles.get(angle).push(trial.median);
    }
    const points = [...distances].sort(([a], [b]) => a - b).map(([actual, angles]) => ({actual, measured:median([...angles.values()].map(median))}));
    const same = points.length === 1;
    const mx = points.reduce((s,p) => s+p.actual,0)/points.length;
    const my = points.reduce((s,p) => s+p.measured,0)/points.length;
    const sxx = points.reduce((s,p) => s+(p.actual-mx)**2,0);
    const slope = same ? 1 : points.reduce((s,p) => s+(p.actual-mx)*(p.measured-my),0)/sxx;
    const intercept = same ? median(trials.map((t) => t.median)) - points[0].actual : my-slope*mx;
    const error = points.reduce((s,p) => s+(p.measured-(slope*p.actual+intercept))**2,0);
    const variation = points.reduce((s,p) => s+(p.measured-my)**2,0);
    const r2 = same || !variation ? null : 1-error/variation;
    const old = trials[0].old;
    if (trials.some((t) => t.old.some((v,i) => v !== old[i]))) throw new Error("Choose recordings with matching captured offsets.");
    return {points,same,slope,intercept,r2,old,recommended:old.map((v) => Math.round(v+intercept*50))};
  }
  function regressionChart(run, body, trials, selected) {
    const chosen = trials.filter((trial) => selected.has(trial.id));
    let fit;
    try { fit = fitTrials(chosen); } catch (error) { const alert = body.querySelector(".demo-selection-error"); alert.textContent = error.message; return; }
    $("demo-title").textContent = "linearreg.py — Distance regression";
    const layout = element("div", "regression-chart-layout");
    const figure = element("div", "regression-figure");
    const max = Math.ceil(Math.max(...fit.points.map((p) => Math.max(p.actual,p.measured))) * 1.05 / 5) * 5;
    const frame = chartFrame("Regression of saved simulated recordings", {x0:0,x1:max,y0:0,y1:max}, "Actual distance (m)", "Median measured distance (m)");
    frame.svg.append(svgNode("line", {x1:frame.x(0),y1:frame.y(0),x2:frame.x(max),y2:frame.y(max),class:"chart-reference"}));
    for (const trial of chosen) frame.svg.append(svgNode("circle", {cx:frame.x(trial.actual),cy:frame.y(trial.median),r:3,class:"chart-trial"}));
    if (!fit.same) frame.svg.append(svgNode("line", {x1:frame.x(0),y1:frame.y(fit.intercept),x2:frame.x(max),y2:frame.y(fit.slope*max+fit.intercept),class:"chart-fit"}));
    else frame.svg.append(svgNode("line", {x1:frame.x(0),y1:frame.y(fit.points[0].measured),x2:frame.x(max),y2:frame.y(fit.points[0].measured),class:"chart-fit"}));
    for (const point of fit.points) frame.svg.append(svgNode("circle", {cx:frame.x(point.actual),cy:frame.y(point.measured),r:6,class:"chart-point"}));
    const legend = element("div", "chart-legend");
    legend.append(element("span", "legend-reference", "Ideal"), element("span", "legend-point", "Median of orientation medians"), element("span", "legend-fit", fit.same ? "Median bias" : "Best fit"));
    figure.append(frame.svg, legend);
    const stats = element("aside", "regression-stats");
    stats.append(element("h3", "", "ANT1 ↔ ANT1"), element("p", "", `${chosen.length} recordings · ${fit.points.length} ${fit.points.length===1?"distance":"distances"}`));
    const equation = element("p", "fit-equation", fit.same ? `Median bias: ${fit.intercept.toFixed(3)} m` : `y = ${fit.slope.toFixed(4)}x ${fit.intercept<0?"−":"+"} ${Math.abs(fit.intercept).toFixed(3)} m`);
    equation.id = "demo-fit-equation";
    stats.append(equation);
    if (fit.r2 !== null) stats.append(element("p", "", `R² = ${fit.r2.toFixed(4)}`));
    if (fit.same) stats.append(element("p", "terminal-muted", "One distance: bias estimate only; slope is not measured."));
    stats.append(element("h3", "", "Captured offsets"), element("p", "", `Initiator ${fit.old[0]} cm · Reflector ${fit.old[1]} cm`), element("h3", "", "Illustrative ANT1 offsets"));
    const rec = element("p", "terminal-success", `Initiator ${fit.recommended[0]} cm · Reflector ${fit.recommended[1]} cm`);
    rec.id = "demo-recommendation";
    stats.append(rec, element("p", "terminal-muted", "Simulated data only. No offset files are changed."));
    const table = element("table", "fit-points");
    const head = element("tr"); head.append(element("th", "", "Actual (m)"), element("th", "", "Median (m)")); table.append(head);
    for (const point of fit.points) { const row = element("tr"); row.append(element("td", "", String(point.actual)), element("td", "", point.measured.toFixed(3))); table.append(row); }
    stats.append(table);
    layout.append(figure, stats);
    const actions = element("div", "demo-actions");
    actions.append(button("Back to recordings", () => regressionPicker(run, body, trials, selected)), button("Close", close));
    body.replaceChildren(layout, actions);
    complete(run);
  }
  function regressionPicker(run, body, trials, selected = new Set(trials.map((t) => t.id))) {
    if (!valid(run)) return;
    $("demo-title").textContent = "linearreg.py — Select recordings";
    const top = element("div", "regression-picker-tools");
    const summary = element("span", "", "Saved simulated batch · ANT1");
    const count = element("span", "selection-count");
    count.id = "demo-selection-count";
    top.append(summary, button("Select all", () => { trials.forEach((t) => selected.add(t.id)); render(); }), button("Clear", () => { selected.clear(); render(); }), count);
    const wrap = element("div", "regression-table-wrap");
    const table = element("table", "regression-table");
    const head = element("thead"), header = element("tr");
    for (const title of ["", "Recording", "Actual (m)", "Yaw", "Median (m)"]) header.append(element("th", "", title));
    head.append(header); table.append(head);
    const rows = element("tbody");
    table.append(rows); wrap.append(table);
    const actions = element("div", "demo-actions");
    const error = element("span", "demo-selection-error");
    error.setAttribute("role", "alert");
    const fit = button("Fit selected", () => regressionChart(run, body, trials, selected), "demo-button primary");
    fit.id = "demo-fit-selected";
    actions.append(error, fit);
    function render() {
      rows.replaceChildren();
      for (const trial of trials) {
        const tr = element("tr", selected.has(trial.id) ? "chosen" : "");
        const check = element("input");
        check.type = "checkbox"; check.checked = selected.has(trial.id);
        check.setAttribute("aria-label", `Select ${trial.name}`);
        check.addEventListener("change", () => { check.checked ? selected.add(trial.id) : selected.delete(trial.id); count.textContent = `${selected.size} selected`; tr.classList.toggle("chosen", check.checked); error.textContent = ""; });
        const cell = element("td"); cell.append(check);
        tr.append(cell, element("td", "", trial.name), element("td", "", String(trial.actual)), element("td", "", `${trial.yaw}°`), element("td", "", trial.median.toFixed(3)));
        rows.append(tr);
      }
      count.textContent = `${selected.size} selected`;
      error.textContent = "";
    }
    body.replaceChildren(top, wrap, actions);
    render();
    dialog.dataset.state = "selecting";
  }
  async function regression() {
    const {run, body} = open("linearreg.py — Select recordings", "regression");
    body.append(element("p", "demo-loading", "Loading saved simulated recordings…"));
    const trials = await loadTrials();
    if (!valid(run)) return;
    regressionPicker(run, body, trials);
  }
  async function results() {
    const {run, body} = open("results.py");
    const write = terminal(body, "results.py");
    write("Opening saved master_results.xlsx…");
    if (!await pause(run, 550)) return;
    complete(run);
    close();
    navigate("master-results");
  }
  async function dispatch(script) {
    let owner = null;
    try {
      const actions = {"calibration.py": () => configure(true), "normal.py": () => configure(false), "flash.py": flash, "analyzer.py": analyzer, "linearreg.py": regression, "results.py": results};
      if (actions[script]) {
        const task = actions[script]();
        owner = active;
        await task;
      }
    } catch (error) {
      if (!dialog.open || active !== owner || !active || active.controller.signal.aborted) return;
      const message = element("p", "demo-error", error.message);
      message.setAttribute("role", "alert");
      $("demo-body").append(message, button("Close", close));
      dialog.dataset.state = "error";
    }
  }
  $("run-demo").addEventListener("click", () => dispatch($("run-demo").dataset.script));
})();
