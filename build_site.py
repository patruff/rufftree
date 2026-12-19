"""Validate the public tree and create an site from explicit assets with no private inputs."""
import argparse
import json
import re
import shutil
from pathlib import Path
from validate_tree import unique_keys, validate

ROOT = Path(__file__).resolve().parent
ASSETS = ('welcome.html','irish-family.html','mayo.svg','voice.js','heritage.svg','family_tree.json','vis-network.min.js','vis-LICENSE.txt','graph.html','cousins.html','index.html')
PUBLIC = {'id','name','spouseId','additionalSpouseIds','childrenIds','parentIds','siblingIds','grandparentIds','grandchildIds'}

def check(data):
    errors = validate(data)
    if errors:
        raise ValueError('\n'.join(errors))
    family = data['family']
    if set(data) != {'family'} or set(family) != {'name','startPerson','people'} or family['name'] != 'Ruff Family Tree':
        raise ValueError('Unexpected family metadata')
    for key, person in family['people'].items():
        if not re.fullmatch('[a-z0-9_]+',key):
            raise ValueError(f'Unexpected ID {key!r}')
        if set(person)-PUBLIC:
            raise ValueError(f'{key} has non-public fields')
        name = person.get('name')
        if not isinstance(name,str) or not name.strip() or len(name)>100 or re.search(r'[@<>:/\\\d\n\r]',name):
            raise ValueError(f'Review public name for {key}')
    return len(family['people'])

def build(folder):
    data=json.loads((ROOT/'family_tree.json').read_text(encoding='utf-8'), object_pairs_hook=unique_keys)
    count=check(data)
    folder.mkdir(parents=True,exist_ok=True)
    if folder.is_symlink() or any(p.name not in ASSETS or not p.is_file() or p.is_symlink() for p in folder.iterdir()):
        raise ValueError('Use an empty output directory')
    # Inline the shared profile loader in the existing approved HTML assets.
    profiles = ROOT/'profiles.js'
    if profiles.is_symlink() or not profiles.is_file():
        raise ValueError('Missing profile loader')
    loader = profiles.read_text(encoding='utf-8')
    if '</script' in loader.lower():
        raise ValueError('Invalid profile loader')
    for name in ASSETS:
        src=ROOT/name
        if src.is_symlink() or not src.is_file():
            raise ValueError(f'Invalid asset {name}')
        if name in ('welcome.html','index.html','graph.html'):
            markup = src.read_text(encoding='utf-8')
            tag = '<script src="profiles.js"></script>'
            if markup.count(tag) != 1:
                raise ValueError('Missing profile loader tag')
            (folder/name).write_text(markup.replace(tag, '<script>\n'+loader+'</script>'), encoding='utf-8')
        else:
            shutil.copyfile(src,folder/name)
    print(f'Prepared {len(ASSETS)} files with {count} public names and relationships')

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder',type=Path,nargs='?',default=ROOT/'dist')
    build(parser.parse_args().folder)
