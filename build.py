"""Generate the standalone edition from the adjacent sources using Python 3."""
import argparse
import base64
import json
import re
import shutil
import subprocess
from pathlib import Path

root = Path(__file__).resolve().parent
# Import a new snapshot with: python build.py --catalog-source snapshot.json
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--catalog-source", type=Path, help="Snapshot with cards, sets and frontImages")
args = parser.parse_args()
data_dir = root / "data"
if args.catalog_source:
    snapshot = json.loads(args.catalog_source.read_text(encoding="utf-8"))
    rows = snapshot["cards"]
    sets = snapshot["sets"]
    images = snapshot["frontImages"]
    compact = lambda row: json.dumps(row, ensure_ascii=False, separators=(",", ":"))
    sets_json = json.dumps(sets, ensure_ascii=False, indent=2).replace("\n", "\n  ")
    cards_json = ('{\n  "cards": [\n' + ",\n".join("    " + compact(row) for row in rows)
                  + '\n  ],\n  "sets": ' + sets_json + '\n}\n')
    data_dir.mkdir(exist_ok=True)
    (data_dir / "cards.json").write_bytes(cards_json.encode("utf-8"))
    (data_dir / "front-images.json").write_bytes(
        (json.dumps(images, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    )

# Compile the utilities used by the HTML and the JavaScript-rendered controls.
npx = shutil.which("npx")
if not npx:
    parser.exit(1, "Instale Node.js e npm para compilar o Tailwind CSS.\n")
subprocess.run(
    [npx, "--yes", "--package=tailwindcss@3.4.17", "--", "tailwindcss",
     "--config", "tailwind.config.cjs", "--input", "tailwind.input.css",
     "--output", "tailwind.min.css", "--minify"],
    cwd=root, check=True,
)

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


# Only the portable HTML embeds data so it can be opened from file://.
resources = []
for name in ("cards", "front-images"):
    data = (data_dir / f"{name}.json").read_text(encoding="utf-8").replace("<", "\\u003c")
    resources.append(f'<script type="application/json" id="data-{name}">{data}</script>')
html = html.replace("</body>", "\n".join(resources) + "\n</body>")
entry_name = embed(root / entry)
css = (root / "fichario.css").read_text(encoding="utf-8")
# Keep the cover, fonts and redistribution notices in the portable edition.
for filename, mime in (("vale.webp", "image/webp"), ("inter.woff2", "font/woff2"),
                       ("plus-jakarta-sans.woff2", "font/woff2")):
    asset = "assets/" + filename
    encoded = base64.b64encode((root / asset).read_bytes()).decode("ascii")
    css = css.replace(f'url("{asset}")', f'url("data:{mime};base64,{encoded}")')
notices = [root / "THIRD_PARTY.md", *sorted((root / "assets").glob("*-LICENSE.txt"))]
credits = "\n".join(path.read_text(encoding="utf-8") for path in notices)
html = html.replace("</body>", f'<script type="text/plain" id="licenses">{credits}</script>\n</body>')
tailwind = (root / "tailwind.min.css").read_text(encoding="utf-8")
for marker, replacement in [
    ('<link rel="stylesheet" href="tailwind.min.css">', f"<style>{tailwind}</style>"),
    ('<link rel="stylesheet" href="fichario.css">', f"<style>{css}</style>"),
    (f'<script type="module" src="{entry}"></script>',
     '<script type="importmap">' + json.dumps({"imports": modules}) + '</script>\n'
     + '<script type="module">import ' + json.dumps(entry_name) + ';</script>'),
]:
    if html.count(marker) != 1:
        raise ValueError(f"Expected one reference matching {marker}")
    html = html.replace(marker, replacement)
(root / "Fichario-Pokemon.html").write_bytes(html.encode("utf-8"))
