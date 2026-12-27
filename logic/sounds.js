// ボタン・デッキ・照明・砂嵐の音。音声ファイルは使わず、その場で作る。
const SETTINGS = { clickLoudness: 0.25 };
import { context } from "../scene/audio.js";
let audio = null, speaker = null;
// テレビの位置で鳴らすための出口（app.js から渡す）
export const setSpeaker = f => { speaker = f; };
export const speakerOut = () => { audio = context(); return speaker ? speaker() : audio.destination; };
// ボタンやデッキの機械音。kind：click（ボタン）／insert（テープを入れる）／eject（取り出す）。
export function vcrSound(kind, volume) {
  try {
    const exit = speakerOut();
    const now = audio.currentTime, out = audio.createGain();
    out.gain.value = SETTINGS.clickLoudness * (0.4 + 0.6 * volume / 100);
    out.connect(exit);
    const burst = (start, length, frequency, level, q = 1.5) => {
      const size = Math.max(1, Math.floor(audio.sampleRate * length)), buffer = audio.createBuffer(1, size, audio.sampleRate), data = buffer.getChannelData(0);
      for (let i = 0; i < size; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / size, 3);
      const source = audio.createBufferSource(), band = audio.createBiquadFilter(), loud = audio.createGain();
      source.buffer = buffer; band.type = "bandpass"; band.frequency.value = frequency; band.Q.value = q; loud.gain.value = level;
      source.connect(band).connect(loud).connect(out); source.start(now + start);
    };
    const hum = (start, length, from, to, level) => {
      const voice = audio.createOscillator(), loud = audio.createGain();
      voice.type = "sawtooth"; voice.frequency.setValueAtTime(from, now + start); voice.frequency.linearRampToValueAtTime(to, now + start + length);
      loud.gain.setValueAtTime(0, now + start); loud.gain.linearRampToValueAtTime(level, now + start + 0.05); loud.gain.linearRampToValueAtTime(0, now + start + length);
      const soft = audio.createBiquadFilter(); soft.type = "lowpass"; soft.frequency.value = 900;
      voice.connect(soft).connect(loud).connect(out); voice.start(now + start); voice.stop(now + start + length + 0.05);
    };
    if (kind === "click") { burst(0, 0.025, 2400, 0.9); return; }
    if (kind === "cord") { burst(0, 0.02, 3100, 1); burst(0.07, 0.03, 1700, 0.9); return; }
    if (kind === "pick") { burst(0, 0.035, 1300, 0.35, 0.7); return; }
    if (kind === "insert") { burst(0, 0.05, 900, 1); hum(0.08, 0.55, 70, 110, 0.18); burst(0.62, 0.06, 500, 1.2); burst(0.7, 0.04, 1800, 0.6); return; }
    if (kind === "eject") { burst(0, 0.04, 1600, 0.8); hum(0.05, 0.5, 110, 70, 0.18); burst(0.55, 0.07, 450, 1.2); return; }
    // 入らない：差し込み口に当たる「ゴツッ」という鈍い音。
    if (kind === "refuse") { burst(0, 0.08, 260, 1.6, 0.8); burst(0.02, 0.03, 1200, 0.5); }
  } catch (error) { console.warn("[レトロTV] テレビデオの音を鳴らせませんでした。", error); }
}


// 砂嵐の音。level：音量つまみ（0〜100）、scale：選局中は控えめに
let noise = null, noiseLevel = 0, noiseScale = 1;
const noiseGain = () => 0.22 * noiseScale * noiseLevel / 100;
export function startHiss(level, scale = 1) {
  stopHiss(); noiseLevel = level; noiseScale = scale;
  try {
    const exit = speakerOut();
    const size = audio.sampleRate * 2, buffer = audio.createBuffer(1, size, audio.sampleRate), data = buffer.getChannelData(0); for (let i = 0; i < size; i++) data[i] = Math.random() * 2 - 1;
    const source = audio.createBufferSource(), soft = audio.createBiquadFilter(), loud = audio.createGain(); source.buffer = buffer; source.loop = true; soft.type = "lowpass"; soft.frequency.value = 7000; loud.gain.value = noiseGain();
    source.connect(soft).connect(loud).connect(exit); source.start(); noise = { source, loud };
  } catch (error) { console.warn("[レトロTV] 砂嵐の音を鳴らせませんでした。", error); }
}
export function stopHiss() { if (!noise) return; try { noise.source.stop(); } catch { /* もう止まっている */ } noise.loud.disconnect(); noise = null; }
export function setHissVolume(level) { noiseLevel = level; if (noise) noise.loud.gain.value = noiseGain(); }
