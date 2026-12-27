import json, os, sys, urllib.request
out = "research-temporal-sandbox/experiments/h63-invmgmt-pilot/wheels"
want = {"gym-invmgmt":"0.2.1", "gymnasium":None, "PyYAML":None, "cloudpickle":None, "farama-notifications":None, "typing_extensions":None}
for pkg, ver in want.items():
    url = f"https://pypi.org/pypi/{pkg}/json" if ver is None else f"https://pypi.org/pypi/{pkg}/{ver}/json"
    j = json.load(urllib.request.urlopen(url, timeout=30))
    ver = j["info"]["version"]
    cands = [u for u in j["urls"] if u["packagetype"] == "bdist_wheel"]
    pick = None
    for u in cands:
        fn = u["filename"].lower()
        if "py3-none-any" in fn or fn.endswith("-none-any.whl"):
            pick = u; break
    if pick is None:
        for u in cands:
            fn = u["filename"].lower()
            if ("cp312" in fn and "win_amd64" in fn) or ("py2.py3-none-any" in fn):
                pick = u; break
    if pick is None and cands:
        pick = cands[0]
    print(pkg, ver, pick["filename"] if pick else "NO WHEEL", pick["size"] if pick else "")
    if pick:
        dst = os.path.join(out, pick["filename"])
        if not os.path.exists(dst):
            data = urllib.request.urlopen(pick["url"], timeout=120).read()
            open(dst, "wb").write(data)
        print("   saved", os.path.getsize(dst))
