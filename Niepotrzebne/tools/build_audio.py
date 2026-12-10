# Gzowo Land: cut, loop and level the downloaded recordings into assets/audio
import json, os, subprocess, sys
import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
W = os.path.join(ROOT, 'Niepotrzebne', 'audio-work')
OUT = os.path.join(ROOT, 'assets', 'audio')
SR = 44100
os.makedirs(OUT, exist_ok=True)


def src(sid):
    return os.path.join(W, f'fs-{sid}', f'{sid}-hq.mp3')


def load(path, ch=1):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', str(ch), '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.float32).copy()
    return x.reshape(-1, ch) if ch > 1 else x


def save(x, name, rate='96k', ch=1):
    tmp = os.path.join(W, name + '.f32')
    np.ascontiguousarray(x, np.float32).tofile(tmp)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', str(ch), '-i', tmp, '-c:a', 'libmp3lame', '-b:a', rate, os.path.join(OUT, name + '.mp3')], check=True)
    os.remove(tmp)


def fade(x, a, b):
    x = x.copy()
    na, nb = int(a * SR), int(b * SR)
    if na: x[:na] *= np.linspace(0, 1, na) ** 2
    if nb: x[-nb:] *= np.linspace(1, 0, nb) ** 2
    return x


def peak_to(x, db):
    p = np.max(np.abs(x)) + 1e-9
    return x * (10 ** (db / 20) / p)


def rms_to(x, db):
    r = np.sqrt(np.mean(x ** 2)) + 1e-9
    return x * (10 ** (db / 20) / r)


def shot(sid, start, dur, name, db=-3.0, pitch=0, tail=0.12):
    x = load(src(sid))
    s = max(0, int((start - 0.008) * SR))
    y = x[s:s + int(dur * SR)]
    if pitch:
        k = 2 ** (pitch / 12)
        idx = np.arange(0, len(y) - 1, k)
        y = np.interp(idx, np.arange(len(y)), y).astype(np.float32)
    y = fade(y, 0.004, tail)
    save(peak_to(y, db), name)
    print('shot', name, f'{len(y)/SR:.2f}s')


def steady_window(x, length, skip=2.0):
    hop = int(SR * 0.5)
    n = len(x) // hop
    db = 20 * np.log10(np.sqrt(np.mean(x[:n * hop].reshape(n, hop) ** 2, axis=1)) + 1e-9)
    w = int(length / 0.5)
    best, at = 1e9, int(skip / 0.5)
    for i in range(int(skip / 0.5), max(int(skip / 0.5) + 1, n - w)):
        seg = db[i:i + w]
        score = np.max(seg) - np.median(seg)
        if score < best: best, at = score, i
    return at * hop


def bed(sids, name, length=40.0, xf=3.0, pad=0.5, db=-24.0):
    x = np.concatenate([load(src(s)) for s in sids])
    need = length + xf
    s = steady_window(x, need)
    seg = x[s:s + int(need * SR)]
    L, X = int(length * SR), int(xf * SR)
    o = seg[:L].copy()
    t = np.linspace(0, np.pi / 2, X)
    o[:X] = seg[:X] * np.sin(t) + seg[L:L + X] * np.cos(t)
    P = int(pad * SR)
    o = np.concatenate([o[L - P:], o, o[:P]])
    o = rms_to(o, db)
    pk = np.max(np.abs(o))
    if pk > 0.89: o *= 0.89 / pk
    save(o, 'bed-' + name, rate='80k')
    lufs = subprocess.run(['ffmpeg', '-i', os.path.join(OUT, 'bed-' + name + '.mp3'), '-af', 'ebur128', '-f', 'null', '-'], capture_output=True, text=True).stderr
    lufs = [l for l in lufs.splitlines() if l.strip().startswith('I:')][-1].split()[1]
    print('bed', name, f'{len(o)/SR:.1f}s from {s/SR:.1f}s, {lufs} LUFS')


def loudnorm(inp, name, i=-18, extra=None, rate='96k', start=None, dur=None):
    cmd = ['ffmpeg', '-v', 'error', '-y']
    if start is not None: cmd += ['-ss', str(start)]
    if dur is not None: cmd += ['-t', str(dur)]
    cmd += ['-i', inp]
    af = f'loudnorm=I={i}:TP=-1.5:LRA=14'
    if extra: af = extra + ',' + af
    cmd += ['-af', af, '-ar', str(SR), '-ac', '2', '-c:a', 'libmp3lame', '-b:a', rate, os.path.join(OUT, name + '.mp3')]
    subprocess.run(cmd, check=True)
    print('music', name)


def tiled(sid, reps):
    x = load(src(sid), 2)
    return np.concatenate([x] * reps)


def chain(parts, name, xf=4.0):
    out = parts[0]
    X = int(xf * SR)
    t = np.linspace(0, np.pi / 2, X)[:, None]
    for p in parts[1:]:
        out = np.concatenate([out[:-X], out[-X:] * np.cos(t) + p[:X] * np.sin(t), p[X:]])
    out = fade(out, 1.5, 3.0) if out.ndim == 1 else out
    tmp = os.path.join(W, name + '.wav.f32')
    np.ascontiguousarray(out, np.float32).tofile(tmp)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', tmp, '-af', 'afade=t=in:d=1.5,loudnorm=I=-18:TP=-1.5:LRA=14', '-ar', str(SR), '-c:a', 'libmp3lame', '-b:a', '96k', os.path.join(OUT, name + '.mp3')], check=True)
    os.remove(tmp)
    print('chain', name, f'{len(out)/SR:.0f}s')


def norm_rms(x, db=-20.0):
    return x * (10 ** (db / 20) / (np.sqrt(np.mean(x ** 2)) + 1e-9))


what = sys.argv[1:] or ['shots', 'beds', 'music']

if 'shots' in what:
    for i, t in enumerate([26.265, 30.495, 50.160, 54.480]):
        shot(481903, t, 0.55, f'place-{i + 1}', db=-4)
    shot(481903, 73.055, 0.75, 'land', db=-2, pitch=-4, tail=0.25)
    shot(788643, 0.0, 0.23, 'switch-on', db=-4, tail=0.03)
    shot(440499, 0.11, 0.25, 'switch-off', db=-4, tail=0.05)
    shot(271010, 0.05, 1.32, 'shutter', db=-4, tail=0.15)
    shot(788643, 0.11, 0.09, 'tick', db=-8, tail=0.03)
    for i, t in enumerate([1.080, 1.790, 2.470, 7.165, 11.540, 12.740]):
        shot(164315, t, 0.3, f'step-wood-{i + 1}', db=-3, tail=0.1)
    for i, t in enumerate([0.085, 0.790, 1.480, 2.265, 3.050, 3.790]):
        shot(521587, t, 0.45, f'step-grass-{i + 1}', db=-3, tail=0.12)
    shot(652596, 61.75, 1.0, 'tune', db=-6, tail=0.35)

if 'beds' in what:
    bed([574108], 'birds', db=-19)
    bed([522299], 'crickets', db=-25.5)
    bed([81819], 'rain', db=-26)
    bed([688841], 'wind', db=-24.5)

if 'music' in what or 'piano' in what:
    A = os.path.join(W, 'archive')
    loudnorm(os.path.join(A, '000_Nocturne_B_108_in_C_minor.mp3'), 'piano-1')
    loudnorm(os.path.join(A, '000_Nocturne_Op_55_no_1_in_F_minor.mp3'), 'piano-2')
    loudnorm(os.path.join(A, '000_Mazurka_Op_24_no_4_in_B_flat_minor.mp3'), 'piano-3')

if 'music' in what or 'lofi' in what:
    chain([norm_rms(tiled(621183, 4)), norm_rms(tiled(852235, 3)), norm_rms(tiled(629165, 2)), norm_rms(tiled(708776, 3))], 'lofi-1')
    loudnorm(src(548171), 'lounge-1')
    chain([norm_rms(tiled(883494, 3))], 'lounge-2')
    loudnorm(src(735624), 'lounge-3')
