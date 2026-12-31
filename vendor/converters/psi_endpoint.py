"""Workbench-local bridge for the exact 3D_Converters PSI116 -> CII (2019) writer.

Only the generated PSI116 payload is accepted. No enrichment, arbitrary paths,
external execution/service requests, or unverified write targets are accepted.
Temporary files are scoped to a private per-request directory and removed.
"""
from pathlib import Path
import hashlib, re, subprocess, sys, tempfile, os, xml.etree.ElementTree as ET

BASE=Path(__file__).resolve().parent
WRITER=BASE/'converters'/'scripts'/'xml_to_cii2019_contracted_direction.py'
MAX_XML=32*1024*1024
MAX_CII=128*1024*1024
NAMESPACES={'{http://aveva.com/pipeStress116.xsd}PipeStressExport','{http://aveva.com/pipestress116.xsd}PipeStressExport'}

def digest(raw):
    return hashlib.sha256(raw).hexdigest()

def convert_psi_request(q):
    """Validated dict->dict handler. The launcher enforces loopback + request limit."""
    if not isinstance(q,dict) or set(q)!={'operation','text','sourceSha'} or q.get('operation')!='psi-to-cii-v11':
        raise ValueError('Unsupported converter request')
    text=q.get('text')
    if not isinstance(text,str):
        raise ValueError('PSI text required')
    raw=text.encode('utf-8')
    if not 0<len(raw)<=MAX_XML:
        raise ValueError('PSI payload exceeds local writer budget')
    if not re.fullmatch('[a-f0-9]{64}',str(q.get('sourceSha',''))) or digest(raw)!=q['sourceSha']:
        raise ValueError('Stale source SHA')
    if re.search(r'<!\s*(DOCTYPE|ENTITY)\b',text,re.I):
        raise ValueError('DTD/entity declarations are not accepted')
    root=ET.fromstring(raw)
    if root.tag not in NAMESPACES:
        raise ValueError('Expected verified PSI116 PipeStressExport envelope')
    # Builder review sources are not qualified for native generation. Enforce
    # the same source-origin boundary at the actual loopback writer.
    for elem in root.iter():
        tag=elem.tag.rsplit('}',1)[-1].lower()
        value=' '.join(''.join(elem.itertext()).split()).lower()
        if (tag=='source' and value=='xml builder') or (tag=='fullname' and value=='/custom/xml_builder'):
            raise ValueError('XML Builder source review cannot generate native CII')
    # Writer uses the same explicit profile as the pinned app round-trip tests:
    # first coordinate point and original XML-generated rigid weight authority.
    with tempfile.TemporaryDirectory(prefix='cii-workbench-psi-') as tmp:
        src=Path(tmp)/'model.psi.xml'; target=Path(tmp)/'model.cii'
        src.write_bytes(raw)
        env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1','TMP':tmp,'TEMP':tmp,'TMPDIR':tmp}
        result=subprocess.run([sys.executable,'-B',str(WRITER),'--input',str(src),'--output',str(target),
            '--coords-mode','first','--weight-scale','10'],cwd=tmp,env=env,capture_output=True,timeout=120)
        if result.returncode!=0 or not target.exists():
            raise ValueError('Pinned PSI writer failed: '+result.stderr.decode('utf-8','replace')[-1500:])
        if target.stat().st_size>MAX_CII or target.stat().st_size==0:
            raise ValueError('CII writer exceeded output budget or produced empty output')
        out=target.read_bytes(); output_text=out.decode('utf-8')
        # Validate the actual fixed-field neutral file before returning any output.
        # Workbench's dialect module is the original pinned native validator.
        from cii_v11_v14_validate import validate_text_for_version
        validate_text_for_version(output_text,11,phase='generated CII v11')
        return {'source_sha256':q['sourceSha'],'post_sha256':digest(out),'output_text':output_text,
                'kind':'authored-geometry-review-projection','audit':{'source_engine':'3D_Converters 2ddad1a',
                'target_version':11,'source_sha256':q['sourceSha'],'target_sha256':digest(out),
                'target_structure':'PASS','analysis_release':'HOLD','native_source_mutation':False,
                'coords_mode':'first','weight_scale':10,'writer_stdout':result.stdout.decode('utf-8','replace')[-4000:]}}
