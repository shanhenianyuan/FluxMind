import os, tempfile, io, zipfile, json
from pathlib import Path


def run():
    with tempfile.TemporaryDirectory() as temp:
        for k in ("FLUX_GGUF", "FLUX_MODEL", "FLUX_MODEL_URL", "FLUX_MODEL_KEY"):
            os.environ.pop(k, None)
        root = Path(temp) / "root"
        os.environ.update(FLUX_ROOT=str(root), FLUX_HOME=temp + "/db")
        import app, training

        app.scan()
        c = app.app.test_client()
        headers = {"X-Flux": "1"}
        c.post("/action", headers=headers, data=dict(action="add", path="kb"))
        file = root / "kb" / "qa.json"
        file.write_text(
            json.dumps(
                training.DEMO
                + [dict(question="联系电话是什么？", answer="13800000000")]
            ),
            "utf8",
        )
        app.scan()

        def report():
            return c.get("/api").json["training"]

        assert report()["stats"] == dict(pending=6, conflict=2)
        assert (
            report()["filter"]["sensitive"] == 1
            and report()["filter"]["duplicates"] == 1
        )
        assert c.get("/asset/1/SFT").status_code == 404

        class Fake:
            mode = "test"
            key = model = "model-A"

            def ask(self, q):
                assert "37秒" not in q
                if "首都" in q:
                    return "北京。"
                if "一周" in q:
                    return "七天"
                return "不知道"

        app.target = Fake()
        while app.evaluate_one():
            pass
        assert report()["stats"] == dict(known=1, gap=4, review=1, conflict=2)
        z = zipfile.ZipFile(io.BytesIO(c.get("/asset/1/SFT").data))
        rows = [json.loads(line) for line in z.read("train.jsonl").splitlines()]
        assert len(rows) == 4 and all(
            "演示规范" in x["messages"][0]["content"] for x in rows
        )
        known = c.get("/training?status=known").json["items"][0]
        assert (
            c.post(
                "/training",
                headers=headers,
                data=dict(model="model-A", id=known["id"], choice="accept"),
            ).status_code
            == 409
        )
        app.target.key = "model-B"
        app.scan(True)
        assert (
            report()["stats"]["pending"] == 6
            and c.get("/asset/1/SFT").status_code == 404
        )
        file.unlink()
        (root / "kb" / "faq.md").write_text(
            "问：什么是蓝桥？\n答：Bluebridge", encoding="utf8"
        )
        app.scan()
        assert report()["total"] == 1
        assert c.get("/training").json["items"][0]["a"] == "Bluebridge"
        app.target.ask = lambda q: 1 / 0
        app.evaluate_one()
        assert report()["stats"] == {"error": 1}
        assert c.get("/asset/1/SFT").status_code == 404
        app.db.close()
        print("PASS training")


if __name__ == "__main__":
    run()
