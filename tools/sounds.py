"""Makes every sound in the Godot game from plain maths, so there is nothing to license: python3 tools/sounds.py"""
import math, random, struct, wave
R = 22050; random.seed(4); OUT = "godot/sounds/"
def save(name, s):
    top = max(1e-6, max(map(abs, s))); s = [x / top * .9 for x in s]
    with wave.open(OUT + name + ".wav", "wb") as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(R); w.writeframes(b"".join(struct.pack("<h", int(x * 32000)) for x in s))
def low(s, f):
    k, y, o = 1 - math.exp(-2 * math.pi * f / R), 0, []
    for x in s: y += (x - y) * k; o.append(y)
    return o
def mix(*t): n = max(map(len, t)); return [sum(x[i] for x in t if i < len(x)) for i in range(n)]
def tone(f, at, d, g=1, tri=False):
    o = [0.0] * int(at * R)
    for i in range(int(d * R)): t = i / R; p = f * t; o.append(g * min(1, t / .01) * math.exp(-5 * t / d) * (2 * abs(2 * (p % 1) - 1) - 1 if tri else math.sin(2 * math.pi * p)))
    return o
noise = lambda d: [random.uniform(-1, 1) for _ in range(int(d * R))]
def thud(g, f, d=.38): return [x * g * math.exp(-9 * i / R / d * .6) for i, x in enumerate(low(noise(d), f))]
loop = lambda s, n: [s[i] * (i / n) + s[len(s) - n + i] * (1 - i / n) if i < n else s[i] for i in range(len(s) - n)]  # crossfades the end into the start
saw = lambda f: [2 * ((f * i / R) % 1) - 1 for i in range(R // 2)]
save("engine", low(mix(saw(80), [x * .5 for x in saw(40)], [x * .6 for x in saw(84)]), 620)) # 80 Hz at normal pitch; whole cycles, so it loops cleanly
n = noise(1.2); a, b = low(n, 2200), low(n, 900); save("skid", loop([x - y for x, y in zip(a, b)], 3000))
save("bump", mix(thud(1, 700), tone(70, 0, .2, .5))); save("crash", mix(thud(1, 1600), thud(.6, 500), tone(60, 0, .25, .6)))
save("door", mix(thud(.7, 380, .2), tone(784, .15, .25, .3), tone(1047, .28, .35, .3))); save("cash", mix(*[tone(f, i * .08, .35, .4) for i, f in enumerate((1319, 1568, 2093))]))
save("win", mix(*[tone(f, i * .12, .6, .4, True) for i, f in enumerate((523, 659, 784, 1047, 1319))])); save("lose", mix(*[tone(f, i * .2, .5, .4, True) for i, f in enumerate((440, 370, 294))]))
