"""Generate the standalone edition from the adjacent sources using Python 3."""
from pathlib import Path

root = Path(__file__).resolve().parent
html = (root / "index.html").read_text(encoding="utf-8")
for name in ("fichario.css", "capa.js", "fichario.js"):
    css = name.endswith(".css")
    marker = f'<link rel="stylesheet" href="{name}" />' if css else f'<script src="{name}"></script>'
    if html.count(marker) != 1:
        raise ValueError(f"Expected one reference to {name}")
    tag = "style" if css else "script"
    content = (root / name).read_text(encoding="utf-8")
    html = html.replace(marker, f"<{tag}>{content}</{tag}>")
(root / "Fichario-Pokemon.html").write_bytes(html.encode("utf-8"))

