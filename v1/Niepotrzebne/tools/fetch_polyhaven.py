# Gzowo Land: downloads selected CC0 Poly Haven models (glTF, 1k textures) into Niepotrzebne/raw/polyhaven.
import json, os, sys, time, urllib.request

OUT = sys.argv[1]
IDS = [l.strip() for l in open(sys.argv[2]) if l.strip() and not l.startswith('#')]
UA = {"User-Agent": "gzowo-land-asset-fetch"}


def get(url):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


for i, mid in enumerate(IDS):
    dest = os.path.join(OUT, mid)
    if os.path.exists(os.path.join(dest, ".done")):
        continue
    try:
        files = json.loads(get(f"https://api.polyhaven.com/files/{mid}"))
        g = files["gltf"].get("1k") or files["gltf"].get("2k")
        g = g["gltf"]
        os.makedirs(dest, exist_ok=True)
        name = os.path.basename(g["url"])
        open(os.path.join(dest, name), "wb").write(get(g["url"]))
        for rel, info in g.get("include", {}).items():
            p = os.path.join(dest, rel)
            os.makedirs(os.path.dirname(p), exist_ok=True)
            open(p, "wb").write(get(info["url"]))
        open(os.path.join(dest, ".done"), "w").write(name)
        print(f"[{i+1}/{len(IDS)}] {mid} ok", flush=True)
    except Exception as e:
        print(f"[{i+1}/{len(IDS)}] {mid} FAIL {e}", flush=True)
    time.sleep(0.3)
print("ALL DONE", flush=True)
