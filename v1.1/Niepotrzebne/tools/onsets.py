# Gzowo Land: list separate events (onset to decay) in a recording with their peak and length
import subprocess, sys
import numpy as np

def load(path, sr=44100):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', str(sr), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32), sr

def events(x, sr, rise=16, fall=10, min_gap=0.08, max_len=1.2):
    hop = int(sr * 0.005)
    n = len(x) // hop
    env = np.sqrt(np.mean(x[:n * hop].reshape(n, hop) ** 2, axis=1) + 1e-12)
    db = 20 * np.log10(env)
    floor = np.percentile(db, 20)
    out, i = [], 0
    while i < n:
        if db[i] > floor + rise:
            s = max(0, i - 2)
            pk = i
            j = i
            while j < n and (j - s) * 0.005 < max_len:
                if db[j] > db[pk]: pk = j
                if j > pk + 4 and db[j] < floor + fall: break
                j += 1
            out.append((s * 0.005, j * 0.005, db[pk], (pk - s) * 0.005, floor))
            i = j + int(min_gap / 0.005)
        else:
            i += 1
    return out

if __name__ == '__main__':
    for p in sys.argv[1:]:
        x, sr = load(p)
        ev = events(x, sr)
        print(f'## {p.split("/")[-1]}  {len(x)/sr:.1f}s  events={len(ev)}  floor={ev[0][4] if ev else 0:.1f} dB')
        for s, e, pk, att, fl in ev[:40]:
            print(f'   {s:7.3f}-{e:7.3f}  len={e-s:5.3f}  peak={pk:6.1f}  attack={att*1000:4.0f}ms')
