# Gzowo Land: downloads CC0 Poly Haven PBR textures (1k jpg: diffuse, normal GL, ARM) into raw/tex/<id>/.
import json, os, sys, time, urllib.request
OUT = sys.argv[1]
IDS = [l.split('#')[0].strip() for l in open(sys.argv[2]) if l.split('#')[0].strip()]
UA = {"User-Agent": "gzowo-land-asset-fetch"}
def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
        return r.read()
for i, tid in enumerate(IDS):
    dest = os.path.join(OUT, tid)
    if os.path.exists(os.path.join(dest, ".done")):
        continue
    try:
        f = json.loads(get(f"https://api.polyhaven.com/files/{tid}"))
        os.makedirs(dest, exist_ok=True)
        for key, name in (("Diffuse", "diff"), ("nor_gl", "nor"), ("arm", "arm")):
            open(os.path.join(dest, name + ".jpg"), "wb").write(get(f[key]["1k"]["jpg"]["url"]))
        open(os.path.join(dest, ".done"), "w").write("1")
        print(f"[{i+1}/{len(IDS)}] {tid} ok", flush=True)
    except Exception as e:
        print(f"[{i+1}/{len(IDS)}] {tid} FAIL {e}", flush=True)
    time.sleep(0.25)
print("ALL DONE", flush=True)
