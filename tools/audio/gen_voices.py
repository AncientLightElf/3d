"""Renders voices.json with Supertonic 3 (sherpa-onnx). usage: python gen_voices.py <model dir> <out dir> <part> <parts>"""
import json
import os
import subprocess
import sys
import tempfile
import numpy as np
import sherpa_onnx as so
import soundfile as sf

M, OUT, part, parts = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]); HERE = os.path.dirname(os.path.abspath(__file__)); D = json.load(open(f'{HERE}/voices.json')); f = lambda n: f'{M}/{n}'
tts = so.OfflineTts(so.OfflineTtsConfig(model=so.OfflineTtsModelConfig(num_threads=2, supertonic=so.OfflineTtsSupertonicModelConfig(duration_predictor=f('duration_predictor.onnx'), text_encoder=f('text_encoder.onnx'), vector_estimator=f('vector_estimator.onnx'), vocoder=f('vocoder.onnx'), tts_json=f('tts.json'), unicode_indexer=f('unicode_indexer.bin'), voice_style=f('voice.bin')))))
if part == 0: open(f'{HERE}/../../src/audio/lines.ts', 'w').write('/** Written by tools/audio/gen_voices.py. Subtitles for every voice line. */\nexport const LINES: Record<string, string> = ' + json.dumps({k: v[0] for k, v in D['lines'].items()}, indent=2, ensure_ascii=False) + ';\n')
jobs = [(k, la, t) for k, v in D['lines'].items() for la, t in zip(('id', 'ja'), v)][part::parts]
for k, la, text in jobs:
    s = D['speakers'][k.split('_')[0]]; g = so.GenerationConfig(); g.sid = s['sid']; g.num_steps = 16; g.speed = s['speed']; g.extra = {'lang': la}; a = tts.generate(text.replace('-', ' '), g); x = np.array(a.samples, np.float32)
    loud = np.where(np.abs(x) > .012)[0]; x = x[max(loud[0] - 900, 0):loud[-1] + 4000]; os.makedirs(f'{OUT}/{la}', exist_ok=True)
    with tempfile.NamedTemporaryFile(suffix='.wav') as w:
        sf.write(w.name, x, a.sample_rate); chain = ','.join(filter(None, [s.get('filter'), 'loudnorm=I=-17:TP=-1.5:LRA=9', 'aresample=44100']))
        subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', w.name, '-af', chain, '-ac', '1', '-c:a', 'libmp3lame', '-b:a', '64k', '-map_metadata', '-1', f'{OUT}/{la}/{k}.mp3'], check=True)
    print(k, la, round(len(x) / a.sample_rate, 2), flush=True)
