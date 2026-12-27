// ビデオテープ（テレビデオの棚）。テープに書くのは、動画のID・題名・長さ・ラベルの名前と、止めた位置だけ。
// 動画そのものは保存しない（テープは「しおり」）。保存先はこのブラウザーの中（localStorage）。
const SETTINGS = {
  storageKey: "tapes",     // テープの一覧
  deckKey: "deckTape",     // デッキに入っているテープのID
  perRow: 19,              // 棚の1段に並べる本数
  labelMax: 60,            // ラベルに書ける文字数（改行は数えない）。長くても文字の大きさを自動で合わせるので見切れない
  labelLines: 3            // ラベルの行数の上限（利用者が入れる改行）
};
SETTINGS.max = SETTINGS.perRow * 3;  // 棚は3段
export const TAPE_LIMITS = { max: SETTINGS.max, perRow: SETTINGS.perRow, labelMax: SETTINGS.labelMax };

function load() {
  try {
    const list = JSON.parse(localStorage.getItem(SETTINGS.storageKey) || "[]");
    // 動画のあるテープと、空のテープ（blank：まだ何も録画していない）だけを読む。
    return Array.isArray(list) ? list.filter(tape => tape && typeof tape.id === "string" && (tape.blank || /^[\w-]{11}$/.test(tape.videoId || ""))) : [];
  } catch (error) {
    console.warn("[レトロTV] テープの記録を読めなかったため、空の棚から始めます。", error);
    return [];
  }
}
// テレビのタブは複数開けるので、読むたび・書くたびに保存先から読み直す（別のタブで作ったテープを消さないように）。
let tapes = load();
function save() {
  try { localStorage.setItem(SETTINGS.storageKey, JSON.stringify(tapes)); }
  catch (error) { console.warn("[レトロTV] テープの記録を保存できませんでした。", error); }
}

export const allTapes = () => (tapes = load());
export const getTape = id => allTapes().find(tape => tape.id === id) || null;
// ラベルの文字を整える。行ごとに空白をまとめ、空の行を除き、行数と文字数を上限までにする（改行は残す）。
export function cleanLabel(text) {
  const lines = String(text || "").split(/\r?\n/).map(line => line.replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, SETTINGS.labelLines);
  let left = SETTINGS.labelMax;
  return lines.map(line => { const part = line.slice(0, Math.max(0, left)); left -= part.length; return part; }).filter(Boolean).join("\n");
}

// 動画（検索や URL で選んだもの）から新しいテープを作って棚に置く。棚がいっぱいなら null。
export function addTape(item, label) {
  if (allTapes().length >= SETTINGS.max) return null;
  const tape = {
    id: "t" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    videoId: item.id, label: cleanLabel(label) || cleanLabel(item.title) || "VIDEO",
    title: item.title, credit: item.credit, seconds: item.seconds, live: Boolean(item.live), estimated: Boolean(item.estimated),
    position: 0, made: Date.now()
  };
  tapes = [...tapes, tape];
  save();
  return tape;
}
// 空のテープを1本、棚に置く（テレビで動画や配信を見ているときにデッキに入れると、その番組が録画される）。棚がいっぱいなら null。
export function addBlankTape() {
  if (allTapes().length >= SETTINGS.max) return null;
  const tape = { id: "t" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), blank: true, videoId: null, label: "", title: "", credit: "", seconds: 0, live: false, estimated: false, position: 0, made: Date.now() };
  tapes = [...tapes, tape];
  save();
  return tape;
}
export function updateTape(id, patch) {
  tapes = allTapes().map(tape => tape.id === id ? { ...tape, ...patch } : tape);
  save();
  return getTape(id);
}
export function removeTape(id) {
  tapes = allTapes().filter(tape => tape.id !== id);
  save();
  if (deckTapeId() === id) setDeckTape(null);
}
export const deckTapeId = () => localStorage.getItem(SETTINGS.deckKey);
export function setDeckTape(id) {
  if (id) localStorage.setItem(SETTINGS.deckKey, id); else localStorage.removeItem(SETTINGS.deckKey);
}
