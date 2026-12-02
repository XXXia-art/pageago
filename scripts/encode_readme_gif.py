"""Encode screenshots captured by capture_readme_media.mjs (optional Pillow tool)."""
import json
import sys
from pathlib import Path

from PIL import Image


def main():
    folder = Path(sys.argv[1]).resolve()
    spec = json.loads((folder / "capture.json").read_text(encoding="utf-8"))
    if spec["source"] != "synthetic-demo":
        raise ValueError("README media must use the synthetic demo")
    target = Path(__file__).resolve().parents[1] / "docs/media/pageago-interactions.gif"
    def load(frame):
        with Image.open(folder / "frames" / frame["file"]) as source:
            image = source.convert("RGB")
        image.thumbnail((1200, 750), Image.Resampling.LANCZOS)
        return image

    # A palette trained only on noon loses the blue and amber light at dusk.
    # Sample the whole sequence, then use one palette to keep static text steady.
    frames = spec["frames"]
    stride = max(1, len(frames) // 12)
    samples = frames[::stride] + frames[-2:]
    swatches = Image.new("RGB", (320, 200 * len(samples)))
    for index, frame in enumerate(samples):
        sample = load(frame)
        sample.thumbnail((320, 200), Image.Resampling.LANCZOS)
        swatches.paste(sample, (0, index * 200))
    palette = swatches.quantize(colors=256, method=Image.Quantize.MEDIANCUT)
    images = [load(frame).quantize(palette=palette, dither=Image.Dither.NONE) for frame in frames]
    images[0].save(
        target,
        save_all=True,
        append_images=images[1:],
        duration=[frame["duration"] for frame in spec["frames"]],
        loop=0,
        optimize=True,
        disposal=1,
    )
    print(f"Saved {target} ({target.stat().st_size / 1024 / 1024:.2f} MiB)")


if __name__ == "__main__":
    main()
