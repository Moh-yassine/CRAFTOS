import { AudioTrackData, BeatMarker } from '../types/editor';

/**
 * Service d'analyse rythmique Web Audio API sur fichier vidéo réel importé (MP4 / MOV).
 * Extrait la forme d'onde (waveform), estime le BPM et détecte les marqueurs de rythme.
 */
export async function detectBeatsFromFile(file: File, fallbackDuration = 16): Promise<AudioTrackData> {
  try {
    const arrayBuffer = await file.arrayBuffer();
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const audioCtx = new AudioCtx();
    const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer.slice(0));

    const channelData = audioBuffer.getChannelData(0);
    const sampleRate = audioBuffer.sampleRate;
    const duration = audioBuffer.duration || fallbackDuration;

    const barsCount = 96;
    const samplesPerBar = Math.max(1, Math.floor(channelData.length / barsCount));
    const rawWaveform: number[] = [];
    let maxBar = 0.01;

    for (let i = 0; i < barsCount; i++) {
      let sumSquares = 0;
      const start = i * samplesPerBar;
      const step = Math.max(1, Math.floor(samplesPerBar / 400));
      let count = 0;
      for (let j = start; j < start + samplesPerBar && j < channelData.length; j += step) {
        sumSquares += channelData[j] * channelData[j];
        count++;
      }
      const rms = Math.sqrt(sumSquares / Math.max(1, count));
      rawWaveform.push(rms);
      if (rms > maxBar) maxBar = rms;
    }

    const waveform = rawWaveform.map((v) => Math.max(0.08, Number((v / maxBar).toFixed(2))));

    const windowSec = 0.05;
    const windowSamples = Math.floor(sampleRate * windowSec);
    const energies: number[] = [];

    for (let i = 0; i < channelData.length; i += windowSamples) {
      let sum = 0;
      const stride = 16;
      let count = 0;
      for (let j = i; j < i + windowSamples && j < channelData.length; j += stride) {
        sum += Math.abs(channelData[j]);
        count++;
      }
      energies.push(sum / Math.max(1, count));
    }

    const avgEnergy = energies.reduce((acc, v) => acc + v, 0) / Math.max(1, energies.length);
    const beats: BeatMarker[] = [];
    let lastBeatTime = -0.5;

    for (let i = 2; i < energies.length - 2; i++) {
      const current = energies[i];
      const localAvg =
        (energies[i - 2] + energies[i - 1] + energies[i + 1] + energies[i + 2]) / 4;
      const time = Number((i * windowSec).toFixed(2));

      if (
        current > Math.max(avgEnergy * 1.28, localAvg * 1.22) &&
        time - lastBeatTime >= 0.36 &&
        time > 0.25 &&
        time < duration - 0.2
      ) {
        const isDrop = current > avgEnergy * 1.75;
        const ratio = time / duration;
        const section: BeatMarker['section'] =
          ratio < 0.2 ? 'Intro' : ratio < 0.42 ? 'Couplet' : ratio < 0.82 ? 'Refrain' : 'Outro';

        beats.push({
          id: `detected-beat-${beats.length}`,
          time,
          strength: isDrop ? 'drop' : 'normal',
          section,
        });
        lastBeatTime = time;
      }
    }

    await audioCtx.close();

    if (beats.length < 4) {
      return buildFallbackTrackForSilentVideo(file.name, duration);
    }

    const intervals: number[] = [];
    for (let i = 1; i < beats.length; i++) {
      const dt = beats[i].time - beats[i - 1].time;
      if (dt > 0.33 && dt < 0.9) intervals.push(dt);
    }
    const avgInterval =
      intervals.length > 0
        ? intervals.reduce((a, b) => a + b, 0) / intervals.length
        : 60 / 128;
    const estimatedBpm = Math.min(175, Math.max(85, Math.round(60 / avgInterval)));

    return {
      id: `audio-${Date.now()}`,
      name: file.name,
      bpm: estimatedBpm,
      beats,
      waveform,
    };
  } catch {
    return buildFallbackTrackForSilentVideo(file.name, fallbackDuration);
  }
}

function buildFallbackTrackForSilentVideo(sourceName: string, duration: number): AudioTrackData {
  const bpm = 128;
  const interval = 60 / bpm;
  const beats: BeatMarker[] = [];
  let idx = 0;

  for (let t = interval; t < duration - 0.2; t += interval) {
    const rounded = Number(t.toFixed(2));
    const ratio = rounded / duration;
    const section: BeatMarker['section'] =
      ratio < 0.2 ? 'Intro' : ratio < 0.4 ? 'Couplet' : ratio < 0.82 ? 'Refrain' : 'Outro';

    beats.push({
      id: `grid-beat-${idx}`,
      time: rounded,
      strength: idx % 4 === 0 ? 'drop' : 'normal',
      section,
    });
    idx++;
  }

  return {
    id: `silent-audio-${Date.now()}`,
    name: sourceName,
    bpm,
    beats,
    waveform: Array.from({ length: 96 }, () => 0.15),
  };
}
