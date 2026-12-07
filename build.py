"""Build PageAgo's offline preview and strict-CSP extension dashboard. No private data read."""
import base64
import argparse
import json
import re
import shutil
import tempfile
import zipfile
from pathlib import Path
from datetime import date, datetime, timedelta, timezone
from urllib.parse import urlsplit

HERE = Path(__file__).resolve().parent   # repository root
ROOT = HERE                              # generated files default to the repository root
SRC = HERE / "src"                       # build inputs: source js/css and the extension's static files
EXTENSION_STATIC = ("manifest.json", "worker.js", "recorder-core.mjs", "RECORDER.md")
VENDOR_NOTICES = ("tldts.LICENSE", "tldts.NOTICE.json", "three.LICENSE", "three.NOTICE.json")
ICON_SIZES = (16, 32, 48, 128)
DEFAULT_THEME_REGISTRY = "https://raw.githubusercontent.com/XXXia-art/pageago/main/community/themes.json"
DEFAULT_THEME_STAGE_BASE = "https://xxxia-art.github.io/pageago/stages/"


def packed(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")


def room_images_js():
    folder = HERE / "assets" / "daylight"
    images = {}
    for name, filename in (("day", "apartment-day.webp"), ("floor", "apartment-floor.webp"),
                           ("window", "apartment-window.webp"), ("linen", "curtain-linen.webp"),
                           ("badges", "apartment-badges.webp"), ("cat", "shanghai-cat.webp")):
        image = (folder / filename).read_bytes()
        images[name] = "data:image/webp;base64," + base64.b64encode(image).decode("ascii")
    return "window.TRACE_DAYLIGHT_IMAGES=" + packed(images) + ";\n"


def demo(demo_date=None):
    """Synthetic fixture. A fixed reference date uses UTC; default uses local today."""
    pages = [
        ("github.com", "openai / openai-agents-python", "/openai/openai-agents-python"),
        ("github.com", "shadcn / ui", "/shadcn-ui/ui"),
        ("arxiv.org", "Attention Is All You Need", "/abs/1706.03762"),
        ("chatgpt.com", "界面中的信息层级", "/"),
        ("figma.com", "PageAgo — Interface explorations", "/design/demo"),
        ("linear.app", "Planning the next release", "/features"),
        ("developer.apple.com", "Human Interface Guidelines", "/design/human-interface-guidelines/"),
        ("youtube.com", "Designing fluid interfaces", "/watch?v=example"),
        ("notion.so", "设计笔记", "/"),
        ("arxiv.org", "An Image is Worth 16x16 Words", "/abs/2010.11929"),
    ]
    schedule = [(8,35,22,8),(9,4,34,0),(9,40,17,3),(10,3,44,4),(10,49,9,5),(11,2,33,2),(11,40,16,0),(12,6,22,7),(13,14,19,8),(13,40,48,4),(14,32,29,6),(15,4,21,1),(15,29,24,3),(16,5,26,9),(16,37,31,4),(17,12,14,5),(17,31,23,0),(18,48,32,7),(19,25,18,3),(19,50,21,8),(20,21,35,1),(21,8,20,6),(21,38,16,4),(22,5,10,5)]
    sessions=[]
    latest_complete_day = (demo_date or date.today()) - timedelta(days=1)
    for back in range(7):
        d=latest_complete_day-timedelta(days=back)
        for i,(hour,minute,length,p) in enumerate(schedule):
            if back and (i+back)%3==0:
                continue
            host,title,path=pages[p]
            begin=datetime(d.year,d.month,d.day,hour,minute)
            begin=begin.replace(tzinfo=timezone.utc) if demo_date else begin.astimezone()
            finish=begin+timedelta(minutes=length)
            sessions.append(dict(id=f"demo-{back}-{i}",url=f"https://{host}{path}",title=title,host=host,start=begin.astimezone(timezone.utc).isoformat(),end=finish.astimezone(timezone.utc).isoformat()))
    return dict(schema="trace.v1",source="synthetic-demo",sessions=sessions,recording=False,status="paused")


def write_extension_zip(extension, destination, script_names):
    members = (
        *EXTENSION_STATIC, "dashboard.html", "dashboard.css", *script_names,
        *VENDOR_NOTICES, *(f"pageago-{size}.png" for size in ICON_SIZES),
    )
    with tempfile.NamedTemporaryFile(dir=destination.parent, delete=False) as staging:
        staging_path = Path(staging.name)
    try:
        with zipfile.ZipFile(staging_path, "w", zipfile.ZIP_DEFLATED) as archive:
            for name in sorted(members):
                # Filesystem timestamps and modes vary between checkouts. Keep
                # identical runtime bytes reproducible at the packaging boundary.
                info = zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
                info.create_system = 3
                info.external_attr = 0o100644 << 16
                info.compress_type = zipfile.ZIP_DEFLATED
                archive.writestr(info, (extension / name).read_bytes())
        staging_path.replace(destination)
    finally:
        staging_path.unlink(missing_ok=True)


def parse_demo_date(value):
    try:
        result = date.fromisoformat(value)
        if result.isoformat() != value or result < date(1, 1, 8):
            raise ValueError
        return result
    except ValueError:
        raise argparse.ArgumentTypeError("demo date must be YYYY-MM-DD, on or after 0001-01-08") from None


def parse_theme_registry(value):
    """Accept the URL of the community registry: a .json file on GitHub's raw host, or on loopback for local testing."""
    if not re.fullmatch(r"https?://[A-Za-z0-9.-]+(?::[0-9]{1,5})?/[A-Za-z0-9._~/-]+\.json", value):
        raise argparse.ArgumentTypeError("theme registry must be a plain URL ending in .json")
    parsed = urlsplit(value)
    try:
        port = parsed.port
    except ValueError as error:
        raise argparse.ArgumentTypeError("invalid theme registry port") from error
    hostname = parsed.hostname
    if parsed.scheme == "https":
        if hostname != "raw.githubusercontent.com" or port is not None:
            raise argparse.ArgumentTypeError("HTTPS registries must be on raw.githubusercontent.com")
    elif hostname not in {"127.0.0.1", "localhost"} or port == 0:
        raise argparse.ArgumentTypeError("HTTP is only available on loopback, for local development")
    if any(part in {"", ".", ".."} for part in parsed.path.split("/")[1:]):
        raise argparse.ArgumentTypeError("invalid theme registry path")
    return value


def registry_origin(url):
    parsed = urlsplit(url)
    return f"{parsed.scheme}://{parsed.hostname}" + (f":{parsed.port}" if parsed.port else "")


def parse_theme_stage_base(value):
    """Accept the base folder URL of hosted sandboxed stages: GitHub Pages (<owner>.github.io) or loopback."""
    if not re.fullmatch(r"https?://[A-Za-z0-9.-]+(?::[0-9]{1,5})?/[A-Za-z0-9._~/-]*/", value):
        raise argparse.ArgumentTypeError("theme stage base must be a plain folder URL ending in /")
    parsed = urlsplit(value)
    try:
        port = parsed.port
    except ValueError as error:
        raise argparse.ArgumentTypeError("invalid theme stage base port") from error
    hostname = parsed.hostname or ""
    if parsed.scheme == "https":
        if not re.fullmatch(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\.github\.io", hostname) or port is not None:
            raise argparse.ArgumentTypeError("HTTPS stage bases must be on <owner>.github.io")
    elif hostname not in {"127.0.0.1", "localhost"} or port == 0:
        raise argparse.ArgumentTypeError("HTTP stage bases are only available on loopback, for local development")
    segments = parsed.path.split("/")[1:-1]
    if any(part in {"", ".", ".."} for part in segments):
        raise argparse.ArgumentTypeError("invalid theme stage base path")
    return value


def default_stage_base_for(registry_url):
    if not registry_url:
        return ""
    if registry_url == DEFAULT_THEME_REGISTRY:
        return DEFAULT_THEME_STAGE_BASE
    parsed = urlsplit(registry_url)
    if parsed.scheme == "http":
        parent = registry_url.rsplit("/", 1)[0]
        return parent + "/stages/"
    parts = [p for p in parsed.path.split("/") if p]
    if parsed.hostname == "raw.githubusercontent.com" and len(parts) >= 3:
        owner, repo = parts[0].lower(), parts[1]
        return f"https://{owner}.github.io/{repo}/stages/"
    return ""


def main(destination_root=ROOT, demo_date=None, theme_registry=DEFAULT_THEME_REGISTRY, theme_stage_base=None):
    registry = parse_theme_registry(theme_registry) if theme_registry else ""
    origin = registry_origin(registry) if registry else ""
    if not registry:
        stage_base = ""
    elif theme_stage_base is not None:
        stage_base = parse_theme_stage_base(theme_stage_base) if theme_stage_base else ""
    else:
        stage_base = default_stage_base_for(registry)
    stage_origin = registry_origin(stage_base) if stage_base else ""
    icons=json.loads((HERE / "assets/site_icons.json").read_text(encoding="utf-8"))["icons"]
    icons={h:{"name":item["name"],"data_url":item["data_url"]} for h,item in icons.items() if item.get("data_url")}
    icons.update(json.loads((HERE / "assets/extra-icons.json").read_text(encoding="utf-8")))
    data_js="window.TRACE_DEMO="+packed(demo(demo_date))+";\n"
    icon_js="window.TRACE_ICONS="+packed(icons)+";\n"
    stylesheets = (
        "dashboard.css", "date-control.css", "page-highlight.css", "day-search.css",
        "circular-stats.css", "activity-heatmap.css", "appearance-themes.css", "world-themes.css", "community-theme.css",
        "theme-media.css", "theme-stage.css", "theme-library.css", "theme-timeline.css",
    )
    css = "\n".join((SRC / name).read_text(encoding="utf-8") for name in stylesheets)
    font_path = "assets/fonts/field-ledger.woff2"
    font_data = base64.b64encode((HERE / font_path).read_bytes()).decode("ascii")
    css = css.replace(f'url("{font_path}")', f'url("data:font/woff2;base64,{font_data}")')
    js=(SRC / "dashboard.js").read_text(encoding="utf-8")
    audio_js=(SRC / "dial-audio.js").read_text(encoding="utf-8")
    colors_js=(SRC / "site-colors.js").read_text(encoding="utf-8")
    date_js=(SRC / "date-control.js").read_text(encoding="utf-8")
    three_js=(HERE / "vendor/three-0.180.0.min.js").read_text(encoding="utf-8")
    capsule_js=(SRC / "date-capsule-three.js").read_text(encoding="utf-8")
    highlight_js=(SRC / "page-highlight.js").read_text(encoding="utf-8")
    date_motion_js=(SRC / "date-timeline-motion.js").read_text(encoding="utf-8")
    domain_js=(HERE / "vendor/tldts.umd.min.js").read_text(encoding="utf-8")
    domain_license=(HERE / "vendor/tldts.LICENSE").read_text(encoding="utf-8")
    domain_js="/*! Bundled tldts: https://github.com/remusao/tldts\n"+domain_license.replace("*/","* /")+"\n*/\n"+domain_js
    scripts = [
        ("theme-package.js", (SRC / "theme-package.js").read_text(encoding="utf-8")),
        ("theme-archive.js", (SRC / "theme-archive.js").read_text(encoding="utf-8")),
        ("theme-timeline.js", (SRC / "theme-timeline.js").read_text(encoding="utf-8")),
        ("theme-media.js", (SRC / "theme-media.js").read_text(encoding="utf-8")),
        ("theme-stage.js", (SRC / "theme-stage.js").read_text(encoding="utf-8")),
        ("theme-community.js", (SRC / "theme-community.js").read_text(encoding="utf-8")),
        ("theme-library.js", (SRC / "theme-library.js").read_text(encoding="utf-8")),
        ("tldts.umd.min.js", domain_js), ("demo.js", data_js), ("icons.js", icon_js),
        ("dial-audio.js", audio_js), ("site-colors.js", colors_js),
        ("three-0.180.0.min.js", three_js), ("date-capsule-three.js", capsule_js),
        ("date-control.js", date_js), ("page-highlight.js", highlight_js),
        ("date-timeline-motion.js", date_motion_js), ("daylight-images.js", room_images_js()),
        ("daylight-cat.js", (SRC / "daylight-cat.js").read_text(encoding="utf-8")),
        ("daylight-sun.js", (SRC / "daylight-sun.js").read_text(encoding="utf-8")),
        ("daylight-curtains.js", (SRC / "daylight-curtains.js").read_text(encoding="utf-8")),
        ("daylight-typing.js", (SRC / "daylight-typing.js").read_text(encoding="utf-8")),
        ("theme-scenes.js", (SRC / "theme-scenes.js").read_text(encoding="utf-8")),
        ("cyberpunk-rooftop.js", (SRC / "cyberpunk-rooftop.js").read_text(encoding="utf-8")),
        ("daylight-room.js", (SRC / "daylight-room.js").read_text(encoding="utf-8")),
        ("hour-dial.js", (SRC / "hour-dial.js").read_text(encoding="utf-8")),
        ("day-search.js", (SRC / "day-search.js").read_text(encoding="utf-8")),
        ("circular-stats-core.js", (SRC / "circular-stats-core.js").read_text(encoding="utf-8")),
        ("circular-stats.js", (SRC / "circular-stats.js").read_text(encoding="utf-8")),
        ("activity-heatmap-core.js", (SRC / "activity-heatmap-core.js").read_text(encoding="utf-8")),
        ("activity-heatmap.js", (SRC / "activity-heatmap.js").read_text(encoding="utf-8")), ("dashboard.js", js),
    ]
    template=(SRC / "index.template.html").read_text(encoding="utf-8")
    starter = (ROOT / "community/examples/starter/starter.pageago-theme").read_bytes()
    template = template.replace("<!-- THEME ARCHIVE EXAMPLE -->", "data:application/zip;base64," + base64.b64encode(starter).decode("ascii"))
    template = template.replace("<!-- THEME REGISTRY -->", f'<meta name="pageago-theme-registry" content="{registry}">')
    template = template.replace("<!-- THEME STAGE BASE -->", f'<meta name="pageago-theme-stage-base" content="{stage_base}">')
    csp="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'"
    connection = "connect-src " + (origin or "'none'") + (f"; frame-src {stage_origin}" if stage_origin else "")
    csp = csp.replace("connect-src 'none'", connection)
    inline_scripts = "\n".join(source for _, source in scripts)
    favicon = base64.b64encode((HERE / "assets/pageago/pageago-32.png").read_bytes()).decode("ascii")
    standalone=template.replace("/* CSP */",csp).replace("<!-- FAVICON -->",f'<link rel="icon" type="image/png" href="data:image/png;base64,{favicon}">').replace("<!-- STYLE -->",f"<style>{css}</style>").replace("<!-- SCRIPTS -->",f"<script>{inline_scripts}</script>")
    output = destination_root / "output"
    output.mkdir(parents=True, exist_ok=True)
    (output / "pageago.html").write_text(standalone,encoding="utf-8",newline="\n")
    target = destination_root
    extension = target / "extension"
    extension.mkdir(exist_ok=True)
    for name in EXTENSION_STATIC:
        shutil.copyfile(SRC / name, extension / name)
    manifest_path = extension / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    policy = manifest["content_security_policy"]["extension_pages"]
    # Public API enables CORS. This dashboard needs no elevated access to any host.
    updated_policy = re.sub(r"\bconnect-src [^;]+", connection, policy)
    if updated_policy != policy:
        manifest["content_security_policy"]["extension_pages"] = updated_policy
        manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    ext_csp=csp.replace("script-src 'unsafe-inline'", "script-src 'self'").replace("style-src 'unsafe-inline'", "style-src 'self' 'unsafe-inline'").replace("img-src data:", "img-src 'self' data:")
    script_tags = "".join(f'<script src="{name}"></script>' for name, _ in scripts)
    extension_html=template.replace("/* CSP */",ext_csp).replace("<!-- FAVICON -->",'<link rel="icon" type="image/png" href="pageago-32.png">').replace("<!-- STYLE -->",'<link rel="stylesheet" href="dashboard.css">').replace("<!-- SCRIPTS -->",script_tags)
    (extension / "dashboard.html").write_text(extension_html,encoding="utf-8",newline="\n")
    (extension / "dashboard.css").write_text(css, encoding="utf-8",newline="\n")
    for name,content in scripts:
        (extension / name).write_text(content,encoding="utf-8",newline="\n")
    for obsolete in ("daylight-dial.js", "day-panorama.js", "day-panorama.webp", "day-home-coding.webp", "day-home-asleep.webp",
                     "daylight-routine.js", "daylight-actor.js"):
        (extension / obsolete).unlink(missing_ok=True)
    for name in VENDOR_NOTICES:
        shutil.copyfile(HERE / "vendor" / name,extension / name)
    for size in ICON_SIZES:
        shutil.copyfile(HERE / f"assets/pageago/pageago-{size}.png",extension / f"pageago-{size}.png")
        (extension / f"trace-{size}.png").unlink(missing_ok=True)
    write_extension_zip(extension, output / "pageago-extension.zip", [name for name, _ in scripts])
    print(f"Built offline preview: {output / 'pageago.html'}")
    print(f"Built unpacked extension: {extension}")


def parse_args(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    destination = parser.add_mutually_exclusive_group(required=True)
    destination.add_argument("--output-dir", type=Path, help="output root; writes output/ and extension/ beneath it")
    destination.add_argument("--in-place", action="store_const", const=ROOT, dest="output_dir", help="explicitly overwrite generated files in the repository; back up existing edits first")
    parser.add_argument("--demo-date", type=parse_demo_date, help="fixed reference date (YYYY-MM-DD); generate the previous seven days in UTC")
    registry = parser.add_mutually_exclusive_group()
    registry.add_argument("--theme-registry", default=DEFAULT_THEME_REGISTRY, type=parse_theme_registry,
                          help="URL of the community registry (themes.json on raw.githubusercontent.com); defaults to the official registry")
    registry.add_argument("--no-theme-registry", action="store_const", const=None, dest="theme_registry",
                          help="omit the community registry for a fully offline build")
    parser.add_argument("--theme-stage-base", type=parse_theme_stage_base, default=None,
                        help="base URL (ending in /) of hosted sandboxed stages on <owner>.github.io or loopback")
    return parser.parse_args(argv)


if __name__ == "__main__":
    args = parse_args()
    main(destination_root=args.output_dir.resolve(), demo_date=args.demo_date,
         theme_registry=args.theme_registry, theme_stage_base=args.theme_stage_base)
