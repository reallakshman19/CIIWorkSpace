"""Independent inverse and unchanged-field check from emitted CII review receipts."""
import hashlib,json,pathlib,sys
out=pathlib.Path(sys.argv[1]);root=pathlib.Path(sys.argv[2]);sha=lambda b:hashlib.sha256(b).hexdigest()
for f in sorted(out.glob('*.json')):
 r=json.loads(f.read_text());p=f.with_suffix('.CII');native=p.read_bytes();assert sha(native)==r['postSha256'];assert native==r['output_text'].encode()
 eol=b'\r\n' if b'\r\n' in native else b'\n';lines=native.split(eol)
 u=r['restraintUndo']
 if u:
  i=u['line']-1;n=len(u['newRows']);assert lines[i:i+n]==[x.encode() for x in u['newRows']]
  lines[i:i+n]=[x.encode() for x in u['oldRows']]
  for q in [u['control']]+u['pointerEdits']:
   assert lines[q['line']-1]==q['newLine'].encode();lines[q['line']-1]=q['oldLine'].encode()
 for q in r['wallChanges']:
  assert lines[q['line']-1]==q['newLine'].encode();lines[q['line']-1]=q['oldLine'].encode()
 orig=eol.join(lines)
 if f.name.startswith('S1-'):ref=root/'benchmarks/method-c/S1.CII'
 else:ref=root/f'benchmarks/private/Q_V{f.name[1:3]}_CATALOGUE_TEE_WELDOLET_POLICY_REVIEW.CII'
 assert orig==ref.read_bytes(),f
 assert sha(orig)==r['undoSha256']==r['targetSha']
 print(f.name,'byte-exact independent undo',sha(native))
