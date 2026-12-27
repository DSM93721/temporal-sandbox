import glob, os, zipfile
deps = "research-temporal-sandbox/experiments/h63-invmgmt-pilot/deps"
os.makedirs(deps, exist_ok=True)
for w in glob.glob("research-temporal-sandbox/experiments/h63-invmgmt-pilot/wheels/*.whl"):
    zipfile.ZipFile(w).extractall(deps)
    print("unpacked", os.path.basename(w))
