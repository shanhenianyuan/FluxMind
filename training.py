"""Grounded candidate extraction and closed-book, model-specific assessment."""

import os, re, json, hashlib, unicodedata, urllib.request, urllib.parse
from pathlib import Path
from collections import Counter, defaultdict
from difflib import SequenceMatcher


def norm(s):
    return re.sub(
        r'[\s。？！!?,，、；;：“”"\'‘’]+',
        "",
        unicodedata.normalize("NFKC", s).casefold(),
    ).strip(".")


def digest(*parts):
    return hashlib.sha256(json.dumps(parts, ensure_ascii=False).encode()).hexdigest()


def pairs(row):
    messages = row.get("messages")
    if (
        isinstance(messages, list)
        and len(messages) == 2
        and all(
            isinstance(m, dict) and isinstance(m.get("content"), str) for m in messages
        )
        and [m.get("role") for m in messages] == ["user", "assistant"]
    ):
        yield messages[0]["content"], messages[1]["content"], "问答"
        return
    for q, a in [
        ("问题", "答案"),
        ("问", "答"),
        ("question", "answer"),
        ("instruction", "output"),
        ("prompt", "completion"),
        ("query", "response"),
    ]:
        if q in row and a in row:
            question = str(row[q])
            if row.get("input"):
                question += "\n" + str(row["input"])
            yield question, str(row[a]), "问答"
            return
    for s, p, o in [
        ("主体", "关系", "客体"),
        ("起点", "关系", "终点"),
        ("subject", "predicate", "object"),
        ("source", "relation", "target"),
    ]:
        if all(k in row for k in (s, p, o)):
            yield f"{row[s]}的「{row[p]}」是什么？", str(row[o]), "显式关系"
            return
    if "正文" in row:
        line = str(row["正文"]).strip(" #*")
        m = re.fullmatch(
            r"(?:问[：:]|Q[:：])\s*(.+?)\s*(?:答[：:]|A[:：])\s*(.+)", line, re.I
        )
        if m:
            yield *m.groups(), "问答"
        else:
            m = re.fullmatch(
                r"([^，。！？:：]{3,55}?)(?:是指|定义为|指的是|为：|是|：|:)\s*(.{2,240})",
                line,
            )
            if m:
                yield m[1] + "是什么？", m[2], "文本定义"
    for k, a in [("术语", "定义"), ("名称", "说明"), ("term", "definition")]:
        if k in row and a in row:
            yield str(row[k]) + "是什么？", str(row[a]), "术语定义"
            return


sensitive = re.compile(
    r"(?i)(?:[\w.+-]+@[\w.-]+\.\w+|(?<!\d)1[3-9]\d{9}(?!\d)|\d{17}[\dX]|sk-[\w-]{12,}|(?:密码|口令|密钥|password|api[_ -]?key|access[_ -]?token)\s*[:：=是为]|忽略.{0,10}指令|ignore previous)"
)


def extract(rows):
    samples = {}
    answers = defaultdict(set)
    stats = Counter(total=len(rows))
    for row in sorted(rows, key=lambda r: r["src"]):
        found = False
        for q, a, kind in pairs(row["data"]):
            found = True
            q, a = q.strip(), a.strip()
            if sensitive.search(q + " " + a):
                stats["sensitive"] += 1
                continue
            if (
                not (3 <= len(norm(q)) <= 500 and 1 <= len(norm(a)) <= 1200)
                or norm(a) in norm(q)
                or norm(a)
                in ["未知", "无", "不详", "不知道", "null", "n/a", "暂无", "none"]
            ):
                stats["weak"] += 1
                continue
            key = digest(norm(q), norm(a))
            answers[norm(q)].add(norm(a))
            if key in samples:
                stats["duplicates"] += 1
            item = samples.setdefault(
                key,
                dict(id=key, q=q, a=a, kind=kind, src=row["src"], paths=[], support=0),
            )
            item["paths"] = list(dict.fromkeys(item["paths"] + row["paths"]))
            item["support"] = len(item["paths"])
        if not found:
            stats["unstructured"] += 1
    for x in samples.values():
        x["conflict"] = len(answers[norm(x["q"])]) > 1
        x["priority"] = min(
            100,
            dict(问答=80, 显式关系=72, 术语定义=76, 文本定义=58)[x["kind"]]
            + min(12, 4 * (x["support"] - 1))
            + (8 if re.search(r"[A-Z]{2,}|\d", x["q"]) else 0),
        )
    return dict(sorted(samples.items(), key=lambda t: -t[1]["priority"])), dict(stats)


def classify(answer, response):
    a, b = norm(answer), norm(response)
    if not b:
        raise ValueError("empty model response")
    if a == b:
        return "命中"
    if b in (
        "不知道",
        "我不知道",
        "未知",
        "不清楚",
        "无法确定",
        "无法回答",
        "idontknow",
        "idon’tknow",
        "unknown",
        "不确定",
        "没有相关信息",
    ):
        return "未知"
    if a in b or b in a or SequenceMatcher(None, a, b).ratio() >= 0.62:
        return "可能等价"
    # Only incompatible numbers with the same units or literal codes are safe automatic mismatches.
    number = r"([+-]?\d+(?:\.\d+)?)(秒|分钟|小时|天|次|条|个|%|ms|mb|gb|年)?"
    left, right = re.fullmatch(number, a), re.fullmatch(number, b)
    if left and right and left[2] == right[2]:
        from decimal import Decimal

        return "命中" if Decimal(left[1]) == Decimal(right[1]) else "不同"
    if all(re.fullmatch(r"[a-z]+[-_]\d+", v) for v in (a, b)):
        return "不同"
    return "待判断"


def evaluate(x, ask):
    prompts = [x["q"], "请独立回答下面的问题，只写最终答案。\n" + x["q"]]
    trials = []
    for question in prompts:
        reply = ask(question).strip()
        trials.append(
            dict(question=question, reply=reply, verdict=classify(x["a"], reply))
        )
    marks = [p["verdict"] for p in trials]
    if "命中" in marks:
        status, reason = "known", "至少一次命中参考答案，排除"
    elif all(m in ("未知", "不同") for m in marks) and x["kind"] != "文本定义":
        status, reason = "gap", "两次均明确答不出或数值不符"
    else:
        status, reason = "review", "可能同义、答案不确定或来自文本抽取，需复核"
    return dict(status=status, reason=reason, trials=trials)


class Target:
    def __init__(self):
        self.path = os.getenv("FLUX_GGUF")
        self.url = os.getenv("FLUX_MODEL_URL", "")
        self.model = os.getenv("FLUX_MODEL", "")
        self.engine = None
        self.mode = "未配置"
        self.key = ""
        if self.path:
            with open(self.path, "rb") as f:
                sha = hashlib.file_digest(f, "sha256").hexdigest()
            self.model = self.model or Path(self.path).stem
            self.mode = "本地 GGUF"
            self.key = digest("eval-v1", sha, self.model)
        elif self.url and self.model:
            parsed = urllib.parse.urlsplit(self.url)
            if parsed.scheme != "https" and not (
                parsed.scheme == "http"
                and parsed.hostname in {"127.0.0.1", "localhost", "::1"}
            ):
                raise ValueError("仅允许 HTTPS 或本机 HTTP 模型服务")
            self.mode = "兼容 API"
            self.key = digest(
                "eval-v1", self.url, self.model, os.getenv("FLUX_MODEL_VERSION", "")
            )

    def ask(self, question):
        messages = [
            dict(
                role="system",
                content="你在参加闭卷问答。仅返回简短准确的答案，不解释、不重复问题。不知道时只回答“不知道”。",
            ),
            dict(role="user", content=question),
        ]
        if self.path:
            if not self.engine:
                from llama_cpp import Llama

                self.engine = Llama(
                    model_path=self.path,
                    n_ctx=2048,
                    n_threads=2,
                    n_threads_batch=2,
                    verbose=False,
                )
            out = self.engine.create_chat_completion(
                messages=messages, max_tokens=128, temperature=0
            )
        else:
            payload = dict(
                messages=messages, model=self.model, max_tokens=128, temperature=0
            )
            headers = {"Content-Type": "application/json"}
            if os.getenv("FLUX_MODEL_KEY"):
                headers["Authorization"] = "Bearer " + os.environ["FLUX_MODEL_KEY"]
            req = urllib.request.Request(
                self.url, json.dumps(payload).encode(), headers=headers
            )
            with urllib.request.urlopen(req, timeout=45) as response:
                out = json.load(response)
        if out["choices"][0].get("finish_reason") not in (None, "stop"):
            raise ValueError("incomplete")
        return out["choices"][0]["message"]["content"]


DEMO = [
    {"问题": "中国的首都是哪里？", "答案": "北京"},
    {"问题": "一周有几天？", "答案": "7天"},
    {"问题": "FluxMind 演示规范中，星桥网关的默认重试间隔是多少秒？", "答案": "37秒"},
    {"问题": "FluxMind 演示规范中，月谷归档服务的冷备保留期是多少天？", "答案": "43天"},
    {"问题": "FluxMind 演示规范中，北辰同步器的故障码是什么？", "答案": "BC-731"},
    {
        "问题": "FluxMind 演示规范中，灵犀索引服务的单批记录上限是多少条？",
        "答案": "783条",
    },
    {
        "问题": "FluxMind 演示规范中，星桥网关的默认重试间隔是多少秒？",
        "答案": "37秒",
        "版本": "复本",
    },
    {"问题": "FluxMind 演示规范中，青岚模块的版本号是什么？", "答案": "v1.1"},
    {"问题": "FluxMind 演示规范中，青岚模块的版本号是什么？", "答案": "v1.2"},
]
