const $ = (s) => document.querySelector(s),
  icon = (n) => '<i data-lucide="' + n + '"></i>',
  icons = () => lucide.createIcons(),
  fmt = (n) => n.toLocaleString("en-US"),
  esc = (s) =>
    String(s)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;"),
  time = (t) => new Date(t * 1000).toLocaleString("zh-CN", { hour12: false }),
  colors = ["#5195ff", "#21d9d2", "#a281ff", "#ffaf54", "#42dfa0", "#ef77ad"],
  names = [
    "原始数据",
    "清洗数据",
    "融合数据",
    "知识索引",
    "知识图谱",
    "智能资产",
  ],
  pages = [
    "数据总览",
    "监听目录",
    "数据分层",
    "知识图谱",
    "智能资产",
    "运行日志",
  ],
  syms = ["database", "list-filter", "layers", "brain-circuit", "boxes"];
let D,
  page = location.hash == "#graph" ? 3 : location.hash == "#training" ? 4 : 0,
  layer = 0,
  charts = [],
  period = 24,
  start = 0,
  q = "",
  src = "",
  tid,
  serial = 0;
function toast(msg) {
  let el = $("#toast");
  el.textContent = msg;
  el.style.display = "block";
  clearTimeout(tid);
  tid = setTimeout(() => (el.style.display = "none"), 3100);
}
async function sync(force = false) {
  try {
    const r = await fetch("/api", { cache: "no-store" }),
      data = await r.json();
    const changed =
      force ||
      !D ||
      D.rev != data.rev ||
      JSON.stringify(D.sources) != JSON.stringify(data.sources);
    D = data;
    $("#status").style.color = D.paused ? "#ffc064" : "";
    $("#status").innerHTML =
      '<i class="dot"></i>' + (D.paused ? "监听已暂停" : "智能体运行中");
    if (changed) render();
  } catch (e) {
    console.error(e);
    $("#status").textContent = "连接异常";
  }
}
async function act(action, id, form) {
  const f = form ? new FormData(form) : new FormData();
  f.set("action", action);
  f.set("id", id);
  try {
    let r = await fetch("/action", {
      method: "POST",
      body: f,
      headers: { "X-Flux": "1" },
    });
    if (!r.ok)
      throw Error(
        r.status === 413
          ? "上传内容超过限制"
          : r.status === 400
            ? await r.text()
            : "操作失败，请检查路径与权限",
      );
    $("dialog").close();
    await sync(true);
    toast(
      {
        scan: "扫描完成",
        add: "已添加目录",
        upload: "已导入文件",
        remove: "已取消监听",
      }[action] || "已更新监听状态",
    );
  } catch (e) {
    if ($("dialog").open) $("#error").textContent = e.message;
    else toast(e.message);
  }
}
function modal(title, html) {
  $("#modal").innerHTML =
    '<div class="row"><h2>' +
    title +
    '</h2><button class="bare" onclick="document.querySelector(\'dialog\').close()">' +
    icon("x") +
    "</button></div>" +
    html +
    '<p id="error" class="bad"></p>';
  icons();
  $("dialog").showModal();
}
function settings() {
  if (D.demo)
    return modal(
      "演示环境",
      '<p>此预览仅包含临时生成的示例。请下载本地版配置自己的目录和目标模型。</p><p><a href="https://github.com/shanhenianyuan/FluxMind/archive/refs/heads/main.zip" download>下载源码和部署说明</a></p>',
    );
  modal(
    "运行设置",
    "<p>监听根目录</p><pre>" +
      esc(D.root) +
      "</pre><p>递归扫描间隔 2 秒 · 文件解析在本机进行 · 模型评测按服务端配置执行<br>单文件上限 32 MB · 隐藏文件和符号链接将跳过<br>支持 CSV、TSV、JSON、JSONL、XLSX、PDF、DOCX、TXT、LOG 和 Markdown。</p><p>最近扫描 " +
      time(D.last) +
      '</p><p><a href="https://github.com/shanhenianyuan/FluxMind/archive/refs/heads/main.zip" download>下载源码与本地部署说明</a></p><div class="actions"><button onclick="act(\'pause\')">' +
      (D.paused ? "恢复" : "暂停") +
      "自动监听</button></div>",
  );
}
function add() {
  modal(
    "添加监听目录",
    `<p>输入相对目录名，系统将监听服务端 ${esc(D.root)} 下的对应文件夹。不存在时自动创建。添加后可在「监听目录」中导入文件。</p><form onsubmit="event.preventDefault();act('add',0,this)"><input name="path" required placeholder="例如 业务数据/订单"><div class="actions"><button class="primary">添加目录</button></div></form>`,
  );
}
function upload(id) {
  modal(
    "导入文件",
    `<p>导入至 ${esc(D.sources.find((s) => s.id == id).path)}，单次合计不超过 32 MB。重名文件不会覆盖。</p><form onsubmit="event.preventDefault();act('upload',${id},this)"><input type="file" name="files" required multiple><div class="actions"><button class="primary">开始导入</button></div></form>`,
  );
}
function removeDir(i) {
  modal(
    "取消监听",
    `<p>将停止监听并从当前视图移除该目录的数据及资产。源文件与历史快照将保留。</p><div class="actions"><button onclick="act('remove',${i})">确认取消监听</button></div>`,
  );
}
function go(p, l = 0, s = "", query = "") {
  if (p == 2 && l == 4) p = 3;
  if (p == 3) graphSource = s || graphSource;
  history.replaceState(
    null,
    "",
    location.pathname + (p == 3 ? "#graph" : p == 4 ? "#training" : ""),
  );
  page = p;
  layer = l;
  src = s;
  q = query;
  start = 0;
  render();
  window.scrollTo(0, 0);
}
function render() {
  charts.forEach((c) => c.dispose());
  charts = [];
  $("#nav").innerHTML = pages
    .map(
      (n, i) =>
        `<button class="${page == i ? "active" : ""}" onclick="go(${i})">${icon(["layout-dashboard", "folder-open", "layers", "network", "boxes", "scroll-text"][i])}${n}</button>`,
    )
    .join("");
  $("h1").textContent = pages[page];
  $("#view").innerHTML = [overview, folders, levels, graphPage, assets, logs][
    page
  ]();
  icons();
  if (!page) draw();
  if (page == 2) results();
  if (page == 3) loadGraph();
  if (page == 4 && trainingTab) loadSamples();
  if (D.demo) {
    $(".title .actions").innerHTML =
      '<span class="demotag">隔离演示</span><a href="https://github.com/shanhenianyuan/FluxMind/archive/refs/heads/main.zip" download>' +
      icon("download") +
      "本地部署</a>";
    if (page == 1)
      document
        .querySelectorAll(
          ".box button:not(.link),.box button.bad,.box button[onclick*=toggle]",
        )
        .forEach((b) => b.remove());
    icons();
  }
}
function spark(n) {
  let bins = Array(16).fill(0);
  D.files.forEach((f) => {
    const i = Math.floor((f.mtime - D.last + 86400) / 5400);
    if (i >= 0 && i < 16) bins[i] += [1, f.count, f.unique, f.assets][n];
  });
  let pts = bins.map((v, i) => [i * 8, 43 - (37 * v) / Math.max(1, ...bins)]),
    d = "M" + pts[0];
  pts
    .slice(1)
    .forEach(
      ([x, y], i) =>
        (d +=
          " C" +
          (x - 4) +
          " " +
          pts[i][1] +
          " " +
          (x - 4) +
          " " +
          y +
          " " +
          x +
          " " +
          y),
    );
  return `<svg class="spark" viewBox="0 0 120 50" preserveAspectRatio="none"><title>近 24 小时，按文件修改时间归集，重复项计入最新来源</title><defs><linearGradient id="s${n}" x2="0" y2="1"><stop stop-color="var(--c)" stop-opacity=".35"/><stop offset="1" stop-color="var(--c)" stop-opacity="0"/></linearGradient></defs><path fill="url(#s${n})" d="${d} V50 H0Z"/><path d="${d}" fill="none" stroke="var(--c)" stroke-width="2"/></svg>`;
}
function stage(i) {
  let c = colors[i],
    id = "a" + i;
  return `<svg class="stage" viewBox="0 0 210 165" style="color:${c}" overflow="visible"><defs>
 <radialGradient id="${id}r"><stop stop-color="${c}" stop-opacity=".48"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>
 <linearGradient id="${id}b" x2="0" y2="1"><stop stop-color="${c}" stop-opacity="0"/><stop offset="1" stop-color="${c}" stop-opacity=".28"/></linearGradient>
 <linearGradient id="${id}f"><stop stop-color="${c}" stop-opacity=".7"/><stop offset=".49" stop-color="${c}" stop-opacity=".14"/><stop offset=".51" stop-color="${c}" stop-opacity=".65"/><stop offset="1" stop-color="${c}" stop-opacity=".2"/></linearGradient></defs>
 <ellipse cx="105" cy="104" rx="106" ry="59" fill="url(#${id}r)"/>
 ${[2, 1, 0].map((k) => `<g transform="translate(105 ${91 + k * 13})" stroke-linejoin="round" stroke="${c}" opacity="${1 - k * 0.22}"><path d="M-61 0v8l61 29 61-29V0Z" fill="#0c1931"/><path d="M-61 0v8l61 29 61-29V0L0 29Z" fill="url(#${id}f)"/><path d="M-61 0 0-29 61 0 0 29Z" fill="#101e37"/><path d="M-61 0 0-29 61 0 0 29Z" fill="url(#${id}r)" stroke-width="1.6"/><path d="M-51 0 0-24 51 0 0 24Z" fill="none" opacity=".52"/><path d="M-59 1 0 29 59 1" stroke="white" fill="none" opacity=".6"/></g>`).join("")}
 <path d="M54 5V91L105 115 156 91V5" fill="url(#${id}b)"/>
 ${Array.from({ length: 25 }, (_, k) => `<circle cx="${47 + ((k * 71 + i * 31) % 117)}" cy="${14 + ((k * k * 11 + i * 7) % 81)}" r="${0.55 + (k % 3) * 0.38}" fill="${c}" opacity="${0.36 + (k % 5) * 0.14}"/>`).join("")}
 <ellipse cx="105" cy="61" rx="66" ry="60" fill="url(#${id}r)"/>
 <g transform="translate(80 32) scale(2.1)" style="filter:drop-shadow(0 0 5px ${c})" stroke="#eaffff" fill="none" stroke-width="1.55" stroke-linejoin="round" stroke-linecap="round">${lucide.icons[
   ["Database", "ListFilter", "Layers", "BrainCircuit", "Network", "Boxes"][i]
 ]
   .map(
     ([tag, props]) =>
       "<" +
       tag +
       " " +
       Object.entries(props)
         .map(([a, b]) => a + '="' + b + '"')
         .join(" ") +
       " />",
   )
   .join("")}</g></svg>`;
}
function wire(i) {
  return `<svg class="wire" style="left:${10 + i * 16}%" viewBox="0 0 240 56" preserveAspectRatio="none"><defs><linearGradient id="w${i}"><stop stop-color="${colors[i]}"/><stop offset="1" stop-color="${colors[i + 1]}"/></linearGradient></defs>${[-1, 0, 1].map((j) => `<path d="M0 ${28 + j * 23}H75l22 ${-j * 15}h46l22 ${j * 15}H240" fill="none" stroke="url(#w${i})" opacity="${j ? 0.48 : 0.95}" stroke-width="${j ? 1 : 1.8}"/>`).join("")}<path d="M5 28H230" stroke="white" stroke-dasharray="4 39" opacity=".8"><animate attributeName="stroke-dashoffset" from="43" to="0" dur="1.9s" repeatCount="indefinite"/></path><path d="M113 22l6 6-6 6m8-12 6 6-6 6" fill="#10233e" stroke="${colors[i + 1]}" stroke-width="2.4"/></svg>`;
}
function overview() {
  let nums = [D.counts[0], D.counts[1], D.counts[2], D.counts[5]];
  return `<div class="cards">${["原始文件", "清洗记录", "去重记录", "智能资产"].map((t, i) => `<div class="metric" style="--c:${colors[[0, 1, 2, 3][i]]}" onclick="go(${i == 3 ? "4" : "2," + i})"><div class="label"><span class="badge">${icon(["files", "database", "layers", "boxes"][i])}</span>${t}</div><div class="number">${fmt(nums[i])}</div>${spark(i)}</div>`).join("")}</div>
 <div class="panel pipeline"><div class="head"><h2>数据加工流水线</h2><button class="link" onclick="go(2)">查看分层 ${icon("chevron-right")}</button></div><div class="flow">${[0, 1, 2, 3, 4].map((i) => wire(i)).join("")}${names.map((t, i) => `<button style="--c:${colors[i]}" class="node" onclick="go(2,${i})">${stage(i)}<b>${t}</b><small><strong>${fmt(D.counts[i])}</strong>${["个文件", "条记录", "条记录", "条索引", "个节点", "个资产"][i]}</small></button>`).join("")}</div></div>
 <div class="graphs"><div class="panel"><div class="head"><h2>数据变化趋势</h2><div class="legend" title="按文件修改时间统计，左轴为文件数，右轴为清洗记录数"><i style="background:#5195ff"></i>文件数<i style="background:#21d9d2"></i>清洗记录</div><select onchange="period=+this.value;trend()">${[24, 168, 720].map((v, i) => `<option value="${v}" ${period == v ? "selected" : ""}>近 ${["24 小时", "7 天", "30 天"][i]}</option>`).join("")}</select></div><div class="plot" id="trend"></div></div><div class="panel"><div class="head"><h2>文件类型分布</h2></div><div class="donut"><div id="pie" class="plot"></div><div class="types"></div></div></div></div>
 <div class="panel"><div class="head"><h2>最近活动</h2><button class="link" onclick="go(5)">全部日志 ${icon("chevron-right")}</button></div>${logtable(6)}</div>`;
}
function draw() {
  charts = [echarts.init($("#trend")), echarts.init($("#pie"))];
  trend();
  const types = new Map();
  for (let f of D.files) {
    let ext = f.path.split("/").pop().split(".");
    let t = ext.length > 1 ? ext.pop().toUpperCase() : "无后缀";
    types.set(t, (types.get(t) || 0) + 1);
  }
  const data = [...types]
    .sort((a, b) => b[1] - a[1])
    .map(([name, value], i) => ({
      name,
      value,
      itemStyle: { color: colors[i % colors.length] },
    }));
  $(".types").innerHTML = data
    .map(
      ({ name, value, itemStyle }) =>
        `<button><i class="dot" style="color:${itemStyle.color}"></i>${esc(name.slice(0, 10))}<span>${value}</span><em>${((100 * value) / D.files.length).toFixed(1)}%</em></button>`,
    )
    .join("");
  $(".types")
    .querySelectorAll("button")
    .forEach(
      (b, i) => (b.onclick = () => go(2, 0, "", "格式=" + data[i].name)),
    );
  charts[1].setOption({
    title: {
      text: String(D.files.length),
      subtext: "文件总数",
      left: "center",
      top: "39%",
      itemGap: 6,
      textStyle: { color: "#eff5ff", fontSize: 27 },
      subtextStyle: { color: "#93a5c3", fontSize: 13 },
    },
    tooltip: { trigger: "item", renderMode: "richText" },
    series: [
      {
        type: "pie",
        radius: ["56%", "76%"],
        itemStyle: { borderColor: "#101a2c", borderWidth: 3, borderRadius: 5 },
        label: { show: false },
        data,
      },
    ],
  });
  charts[1].on("click", (x) => go(2, 0, "", "格式=" + x.name));
}
function trend() {
  const n = period == 24 ? 24 : period / 24,
    step = (period * 3600) / n,
    base = D.last - step * n,
    files = Array(n).fill(0),
    rows = files.slice();
  D.files.forEach((f) => {
    let idx = Math.floor((f.mtime - base) / step);
    if (idx >= 0 && idx < n) {
      files[idx]++;
      rows[idx] += f.count;
    }
  });
  const labels = files.map((_, i) => {
    let d = new Date(1000 * (base + (i + 1) * step));
    return period == 24
      ? String(d.getHours()).padStart(2, 0) +
          ":" +
          String(d.getMinutes()).padStart(2, 0)
      : d.getMonth() + 1 + "/" + d.getDate();
  });
  charts[0].setOption(
    {
      tooltip: {
        trigger: "axis",
        backgroundColor: "#101c33",
        textStyle: { color: "#eee" },
        borderColor: "#263857",
      },
      grid: { left: 38, top: 32, bottom: 41, right: 46 },
      xAxis: {
        type: "category",
        data: labels,
        boundaryGap: false,
        axisTick: { show: false },
        axisLabel: { color: "#889ab9", margin: 16 },
        axisLine: { show: false },
      },
      yAxis: [0, 1].map((i) => ({
        type: "value",
        minInterval: 1,
        splitNumber: 4,
        axisLabel: { color: "#8999b4" },
        splitLine: {
          show: !i,
          lineStyle: { color: "#26344c", type: "dashed" },
        },
      })),
      series: [files, rows].map((data, i) => ({
        type: "line",
        name: ["文件数", "清洗记录"][i],
        data,
        yAxisIndex: i,
        smooth: 0.35,
        showSymbol: false,
        lineStyle: { width: 2.5 },
        color: colors[i],
        areaStyle: {
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: colors[i] + "65" },
            { offset: 1, color: colors[i] + "03" },
          ]),
        },
      })),
    },
    true,
  );
}
function folders() {
  return `<p>监听根目录　${esc(D.root)}　 · 　每 2 秒扫描一次</p><div class="grid" style="margin-top:18px">${D.sources.map((s) => `<div class="box panel"><div class="row"><span class="badge" style="--c:#529bff">${icon("folder-open")}</span><span class="${s.online ? "good" : "bad"}">${!s.online ? "目录离线" : D.paused || !s.enabled ? "已暂停" : "监听中"}</span></div><h3>${esc(s.path)}</h3><p>${D.files.filter((f) => f.src == s.id).length} 个文件 · ${D.files.filter((f) => f.src == s.id && f.err).length} 项异常</p><div class="row"><button onclick="upload(${s.id})" ${!s.online ? "disabled" : ""}>导入文件</button><button class="link" onclick="go(2,0,${s.id})">查看</button><button class="link" onclick="act('toggle',${s.id})">${s.enabled ? "暂停" : "启用"}</button><button class="link bad" onclick="removeDir(${s.id})">移除</button></div></div>`).join("") || empty()}</div>`;
}
function levels() {
  return `<div class="tabs">${names.map((name, i) => `<button class="${layer == i ? "active" : ""}" onclick="go(2,${i},src)">L${i}　${name}　${fmt(D.counts[i])}</button>`).join("")}</div><p>${["保留原始文件快照。点击下载可查看当前版本。", "统一字段名，清除空值与多余空格。", "按目录合并内容相同的记录，保留全部来源路径。", "根据字段和正文自动提取关键词，建立本地检索索引。", "图谱节点与关系。", "目录生成 Skill 和查询工具。存在已筛选的模型缺口时，额外生成 SFT 微调数据包。"][layer]}</p><div class="panel"><form class="pad search" onsubmit="event.preventDefault();q=this.query.value;src=this.source.value;start=0;results()"><select name="source"><option value="">全部目录</option>${D.sources.map((s) => `<option value="${s.id}" ${src == s.id ? "selected" : ""}>${esc(s.path)}</option>`).join("")}</select><input name="query" value="${esc(q)}" placeholder="检索文件名、关键词或内容"><button class="primary">搜索</button></form><div id="results"></div></div>`;
}
function table(head, rows) {
  return rows.length
    ? `<div class="table"><table><thead><tr>${head.map((h) => "<th>" + h + "</th>").join("")}</tr></thead><tbody>${rows.map((r) => "<tr>" + r.map((v) => "<td>" + v + "</td>").join("") + "</tr>").join("")}</tbody></table></div>`
    : empty();
}
function empty() {
  return '<div class="empty">暂无匹配数据</div>';
}
const dl = (x) =>
  `<a href="/asset/${x.src}/${x.kind}">${icon("download")}下载 ${x.kind}</a>`;
async function results() {
  const s = ++serial,
    data = await (
      await fetch(
        "/rows/" + layer + "?" + new URLSearchParams({ q, src, start }),
      )
    ).json();
  if (s != serial || page != 2) return;
  let heads = [
    ["文件路径", "大小", "修改时间", "处理结果", "操作"],
    ["来源", "记录"],
    ["来源", "融合记录"],
    ["来源", "索引内容", "关键词"],
    [],
    ["目录", "类型", "记录数", "操作"],
  ];
  $("#results").innerHTML =
    table(
      heads[layer],
      data.items.map((x) => {
        if (!layer)
          return [
            esc(x.path),
            (x.size / 1024).toFixed(1) + " KB",
            time(x.mtime),
            x.err
              ? '<span class="bad">' + esc(x.err) + "</span>"
              : '<span class="good">' + x.count + " 条记录</span>",
            x.hash ? `<a class="link" href="/raw/${x.id}">下载</a>` : "—",
          ];
        if (layer == 5) return [esc(x.path), x.kind, x.count, dl(x)];
        let r = [
          esc(x.path || x.paths.join("、")),
          esc(JSON.stringify(x.data)),
        ];
        if (layer == 3) r.push(esc(x.tags.join(" · ")));
        return r;
      }),
    ) +
    `<div class="row pad"><p>共 ${fmt(data.total)} 项　${1 + start / 50} / ${Math.max(1, Math.ceil(data.total / 50))} 页</p><div class="actions"><button ${!start ? "disabled" : ""} onclick="start-=50;results()">上一页</button><button ${start + 50 >= data.total ? "disabled" : ""} onclick="start+=50;results()">下一页</button></div></div>`;
  icons();
}
function retrievalAssets() {
  return `<p>资产随目录自动更新。下载包包含索引数据，请仅与受信任的使用者共享。</p><div class="grid" style="margin-top:18px">${
    D.assets
      .filter((x) => x.kind != "SFT")
      .map(
        (x) =>
          `<div class="box panel"><div class="label"><span class="badge" style="--c:${x.kind == "Tool" ? colors[1] : colors[2]}">${icon(x.kind == "Tool" ? "terminal" : "brain-circuit")}</span>${x.kind}</div><h3>${esc(x.path)} · ${x.kind == "Tool" ? "查询工具" : "检索技能"}</h3><p>${fmt(x.count)} 条记录 · ${x.kind == "Tool" ? "解压后运行 python query.py 关键词" : "解压到智能体的 skills 目录"}</p><div class="row"><button class="link" onclick="go(2,3,${x.src})">浏览索引</button>${dl(x)}</div></div>`,
      )
      .join("") || empty()
  }</div>`;
}
function logtable(n) {
  return table(
    ["时间", "处理事件", "状态"],
    D.logs
      .slice(0, n)
      .map((l) => [
        time(l.t),
        esc(l.msg),
        l.err
          ? '<span class="bad">异常</span>'
          : '<span class="good">完成</span>',
      ]),
  );
}
function logs() {
  return '<p>最近 300 条事件</p><div class="panel">' + logtable(300) + "</div>";
}
window.onresize = () => charts.forEach((c) => c.resize());
sync();
setInterval(() => sync(), 2000);
