from math import pi, sin
from pathlib import Path
import struct
import wave

sample_rate = 22050
duration = 2.2
starts = (0.20, 0.85, 1.50)
beep_duration = 0.18
frames = bytearray()

for index in range(int(sample_rate * duration)):
    time = index / sample_rate
    sample = 0.0
    for start in starts:
        local = time - start
        if 0 <= local < beep_duration:
            envelope = min(local / 0.02, 1.0, (beep_duration - local) / 0.04)
            sample += 0.32 * envelope * sin(2 * pi * 660 * local)
    frames.extend(struct.pack('<h', int(max(-1, min(1, sample)) * 32767)))

output = Path(__file__).resolve().parents[1] / 'public' / 'media' / 'demo-tone.wav'
output.parent.mkdir(parents=True, exist_ok=True)
with wave.open(str(output), 'wb') as wav:
    wav.setnchannels(1)
    wav.setsampwidth(2)
    wav.setframerate(sample_rate)
    wav.writeframes(frames)
print(output)
