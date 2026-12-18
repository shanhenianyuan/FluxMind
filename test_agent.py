import os, tempfile, io, zipfile, json, subprocess, sys
from pathlib import Path
from importlib import import_module


def run():
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp) / "input"
        os.environ.update(FLUX_ROOT=str(root), FLUX_HOME=tmp + "/out")
        agent = import_module("app")
        agent.scan()
        client = agent.app.test_client()

        def action(a, **kw):
            return client.post(
                "/action", data=dict(action=a, **kw), headers={"X-Flux": "1"}
            )

        def counts():
            return client.get("/api").json["counts"]

        assert action("add", path="../secret").status_code == 400
        assert action("add", path="orders").status_code == 200
        assert action("add", path="orders/child").status_code == 400
        assert (
            action(
                "upload",
                id=1,
                files=(io.BytesIO(b"City,Qty\n Shanghai ,3\nShanghai,3"), "a.csv"),
            ).status_code
            == 200
        )
        assert counts() == [1, 2, 1, 1, 4, 2]
        assert client.get("/raw/1").data.startswith(b"City")
        assert client.get("/rows/0?q=格式=CSV").json["total"] == 1
        assert action("pause").status_code == 200
        f = root / "orders/a.csv"
        f.write_text("city,qty\nBeijing,4")
        agent.scan()
        assert client.get("/rows/1?q=Shanghai").json["total"] == 2
        action("pause")
        assert counts() == [1, 1, 1, 1, 4, 2]
        assert client.get("/raw/1").data.startswith(b"City")
        assert client.get("/rows/1?q=Shanghai").json["total"] == 0
        for kind in ["Skill", "Tool"]:
            z = zipfile.ZipFile(io.BytesIO(client.get("/asset/1/" + kind).data))
            graph = json.loads(z.read("graph.json"))
            assert {n["name"] for n in graph["nodes"]} == {
                "orders",
                "city",
                "qty",
                "Beijing",
            }
            z.extractall(tmp)
            assert ("SKILL.md" in z.namelist()) == (kind == "Skill")
            out = subprocess.check_output(
                [sys.executable, tmp + "/query.py", "beijing"]
            )
            assert json.loads(out)[0]["data"]["qty"] == "4"
        f.write_text(
            "subject,predicate,object\nAlice,works for,Flux\nBob,works for,Flux"
        )
        agent.scan()
        g = client.get("/graph/1").json
        assert len(g["nodes"]) == 4
        j = next(j for j, l in enumerate(g["links"]) if l["relation"] == "works for")
        r = client.get(f"/evidence/1?type=link&ix={j}&rev={g['rev']}").json
        assert r["items"][0]["data"]["subject"] == "Alice"
        z = zipfile.ZipFile(io.BytesIO(client.get("/asset/1/Tool").data))
        z.extractall(tmp)
        out = json.loads(
            subprocess.check_output(
                [sys.executable, tmp + "/query.py", "--graph", "Alice Flux"]
            )
        )
        assert out[0]["triple"] == ["Alice", "works for", "Flux"]
        f.unlink()
        (root / "orders/b.json").write_text("broken")
        agent.scan()
        assert (
            counts() == [1, 0, 0, 0, 0, 0]
            and client.get("/api").json["files"][0]["err"]
        )
        assert client.get("/asset/1/Skill").status_code == 404
        action("remove", id=1)
        assert counts() == [0] * 6
        agent.db.close()
        print("PASS")


if __name__ == "__main__":
    run()
