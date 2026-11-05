#!/usr/bin/env python3
"""作者：GPT / Codex（小典）；原插件 (C) 2026 Carinoasd。
Read-only asset inventory for the local composition lab; never edits source images/config.
"""
import hashlib
import json
import re
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / 'docs/aquarium/art/firefly-v1'
ASSETS = ROOT / 'source/plugin/gamecenter/games/aquarium/assets'


def read(path):
    return json.loads(path.read_text(encoding='utf-8'))


def image_info(path):
    with Image.open(str(path)) as image:
        alpha = image.convert('RGBA').getchannel('A')
        return {'size': list(image.size), 'visible_bbox': list(alpha.point(lambda a: 255 if a >= 16 else 0).getbbox()),
                'sha256': hashlib.sha256(path.read_bytes()).hexdigest()}


def build():
    exported = read(ART / 'runtime-candidate/manifest.json')
    old = read(ASSETS / 'layout/decor-layout-v1.json')['items']
    catalog = []
    for item in exported['items']:
        if item['kind'] != 'building':
            continue
        file = next(f for f in item['files'] if f['role'] == 'main')
        measured = image_info(ART / 'runtime-candidate' / file['file'])
        assert measured['size'] == item['preview_geometry']['source_size'], item['id']
        assert measured['visible_bbox'] == item['preview_geometry']['source_visible_bbox'], item['id']
        assert measured['sha256'] == file['sha256'], item['id']
        catalog.append({'id': item['id'], 'name': item['name'], 'origin': 'candidate',
                        'file': 'runtime-candidate/' + file['file'], 'sha256': file['sha256'],
                        'geometry': item['preview_geometry'], 'allowed_layers': [item['preview_geometry']['default_layer']]})
    for id in ['scape_moss', 'plant_ribbon', 'plant_lily', 'trinket_crystal']:
        spec = next(x for x in old if x['id'] == id)
        measured = image_info(ASSETS / spec['source_file'])
        assert measured['size'] == spec['source_size'], id
        assert measured['visible_bbox'] == spec['source_visible_bbox'], id
        catalog.append({'id': id, 'name': spec['name'], 'origin': 'existing', 'file': '../../../../' + (ASSETS / spec['source_file']).relative_to(ROOT).as_posix(),
                        'sha256': measured['sha256'], 'geometry': spec, 'allowed_layers': spec['allowed_layers']})
    fish = []
    for id in ['pond_blue', 'pond_peach', 'pond_leaf', 'pond_feather', 'bay_silver', 'bay_coral']:
        path = ASSETS / ('fish/' + id + '.webp')
        fish.append(dict({'id': id, 'file': '../../../../' + path.relative_to(ROOT).as_posix()}, **image_info(path)))
    backgrounds = [{'id': id, 'name': name, 'file': file, 'sha256': image_info(ART / file)['sha256']} for id, name, file in [
        ('green', '萤光秘境', 'runtime-candidate/background/tank_firefly_grove.webp'),
        ('day', '原日光', '../../../../source/plugin/gamecenter/games/aquarium/assets/background/tank_day.webp'),
        ('moon', '原月光', '../../../../source/plugin/gamecenter/games/aquarium/assets/background/tank_moon.webp')]]
    data = {'schema': 'aquarium-firefly-composition-study-v1', 'author': 'GPT / Codex; original plugin (C) 2026 Carinoasd',
            'date': '2026-11-06', 'status': 'local-art-study-not-runtime', 'catalog': catalog, 'fish': fish, 'backgrounds': backgrounds,
            'presets': [
                {'id': 'town', 'name': '四建筑 · 秘境小镇', 'back': ['building_tide_mill', 'building_star_clock'], 'front': ['building_shell_house', 'building_wreck_cafe']},
                {'id': 'mixed', 'name': '六件混搭 · 新旧共用', 'back': ['building_tide_mill', 'scape_moss', 'building_star_clock'], 'front': ['building_shell_house', 'trinket_crystal', 'building_wreck_cafe']},
                {'id': 'garden', 'name': '轻布置 · 林泉小屋', 'back': ['plant_ribbon', 'building_star_clock'], 'front': ['building_shell_house', 'plant_lily']}
            ], 'scope': 'All items are available for local art review only. No inventory, shop, saves or new creature art.'}
    (ART / 'composition-data.json').write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    page = ART / 'composition-lab.html'
    html, count = re.subn(r'<script id="composition-data" type="application/json">.*?</script>',
                         lambda _: '<script id="composition-data" type="application/json">' + json.dumps(data, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c') + '</script>',
                         page.read_text(encoding='utf-8'), flags=re.S)
    if count != 1:
        raise ValueError('Expected one composition-data block')
    page.write_text(html, encoding='utf-8')
    print('PASS: 8 decor, 6 existing fish references, 3 backgrounds; source images untouched')


if __name__ == '__main__':
    build()
