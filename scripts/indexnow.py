"""Notify IndexNow of changes to public canonical pages only; no private data."""
import argparse, datetime, hashlib, json, re, time
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlsplit, unquote
from urllib.request import Request, urlopen
import xml.etree.ElementTree as ET

BASE = "https://www.place-local.fr"
KEY = "0db4eee006ddb1e570cd9d3b00f91fb2"
KEY_URL = BASE + "/" + KEY + ".txt"
STATE = Path("assets/indexnow-state.json")
ENDPOINT = "https://api.indexnow.org/indexnow"
NS = "{http://www.sitemaps.org/schemas/sitemap/0.9}"
MAX_BATCH = 200

def route(url):
    u = urlsplit(url)
    if u.scheme != "https" or u.netloc != "www.place-local.fr" or u.query or u.fragment:
        raise ValueError("URL outside canonical site")
    path = unquote(u.path)
    if not path.startswith("/") or not re.fullmatch(r"/[a-zA-Z0-9._/-]*", path) or ".." in path or "//" in path:
        raise ValueError("Invalid public route")
    return Path(path.lstrip("/") + ("index.html" if path.endswith("/") else ""))

class Meta(HTMLParser):
    def __init__(self, value):
        super().__init__()
        self.canon = []
        self.noindex = False
        self.feed(value)
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "link" and a.get("rel") == "canonical":
            self.canon.append(a.get("href"))
        if tag == "meta" and a.get("name", "").lower() in ("robots", "googlebot", "bingbot"):
            self.noindex |= bool(re.search(r"\b(noindex|none)\b", a.get("content", ""), re.I))

def eligible(html, url):
    m = Meta(html)
    return not m.noindex and m.canon == [url]

def sitemap(data):
    root = ET.fromstring(data)
    if root.tag != NS + "urlset":
        raise ValueError("Expected sitemap URL set")
    urls = [e.findtext(NS + "loc", "") for e in root.findall(NS + "url")]
    if not urls or len(set(urls)) != len(urls):
        raise ValueError("Empty or duplicate sitemap")
    for url in urls:
        route(url)
    return set(urls)

def digest(data):
    return hashlib.sha256(data.replace(b"\r\n", b"\n")).hexdigest()

def get(url):
    req = Request(url, headers={"User-Agent": "PlaceLocal-IndexNow/1.0", "Cache-Control":"no-cache"})
    with urlopen(req, timeout=20) as r:
        return r.geturl(), r.headers, r.read(5_000_001)

def current():
    urls = sitemap(Path("sitemap.xml").read_bytes())
    checked = {}
    for url in sorted(urls):
        content = route(url).read_bytes()
        if not eligible(content.decode("utf-8"), url):
            raise ValueError("Sitemap contains noncanonical/noindex URL")
        checked[url] = digest(content)
    return checked

def deployment_ready(expected):
    # Wait only for our public key and the intended public sitemap.
    for attempt in range(10):
        try:
            target, _, body = get(KEY_URL)
            _, _, xml = get(BASE + "/sitemap.xml")
            if target == KEY_URL and body.decode().strip() == KEY and sitemap(xml) == set(expected):
                return
        except (OSError, ValueError, ET.ParseError):
            pass
        if attempt < 9:
            time.sleep(20)
    raise RuntimeError("IndexNow verification key or sitemap not deployed; no submission")

class DeploymentPending(RuntimeError):
    """The public version is not yet the version built by this run."""

def verify(url, expected):
    try:
        final, headers, body = get(url)
    except HTTPError as e:
        if url not in expected and e.code in (404,410):
            return
        raise
    if len(body) > 5_000_000:
        raise ValueError("Public HTML unexpectedly large")
    robots = headers.get("X-Robots-Tag", "")
    allowed = not re.search(r"\b(noindex|none)\b", robots, re.I) and eligible(body.decode("utf-8"), url)
    if url in expected:
        if final != url or not allowed or digest(body) != expected[url]:
            raise DeploymentPending("Public page differs from repository or is not indexable; no submission")
    elif final == url and allowed:
        raise DeploymentPending("Removed page still public and indexable; no submission")

def verify_batch(batch, desired):
    # A CSS or HTML edit does not necessarily change the sitemap.
    # Wait only for stale pages, fail closed before notifying the engine.
    def ready(url):
        try:
            verify(url, desired)
            return True
        except DeploymentPending:
            return False
        except HTTPError as e:
            if e.code == 404 and url in desired:
                return False
            raise
    pending = list(batch)
    for attempt in range(9):
        with ThreadPoolExecutor(max_workers=5) as pool:
            pending = [u for u, ok in zip(pending, pool.map(ready, pending)) if not ok]
        if not pending:
            return
        if attempt < 8:
            time.sleep(20)
    raise DeploymentPending("Deployment not verified after retries; no submission")

def main(dry=False):
    desired = current()
    prev = json.loads(STATE.read_text())["urls"] if STATE.exists() else {}
    for url in prev:
        route(url)
    changed = sorted(u for u in set(desired) | set(prev) if desired.get(u) != prev.get(u))
    if dry or not changed:
        print(f"IndexNow: {len(desired)} canonical URLs; {len(changed)} pending changes (dry={dry})")
        return
    deployment_ready(desired)
    batch = changed[:MAX_BATCH]
    verify_batch(batch, desired)
    data = {"host": "www.place-local.fr", "key": KEY, "keyLocation": KEY_URL, "urlList": batch}
    req = Request(ENDPOINT, data=json.dumps(data).encode(), headers={"Content-Type": "application/json; charset=utf-8", "User-Agent": "PlaceLocal-IndexNow/1.0"}, method="POST")
    with urlopen(req, timeout=30) as resp:
        code = resp.status
    if code not in (200, 202):
        raise RuntimeError(f"IndexNow status {code}; state not updated")
    for url in batch:
        if url in desired:
            prev[url] = desired[url]
        else:
            prev.pop(url, None)
    STATE.write_text(json.dumps({"last_submission":datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),"http_status":code,"submitted":len(batch),"remaining":len(changed)-len(batch),"urls":dict(sorted(prev.items()))},ensure_ascii=False,indent=2)+"\n")
    print(f"IndexNow: accepted HTTP {code}; {len(batch)} public URL notifications. Not proof of indexing.")

if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--dry-run", action="store_true")
    main(p.parse_args().dry_run)
