"""Shared Builder source-origin canonical policy. No runtime Unicode inference."""
import json
from pathlib import Path

_POLICY_PATH = Path(__file__).resolve().parents[2] / 'ports' / 'converters' / 'provenance-policy.json'
POLICY = json.loads(_POLICY_PATH.read_text(encoding='utf-8'))
SPACES = frozenset(POLICY['whitespaceCodePoints'])
_ASCII_FOLD = str.maketrans('ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz')

def ascii_lower(value):
    return str(value).translate(_ASCII_FOLD)

def normalize_provenance(value):
    result = []
    pending = False
    for char in str(value if value is not None else ''):
        if ord(char) in SPACES:
            if result:
                pending = True
            continue
        if pending:
            result.append(' ')
            pending = False
        result.append(char.translate(_ASCII_FOLD))
    return ''.join(result)

def local_name(name):
    return ascii_lower(str(name).rsplit('}', 1)[-1].rsplit(':', 1)[-1])

def assert_not_builder(root):
    for elem in root.iter():
        tag = local_name(elem.tag)
        if tag in POLICY['markers']:
            # In PSI provenance fields are simple XML text nodes. Child markup
            # makes the origin ambiguous rather than assigning new authority.
            if len(elem):
                raise ValueError('Ambiguous PSI source-origin marker; no regeneration.')
            if normalize_provenance(elem.text) == POLICY['markers'][tag]:
                raise ValueError('XML Builder source review cannot generate native CII')
        if tag == 'pipingmodel' and any(local_name(k) == 'jobname' and normalize_provenance(v) == POLICY['nativeJobName'] for k, v in elem.attrib.items()):
            raise ValueError('XML Builder source review cannot generate native CII')
