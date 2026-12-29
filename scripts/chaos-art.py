"""Cuts the art of the Spectral Chaos cards out of full card pictures, into godot/ChaosArt (see its SOURCES.md).

Usage: python scripts/chaos-art.py <folder of pictures>. Needs Pillow and Node.
A picture belongs to a card by the number in its file name, such as "021 - Bog Orcs.png".
"""
import json
import pathlib
import re
import subprocess
import sys

from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
# Where the art is on a picture of 480 x 652, the size they all have. Other sizes are cut in proportion.
LEFT, TOP, RIGHT, BOTTOM = 72 / 480, 82 / 652, 408 / 480, 354 / 652

listing = "import('./src/data/cards.js').then(m => console.log(JSON.stringify(m.ALL_CARDS.filter(c => c.set === 'SPECTRAL_CHAOS').map(c => [c.id, c.no]))))"
cards = json.loads(subprocess.check_output(['node', '-e', listing], cwd=ROOT))
pictures = {}
for file in sorted(pathlib.Path(sys.argv[1]).rglob('*.png')):
    number = re.search(r'(?:^|\s)(\d{3}) - ', file.name)
    if number:
        pictures.setdefault(int(number[1]), file)

missing = []
for card, number in cards:
    if number not in pictures:
        missing.append(card)
        continue
    with Image.open(pictures[number]) as picture:
        w, h = picture.size
        box = (round(LEFT * w), round(TOP * h), round(RIGHT * w), round(BOTTOM * h))
        picture.convert('RGB').crop(box).save(ROOT / 'godot' / 'ChaosArt' / f'{card}.jpg', quality=92)
print(f'{len(cards) - len(missing)} of {len(cards)} cards. No picture: {", ".join(missing) or "none"}')
