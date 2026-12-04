#!/usr/bin/env python3
"""作者：GPT / Codex（小典）；原插件 (C) 2026 Carinoasd。
Read-only 14-item image contracts and opaque contact sheets; never edits source assets.
"""
import argparse
import hashlib
import json
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / 'docs/aquarium/art/firefly-v3'


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def inspect(font_path):
    manifest = json.loads((ART / 'manifest.json').read_text(encoding='utf-8'))
    assets = manifest['assets']
    assert len(assets) == len({x['id'] for x in assets}) == 14
    structure_kinds = {'building', 'landscape_structure', 'landmark'}
    assert sum(x['kind'] in structure_kinds for x in assets) == manifest['counts']['building_and_landscape_structures'] == 5
    assert sum(x['kind'] not in structure_kinds for x in assets) == manifest['counts']['ordinary_decor'] == 9
    assert manifest['runtime_ready'] is False and manifest['commerce']['price_approved'] is False
    assert sha(ART / manifest['background']['file']) == manifest['background']['sha256'] == '3a03ea65936631d580dcbc651f1d8ca6b28a49ccf5e1d7141dc780f4cff51222'
    assert sha(ART / '../firefly-v2/mothers/building_glowroot_cottage-v01.png') == 'f6f42b0199d0aedd8df7c361db167cefedd517283a8026b82eeaea0767e6b6e0'
    assert sha(ART / '../firefly-v2/mothers/building_mosswheel_mill-v01.png') == 'c1d32f32e56d169ec9b4fdef3ff5ba6525e2bf2ffccb61fa0c368eb253b532f0'
    font = ImageFont.truetype(str(font_path), 20)
    small = ImageFont.truetype(str(font_path), 14)
    colors = {'light': (247, 245, 237), 'dark': (24, 59, 83)}
    sheets = {name: Image.new('RGB', (1280, 1260), '#e2dfd3') for name in colors}
    for name, sheet in sheets.items():
        d = ImageDraw.Draw(sheet)
        d.text((20, 13), '萤光秘境 · 14 件主题布景目录', font=font, fill='#234753')
        d.text((20, 44), '5 件建筑/景观 + 9 件普通装饰；同格审图，非游戏内摆放比例', font=small, fill='#657c78')
    report = []
    border_hits = []
    for index, item in enumerate(assets):
        path = ART / item['file']
        assert sha(path) == item['sha256'] and path.stat().st_size == item['bytes'], item['id']
        with Image.open(str(path)) as source:
            source.load()
            assert source.mode == item['mode'] == 'RGBA' and list(source.size) == item['size'], item['id']
            image = source.copy()
        alpha = image.getchannel('A')
        bbox = alpha.point(lambda a: 255 if a >= 16 else 0).getbbox()
        assert list(bbox) == item['visible_bbox_alpha16']
        assert list(alpha.getextrema()) == item['alpha_range'] and alpha.getextrema()[0] == 0
        w, h = image.size
        edge_max = max(alpha.crop(rect).getextrema()[1] for rect in [(0, 0, w, 1), (0, h-1, w, h), (0, 0, 1, h), (w-1, 0, w, h)])
        if edge_max >= 16:
            border_hits.append(item['id'])
        scale = min(280 / float(w), 222 / float(h))
        thumb = image.convert('RGBa').resize((round(w * scale), round(h * scale)), Image.LANCZOS).convert('RGBA')
        col, row = index % 4, index // 4
        x, y = col * 320 + 10, 82 + row * 292
        label = '建筑/景观' if item['kind'] in structure_kinds else '普通装饰'
        for name, color in colors.items():
            sheet = sheets[name]
            sheet.paste(Image.new('RGB', (300, 238), color), (x, y))
            comp = Image.alpha_composite(Image.new('RGBA', thumb.size, color + (255,)), thumb).convert('RGB')
            sheet.paste(comp, (x + (300 - thumb.width) // 2, y + (238 - thumb.height) // 2))
            d = ImageDraw.Draw(sheet)
            d.text((x + 3, y + 242), item['name'], font=font, fill='#234753')
            d.text((x + 3, y + 269), label + ' · 独立素材', font=small, fill='#657c78')
        report.append({'id': item['id'], 'file': item['file'], 'size': item['size'], 'bytes': item['bytes'],
                       'sha256': item['sha256'], 'alpha_range': item['alpha_range'], 'edge_alpha_max': edge_max,
                       'visible_bbox_alpha16': list(bbox), 'source_unchanged': sha(path) == item['sha256']})
    assert not border_hits, 'Visible source pixels at canvas edge: ' + ', '.join(border_hits)
    folder = ART / 'qc'
    folder.mkdir(exist_ok=True)
    for name, sheet in sheets.items():
        sheet.save(str(folder / ('catalog-' + name + '-v01.png')))
    result = {'author': manifest['author'], 'status': 'PASS-file-contracts-and-transparent-border-check',
              'scope': 'source decode/hash/metadata/alpha>=16 canvas boundary; opaque contact sheets for manual review; not runtime or full 1:1 fringe acceptance',
              'selected_decor': len(assets), 'selected_bytes': sum(x['bytes'] for x in assets), 'border_hits_alpha16': border_hits,
              'background_and_two_retained_sources_unchanged': True, 'rejected_variant': 'ground lantern v01 has white fog; v02 selected', 'results': report}
    (folder / 'asset-check.json').write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(json.dumps({k: v for k, v in result.items() if k != 'results'}, ensure_ascii=False))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--font', required=True, type=Path)
    inspect(parser.parse_args().font)
