import glob, os, zipfile
root = os.path.join(os.environ["LOCALAPPDATA"], "pip", "cache", "http-v2")
for p in sorted(glob.glob(os.path.join(root, "*", "*", "*", "*", "*.body")), key=os.path.getsize, reverse=True)[:20]:
    sz = os.path.getsize(p)
    if sz < 30000: continue
    try:
        z = zipfile.ZipFile(p)
        names = z.namelist()
        dist = [n for n in names if n.endswith(".dist-info/METADATA")]
        print(f"{sz/1e6:7.2f}MB  {os.path.basename(p)}  {dist[:2]}")
    except Exception as e:
        print(f"{sz/1e6:7.2f}MB  {os.path.basename(p)}  notzip {type(e).__name__}")
