#!/usr/bin/env python3
"""
Makes the sounds in godot/Sounds and the music in godot/Music.

    pip install numpy soundfile
    python tools/sounds/make.py <folder with the unpacked packs> [name ...]

The packs are not in the repo. SOURCES.md in both folders says where they come from. What no pack has, such as
magic and rumble, is made here from sines and noise. Every effect gets the same loudness. How loud it plays is
in godot/Scripts/Sound/Sounds.cs.
"""
import sys
from pathlib import Path

import numpy as np
import soundfile as sf

RATE = 44100
LOUDNESS = -14  # dB, of the loudest 50 ms
ROOT = Path(__file__).resolve().parents[2]
CARDS, RPG = 'kenney_casino-audio/Audio', 'RPGsounds_Kenney/OGG'
MORE, FANTASY = '100-CC0-SFX_0', '80-CC0-RPG-SFX_0'
STEPS, PACK = 'fantozzi/Fantozzi-footsteps/ogg', 'rpg_sound_pack/RPG Sound Pack'


# -- Building blocks ----------------------------------------------------------------------------------------

def load(file, pitch=1.0):
    """A sound without the silence around it. A pitch of 0.5 is an octave lower, and twice as long."""
    x, rate = sf.read(PACKS / file, always_2d=True)
    x = x.mean(1)
    loud = np.nonzero(abs(x) > abs(x).max() * 0.02)[0]
    x = x[max(0, loud[0] - 40):loud[-1] + 400]
    at = np.arange(0, len(x) - 1, pitch * rate / RATE)
    return np.interp(at, np.arange(len(x)), x) / abs(x).max()


def time(seconds):
    return np.arange(int(seconds * RATE)) / RATE


def noise(seconds, seed):
    return np.random.default_rng(seed).uniform(-1, 1, int(seconds * RATE))


def band(x, low=0, high=20000):
    """Keeps what lies between two frequencies, with soft edges."""
    n = len(x) + RATE // 4
    f = np.fft.rfftfreq(n, 1 / RATE) + 1e-6
    keep = 1 / np.sqrt(1 + (f / high) ** 6)
    if low: keep = keep / np.sqrt(1 + (low / f) ** 6)
    return np.fft.irfft(np.fft.rfft(x, n) * keep, n)[:len(x)]


def fade(x, start=0.002, end=0.05):
    x = x.copy()
    a, b = min(len(x), int(start * RATE)), min(len(x), int(end * RATE))
    x[:a] *= np.linspace(0, 1, a)
    x[len(x) - b:] *= np.linspace(1, 0, b) ** 2
    return x


def swell(seconds, top, power=2.0):
    """Rises until top, from 0 to 1, and falls away after it."""
    t = np.linspace(0, 1, int(seconds * RATE))
    return np.where(t < top, (t / top) ** power, (1 - (t - top) / (1 - top)) ** power)


def mix(*parts):
    """Each part is (sound, volume) or (sound, volume, start in seconds)."""
    parts = [(*p, 0)[:3] for p in parts]
    out = np.zeros(max(int(s * RATE) + len(x) for x, _, s in parts))
    for x, volume, start in parts:
        at = int(start * RATE)
        out[at:at + len(x)] += x * volume
    return out


def room(x, seconds=0.8, wet=0.25, high=5000):
    """Echo, as in a hall."""
    tail = band(noise(seconds, 5) * np.exp(-time(seconds) * 6 / seconds), 150, high)
    tail /= np.sqrt((tail ** 2).sum())
    n = len(x) + len(tail)
    return mix((x, 1), (np.fft.irfft(np.fft.rfft(x, n) * np.fft.rfft(tail, n), n), wet))


def bell(pitch, seconds, partials=((1, 1), (2, 0.5), (3.01, 0.25), (4.2, 0.12), (5.4, 0.06))):
    t = time(seconds)
    return fade(sum(v * np.sin(2 * np.pi * pitch * p * t) * np.exp(-t * (2.5 + p * 1.3) / seconds * 1.4) for p, v in partials), 0.004)


def choir(pitches, seconds, top=0.4):
    """Many voices a little apart, on an open vowel."""
    t, rng = time(seconds), np.random.default_rng(3)
    out = np.zeros(len(t))
    for pitch in pitches:
        for _ in range(5):
            drift = 1 + rng.uniform(-0.005, 0.005)
            phase = 2 * np.pi * pitch * drift * t + 0.05 * np.sin(2 * np.pi * rng.uniform(4.5, 5.8) * t) * pitch / 60 + rng.uniform(0, 6)
            for k in range(1, 9):
                f = pitch * k
                vowel = np.exp(-((f - 700) / 260) ** 2) + 0.6 * np.exp(-((f - 1150) / 300) ** 2) + 0.35 / k
                out += vowel * np.sin(k * phase) / k ** 0.5
    return out / abs(out).max() * swell(seconds, top, 1.2)


def boom(seconds=1.2, high=95, low=34, dirt=0.35, seed=1):
    """A deep blow whose pitch falls."""
    t = time(seconds)
    pitch = low + (high - low) * np.exp(-t * 9)
    body = np.sin(2 * np.pi * np.cumsum(pitch) / RATE) * np.exp(-t * 4.2 / seconds)
    return fade(np.tanh(1.8 * body) + dirt * band(noise(seconds, seed), 60, 900) * np.exp(-t * 9 / seconds), 0.001, 0.2)


def rumble(seconds, seed=2, top=0.25):
    grit = band(noise(seconds, seed), 28, 160)
    shake = 0.6 + 0.4 * band(noise(seconds, seed + 1), 0, 11) / 0.02
    return fade(grit / abs(grit).max() * np.clip(shake, 0.1, 1.4) * swell(seconds, top, 1.1), 0.02, 0.3)


def whoosh(seconds, low, high, top=0.6, seed=4):
    """Air rushing past: noise that opens up and closes again."""
    x, slices = noise(seconds, seed), 12
    out, weight = np.zeros(len(x)), np.linspace(0, slices - 1, len(x))
    for i in range(slices):
        open_ = swell(1, top, 1)[int(i / slices * (RATE - 1))]
        out += band(x, low, low + (high - low) * open_ + 50) * np.clip(1 - abs(weight - i), 0, 1)
    return out / abs(out).max() * swell(seconds, top, 1.6)


def crackle(seconds, seed, density=90):
    rng = np.random.default_rng(seed)
    x = np.zeros(int(seconds * RATE))
    for at in rng.integers(0, len(x) - 400, int(seconds * density)):
        x[at:at + 300] += rng.uniform(0.2, 1) * rng.uniform(-1, 1, 300) * np.exp(-np.arange(300) / rng.uniform(15, 70))
    return band(x, 500, 9000)


# -- The effects --------------------------------------------------------------------------------------------

def tone(kind):
    """What a spell of this color sounds like while it is cast."""
    d, a = 293.66, 440.0
    if kind == 'W': return room(mix((bell(d * 2, 1.0), 0.6), (bell(a * 2, 0.9), 0.45, 0.07), (choir([d, a], 0.9), 0.35)), 1.0, 0.3)
    if kind == 'U':
        t = time(0.9)
        glass = np.sin(2 * np.pi * a * 1.5 * t + 2.2 * np.exp(-t * 3) * np.sin(2 * np.pi * a * 2.1 * t)) * swell(0.9, 0.12)
        return room(mix((glass, 0.6), (bell(a * 2, 0.7), 0.3, 0.12), (whoosh(0.7, 900, 5000, 0.4), 0.18)), 1.0, 0.35)
    if kind == 'B':
        t = time(1.0)
        low = sum(np.sin(2 * np.pi * f * t + 1.5 * np.sin(2 * np.pi * f * 0.5 * t)) for f in (d / 2, d / 2 * 1.189, d / 4 * 1.004)) / 3
        return room(mix((low * swell(1.0, 0.45, 1.3), 0.8), (whoosh(0.9, 200, 1500, 0.6, 8), 0.3)), 1.0, 0.25, 2500)
    if kind == 'R': return room(mix((whoosh(0.75, 180, 3600, 0.35, 6), 0.7), (crackle(0.8, 7), 0.35, 0.05), (boom(0.5, 120, 60), 0.35)), 0.5, 0.15)
    if kind == 'G':
        wood = [(bell(f, 0.5, ((1, 1), (3.9, 0.35), (9.2, 0.08))), v, s) for f, v, s in ((d, 0.8, 0), (a, 0.6, 0.09), (d * 2, 0.45, 0.18))]
        return room(mix(*wood, (whoosh(0.8, 400, 2600, 0.5, 9), 0.2)), 0.7, 0.22)
    if kind == 'M': return room(mix((bell(d * 2, 1.0), 0.5), (bell(a * 2, 0.9), 0.5, 0.06), (bell(d * 4, 0.8), 0.3, 0.12), (whoosh(0.8, 300, 4000, 0.4), 0.2)), 1.0, 0.3)
    return room(mix((bell(a, 0.8, ((1, 0.8), (2.76, 0.6), (5.4, 0.35), (8.9, 0.15))), 0.7), (load(f'{FANTASY}/metal_03.ogg'), 0.12)), 0.8, 0.25)


def clash(file, pitch=1.0, weight=0.5):
    return mix((load(file, pitch), 0.7), (boom(0.35, 130, 60, 0.2), weight))


def heavy(file, pitch, seed):
    return room(mix((load(file, pitch), 0.6), (boom(0.8, 105, 38, 0.5, seed), 0.9), (crackle(0.5, seed, 40), 0.12, 0.05)), 0.7, 0.18, 2500)


def flame(file, pitch=1.0):
    return mix((load(file, pitch), 0.7), (crackle(0.6, 12, 60), 0.12))


def toll(pitch, seconds):
    """A heavy bell, whose partials are not in tune with each other."""
    return bell(pitch, seconds, ((0.5, 0.5), (1, 1), (1.19, 0.6), (1.5, 0.35), (2, 0.6), (2.74, 0.25), (4.1, 0.12)))


def step(file, pitch, high):
    return fade(band(load(file, pitch), 90, high)[:int(0.26 * RATE)], 0.002, 0.08)


EFFECTS = {
    # Barely there
    'draw': lambda: [load(f'{CARDS}/card-slide-{n}.ogg') for n in (1, 2, 4, 5)],
    'place': lambda: [mix((load(f'{CARDS}/card-place-{n}.ogg'), 0.8), (load(f'{RPG}/bookPlace{m}.ogg', 0.9), 0.35)) for n, m in ((1, 1), (2, 2), (4, 3))],
    'tap': lambda: [fade(band(load(f'{CARDS}/card-slide-{n}.ogg', 1.25), 300, 6000), 0.002, 0.04) for n in (4, 6, 8)],
    'untap': lambda: [fade(load(f'{CARDS}/card-fan-1.ogg', 1.2), 0.01, 0.15)],
    'point': lambda: [fade(band(load(f'{CARDS}/card-slide-{n}.ogg', 1.5), 500, 5000)[:int(0.06 * RATE)], 0.002, 0.03) for n in (1, 2, 5)],
    # Soft
    **{f'cast_{kind}': (lambda k=kind: [tone(k)]) for kind in 'WUBRGMA'},
    'enter': lambda: [clash(f'{CARDS}/card-place-{n}.ogg', 0.85, 0.45) for n in (1, 2, 4)],
    'spell': lambda: [room(mix((bell(f, 0.7), 0.4), (whoosh(0.6, 500, 5000, 0.3, s), 0.5)), 0.8, 0.3) for f, s in ((587, 20), (659, 21))],
    'ability': lambda: [room(bell(f, 0.45), 0.5, 0.25) for f in (587, 659, 784)],
    'attack': lambda: [fade(mix((load(f'{RPG}/{f}.ogg', p), 0.6), (whoosh(0.3, 300, 3000, 0.4, s), 0.4)), 0.002, 0.1) for f, p, s in (('knifeSlice2', 0.9, 30), ('knifeSlice', 0.95, 31), ('knifeSlice2', 0.8, 32))],
    'block': lambda: [clash(f'{MORE}/{f}.ogg', p, 0.4) for f, p in (('metal_08', 1.1), ('wooden_01', 0.9), ('metal_05', 1.0))],
    'hit': lambda: [clash(f'{f}.ogg', p) for f, p in ((f'{MORE}/hit_03', 1), (f'{MORE}/hit_04', 1.1), (f'{RPG}/chop', 0.9), (f'{MORE}/slam_04', 1))],
    'die': lambda: [flame(f'{FANTASY}/spell_fire_0{n}.ogg', p) for n, p in ((4, 1.2), (3, 1.3), (6, 1))],
    'counter': lambda: [room(mix((load(f'{MORE}/glass_0{n}.ogg'), 0.6), (bell(740, 0.5), 0.25)), 0.6, 0.25) for n in (4, 5)],
    'heal': lambda: [room(mix((bell(587, 0.8), 0.5), (bell(740, 0.8), 0.45, 0.08), (bell(880, 0.9), 0.45, 0.16)), 1.0, 0.35)],
    'steal': lambda: [room(mix((whoosh(0.8, 300, 3500, 0.7, 40), 0.7), (load(f'{CARDS}/card-place-1.ogg'), 0.4, 0.68)), 0.5, 0.2)],
    # In full
    'hit_big': lambda: [heavy(f'{MORE}/slam_02.ogg', 0.8, 50), heavy(f'{MORE}/slam_03.ogg', 0.85, 51), heavy(f'{MORE}/door_close_03.ogg', 0.8, 52)],
    'arrive': lambda: [room(mix((boom(1.1, 85, 32, 0.5, s), 1), (load(f'{MORE}/slam_03.ogg', p), 0.4), (rumble(1.1, s, 0.1), 0.45)), 0.9, 0.2, 2000) for s, p in ((55, 0.65), (56, 0.6))],
    'bolt': lambda: [room(mix((crackle(0.55, s, 260), 0.8), (whoosh(0.3, 800, 9000, 0.2, s), 0.5), (boom(0.7, 150, 45, 0.8, s), 0.7, 0.06)), 0.8, 0.2) for s in (60, 61)],
    # The ball flies for 0.58 seconds before it bursts.
    'fireball': lambda: [room(mix((whoosh(0.62, 150, 2600, 0.9, 65), 0.45), (crackle(0.6, 66, 120), 0.2), (boom(1.5, 110, 30, 1.1, 67), 1.1, 0.58), (whoosh(1.3, 80, 2400, 0.12, 68), 0.6, 0.58), (crackle(1.2, 69, 80), 0.25, 0.65)), 1.0, 0.18, 2500)],
    'quake': lambda: [room(mix((rumble(2.2, 70, 0.2), 1), (boom(1.0, 80, 30, 0.6, 71), 0.6), (boom(0.9, 70, 28, 0.6, 72), 0.5, 0.35), (load(f'{FANTASY}/stones_03.ogg', 0.6), 0.25, 0.3), (load(f'{FANTASY}/stones_01.ogg', 0.7), 0.2, 0.8)), 0.8, 0.15, 1500)],
    # The light falls for 0.35 seconds before it rolls over the table.
    'wrath': lambda: [room(mix((choir([293.66, 440, 587.33, 880], 2.4, 0.2), 0.8), (boom(1.6, 90, 30, 0.7, 75), 0.9, 0.35), (whoosh(1.6, 200, 6000, 0.25, 76), 0.45, 0.1)), 1.6, 0.35)],
    'angel': lambda: [room(mix((choir([293.66, 369.99, 440, 587.33], 2.8, 0.4), 0.8), (bell(1174.7, 1.4), 0.2, 0.9), (load('rpg_sound_pack/RPG Sound Pack/battle/sword-unsheathe5.wav'), 0.15, 0.95)), 1.6, 0.35)],
    'dragon': lambda: [room(mix((load(f'{FANTASY}/creature_roar_03.ogg', 0.62), 0.9), (load(f'{FANTASY}/creature_roar_01.ogg', 0.5), 0.5, 0.15), (whoosh(1.5, 120, 2600, 0.35, 80), 0.5, 1.0), (crackle(1.4, 81, 110), 0.25, 1.1), (boom(1.0, 80, 32, 0.5, 82), 0.5)), 1.2, 0.2, 3000)],
    'break': lambda: [room(mix((boom(1.4, 120, 28, 0.9, 85), 1), (load(f'{MORE}/glass_05.ogg', 0.7), 0.45), (load(f'{FANTASY}/stones_03.ogg', 0.8), 0.4, 0.05)), 1.1, 0.25, 3000)],

    # On the way. Steps are barely there.
    'step_grass': lambda: [step(f'{STEPS}/Fantozzi-Sand{n}.ogg', 1, 4500) for n in ('L1', 'L2', 'L3', 'R1', 'R2', 'R3')],
    'step_stone': lambda: [step(f'{STEPS}/Fantozzi-Stone{n}.ogg', 1, 4000) for n in ('L1', 'L2', 'L3', 'R1', 'R2', 'R3')],
    'step_mud': lambda: [step(f'mud/mud_{n}.ogg', 1, 3000) for n in ('06', '08', '10', '13', '24', '25')],
    'step_cave': lambda: [room(step(f'{STEPS}/Fantozzi-Stone{n}.ogg', 0.9, 3000), 1.1, 0.3, 2500) for n in ('L1', 'L2', 'L3', 'R1', 'R2', 'R3')],
    'press': lambda: [fade(band(load(f'{CARDS}/chip-lay-{n}.ogg', 0.8), 200, 4500), 0.001, 0.05) for n in (1, 2, 3)],
    'open': lambda: [load(f'{RPG}/bookFlip{n}.ogg') for n in (1, 2, 3)],
    'cards': lambda: [load(f'{CARDS}/card-fan-{n}.ogg') for n in (1, 2)],
    # In towns
    'town': lambda: [room(mix((toll(392, 2.2), 0.6), (toll(392, 2.0), 0.4, 0.75)), 1.6, 0.5, 3000)],
    'door': lambda: [load(f'{RPG}/doorOpen_{n}.ogg') for n in (1, 2)],
    'shop': lambda: [mix((load(f'{RPG}/doorOpen_1.ogg'), 0.45), (room(mix((bell(2093, 0.7), 0.6), (bell(2637, 0.6), 0.5, 0.1), (bell(2093, 0.5), 0.35, 0.22)), 0.6, 0.2, 8000), 0.5, 0.12))],
    'stall': lambda: [load(f'{RPG}/cloth{n}.ogg') for n in (1, 3)],
    'coins': lambda: [load(f'{FANTASY}/item_coins_0{n}.ogg') for n in (1, 2, 3)],
    # A coin is flipped, and lands
    'flip': lambda: [room(mix((bell(3136, 0.5), 0.6), (bell(4699, 0.35), 0.3, 0.01), (whoosh(0.45, 900, 5000, 0.5, 95), 0.15, 0.03)), 0.5, 0.2, 9000)],
    'coin': lambda: [room(mix(*((bell(p, d), v, t) for p, d, v, t in ((2489, 0.3, 0.7, 0), (2637, 0.22, 0.45, 0.11), (2794, 0.16, 0.3, 0.18), (2794, 0.12, 0.2, 0.225))), (boom(0.2, 210, 120, 0.4, 96), 0.3)), 0.5, 0.2, 8000)],
    'gem': lambda: [room(mix((load(f'{FANTASY}/item_gem_04.ogg'), 0.4), (bell(1760, 0.6), 0.35), (bell(2637, 0.6), 0.25, 0.07)), 0.7, 0.3, 8000)],
    'good': lambda: [room(mix((bell(587.33, 0.8), 0.5), (bell(880, 1.0), 0.45, 0.13)), 1.0, 0.35)],
    'bad': lambda: [room(mix((bell(220, 0.9), 0.6), (bell(174.6, 1.1), 0.6, 0.16)), 1.0, 0.3, 2500)],
    # At other places
    'gate': lambda: [room(mix((load(f'{MORE}/door_01.ogg', 0.75), 0.6), (boom(1.0, 75, 32, 0.5, 90), 0.6, 1.5)), 1.6, 0.35, 2500)],
    'stones': lambda: [room(mix((load(f'{FANTASY}/stones_0{n}.ogg', 0.8), 0.8), (whoosh(1.0, 150, 1200, 0.5, 91), 0.2)), 1.0, 0.3, 3000) for n in (1, 4)],
    'chest': lambda: [room(mix((load(f'{FANTASY}/lock_02.ogg'), 0.35), (load(f'{RPG}/creak1.ogg', 0.9), 0.4, 0.12), (load(f'{MORE}/wooded_box_open.ogg', 0.8), 0.7, 0.3)), 1.2, 0.3, 4000)],
    'sail': lambda: [room(mix((load('beach_waves/wave_01_cc0-18363__jasinski__alkaibeach.flac'), 0.8), (load(f'{RPG}/creak2.ogg', 0.7), 0.3, 0.5), (whoosh(2.2, 200, 1800, 0.4, 92), 0.4, 0.3)), 0.8, 0.15)],
    'rest': lambda: [room(mix((load(f'{RPG}/cloth4.ogg'), 0.35), (bell(440, 1.0), 0.45, 0.25), (bell(369.99, 1.0), 0.4, 0.55), (bell(293.66, 1.4), 0.45, 0.85)), 1.2, 0.35, 3000)],
    # Something is about to happen, or has happened
    'alarm': lambda: [room(mix((load(f'{PACK}/battle/sword-unsheathe{n}.wav'), 0.5), (boom(0.8, 95, 40, 0.4, 93), 0.8), (boom(0.8, 95, 40, 0.4, 94), 0.8, 0.28)), 0.8, 0.2, 5000) for n in ('', 3)],
    'siege': lambda: [room(mix(*((toll(233, 1.8), 0.7, t) for t in (0, 0.55, 1.1))), 1.6, 0.4, 3000)],
    'freed': lambda: [room(mix(*((toll(f, 2.2), v, t) for f, v, t in ((294, 0.6, 0), (440, 0.5, 0.22), (370, 0.5, 0.44), (587, 0.5, 0.66), (440, 0.45, 0.9), (587, 0.55, 1.12))), (choir([293.66, 440, 587.33], 2.6, 0.4), 0.3, 0.5)), 1.8, 0.4)],
}


# -- Surroundings -------------------------------------------------------------------------------------------

AIR = 40  # seconds until they start over


def wide(make):
    """A loop in stereo. Each side is made with its own seed, and its end runs over into its start."""
    n, over, sides = AIR * RATE, 3 * RATE, []
    for side in (0, 1):
        x = make(side)[:n + over]
        ramp = np.sin(np.linspace(0, np.pi / 2, over))
        y = x[:n].copy()
        y[:over] = x[:over] * ramp + x[n:n + over] * ramp[::-1]
        sides.append(y)
    # A little of each side in the other, or it is tiring in headphones.
    return np.stack([sides[0] + 0.35 * sides[1], sides[1] + 0.35 * sides[0]], 1)


def even(x):
    return x / np.sqrt((x ** 2).mean())


def bed(file, side, low=0, high=20000, start=0.0):
    """A long recording, over and over if need be, from another place on each side."""
    x, rate = sf.read(PACKS / file, always_2d=True)
    x = x.mean(1)
    x = np.interp(np.arange(0, len(x) - 1, rate / RATE), np.arange(len(x)), x)
    fold = min(RATE, len(x) // 4)
    ramp = np.sin(np.linspace(0, np.pi / 2, fold))
    loop = x[:-fold].copy()
    loop[:fold] = loop[:fold] * ramp + x[-fold:] * ramp[::-1]
    at = int((start + side * len(loop) / RATE * 0.43) * RATE)
    return even(band(loop[(np.arange((AIR + 3) * RATE) + at) % len(loop)], low, high))


def gusts(side, high, seed, depth=0.6):
    """Wind that comes and goes."""
    slow = band(noise(AIR + 3, seed), 0, 0.14)
    return bed('wind/wind1.wav', side, 60, high) * np.clip(1 + depth * slow / slow.std(), 0.15, 3)


def now_and_then(sounds, seed, side, every, spread=0.5):
    """Single sounds at random moments, louder on one side."""
    rng, out = np.random.default_rng(seed), np.zeros((AIR + 3) * RATE)
    at = rng.uniform(0.5, every)
    while at < AIR - 1:
        x, place, loud = sounds[rng.integers(len(sounds))], rng.uniform(-spread, spread), rng.uniform(0.4, 1)
        i = int(at * RATE)
        x = x[:len(out) - i]
        out[i:i + len(x)] += x * loud * (0.5 + place * (1 if side else -1))
        at += rng.uniform(0.5, 1.5) * every
    return out


def surf(side):
    waves = [fade(load(f'beach_waves/wave_0{n}_cc0-18363__jasinski__alkaibeach.flac', p), 0.5, 0.9) for n in (1, 2, 3, 4) for p in (0.8, 0.95)]
    return now_and_then(waves, 100, side, 1.7, 0.4) + 0.05 * band(noise(AIR + 3, 101 + side), 50, 500) / 0.1


BIRDS = 'birds_isaiah658/birds-isaiah658.ogg'
AIRS = {
    'air_plains': lambda side: gusts(side, 900, 110) + 0.5 * bed(BIRDS, side, 1500, 7000),
    'air_forest': lambda side: 0.5 * gusts(side, 2500, 111) + 0.95 * bed(BIRDS, side, 1200, 8000, 7),
    'air_swamp': lambda side: 0.8 * bed('crickets/crickets-oneloop.mp3', side, 800, 5000) + 0.3 * gusts(side, 500, 112)
        + now_and_then([even(load(f'swamp/{f}.ogg')) for f in ('bug_1', 'cicada_1', 'cicada_2', 'cricket_1')], 113, side, 7, 0.4) * 0.5
        + now_and_then([even(band(load(f'mud/mud_{n}.ogg', 0.6), 80, 900)) for n in ('03', '11', '18')], 114, side, 4, 0.4) * 0.5,
    'air_mountain': lambda side: gusts(side, 700, 115, 0.8) + 0.35 * gusts(side, 3000, 116, 1),
    'air_sea': lambda side: even(surf(side)) + 0.25 * gusts(side, 900, 117),
    'air_night': lambda side: 0.6 * bed('crickets/crickets-oneloop.mp3', side, 1500, 6000) + 0.7 * gusts(side, 600, 118),
    'air_cave': lambda side: bed('dungeon/dungeon_ambient_1.ogg', side, 40, 6000),
}

# The music: the file, and how it ends. A loop starts over after so many seconds, and what is left rings on over
# its start. None is for files that already are loops. The others fade out.
MUSIC = {
    'battle': ('music/battle_1.wav', 'loop', 40 * 4 * 60 / 140),  # 40 bars, and then its last chord
    'march': ('music/the_march_of_devils_dome_loop.wav', 'loop', None),
    'theme': ('music/battleThemeA.mp3', 'loop', 56 * 4 * 60 / 146),
    'pursuit': ('music/QaziJamJam.wav', 'loop', 232.42),  # its last run leads into the first beat
    'challenge': ('music/a_knights_challenge.wav', 'loop', 26 * 4 * 60 / 100),
    'boss': ('music/determined_pursuit_loop.wav', 'loop', None),
    'victory': ('music/victory.wav', 'fade', 14),
    'defeat': ('music/defeat.wav', 'fade', 14),
}


# The music of the journey: the file in the folder m3, and how often it plays before it ends. The first word is where
# it belongs. The game finds the pieces by their names, so another one needs nothing but a line here and in SOURCES.md.
SCORES = {
    'map_exploration': ('Exploration.mp3', 1),
    'map_harvest': ('harvestseason_2.mp3', 1),
    'map_bard': ('The_Bards_Tale.mp3', 1),
    'map_moon': ('Rising_Moon.mp3', 1),
    'map_orchestral': ('FantasyOrchestralTheme_1.mp3', 1),
    'map_dreams': ('the_field_of_dreams.mp3', 1),
    'map_grasslands': ('Grasslands.ogg', 1),
    'map_prairie': ('Prairie_Nights.ogg', 1),
    'map_orchestra': ('rpg.ogg', 1),
    'map_forest': ('forest_exploration.ogg', 1),
    'map_woodsman': ('the_woodsman.ogg', 2),
    'town_tower_inn': ('The_Old_Tower_Inn.mp3', 1),
    'town_minstrel': ('Minstrel_Dance.mp3', 1),
    'town_market': ('Market_Day.mp3', 1),
    'town_feast': ('Kings_Feast.mp3', 1),
    'town_rejoicing': ('Rejoicing.mp3', 1),
    'town_theme': ('TownTheme.mp3', 1),
    'town_new': ('025_A_New_Town.mp3', 1),
    'town_still': ('Town2_-_Where_Time_Stands_Still.ogg', 1),
    'town_bazaar': ('Town4_-_Bazaar.ogg', 1),
    'town_quaint': ('Quaint_Town.mp3', 1),
    'held_ruins': ('n3535n5n335n35nj.ogg', 2),
    'held_war': ('Lament_of_the_War_-_MP3_Preview.mp3', 1),
    'held_soul': ('Lament_for_a_Warriors_Soul_REUPLOAD.mp3', 1),
    'dungeon_ambience': ('dungeon002.ogg', 1),
    'dungeon_cave': ('cave_themeb4.ogg', 1),
    'dungeon_labyrinth': ('great_labyrinth_bpm160.ogg', 1),
    'dungeon_tombs': ('Forgoten_tombs_1.mp3', 1),
    'dungeon_catacombs': ('Evil2_-_Catacombs.ogg', 1),
    'castle_dark': ('dark_castle_-_part1.wav', 1),
    'castle_sinister': ('sinister_abode.mp3', 1),
    'castle_overlord': ('Creepy_Dungeon.mp3', 2),
    'castle_evil': ('Evil1_-_Ancient_Evil_Awakens.ogg', 1),
    'castle_whispers': ('Evil5_-_Whispers_From_Beyond.ogg', 1),
    'castle_veranda': ('cursed_tower_veranda_loop.ogg', 1),
}


def level(x):
    """The same loudness for every effect. Peaks above that are rounded off instead of clipped."""
    n = int(0.05 * RATE)
    padded = np.concatenate([x, np.zeros(n)])
    loudest = np.sqrt(np.convolve(padded ** 2, np.ones(n) / n, 'valid').max())
    x = x * 10 ** (LOUDNESS / 20) / loudest
    over = abs(x) > 0.7
    x[over] = np.sign(x[over]) * (0.7 + 0.25 * np.tanh((abs(x[over]) - 0.7) / 0.25))
    return x


def score(file, times):
    """A piece that is played from its start to its end, with quiet after it. Also returns its rate."""
    x, rate = sf.read(PACKS / 'm3' / file, always_2d=True)
    heard = np.nonzero(abs(x).max(1) > abs(x).max() * 0.004)[0]
    x = np.concatenate([x[heard[0]:heard[-1] + 1]] * times)
    x /= np.sqrt((x ** 2).mean())
    # Those that were made to start over stop in the middle.
    end = 6 if np.sqrt((x[-rate:] ** 2).mean()) > 0.25 else 0.5
    n = int(end * rate)
    x[-n:] *= np.linspace(1, 0, n)[:, None] ** 1.5
    x *= 10 ** (-19 / 20)
    over = abs(x) > 0.6
    x[over] = np.sign(x[over]) * (0.6 + 0.35 * np.tanh((abs(x[over]) - 0.6) / 0.35))
    return x, rate


def write(file, x, quality, rate=RATE):
    # In pieces, because libsndfile runs out of stack with a long Vorbis file at once.
    with sf.SoundFile(file, 'w', rate, 1 if x.ndim == 1 else 2, format='OGG', subtype='VORBIS', compression_level=1 - quality) as out:
        for i in range(0, len(x), 65536): out.write(x[i:i + 65536])


def main():
    wanted = sys.argv[2:]
    for name, make in EFFECTS.items():
        if wanted and name not in wanted: continue
        made = make()
        for old in (ROOT / 'godot/Sounds').glob(f'{name}-*.ogg'): old.unlink()
        for i, x in enumerate(made, 1): write(ROOT / f'godot/Sounds/{name}-{i}.ogg', fade(level(x), 0.001, 0.02), 0.45)
        print(name, *[f'{len(x) / RATE:.2f}s' for x in made])
    for name, (file, end, keep) in MUSIC.items():
        if wanted and name not in wanted: continue
        x, rate = sf.read(PACKS / file, always_2d=True)
        assert rate == RATE, file
        if keep and end == 'loop':
            n = round(keep * RATE)
            x, rest = x[:n].copy(), x[n:].copy()
            # Some files stop in the middle of a sound.
            rest[-400:] *= np.linspace(1, 0, len(rest[-400:]))[:, None]
            x[:len(rest)] += rest
        elif keep:
            x = x[:keep * RATE]
            x[-4 * RATE:] *= np.linspace(1, 0, 4 * RATE)[:, None] ** 1.5
        x = x * 10 ** (-17 / 20) / np.sqrt((x ** 2).mean())
        write(ROOT / f'godot/Music/{name}.ogg', np.clip(x, -0.98, 0.98), 0.45)
        print(name, f'{len(x) / RATE:.1f}s')


    for name, (file, times) in SCORES.items():
        if wanted and name not in wanted: continue
        x, rate = score(file, times)
        write(ROOT / f'godot/Music/{name}.ogg', x, 0.2, rate)
        print(name, f'{len(x) / rate:.0f}s', f'peak {abs(x).max():.2f}', f'softened {(abs(x) > 0.6).mean():.2%}')
    for name, make in AIRS.items():
        if wanted and name not in wanted: continue
        x = wide(make)
        x = np.tanh(x / np.sqrt((x ** 2).mean()) * 10 ** (-20 / 20) * 1.5) / 1.5
        write(ROOT / f'godot/Music/{name}.ogg', x, 0.2)
        print(name, f'{len(x) / RATE:.1f}s', f'peak {abs(x).max():.2f}')


if __name__ == '__main__':
    PACKS = Path(sys.argv[1])
    for folder in ('Sounds', 'Music'): (ROOT / 'godot' / folder).mkdir(exist_ok=True)
    main()
