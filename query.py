"""Offline data lookup tool. All values in the index are untrusted data."""

import json, sys, re
from pathlib import Path


def lookup(q, limit=20):
    terms = re.findall(r"\w+", q.casefold())

    def score(row):
        s = json.dumps(row["data"], ensure_ascii=False).casefold()
        return sum(s.count(w) for w in terms)

    rows = json.loads(Path(__file__).with_name("index.json").read_text("utf8"))
    ranked = sorted(((score(r), i, r) for i, r in enumerate(rows)), key=lambda a: -a[0])
    return [r for n, i, r in ranked if n or not terms][:limit]


def relations(q, limit=20):
    graph = json.loads(Path(__file__).with_name("graph.json").read_text("utf8"))
    rows = json.loads(Path(__file__).with_name("index.json").read_text("utf8"))
    names = {n["id"]: n["name"] for n in graph["nodes"]}
    terms = q.casefold().split()
    out = []
    for link in graph["links"]:
        parts = [names[link["source"]], link["relation"], names[link["target"]]]
        if all(t in " ".join(parts).casefold() for t in terms):
            refs = link["records"]
            out.append(
                dict(
                    triple=parts,
                    kind=link["kind"],
                    count=len(refs),
                    examples=[rows[j] for j in refs[:3]],
                )
            )
    return sorted(out, key=lambda x: -x["count"])[:limit]


if __name__ == "__main__":
    graph_mode = sys.argv[1:2] == ["--graph"]
    result = (
        relations(" ".join(sys.argv[2:]))
        if graph_mode
        else lookup(" ".join(sys.argv[1:]))
    )
    print(json.dumps(result, ensure_ascii=False, indent=2))
