from pathlib import Path
import hashlib,json,zipfile
root=Path(__file__).resolve().parent.parent
fixture=root/'fixtures'
expected=json.loads((fixture/'fixture-sha256.json').read_text())
with zipfile.ZipFile(fixture/'benchmark-fixtures.zip') as z:
    assert set(z.namelist())==set(expected), 'Unexpected fixture membership'
    for name,sha in expected.items():
        path=(root/name).resolve()
        assert (root/'benchmarks').resolve() in path.parents, 'Unsafe fixture path'
        data=z.read(name)
        assert hashlib.sha256(data).hexdigest()==sha, 'Fixture SHA mismatch'
        path.parent.mkdir(parents=True,exist_ok=True)
        if path.exists(): assert path.read_bytes()==data, 'Existing fixture differs: '+name
        else: path.write_bytes(data)
print('Verified/restored',len(expected),'benchmark fixture files')
