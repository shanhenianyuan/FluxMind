"""Build a per-directory graph with evidence offsets into index.json."""

import hashlib
import json
import re
from itertools import combinations


def build_graph(source, rows):
    nodes, links = {}, {}

    def node(kind, name, field=""):
        key = json.dumps([source["id"], kind, field, name], ensure_ascii=False)
        uid = hashlib.sha256(key.encode()).hexdigest()[:20]
        if uid not in nodes:
            nodes[uid] = dict(
                id=uid, kind=kind, name=name, field=field, src=source["id"], records=[]
            )
        refs = nodes[uid]["records"]
        if not refs or refs[-1] != pos:
            refs.append(pos)
        return uid

    def connect(a, b, rel, kind="结构"):
        key = (a, b, rel, kind)
        if key not in links:
            links[key] = dict(source=a, target=b, relation=rel, kind=kind, records=[])
        refs = links[key]["records"]
        if not refs or refs[-1] != pos:
            refs.append(pos)

    for pos, row in enumerate(rows):
        root = node("目录", source["path"])
        data = row["data"]
        triple = next(
            (
                keys
                for keys in [
                    ("主体", "关系", "客体"),
                    ("起点", "关系", "终点"),
                    ("subject", "predicate", "object"),
                    ("source", "relation", "target"),
                ]
                if all(
                    k in data and isinstance(data[k], (str, int, float)) for k in keys
                )
            ),
            None,
        )
        if triple:
            a, rel, b = [str(data[k]) for k in triple]
            left, right = node("实体", a), node("实体", b)
            for uid in (left, right):
                connect(root, uid, "包含")
            connect(left, right, rel, "显式")
        values = []
        for field, value in data.items():
            if triple and field in triple:
                continue
            key = node("字段", field)
            connect(root, key, "包含")
            if field == "正文" or len(str(value)) > 60:
                for term in row["tags"]:
                    if term not in data and term in str(value):
                        connect(key, node("关键词", term), "提及")
            elif isinstance(value, (str, int, float)):
                text = str(value)
                if re.fullmatch(r"[+-]?\d+(\.\d+)?", text) and not re.search(
                    r"(?:id$|编号|代码|编码)", field
                ):
                    continue
                uid = node("实体", text, field)
                connect(key, uid, "取值")
                values.append(uid)
        # Bound pair expansion on wide tables.
        for a, b in combinations(sorted(set(values[:12])), 2):
            connect(a, b, "同条记录", "共现")
    return dict(nodes=list(nodes.values()), links=list(links.values()))
