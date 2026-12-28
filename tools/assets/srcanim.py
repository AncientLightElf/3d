"""Minimal glTF skin/animation sampler (no Blender): world matrices per joint, bind pose from inverse bind matrices."""
import json
import struct
import numpy as np

CT = {5120: 'i1', 5121: 'u1', 5122: '<i2', 5123: '<u2', 5125: '<u4', 5126: '<f4'}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def qmat(q):
    x, y, z, w = q / np.linalg.norm(q)
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def ortho(M):
    u, _, v = np.linalg.svd(M[:3, :3]); return u @ v


class Src:
    def __init__(self, path):
        b = open(path, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]
        self.g = g = json.loads(b[20:20 + n]); self.b = b[28 + n:]
        self.nodes = g['nodes']; self.parent = {c: i for i, nd in enumerate(self.nodes) for c in nd.get('children', [])}
        self.names = [nd.get('name', str(i)) for i, nd in enumerate(self.nodes)]
        sk = g['skins'][0]; ib = self.acc(sk['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1)
        self.joints = [self.names[j] for j in sk['joints']]
        bind = {self.names[j]: np.linalg.inv(m) for j, m in zip(sk['joints'], ib)}
        self.clips = {a['name'].split('|')[-1]: a for a in g.get('animations', [])}
        # bind matrices live in the (possibly quantized) mesh frame: bring them to world with the mesh node's own transform undone via Root
        rest = self.world({})
        self.rest = {k: rest[k] for k in self.joints}
        self.bind = bind

    def acc(self, i):
        a = self.g['accessors'][i]; v = self.g['bufferViews'][a['bufferView']]; c = NC[a['type']]; t = np.dtype(CT[a['componentType']])
        o = v.get('byteOffset', 0) + a.get('byteOffset', 0); st = v.get('byteStride', 0) or t.itemsize * c
        r = np.stack([np.frombuffer(self.b, t, c, o + k * st) for k in range(a['count'])]).astype('f8')
        if a.get('normalized'): r = np.maximum(r / {'i1': 127, 'u1': 255, '<i2': 32767, '<u2': 65535}[CT[a['componentType']]], -1)
        return r

    def world(self, over):
        W = {}
        def go(i, P):
            nd = self.nodes[i]
            if 'matrix' in nd: M = np.array(nd['matrix']).reshape(4, 4).T
            else:
                o = over.get(i, {}); t = o.get('translation', nd.get('translation', [0, 0, 0])); r = np.asarray(o.get('rotation', nd.get('rotation', [0, 0, 0, 1])), float); s = o.get('scale', nd.get('scale', [1, 1, 1]))
                M = np.eye(4); M[:3, :3] = qmat(r) * np.asarray(s); M[:3, 3] = t
            M = P @ M; W[self.names[i]] = M
            for c in nd.get('children', []): go(c, M)
        for r in self.g['scenes'][0]['nodes']: go(r, np.eye(4))
        return W

    def duration(self, clip):
        return max(self.acc(s['input']).max() for s in self.clips[clip]['samplers'])

    def tracks(self, clip):
        a = self.clips[clip]; T = []
        for c in a['channels']:
            s = a['samplers'][c['sampler']]; k = self.acc(s['output'])
            if s.get('interpolation') == 'CUBICSPLINE': k = k.reshape(-1, 3, k.shape[1])[:, 1]
            T.append((c['target']['node'], c['target']['path'], self.acc(s['input'])[:, 0], k))
        return T

    def sample(self, tracks, t):
        o = {}
        for n, p, ts, k in tracks:
            i = int(np.clip(np.searchsorted(ts, t) - 1, 0, max(len(ts) - 2, 0)))
            if len(ts) == 1: v = k[0]
            else:
                u = float(np.clip((t - ts[i]) / (ts[i + 1] - ts[i]), 0, 1)); a, b = k[i], k[i + 1]
                if p == 'rotation' and a @ b < 0: b = -b
                v = a * (1 - u) + b * u
            o.setdefault(n, {})[p] = v
        W = self.world(o)
        return {j: (ortho(W[j]), W[j][:3, 3]) for j in self.joints}
