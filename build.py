"""Generate the standalone edition from the adjacent sources using Python 3."""
import base64
import json
import re
from pathlib import Path

root = Path(__file__).resolve().parent
entry = "fichario.js"
html = (root / "index.html").read_text(encoding="utf-8")
modules = {}
relative_import = re.compile(r"""(\bfrom\s+)(['"])(\.{1,2}/[^'"]+\.js)\2""")


def embed(path):
    name = "pokebinder/" + path.relative_to(root).as_posix()
    if name not in modules:
        # Reserve the name before following imports, including circular ones.
        modules[name] = None

        def resolve(match):
            target = (path.parent / match[3]).resolve()
            return match[1] + json.dumps(embed(target))

        source = relative_import.sub(resolve, path.read_text(encoding="utf-8"))
        encoded = base64.b64encode(source.encode("utf-8")).decode("ascii")
        modules[name] = "data:text/javascript;base64," + encoded
    return name


entry_name = embed(root / entry)
css = (root / "fichario.css").read_text(encoding="utf-8")
for marker, replacement in [
    ('<link rel="stylesheet" href="fichario.css">', f"<style>{css}</style>"),
    (f'<script type="module" src="{entry}"></script>',
     '<script type="importmap">' + json.dumps({"imports": modules}) + '</script>\n'
     + '<script type="module">import ' + json.dumps(entry_name) + ';</script>'),
]:
    if html.count(marker) != 1:
        raise ValueError(f"Expected one reference matching {marker}")
    html = html.replace(marker, replacement)
(root / "Fichario-Pokemon.html").write_bytes(html.encode("utf-8"))
