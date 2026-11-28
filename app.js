"use strict";

const $ = (id) => document.getElementById(id);
const state = {nodes: [], byId: new Map(), children: new Map(), expanded: new Set(["data", "data/live"]), selected: null, request: 0};
const icons = {
  folder: '<path d="M3 7V5.5A1.5 1.5 0 0 1 4.5 4H9l2 2h8.5A1.5 1.5 0 0 1 21 7.5v11a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5Z"/>',
  code: '<path d="m8 7-5 5 5 5m8-10 5 5-5 5m-3-13-2 16"/>',
  workbook: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M4 9h16M4 15h16M10 9v12"/>',
  table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M3 14h18M9 4v16M15 4v16"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8" cy="8" r="1.5"/><path d="m3 17 5-5 4 4 4-6 5 7"/>',
  text: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Zm0 0v6h6M8 13h8M8 17h6"/>',
  collapse: '<rect x="7" y="7" width="13" height="13" rx="2"/><path d="M16 4H5a1 1 0 0 0-1 1v11m7-3h5"/>'
};
function icon(kind, className = "glyph") {
  return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[kind] || icons.text}</svg>`;
}
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function size(bytes) { return bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`; }
function kids(id) { return state.children.get(id) || []; }
function ancestors(node) {
  const result = [];
  while (node) { result.unshift(node); node = state.byId.get(node.parent); }
  return result;
}
function isSimulated(node) { return !!node.simulated || node.id.toUpperCase().includes("SIMULATED"); }
function renderTree() {
  const query = $("search").value.trim().toLowerCase();
  const match = (n) => n.name.toLowerCase().includes(query) || n.id.toLowerCase().includes(query) || kids(n.id).some(match);
  const fragment = document.createDocumentFragment();
  function append(node, depth) {
    if (query && !match(node)) return;
    const folder = node.kind === "folder";
    const expanded = folder && (query || state.expanded.has(node.id));
    const row = el("button", `tree-row${state.selected === node.id ? " selected" : ""}`);
    row.type = "button";
    row.dataset.id = node.id;
    row.dataset.kind = node.kind;
    row.style.paddingLeft = `${8 + depth * 17}px`;
    row.title = node.name;
    if (folder) {
      row.setAttribute("aria-expanded", String(!!expanded));
      row.innerHTML = `<svg class="chevron${expanded ? " expanded" : ""}" viewBox="0 0 12 12" aria-hidden="true"><path d="m4 2 4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>${icon("folder")}`;
    } else { row.innerHTML = '<span class="spacer"></span>' + icon(node.kind); }
    if (state.selected === node.id) row.setAttribute("aria-current", "page");
    row.append(el("span", "name", node.name));
    row.addEventListener("click", () => {
      if (folder) state.expanded.has(node.id) ? state.expanded.delete(node.id) : state.expanded.add(node.id);
      navigate(node.id);
    });
    fragment.append(row);
    if (expanded) kids(node.id).forEach((child) => append(child, depth + 1));
  }
  kids(null).forEach((node) => append(node, 0));
  if (!fragment.childNodes.length) fragment.append(el("p", "loading", "No matching files."));
  $("tree").replaceChildren(fragment);
}
function navigate(id) {
  if (state.selected === id) { renderTree(); show(id); }
  else location.hash = encodeURIComponent(id);
}
function breadcrumb(node) {
  const nav = $("breadcrumbs");
  nav.replaceChildren(el("span", "", "GenieFiles"));
  for (const item of ancestors(node)) {
    nav.append(el("span", "divider", "/"));
    if (item.id === node.id) nav.append(el("span", "", item.name));
    else {
      const button = el("button", "", item.name);
      button.addEventListener("click", () => { state.expanded.add(item.id); navigate(item.id); });
      nav.append(button);
    }
  }
}
async function fetchOK(url, json = false) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not open this file (${response.status}).`);
  return json ? response.json() : response.text();
}
async function show(id) {
  const node = state.byId.get(id);
  if (!node) return;
  const request = ++state.request;
  state.selected = id;
  for (const parent of ancestors(node).slice(0, -1)) state.expanded.add(parent.id);
  renderTree();
  breadcrumb(node);
  document.title = `${node.name} — GenieFiles`;
  $("file-title").textContent = node.name;
  $("run-demo").hidden = !["calibration.py", "normal.py", "flash.py", "analyzer.py", "linearreg.py", "results.py"].includes(node.id);
  $("run-demo").dataset.script = node.id;
  $("download").hidden = node.kind === "folder";
  if (node.url) { $("download").href = node.url; $("download").setAttribute("download", node.name); }
  const notices = [];
  if (isSimulated(node)) notices.push("Simulated data");
  if (node.incomplete || id.includes("_incomplete")) notices.push("Incomplete trial");
  $("notice").hidden = !notices.length;
  $("notice").textContent = notices.join(" ");
  $("toolbar").replaceChildren();
  $("preview").replaceChildren(el("p", "empty", "Opening file…"));
  $("status").textContent = node.kind === "folder" ? `${kids(node.id).length} items` : `${size(node.size)} · ${node.path}`;
  try {
    if (node.kind === "folder") return showFolder(node);
    if (node.kind === "image") {
      const wrap = el("div", "image-view");
      const image = el("img");
      image.src = node.url;
      image.alt = `${node.name} — ${node.path}${isSimulated(node) ? " (simulated data)" : ""}`;
      wrap.append(image);
      $("preview").replaceChildren(wrap);
    } else if (node.kind === "workbook" || node.kind === "table") {
      const book = await fetchOK(node.preview, true);
      if (request !== state.request) return;
      showWorkbook(book, node);
    } else {
      const source = await fetchOK(node.url);
      if (request !== state.request) return;
      showSource(source, node);
    }
  } catch (error) {
    if (request !== state.request) return;
    $("preview").replaceChildren(el("p", "empty error", error.message));
  }
}
function showFolder(node) {
  const children = kids(node.id);
  const wrap = el("div", "folder-view");
  const list = el("div", "folder-list");
  for (const child of children) {
    const button = el("button", "folder-entry");
    button.innerHTML = icon(child.kind);
    button.append(el("span", "entry-name", child.name));
    const detail = isSimulated(child) ? "SIMULATED" : child.kind === "folder" ? `${kids(child.id).length} items` : size(child.size);
    button.append(el("span", "entry-detail", detail));
    button.addEventListener("click", () => { if (child.kind === "folder") state.expanded.add(child.id); navigate(child.id); });
    list.append(button);
  }
  wrap.append(list);
  $("preview").replaceChildren(wrap);
}
function escapeHTML(text) { return text.replace(/[&<>"']/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
function colorLine(line, python) {
  if (!python && /^\s*(\/\*|\*|\/\/)/.test(line)) return `<span class="token-comment">${escapeHTML(line)}</span>`;
  const pattern = /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|#.*|\/\/.*|\b(?:import|from|as|def|class|if|elif|else|for|while|return|try|except|finally|with|yield|raise|in|not|and|or|is|None|True|False|async|await|int|void|static|const|include|define|ifdef|ifndef|endif)\b|\b\d+(?:\.\d+)?\b)/g;
  let result = "", cursor = 0;
  for (const token of line.matchAll(pattern)) {
    const value = token[0];
    result += escapeHTML(line.slice(cursor, token.index));
    const type = /^['"]/.test(value) ? "string" : value.startsWith("//") || (python && value.startsWith("#")) ? "comment" : /^\d/.test(value) ? "number" : "keyword";
    result += `<span class="token-${type}">${escapeHTML(value)}</span>`;
    cursor = token.index + value.length;
  }
  return result + escapeHTML(line.slice(cursor));
}
function showSource(source, node) {
  const allLines = source.replace(/\r\n/g, "\n").split("\n");
  const lines = node.kind === "code" ? allLines : allLines.slice(0, 400);
  const wrap = el("div", "");
  const pre = el("div", `code-view${node.kind === "code" ? "" : " plain"}`);
  const python = node.name.endsWith(".py");
  for (let i = 0; i < lines.length; i++) {
    const row = el("div", "code-line");
    row.append(el("span", "line-number", String(i + 1)));
    const code = el("span", "line-text");
    if (node.kind === "code") code.innerHTML = colorLine(lines[i], python);
    else code.textContent = lines[i];
    row.append(code);
    pre.append(row);
  }
  wrap.append(pre);
  if (lines.length < allLines.length) wrap.append(el("div", "text-clip", `Showing ${lines.length} of ${allLines.length} lines. Download the file for the complete capture.`));
  $("preview").replaceChildren(wrap);
  $("status").textContent = `${node.path} · ${allLines.length.toLocaleString()} lines`;
}
function displayValue(value) {
  if (value === null || value === undefined || value === "") return "";
  if (typeof value === "number") {
    if (Number.isInteger(value)) return String(value);
    if (Math.abs(value) >= 0.0001 && Math.abs(value) < 1e7) return value.toFixed(5).replace(/0+$/, "").replace(/\.$/, "");
  }
  return String(value);
}
function showWorkbook(book, node) {
  const select = el("select");
  select.id = "sheet-select";
  for (const sheet of book.sheets) { const option = el("option", "", sheet.name); option.value = sheet.name; select.append(option); }
  const label = el("label");
  select.setAttribute("aria-label", "Worksheet");
  label.append(select);
  const search = el("input");
  search.type = "search";
  search.placeholder = "Filter rows…";
  search.setAttribute("aria-label", "Filter worksheet rows");
  const count = el("span", "");
  $("toolbar").append(label, search, count);
  function render() {
    const sheet = book.sheets.find((s) => s.name === select.value);
    const query = search.value.toLowerCase().trim();
    const titleRows = sheet.titleRows || 0;
    const headers = sheet.rows[titleRows] || [];
    const rows = sheet.rows.slice(titleRows + 1).map((values, index) => ({values, index: index + titleRows + 2}));
    const yellow = new Set((sheet.yellow || []).map(([row, col]) => `${row}:${col}`));
    const filtered = rows.filter((r) => !query || r.values.some((value) => String(value ?? "").toLowerCase().includes(query)));
    count.textContent = `${filtered.length.toLocaleString()} ${filtered.length === 1 ? "row" : "rows"}`;
    const viewport = el("div", "table-viewport");
    if (titleRows) {
      const note = el("details", "table-note");
      note.append(el("summary", "", "Notes"));
      note.append(el("strong", "", displayValue(sheet.rows[0]?.[0])));
      note.append(el("span", "", displayValue(sheet.rows[1]?.[0])));
      viewport.append(note);
    }
    const table = el("table", "data-table");
    table.setAttribute("aria-label", `${node.name}: ${sheet.name}`);
    const head = el("thead"); const header = el("tr");
    header.append(el("th", "", "#"));
    for (const cell of headers) header.append(el("th", "", displayValue(cell)));
    head.append(header); table.append(head);
    const body = el("tbody");
    for (const row of filtered) {
      const tr = el("tr", row.values.some((v) => String(v).toUpperCase().includes("SIMULATED")) ? "simulated" : "");
      tr.append(el("td", "", String(row.index)));
      for (let i = 0; i < headers.length; i++) {
        const value = row.values[i];
        const td = el("td", value === null || value === undefined || value === "" ? "missing" : "", displayValue(value));
        if (yellow.has(`${row.index - 1}:${i}`)) td.classList.add("missing-evidence");
        if (value !== null && value !== undefined) td.title = String(value);
        tr.append(td);
      }
      body.append(tr);
    }
    table.append(body); viewport.append(table);
    if (!filtered.length) viewport.append(el("p", "empty", query ? "No rows match this filter." : "This worksheet has no saved trial rows."));
    $("preview").replaceChildren(viewport);
  }
  select.addEventListener("change", () => { search.value = ""; render(); });
  search.addEventListener("input", render);
  render();
}
$("search").addEventListener("input", renderTree);
$("collapse").innerHTML = icon("collapse");
$("collapse").addEventListener("click", () => { state.expanded.clear(); $("search").value = ""; renderTree(); });
$("tree").addEventListener("keydown", (event) => {
  const row = event.target.closest(".tree-row");
  if (!row) return;
  const rows = [...$("tree").querySelectorAll(".tree-row")];
  let target;
  if (event.key === "ArrowDown") target = rows[Math.min(rows.length - 1, rows.indexOf(row) + 1)];
  if (event.key === "ArrowUp") target = rows[Math.max(0, rows.indexOf(row) - 1)];
  if (event.key === "Home") target = rows[0];
  if (event.key === "End") target = rows.at(-1);
  if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
    const node = state.byId.get(row.dataset.id);
    if (event.key === "ArrowRight" && node.kind === "folder") state.expanded.add(node.id);
    if (event.key === "ArrowLeft") state.expanded.delete(node.id);
    renderTree();
    target = [...$("tree").querySelectorAll(".tree-row")].find((r) => r.dataset.id === node.id);
  }
  if (target) { event.preventDefault(); target.focus(); }
});
function fromHash() {
  let id;
  try { id = decodeURIComponent(location.hash.slice(1)); } catch { id = ""; }
  show(state.byId.has(id) ? id : "calibration.py");
}
window.addEventListener("hashchange", fromHash);
async function start() {
  try {
    const catalog = await fetchOK("catalog.json", true);
    state.nodes = catalog.nodes;
    for (const node of state.nodes) {
      state.byId.set(node.id, node);
      if (!state.children.has(node.parent)) state.children.set(node.parent, []);
      state.children.get(node.parent).push(node);
    }
    const when = new Date(catalog.snapshot);
    $("snapshot").title = `Read only · Saved ${when.toLocaleDateString("en-US", {month:"short", day:"numeric", year:"numeric"})}`;
    fromHash();
  } catch (error) {
    $("file-title").textContent = "Could not open the project";
    $("preview").replaceChildren(el("p", "empty error", error.message));
  }
}
start();
