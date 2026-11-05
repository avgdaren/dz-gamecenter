#!/usr/bin/env python3
"""作者：GPT / Codex（小典）；原插件 (C) 2026 Carinoasd。
Render opaque review proofs from the tested JS geometry and existing art; no asset edits.
"""
import argparse
import hashlib
import json
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / 'docs/aquarium/art/firefly-v1'


def read(path):
    return json.loads(path.read_text(encoding='utf-8'))


def resized(path, width, height):
    with Image.open(str(path)) as image:
        return image.convert('RGBA').convert('RGBa').resize((max(1, round(width)), max(1, round(height))), Image.LANCZOS).convert('RGBA')


def over(base, image, x, y):
    layer = Image.new('RGBA', base.size)
    layer.paste(image, (round(x), round(y)))
    return Image.alpha_composite(base, layer)


def scene_image(scene, data):
    w, h = scene['width'], scene['height']
    background = next(x for x in data['backgrounds'] if x['id'] == scene['background'])
    canvas = resized(ART / background['file'], w, h)

    def decor(canvas, entry):
        item = next(x for x in data['catalog'] if x['id'] == entry['item'])
        s, v, g = (entry['rect'][key] for key in ['sprite', 'visible', 'ground'])
        layer = Image.new('RGBA', canvas.size)
        shadow = Image.new('RGBA', canvas.size)
        draw = ImageDraw.Draw(shadow)
        sw, sh = v['width'] * .7, max(2, v['width'] * .07)
        draw.ellipse((g['x'] - sw / 2, g['y'] - sh / 2, g['x'] + sw / 2, g['y'] + sh / 2), fill=(12, 32, 54, 41))
        layer = Image.alpha_composite(layer, shadow.filter(ImageFilter.GaussianBlur(2)))
        layer = over(layer, resized(ART / item['file'], s['width'], s['height']), s['left'], s['top'])
        if item['id'] in scene['faded']:
            layer.putalpha(layer.getchannel('A').point(lambda a: round(a * .42)))
        return Image.alpha_composite(canvas, layer)

    for entry in scene['entries']:
        if entry['layer'] == 'back':
            canvas = decor(canvas, entry)
    for fish in scene['fish']:
        item = next(x for x in data['fish'] if x['id'] == fish['item'])
        s = fish['sprite']
        image = resized(ART / item['file'], s['width'], s['height'])
        if fish['flip']:
            image = image.transpose(Image.FLIP_LEFT_RIGHT)
        canvas = over(canvas, image, s['left'], s['top'])
    for entry in scene['entries']:
        if entry['layer'] == 'front':
            canvas = decor(canvas, entry)
    return canvas.convert('RGB')


def board(scenes, data, font, columns, target):
    width, height = scenes[0]['width'], scenes[0]['height']
    pad, caption = 16, 64
    rows = (len(scenes) + columns - 1) // columns
    sheet = Image.new('RGB', (columns * width + (columns + 1) * pad, rows * (height + caption) + (rows + 1) * pad), '#f5f3e9')
    draw = ImageDraw.Draw(sheet)
    for i, scene in enumerate(scenes):
        x, y = pad + (i % columns) * (width + pad), pad + (i // columns) * (height + caption + pad)
        draw.text((x, y), scene['name'], font=font, fill='#234753')
        detail = '前后景框相交 {} 处 · 前景变淡 {} 件'.format(scene['metrics']['cross_layer_pairs'], len(scene['faded']))
        draw.text((x, y + 28), detail, font=font, fill='#657c78')
        sheet.paste(scene_image(scene, data), (x, y + caption))
    sheet.save(str(target))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--font', required=True, type=Path)
    args = parser.parse_args()
    data = read(ART / 'composition-data.json')
    for item in data['catalog'] + data['fish'] + data['backgrounds']:
        assert hashlib.sha256((ART / item['file']).read_bytes()).hexdigest() == item['sha256'], item['id']
    folder = ART / 'qc/composition-20261106'
    report = read(folder / 'layout-review.json')
    font = ImageFont.truetype(str(args.font), 18)
    by_id = {x['id']: x for x in report['scenes']}
    board([by_id[x] for x in ['current', 'staggered', 'mixed', 'crowded']], data, font, 2, folder / 'composition-comparison.png')
    board([by_id[x] for x in ['mobile-town', 'mobile-mixed', 'mobile-garden']], data, font, 3, folder / 'mobile-contact.png')
    board([by_id[x] for x in ['margin-canvas', 'margin-visible', 'low-off', 'low-visible']], data, font, 2, folder / 'occlusion-comparison.png')
    print('PASS: three opaque composition proof boards rendered; inputs unchanged; not browser screenshots')


if __name__ == '__main__':
    main()
