let graphSource = "",
  graphData,
  graphTicket = 0,
  detailTicket = 0,
  focusId = "",
  graphKind = "",
  graphQ = "",
  scene;
const hues = {
  目录: "#509aff",
  字段: "#27e3c2",
  实体: "#ab8bff",
  关键词: "#ffb55f",
  显式: "#ffbc62",
  共现: "#8187ff",
  结构: "#34bfdc",
};
function graphPage() {
  const sources = D.sources.filter((s) => D.graphs[s.id]);
  if (!sources.length)
    return '<div class="panel empty">暂无图谱。请先添加目录并导入可解析的数据。</div>';
  if (!D.graphs[graphSource]) graphSource = sources[0].id;
  return `<div class="graphbar"><select aria-label="图谱目录" onchange="graphSource=this.value;resetGraph()">
 ${sources.map((s) => `<option value="${s.id}" ${graphSource == s.id ? "selected" : ""}>${esc(s.path)}</option>`).join("")}</select>
 <select aria-label="关系类型" onchange="graphKind=this.value;focusId='';plotGraph()">
 ${["", "结构", "显式", "共现"].map((k) => `<option value="${k}" ${graphKind == k ? "selected" : ""}>${k ? k + "关系" : "全部关系"}</option>`).join("")}</select>
 <form onsubmit="event.preventDefault();graphQ=this.query.value.trim();focusId='';plotGraph()"><input name="query" value="${esc(graphQ)}" placeholder="搜索实体、字段或关系"><button class="primary">${icon("search")}搜索</button></form>
 <button onclick="resetGraph()">重置</button><a href="/graph/${graphSource}?download=1">${icon("download")}导出图谱</a></div>
 <div class="graphLayout panel"><div class="gmap"><div id="mapInfo"></div><svg id="network" viewBox="0 0 950 620" aria-label="知识关系网络"></svg>
 <div class="gtools"><button title="放大" onclick="zoomGraph(1.25)">＋</button><button title="缩小" onclick="zoomGraph(.8)">−</button><button title="适应画布" onclick="plotGraph()">${icon("maximize")}</button></div>
 <div class="glegend">${["目录", "字段", "实体", "关键词"].map((k) => `<span><i style="background:${hues[k]}"></i>${k}</span>`).join("")}</div></div>
 <aside id="details">加载图谱中…</aside></div>
 <p class="ghelp">L4 知识图谱　·　拖动节点调整位置，滚轮缩放。点击节点或连线查看来源。虚线仅表示同一记录内共现，箭头表示有方向的关系。</p>`;
}
function resetGraph() {
  focusId = graphKind = graphQ = "";
  render();
}
async function loadGraph() {
  let t = ++graphTicket;
  graphData = null;
  if (!$("#network")) return;
  try {
    const r = await fetch("/graph/" + graphSource);
    if (!r.ok) throw Error();
    const g = await r.json();
    if (t != graphTicket || page != 3) return;
    g.nodes.forEach((n, i) => (n.ix = i));
    g.links.forEach((l, i) => (l.ix = i));
    g.byId = new Map(g.nodes.map((n) => [n.id, n]));
    if (!g.byId.has(focusId)) focusId = "";
    graphData = g;
    plotGraph();
  } catch (e) {
    if (t == graphTicket && $("#details"))
      $("#details").textContent = "加载失败，请重置图谱。";
    console.error(e);
  }
}
function zoomGraph(f, x = 475, y = 310) {
  if (!scene) return;
  let next = Math.min(6, Math.max(0.35, scene.k * f));
  scene.x = x - ((x - scene.x) * next) / scene.k;
  scene.y = y - ((y - scene.y) * next) / scene.k;
  scene.k = next;
  transformScene();
}
function transformScene() {
  $("#world")?.setAttribute(
    "transform",
    `translate(${scene.x} ${scene.y}) scale(${scene.k})`,
  );
}
function plotGraph() {
  let g = graphData,
    svg = $("#network");
  if (!g || !svg) return;
  ++detailTicket;
  let term = graphQ.toLowerCase(),
    match = (n) =>
      [n.name, n.field].some((x) => x.toLowerCase().includes(term));
  let edges = g.links.filter((l) => !graphKind || l.kind == graphKind);
  let matches = g.nodes
    .filter(match)
    .sort((a, b) => b.records.length - a.records.length);
  let relevant = new Set(matches.map((n) => n.id));
  if (focusId)
    edges = edges.filter((l) => l.source == focusId || l.target == focusId);
  else if (term)
    edges = edges.filter(
      (l) =>
        relevant.has(l.source) ||
        relevant.has(l.target) ||
        l.relation.toLowerCase().includes(term),
    );
  const ids = new Set(edges.flatMap((l) => [l.source, l.target]));
  if (!graphKind && !focusId) matches.forEach((n) => ids.add(n.id));
  const order = g.nodes
    .filter((n) => ids.has(n.id))
    .sort((a, b) => b.records.length - a.records.length);
  const center =
    g.byId.get(focusId) || matches.find((n) => ids.has(n.id)) || order[0];
  const picks = new Set();
  if (center) picks.add(center.id);
  const ranked = edges.sort((a, b) => b.records.length - a.records.length);
  for (let l of ranked) {
    if (picks.size >= 22) break;
    if (l.source === center.id || l.target === center.id) {
      picks.add(l.source);
      picks.add(l.target);
    }
  }
  for (let n of order) if (picks.size < 22) picks.add(n.id);
  const nodes = [...picks].map((id) => g.byId.get(id));
  edges = ranked
    .filter((l) => picks.has(l.source) && picks.has(l.target))
    .slice(0, 80);
  $("#mapInfo").innerHTML =
    `<b>${fmt(g.nodes.length)}</b> 节点　<b>${fmt(g.links.length)}</b> 关系　<span>当前展示 ${nodes.length} / ${edges.length}</span>`;
  scene = { x: 0, y: 0, k: 1 };
  svg.innerHTML = `<defs>${Object.values(hues)
    .map(
      (c) =>
        `<radialGradient id="r${c.slice(1)}" cx="35%" cy="25%" r="80%"><stop stop-color="${c}"/><stop offset="1" stop-color="${c}" stop-opacity=".25"/></radialGradient>`,
    )
    .join(
      "",
    )}<marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10" fill="#8ce6ff"/></marker></defs><g id="world"></g>`;
  if (!nodes.length) {
    svg.onpointerdown =
      svg.onpointermove =
      svg.onpointerup =
      svg.onwheel =
        null;
    $("#details").innerHTML = empty();
    return;
  }
  Object.assign(center, { x: 475, y: 305, r: 40 });
  let inner = nodes
    .slice(1)
    .filter(
      (n) => n.kind == "字段" && !term && !focusId && center.kind == "目录",
    )
    .slice(0, 6);
  let outer = nodes.slice(1).filter((n) => !inner.includes(n));
  function ring(list, rx, ry) {
    list.forEach((n, i) => {
      let a = (2 * Math.PI * i) / list.length - Math.PI / 2;
      Object.assign(n, {
        x: 475 + rx * Math.cos(a),
        y: 305 + ry * Math.sin(a),
        r: Math.min(27, 13 + Math.log2(n.records.length + 1) * 1.5),
      });
    });
  }
  ring(inner, 184, 119);
  ring(outer, outer.length < 5 ? 286 : 365, outer.length < 5 ? 199 : 218);
  function paint() {
    let pair = new Map();
    $("#world").innerHTML =
      edges
        .map((l) => {
          const a = g.byId.get(l.source),
            b = g.byId.get(l.target),
            dx = b.x - a.x,
            dy = b.y - a.y,
            d = Math.hypot(dx, dy) || 1;
          const key = [a.id, b.id].sort().join(),
            index = pair.get(key) || 0;
          pair.set(key, index + 1);
          const bend =
            (l.kind == "共现" ? 36 : 0) + index * 55 * (a.id < b.id ? 1 : -1);
          const mx = (a.x + b.x) / 2 - (dy / d) * bend,
            my = (a.y + b.y) / 2 + (dx / d) * bend;
          const dist = Math.hypot(mx - b.x, my - b.y) || 1;
          const path =
            a === b
              ? `M${a.x - 12} ${a.y - 12}c-90 -90 114 -90 24 0`
              : `M${a.x} ${a.y}Q${mx} ${my} ${b.x + ((mx - b.x) / dist) * (b.r + 5)} ${b.y + ((my - b.y) / dist) * (b.r + 5)}`;
          return `<g data-link="${l.ix}" class="gedge"><title>${esc(a.name + " · " + l.relation + " · " + b.name + "　" + l.records.length + " 条")}</title><path d="${path}" fill="none" stroke="transparent" stroke-width="14"/><path d="${path}" fill="none" stroke="${hues[l.kind]}" stroke-width="${l.kind == "显式" ? 2.6 : 1.7}" ${l.kind == "共现" ? 'stroke-dasharray="6 5" opacity=".58"' : 'marker-end="url(#arr)" opacity=".76"'}/>${l.kind == "显式" || edges.length <= 8 ? `<text x="${(mx + (a.x + b.x) / 2) / 2}" y="${(my + (a.y + b.y) / 2) / 2 - 6}" fill="${hues[l.kind]}">${esc(l.relation.slice(0, 12))}</text>` : ""}</g>`;
        })
        .join("") +
      nodes
        .map((n) => {
          let c = hues[n.kind];
          return `<g transform="translate(${n.x} ${n.y})" data-node="${n.ix}" class="gnode"><title>${esc(n.name)} · ${n.records.length} 条</title><circle r="${n.r + 7}" fill="${c}" fill-opacity=".09" stroke="${c}" stroke-opacity=".32"/><circle r="${n.r}" fill="url(#r${c.slice(1)})" stroke="${c}" stroke-width="2" style="filter:drop-shadow(0 0 9px ${c}88)"/><text y="5" fill="white" style="stroke:none;font-weight:600">${fmt(n.records.length)}</text><text y="${n.r + 25}" fill="#eff5ff" style="font-size:17px">${esc(n.name.slice(0, 10))}${n.name.length > 10 ? "…" : ""}</text></g>`;
        })
        .join("");
  }
  paint();
  const point = (e) =>
    new DOMPoint(e.clientX, e.clientY).matrixTransform(
      svg.getScreenCTM().inverse(),
    );
  let drag;
  svg.onwheel = (e) => {
    e.preventDefault();
    let p = point(e);
    zoomGraph(e.deltaY > 0 ? 0.89 : 1.12, p.x, p.y);
  };
  svg.onpointerdown = (e) => {
    let p = point(e);
    drag = {
      p,
      origin: p,
      node: e.target.closest("[data-node]")?.dataset.node,
      link: e.target.closest("[data-link]")?.dataset.link,
    };
    svg.setPointerCapture(e.pointerId);
  };
  svg.onpointermove = (e) => {
    if (!drag) return;
    let p = point(e),
      dx = p.x - drag.p.x,
      dy = p.y - drag.p.y;
    if (Math.hypot(p.x - drag.origin.x, p.y - drag.origin.y) > 4)
      drag.moved = true;
    if (!drag.moved) return;
    if (drag.node != null) {
      let n = g.nodes[drag.node];
      n.x += dx / scene.k;
      n.y += dy / scene.k;
      paint();
    } else {
      scene.x += dx;
      scene.y += dy;
      transformScene();
    }
    drag.p = p;
  };
  svg.onpointercancel = () => (drag = null);
  svg.onpointerup = () => {
    if (!drag) return;
    if (!drag.moved) {
      if (drag.node != null) showEvidence("node", +drag.node);
      if (drag.link != null) showEvidence("link", +drag.link);
    }
    drag = null;
  };
  if (term && !matches.length && edges.length)
    showEvidence("link", edges[0].ix);
  else showEvidence("node", center.ix);
}
async function showEvidence(type, ix, offset = 0) {
  const g = graphData,
    isNode = type == "node",
    item = (isNode ? g.nodes : g.links)[ix],
    ticket = ++detailTicket;
  if (!item) return;
  document
    .querySelectorAll("#world .chosen")
    .forEach((el) => el.classList.remove("chosen"));
  document
    .querySelector(`#world [data-${type}="${ix}"]`)
    ?.classList.add("chosen");
  if (!isNode)
    for (let id of [item.source, item.target])
      document
        .querySelector(`#world [data-node="${g.byId.get(id).ix}"]`)
        ?.classList.add("chosen");
  const label = isNode
    ? item.name
    : [
        g.byId.get(item.source).name,
        item.relation,
        g.byId.get(item.target).name,
      ].join(item.kind == "共现" ? " · " : " → ");
  const neighbors = isNode
    ? g.links
        .filter(
          (l) =>
            (!graphKind || l.kind == graphKind) &&
            (l.source == item.id || l.target == item.id),
        )
        .sort((a, b) => b.records.length - a.records.length)
    : [];
  const detail = $("#details");
  detail.innerHTML = `<div class="row"><span style="color:${hues[item.kind]}">${esc(item.kind)}${item.field ? " · " + esc(item.field) : ""}</span><small>${fmt(item.records.length)} 条记录</small></div><h2>${esc(label)}</h2>
 ${
   isNode
     ? `<button class="link" onclick="focusId='${item.id}';graphKind=graphQ='';render()">聚焦一跳邻居 ${icon("focus")}</button>
 <h3>关联关系 · ${neighbors.length}</h3><div class="near">${neighbors.map((l) => `<button onclick="showEvidence('link',${l.ix})"><small>${esc(l.relation)}</small><span>${esc(g.byId.get(l.source == item.id ? l.target : l.source).name)}</span><b>${l.records.length}</b></button>`).join("")}</div>`
     : `<div class="actions"><button onclick="showEvidence('node',${g.byId.get(item.source).ix})">来源节点</button><button onclick="showEvidence('node',${g.byId.get(item.target).ix})">目标节点</button></div>`
 }
 <h3>来源证据</h3><div id="proof">读取中…</div>`;
  icons();
  const r = await fetch(
    "/evidence/" +
      graphSource +
      "?" +
      new URLSearchParams({ type, ix, offset, rev: g.rev }),
  );
  if (!r.ok) {
    if (ticket == detailTicket) detail.textContent = "数据已更新，请重置图谱。";
    return;
  }
  const data = await r.json();
  if (ticket != detailTicket || page != 3) return;
  $("#proof").innerHTML =
    data.items
      .map(
        (row) =>
          `<article>${row.paths
            .map((path) => {
              const file = D.files.find((f) => f.path == path);
              return file
                ? `<a class="link" href="/raw/${file.id}">${icon("download")}${esc(path)}</a>`
                : esc(path);
            })
            .join("")}<div>${esc(
            Object.entries(row.data)
              .map(
                ([k, v]) =>
                  k + " · " + (typeof v === "object" ? JSON.stringify(v) : v),
              )
              .join("　"),
          )}</div></article>`,
      )
      .join("") +
    `<div class="actions">${[-5, 5].map((d) => (offset + d >= 0 && offset + d < data.total ? `<button onclick="showEvidence('${type}',${ix},${offset + d})">${d < 0 ? "上一页" : "下一页"}</button>` : "")).join("")}</div>`;
  icons();
  detail.scrollTop = offset ? $("#proof").offsetTop - detail.offsetTop : 0;
}
