import os, zipfile
root = os.path.join(os.environ["LOCALAPPDATA"], "pip", "cache", "http-v2")
files = []
for dp, dn, fn in os.walk(root):
    for f in fn:
        if f.endswith(".body"):
            p = os.path.join(dp, f); files.append((os.path.getsize(p), p))
print("bodies", len(files))
for sz, p in sorted(files, reverse=True)[:22]:
    if sz < 20000: continue
    try:
        z = zipfile.ZipFile(p)
        dist = [n for n in z.namelist() if n.endswith(".dist-info/METADATA")]
        print(f"{sz/1e6:7.2f}MB  {os.path.basename(p)[:20]}  {dist[:2]}")
    except Exception as e:
        print(f"{sz/1e6:7.2f}MB  {os.path.basename(p)[:20]}  notzip {type(e).__name__}")
