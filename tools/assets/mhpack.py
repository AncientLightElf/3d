"""Reader for MakeHuman CC0 data as packed in the `ara3d-data` npm package (CC0-1.0)."""
import gzip
import json
import struct
import numpy as np

TYPES = {'Uint32Array': 'u4', 'Float32Array': 'f4', 'Uint8Array': 'u1', 'Int16Array': 'i2', 'Uint16Array': 'u2'}


def load(path):
    b = gzip.decompress(open(path, 'rb').read())
    assert b[:4] == b'MHP1'
    n = struct.unpack('<I', b[4:8])[0]
    head = json.loads(b[8:8 + n])
    end = max(a['offset'] + a['length'] * int(TYPES[a['type']][1]) for a in head['arrays'])
    base = 8 + n if len(b) - 8 - n == end else next(p for p in range(8 + n, 8 + n + 16) if (len(b) - p) <= end + 3 and p % 4 == 0)
    return head['meta'], {a['name']: np.frombuffer(b, '<' + TYPES[a['type']], a['length'], base + a['offset']) for a in head['arrays']}


class Human:
    def __init__(self, root):
        self.root = root
        self.meta, self.a = load(f'{root}/base.pack')
        self.v = self.a['positions'].reshape(-1, 3).astype('f8').copy()
        self.tm, self.t = load(f'{root}/targets.pack')

    def target(self, name, w=1.0):
        s, n, k = self.tm['targets'][name]
        i = np.cumsum(self.t['idx'][s:s + n].astype('i8'))
        d = np.stack([(self.t[c + 'lo'][s:s + n].astype('u2') | (self.t[c + 'hi'][s:s + n].astype('u2') << 8)).astype('i2').cumsum(dtype='i2') for c in 'xyz'], 1)
        self.v[i] += d * k * w

    def joint(self, name):
        return self.v[self.meta['joints'][name]].mean(0)

    def proxy(self, name):
        m, a = load(f'{self.root}/proxies/{name}.pack')
        s = np.array([abs(self.v[p, k] - self.v[q, k]) / d for k, (p, q, d) in enumerate(m['scale'])])
        r, w = a['refs'].reshape(-1, 3), a['weights'].reshape(-1, 3)
        p = (self.v[r] * w[..., None]).sum(1) + a['offsets'].reshape(-1, 3) * s
        return m, a, p, r, w

    def weights(self):
        """Dense vertex x bone matrix."""
        W = np.zeros((len(self.v), len(self.meta['bones'])))
        off = self.a['wOff']
        vi = np.repeat(np.arange(len(self.v)), np.diff(off))
        np.add.at(W, (vi, self.a['wBone']), self.a['wVal'])
        return W
