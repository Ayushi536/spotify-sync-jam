import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const demoTracks = [
  { title: 'Mango Sky', artist: 'Jam Room (original)', genre: 'Bollywood-inspired', moods: ['happy', 'warm', 'Hindi pop'], bpm: 112, scale: [261.63,293.66,329.63,392,440,392,329.63,293.66], chords: [[130.81,164.81,196],[146.83,185,220],[110,138.59,164.81],[130.81,164.81,196]] },
  { title: 'Daylight Drive', artist: 'Jam Room (original)', genre: 'Pop', moods: ['happy', 'upbeat', 'road trip'], bpm: 120, scale: [392,440,493.88,587.33,659.25,587.33,493.88,440], chords: [[196,246.94,293.66],[174.61,220,261.63],[130.81,164.81,196],[196,246.94,293.66]] },
  { title: 'Sunday Chai', artist: 'Jam Room (original)', genre: 'Indie pop', moods: ['happy', 'cozy', 'acoustic'], bpm: 96, scale: [329.63,392,440,493.88,440,392,329.63,293.66], chords: [[164.81,196,246.94],[146.83,185,220],[130.81,164.81,196],[146.83,185,220]] },
  { title: 'Golden Hour Pop', artist: 'Jam Room (original)', genre: 'Pop', moods: ['happy', 'bright', 'dance'], bpm: 124, scale: [261.63,329.63,392,523.25,493.88,392,329.63,293.66], chords: [[130.81,164.81,196],[196,246.94,293.66],[174.61,220,261.63],[196,246.94,293.66]] },
  { title: 'Bright Side', artist: 'Jam Room (original)', genre: 'Indie pop', moods: ['happy', 'hopeful', 'feel good'], bpm: 108, scale: [293.66,349.23,392,440,523.25,440,392,349.23], chords: [[146.83,185,220],[110,138.59,164.81],[130.81,164.81,196],[146.83,185,220]] },
  { title: 'Neon Lemonade', artist: 'Jam Room (original)', genre: 'Dance pop', moods: ['happy', 'bright', 'party'], bpm: 126, scale: [329.63,392,493.88,523.25,587.33,523.25,493.88,392], chords: [[164.81,196,246.94],[130.81,164.81,196],[146.83,185,220],[196,246.94,293.66]] },
  { title: 'Chai & Sunshine', artist: 'Jam Room (original)', genre: 'Bollywood-inspired', moods: ['happy', 'Hindi pop', 'sunny'], bpm: 116, scale: [293.66,349.23,392,440,493.88,440,392,349.23], chords: [[146.83,185,220],[174.61,220,261.63],[130.81,164.81,196],[196,246.94,293.66]] },
  { title: 'Peachy Weekend', artist: 'Jam Room (original)', genre: 'Indie pop', moods: ['happy', 'relaxed', 'weekend'], bpm: 102, scale: [349.23,392,440,523.25,493.88,440,392,349.23], chords: [[174.61,220,261.63],[146.83,185,220],[130.81,164.81,196],[164.81,196,246.94]] },
  { title: 'Confetti Morning', artist: 'Jam Room (original)', genre: 'Pop', moods: ['happy', 'upbeat', 'celebration'], bpm: 122, scale: [261.63,329.63,392,440,523.25,587.33,523.25,440], chords: [[130.81,164.81,196],[164.81,196,246.94],[196,246.94,293.66],[174.61,220,261.63]] },
  { title: 'Hello Blue Sky', artist: 'Jam Room (original)', genre: 'Indie pop', moods: ['happy', 'hopeful', 'feel good'], bpm: 110, scale: [392,440,523.25,587.33,523.25,493.88,440,392], chords: [[196,246.94,293.66],[174.61,220,261.63],[130.81,164.81,196],[146.83,185,220]] },
];

export function generateDemoAudio() {
  const dir = fileURLToPath(new URL('../public/', import.meta.url)); fs.mkdirSync(dir, { recursive: true });
  const rate = 22050, seconds = 36;
  for (let k = 0; k < demoTracks.length; k++) {
    const track = demoTracks[k], count = rate * seconds, pcm = Buffer.alloc(count * 2), beat = 60 / track.bpm, bar = beat * 4;
    for (let i = 0; i < count; i++) {
      const t = i / rate, step = Math.floor(t / (beat / 2)), note = track.scale[(step + k) % track.scale.length], chord = track.chords[Math.floor(t / bar) % track.chords.length], within = t % bar;
      const pad = Math.min(1, within * 9) * Math.min(1, (bar - within) * 3);
      let sample = Math.sin(2 * Math.PI * note * t) * (step % 2 ? .20 : .30);
      for (const f of chord) sample += (Math.sin(2 * Math.PI * f * t) + .3 * Math.sin(4 * Math.PI * f * t)) * .095 * pad;
      sample += Math.sin(2 * Math.PI * chord[0] * t) * .16 * (.45 + .55 * Math.max(0, 1 - (t % beat) * 3));
      const beatPos = t % beat;
      if (beatPos < .12) sample += Math.sin(2 * Math.PI * (70 + (1 - beatPos / .12) * 80) * t) * .08 * (1 - beatPos / .12);
      const fade = Math.min(1, t * 4, (seconds - t) * 4);
      pcm.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(sample * fade * 20500))), i * 2);
    }
    const wav = Buffer.alloc(44 + pcm.length); wav.write('RIFF'); wav.writeUInt32LE(36 + pcm.length, 4); wav.write('WAVE', 8); wav.write('fmt ', 12); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(pcm.length, 40); pcm.copy(wav, 44);
    const dest = path.join(dir, `demo-${k + 1}.wav`); if (!fs.existsSync(dest)) fs.writeFileSync(dest, wav);
  }
  const legacy = path.join(dir, 'demo-tone.wav');
  if (!fs.existsSync(legacy)) fs.copyFileSync(path.join(dir, 'demo-1.wav'), legacy);
}
