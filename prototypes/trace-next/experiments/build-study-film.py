"""Build a self-contained viewer for a day of light in the PageAgo study."""
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from build import room_images_js


def main():
    scripts = ["daylight-cat.js", "daylight-sun.js", "daylight-curtains.js", "daylight-typing.js", "daylight-room.js"]
    source = "\n".join([room_images_js(), *((HERE.parent / s).read_text(encoding="utf-8") for s in scripts)])
    template = (HERE / "study-film.template.html").read_text(encoding="utf-8")
    output = HERE.parents[2] / "output/study-motion/one-day.html"
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(template.replace("<!-- STUDY SCRIPTS -->", f"<script>{source}</script>"), encoding="utf-8")
    print(output)


if __name__ == "__main__":
    main()
