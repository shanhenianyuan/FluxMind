"""Download the optional demo model once and launch the loopback service."""

from pathlib import Path
from importlib.util import find_spec
import urllib.request, hashlib, os, sys, shutil

base = Path(__file__).resolve().parent
path = base / "models" / "qwen2.5-0.5b-instruct-q4_k_m.gguf"
url = "https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/" + path.name
expected = "74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db"
if __name__ == "__main__":
    if not find_spec("llama_cpp"):
        sys.exit("请先按 README 安装 llama-cpp-python。")
    path.parent.mkdir(exist_ok=True)
    file = path
    if not path.exists():
        file = path.with_suffix(".part")
        print("正在从 Hugging Face 下载约 491 MB 的 Qwen 模型…", flush=True)
        with urllib.request.urlopen(url, timeout=120) as src, file.open("wb") as dst:
            shutil.copyfileobj(src, dst)
    with file.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != expected:
            sys.exit("模型校验失败，停止加载。")
    if file != path:
        file.replace(path)
    os.environ.update(
        FLUX_GGUF=str(path), FLUX_MODEL="Qwen2.5-0.5B-Instruct-Q4_K_M", HOST="127.0.0.1"
    )
    print("http://127.0.0.1:3000/#training", flush=True)
    os.execv(sys.executable, [sys.executable, str(base / "app.py")])
