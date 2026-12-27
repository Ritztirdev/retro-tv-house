// 電源を入れたとき・切ったときの、ブラウン管テレビらしい音。映像の動きは tv.css の power-on／power-off。
const SETTINGS = {
  loudness: 0.5,      // 全体の大きさ（0〜1）。テレビの音量つまみにも合わせて変わる
  quietShare: 0.35    // 音量つまみが0でも鳴らす割合（スイッチやブラウン管そのものの音なので、完全には消さない）
};
import { context } from "../scene/audio.js";
import { speakerOut } from "./sounds.js";
let audio = null;

export function powerSound(on, volume) {
  try {
    const exit = speakerOut(); audio = context();
    const now = audio.currentTime, out = audio.createGain();
    out.gain.value = SETTINGS.loudness * (SETTINGS.quietShare + (1 - SETTINGS.quietShare) * volume / 100);
    out.connect(exit);
    // 音の高さを from→to に動かしながら、大きさを level から 0 へしぼる。
    const tone = (type, from, to, level, start, length, attack = 0.005) => {
      const voice = audio.createOscillator(), loud = audio.createGain();
      voice.type = type;
      voice.frequency.setValueAtTime(from, now + start);
      voice.frequency.exponentialRampToValueAtTime(to, now + start + length);
      loud.gain.setValueAtTime(0, now + start);
      loud.gain.linearRampToValueAtTime(level, now + start + attack);
      loud.gain.exponentialRampToValueAtTime(0.0001, now + start + length);
      voice.connect(loud).connect(out);
      voice.start(now + start); voice.stop(now + start + length + 0.05);
    };
    // スイッチの「カチッ」。
    const length = Math.floor(audio.sampleRate * 0.03), buffer = audio.createBuffer(1, length, audio.sampleRate), samples = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) samples[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 3);
    const click = audio.createBufferSource(), sharp = audio.createBiquadFilter();
    click.buffer = buffer; sharp.type = "bandpass"; sharp.frequency.value = 1900; sharp.Q.value = 1.2;
    click.connect(sharp).connect(out); click.start(now);
    if (on) {
      tone("sine", 95, 42, 0.9, 0.02, 0.22);              // 「ボン」という低い音
      tone("sawtooth", 100, 96, 0.16, 0.05, 0.75, 0.04);  // 磁気を消す「ブーン」
      tone("sine", 2200, 9500, 0.03, 0.08, 0.5, 0.1);     // 立ち上がる高い「キーン」
    } else {
      tone("sine", 10500, 180, 0.11, 0.01, 0.42);         // しぼむ「ピュウン」
      tone("sine", 80, 45, 0.5, 0.02, 0.14);              // 小さな「ボッ」
    }
  } catch (error) { console.warn("[レトロTV] 電源の音を鳴らせませんでした。", error); }
}
