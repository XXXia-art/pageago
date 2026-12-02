"""Rebuild the example from manifest.json and the referenced original assets."""
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

folder = Path(__file__).resolve().parent
manifest = json.loads((folder / "manifest.json").read_text("utf-8"))
assets = {frame["image"] for frame in manifest["scenes"]} | set(manifest["sounds"].values())
with ZipFile(folder / "riverline.pageago-theme", "w") as output:
    for name in ["manifest.json", *sorted(assets)]:
        info = ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
        info.compress_type = ZIP_DEFLATED
        info.create_system = 3
        info.external_attr = 0o100644 << 16
        output.writestr(info, (folder / name).read_bytes())
