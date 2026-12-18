let trainingTab = true,
  sampleStatus = "",
  sampleSource = "",
  sampleTerm = "",
  samplePage = 0,
  sampleRows = [],
  sampleToken = 0;
const tLabels = {
  gap: "已入选",
  known: "模型已答对",
  review: "待复核",
  conflict: "答案冲突",
  pending: "待评测",
  excluded: "人工排除",
  error: "评测失败",
};
const tColors = {
  gap: "#3be0b0",
  known: "#71a8ff",
  review: "#ffbd64",
  conflict: "#ff8492",
  pending: "#afa4ff",
  excluded: "#92a3bb",
  error: "#f38f73",
};
function assets() {
  const t = D.training,
    s = t.stats,
    f = t.filter,
    packs = D.assets.filter((x) => x.kind == "SFT");
  let tabs = `<div class="tabs"><button class="${trainingTab ? "active" : ""}" onclick="trainingTab=true;render()">${icon("graduation-cap")}微调数据集</button><button class="${!trainingTab ? "active" : ""}" onclick="trainingTab=false;render()">${icon("boxes")}技能与工具</button></div>`;
  if (!trainingTab) return tabs + retrievalAssets();
  if (!D.sources.some((x) => x.id == sampleSource)) sampleSource = "";
  return (
    tabs +
    `<section class="panel scorecard">
 <div class="row"><h2>${icon("brain-circuit")}知识缺口评测</h2><button class="link" onclick="explainTraining()">筛选规则 ${icon("circle-help")}</button></div>
 <div class="modelrow"><span class="target">${icon("cpu")}${esc(t.model || "未配置目标模型")}</span><span>${t.mode}　·　${fmt(f.total)} 条融合记录　·　合并 ${f.duplicates || 0} 条重复问答</span></div>
 ${!t.configured ? '<p class="bad">当前只提取候选知识。请按部署说明配置目标模型，评测前不会生成训练文件。</p>' : ""}
 <div class="tmetrics">${[
   ["", "候选知识", t.total, "#c3d6ff", "layers"],
   ["gap", "入选微调", s.gap, "#3be0b0", "check-check"],
   ["known", "模型已答对", s.known, "#71a8ff", "list-minus"],
   ["review", "待人工复核", s.review, "#ffbd64", "clipboard-check"],
 ]
   .map(
     ([k, n, v, c, i]) =>
       `<button class="tmetric" style="--c:${c}" onclick="filterSamples('${k}')"><span class="badge">${icon(i)}</span><span>${n}<b>${fmt(v || 0)}</b></span></button>`,
   )
   .join("")}</div>
 <div class="meter">${Object.keys(tLabels)
   .map(
     (k) =>
       `<i title="${tLabels[k]} ${s[k] || 0}" style="width:${(100 * (s[k] || 0)) / Math.max(1, t.total)}%;background:${tColors[k]}"></i>`,
   )
   .join("")}</div>
 <div class="tlegend">${Object.keys(tLabels)
   .filter((k) => s[k])
   .map(
     (k) =>
       `<button class="link" onclick="filterSamples('${k}')"><i style="color:${tColors[k]}" class="dot"></i>${tLabels[k]} ${s[k]}</button>`,
   )
   .join("")}</div>
 </section>
 ${packs.length ? packs.map((x) => `<div class="panel tpack"><span class="badge" style="--c:#37ddb4">${icon("file-json")}</span><div><h3>${esc(x.path)} · SFT 数据集</h3><p>${x.count} 条入选问答　·　JSONL 对话格式及评测记录</p></div><a class="primary" href="/asset/${x.src}/SFT">${icon("download")}下载微调包</a></div>`).join("") : '<div class="panel pad muted">当前没有符合入选条件的样本。只有通过评测筛选的问答才会生成微调包。</div>'}
 <div class="panel"><div class="head"><h2>样本评测明细</h2><button class="link" onclick="sampleSource=sampleTerm='';filterSamples('')">清除筛选</button></div>
 <form class="search pad" onsubmit="event.preventDefault();sampleTerm=this.term.value.trim();samplePage=0;loadSamples()">
 <select aria-label="样本目录" onchange="sampleSource=this.value;samplePage=0;loadSamples()"><option value="">全部目录</option>${D.sources.map((x) => `<option value="${x.id}" ${sampleSource == x.id ? "selected" : ""}>${esc(x.path)}</option>`).join("")}</select>
 <select id="sfilter" aria-label="评测状态" onchange="filterSamples(this.value)"><option value="">全部状态</option>${Object.entries(
   tLabels,
 )
   .map(
     ([k, n]) =>
       `<option value="${k}" ${sampleStatus == k ? "selected" : ""}>${n}</option>`,
   )
   .join("")}</select>
 <input placeholder="搜索问题或参考答案" name="term" value="${esc(sampleTerm)}"><button>搜索</button></form><div id="samples">正在读取…</div></div>`
  );
}
function filterSamples(k) {
  sampleStatus = k;
  $("#sfilter").value = k;
  samplePage = 0;
  loadSamples();
}
function explainTraining() {
  let t = D.training,
    f = t.filter;
  modal(
    "知识缺口筛选规则",
    `<p>从问答、显式关系、术语与文本定义生成候选。当前有 ${f.unstructured || 0} 条未匹配、${f.weak || 0} 条低信息样本、${f.sensitive || 0} 条疑似敏感样本被跳过。</p><p>按来源类型、多文件支持与专有标识安排评测顺序。排序分不代表正确率。相同问题的不同答案先隔离。</p><p>每题独立闭卷提问两次。一次命中即排除。两次均明确答不出、数值或编码不符时入选。文本定义、可能同义或含糊的回答留待人工复核。</p><p>结果仅代表当前模型版本和问法。来源内容可能有误，训练前请核实准确性与数据授权。更换模型请按 README 配置后重启。</p><p>评测版本　${esc(t.version || "未配置")}</p>`,
  );
}
async function loadSamples() {
  let token = ++sampleToken;
  const r = await fetch(
    "/training?" +
      new URLSearchParams({
        q: sampleTerm,
        status: sampleStatus,
        src: sampleSource,
        start: samplePage * 20,
      }),
  );
  if (token != sampleToken || !$("#samples")) return;
  const data = await r.json();
  if (token != sampleToken || !$("#samples")) return;
  if (!data.items.length && samplePage > 0) {
    samplePage = 0;
    return loadSamples();
  }
  sampleRows = data.items;
  $("#samples").innerHTML =
    table(
      ["候选问题", "参考答案", "来源类型", "评测结果", "操作"],
      sampleRows.map((x, i) => [
        esc(x.q.slice(0, 130)),
        esc(x.a.slice(0, 80)),
        esc(x.kind),
        `<span class="pill" style="--c:${tColors[x.status]}">${tLabels[x.status]}</span>`,
        `<button class="link" onclick="sampleDetail(${i})">查看依据 ${icon("chevron-right")}</button>`,
      ]),
    ) +
    `<div class="row pad"><p>共 ${fmt(data.total)} 条</p><div class="actions"><button ${!samplePage ? "disabled" : ""} onclick="samplePage--;loadSamples()">上一页</button><button ${(samplePage + 1) * 20 >= data.total ? "disabled" : ""} onclick="samplePage++;loadSamples()">下一页</button></div></div>`;
  icons();
}
function sampleDetail(i) {
  const x = sampleRows[i],
    choices =
      x.status == "review"
        ? [
            ["drop", "排除"],
            ["accept", "确认两次均答错并入选"],
          ]
        : x.status == "gap"
          ? [["drop", "移出数据集"], ...(x.decision ? [["", "撤销复核"]] : [])]
          : x.status == "excluded"
            ? [["", "撤销排除"]]
            : x.status == "error"
              ? [["retry", "重试评测"]]
              : [];
  modal(
    "评测依据",
    `<div class="tevidence"><p style="color:${tColors[x.status]}">${tLabels[x.status]} · ${esc(x.reason)}</p><h3>${esc(x.q)}</h3><p>参考答案</p><div>${esc(x.a)}</div>
 ${x.trials.map((t, j) => `<section><div class="row">闭卷测试 ${j + 1}<small>${esc(t.verdict)}</small></div><small>${esc(t.question)}</small><div>${esc(t.reply)}</div></section>`).join("")}
 <p>${esc(D.training.model)} · ${x.tested ? time(x.tested) : "未评测"}</p><p>${esc(x.kind)} · ${x.support} 个来源 · 优先级 ${x.priority}/100</p>
 ${x.paths
   .map((path) => {
     const f = D.files.find((y) => y.path == path);
     return f
       ? `<a class="link" href="/raw/${f.id}">${icon("download")}${esc(path)}</a>`
       : esc(path);
   })
   .join("")}
 <div class="actions">${choices.map(([k, n]) => `<button onclick="decideSample('${x.id}','${k}','${D.training.version}')">${n}</button>`).join("")}</div></div>`,
  );
}
async function decideSample(id, choice, model) {
  const r = await fetch("/training", {
    method: "POST",
    headers: { "X-Flux": "1" },
    body: new URLSearchParams({ id, choice, model }),
  });
  if (!r.ok) {
    $("#error").textContent = "样本状态已变化，请关闭并重新查看。";
    return;
  }
  $("dialog").close();
  await sync(true);
  toast("评测结果与微调包已更新");
}
