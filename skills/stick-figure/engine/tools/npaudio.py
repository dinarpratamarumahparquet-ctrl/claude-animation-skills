"""numpy-only stand-ins for the parts of soundfile and scipy.signal that audio.py uses.

audio.py imports these only when soundfile / scipy are not installed, so a reel can be mixed with nothing but
numpy and ffmpeg. Filters are applied in the frequency domain with a Butterworth magnitude response (zero phase):
they sound the same for music and SFX.
"""
import subprocess
import numpy as np


class sf:
    @staticmethod
    def read(path):
        sr = 44100
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-f', 'f32le', '-ac', '1', '-ar', str(sr), '-'],
                             capture_output=True, check=True).stdout
        return np.frombuffer(raw, dtype=np.float32).astype(np.float64), sr

    @staticmethod
    def write(path, data, sr):
        x = np.asarray(data, dtype=np.float32)
        ch = 1 if x.ndim == 1 else x.shape[1]
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(sr), '-ac', str(ch), '-i', '-',
                        '-c:a', 'pcm_s16le', path], input=x.tobytes(), check=True)


class signal:
    @staticmethod
    def butter(order, wn, btype='low'):
        return ('butter', order, wn, btype), None

    @staticmethod
    def lfilter(b, a, x):
        _, order, wn, btype = b
        x = np.asarray(x, dtype=np.float64)
        n = len(x)
        if n == 0: return x
        m = 1 << int(np.ceil(np.log2(n + 1024)))      # padded so the filter does not wrap around
        f = np.fft.rfftfreq(m, 1.0) * 2               # normalised frequency, 1 = Nyquist (scipy's convention)
        f = np.maximum(f, 1e-9)
        lowp = lambda c: 1 / np.sqrt(1 + (f / c) ** (2 * order))   # noqa: E731
        highp = lambda c: 1 / np.sqrt(1 + (c / f) ** (2 * order))  # noqa: E731
        if btype == 'low': h = lowp(wn)
        elif btype == 'high': h = highp(wn)
        else: h = highp(wn[0]) * lowp(wn[1])
        return np.fft.irfft(np.fft.rfft(x, m) * h, m)[:n]

    @staticmethod
    def hilbert(x):
        x = np.asarray(x, dtype=np.float64)
        n = len(x); X = np.fft.fft(x); h = np.zeros(n)
        h[0] = 1
        if n % 2 == 0: h[n // 2] = 1; h[1:n // 2] = 2
        else: h[1:(n + 1) // 2] = 2
        return np.fft.ifft(X * h)

    @staticmethod
    def resample_poly(x, up, down):
        if up == down: return np.asarray(x, dtype=np.float64)
        n = int(round(len(x) * up / down))
        return np.interp(np.linspace(0, len(x) - 1, n), np.arange(len(x)), x)
