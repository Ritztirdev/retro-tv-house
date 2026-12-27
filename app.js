// レトロTV 3D の中心。電源・選局・YouTube の再生・テープ・設定を受け持ち、見た目は scene/ の立体に伝える。
import { channels, shuffled, GENRES, MIX } from "./logic/catalog.js";
import { ROOMS, ROOM, gx, gz } from "./scene/plan.js";
import { categoryPool, search, lookup, parseVideoId, isShortsUrl, getKey, setKey, checkKey, explain, REGIONS, LANGUAGES, getRegion, getLanguage, setArea } from "./logic/youtube.js";
import { Broadcast } from "./logic/broadcast.js";
import { startPlayer, stopPlayer, setPlayerVolume, playerPosition, seekPlayer, nextInList } from "./logic/player.js";
import { vcrSound, startHiss, stopHiss, setHissVolume, setSpeaker } from "./logic/sounds.js";
import { powerSound } from "./logic/power.js";
import { initPicture } from "./logic/picture.js";
import { tr, translatePage, locale, setLocale, LOCALES } from "./logic/i18n.js";
import { allTapes, addTape, addBlankTape, updateTape, removeTape, getTape, cleanLabel, deckTapeId, setDeckTape, TAPE_LIMITS } from "./logic/tapes.js";
import { loadLabelArt, ensureLabelImage, paintLabel, saveLabelArt, forgetLabelArt, lookOf } from "./logic/label-art.js";
import { initLabelEditor, openLabelEditor } from "./logic/label-editor.js";
import { makeStage } from "./scene/stage.js";
import { tween, ease } from "./scene/motion.js";

translatePage();
const $ = id => document.getElementById(id), two = n => String(n).padStart(2, "0");
const keep = (key, value) => { try { localStorage.setItem(key, value); } catch { /* 保存できなくても続ける */ } };

// 最初の表示（計算の進み具合と、始めるボタン）
const started = { on: false };
// 部屋の外の設定（時間・季節・天気・場所）
const AIR = { mode: ["roomTime", ["auto", "dawn", "morning", "day", "evening", "night"]], season: ["season", ["auto", "spring", "summer", "autumn", "winter"]], weather: ["weather", ["clear", "cloud", "rain", "snow"]], place: ["place", ["satoyama", "umi", "machi", "niwa", "tokai", "space", "photo"]] };
function savedAir() { return Object.fromEntries(Object.entries(AIR).map(([k, [key, list]]) => [k, list.includes(localStorage.getItem(key)) ? localStorage.getItem(key) : list[0]])); }
let stage;
try { stage = makeStage($("stage"), $("glass"), { onPick, onHover, onDragTape, onSpot: (id, patch) => { const t = updateTape(id, patch); if (deckTape?.id === id && t) deckTape = t; }, say: text => toast(text), quality: localStorage.getItem("quality") || "standard", setting: savedAir() }); }
catch (error) { document.body.classList.add("no-webgl"); $("status").textContent = tr("立体の画面を表示できませんでした。Chromeの設定で「グラフィック アクセラレーション」をオンにしてください。"); throw error; }
const { crt } = stage.tv, MODE = stage.MODE, tvKit = stage.audio.at(stage.tv.root, "cha"); setSpeaker(() => tvKit.out(36000)); // 砂嵐やデッキの音は、テレビの場所から鳴らす

// ── 状態 ──
let index = 0, powered = true, program = null, lastId = null, revision = 0, loadTimer, revealTimer, tuning = false, tuneStarted = 0, warmUntil = 0;
let volume = Number(localStorage.getItem("volume") ?? 40); volume = Number.isFinite(volume) ? Math.min(100, Math.max(0, Math.round(volume))) : 40;
const broadcasts = new Map(), video = { input: "tv", state: "stop" };
let deckTape = getTape(deckTapeId());
const watchingTape = () => video.input === "video" && Boolean(deckTape);
const tapeProgram = t => ({ id: t.videoId, title: t.title, credit: t.credit, seconds: t.seconds, live: t.live, estimated: t.estimated, tape: t.id });
let heard = -1;
const TUNE = { staticMs: 380, powerOnMs: 650, waitPlayMs: 1500 };

// ── 画面の中身 ──
let snowTween = 0;
function show(mode) { crt.set("mode", MODE[mode]); stage.setVideoLive(mode === "video"); $("glass").classList.toggle("live", mode === "video"); crt.set("vhs", watchingTape() && video.state === "play" ? 1 : 0); }
function setSnow(on, ms = 0) { const mine = ++snowTween, from = crt.uniforms.snowMix.value, to = on ? 1 : 0; if (!ms) { crt.set("snowMix", to); return; } tween(ms, t => { if (mine !== snowTween) return; crt.set("snowMix", from + (to - from) * t); crt.set("roll", on ? 0 : (1 - t) * 0.35); }, ease.out); }
function showTuning(loud) { tuning = true; tuneStarted = performance.now(); setSnow(true); if (loud) startHiss(volume, 0.6); }
function reveal(generation) { clearTimeout(revealTimer); revealTimer = setTimeout(() => { if (generation !== revision || !tuning) return; tuning = false; stopHiss(); setSnow(false, 340); }, Math.max(0, TUNE.staticMs - (performance.now() - tuneStarted))); }
function showSnow(reason) { console.warn("[レトロTV] 再生できないため砂嵐を表示します：" + reason); tuning = false; clearTimeout(revealTimer); setSnow(true); show("snow"); startHiss(volume); }
function hideSnow() { tuning = false; stopHiss(); setSnow(false); crt.set("roll", 0); }
let powerRun = 0;
function setPower(on) {
  if (powered === on) return; powered = on; powerSound(on, volume); const mine = ++powerRun, open = crt.uniforms.open.value; warmUntil = on ? performance.now() + TUNE.powerOnMs : 0;
  if (on) { open.set(0, 0.004); tween(TUNE.powerOnMs, t => { if (mine !== powerRun) return; open.set(Math.min(1, t * 2.4), t < 0.42 ? 0.004 : ((t - 0.42) / 0.58) ** 2); }, ease.line); }
  else { crt.clear(); crt.set("snowMix", 1); crt.set("mode", MODE.snow); tween(430, t => { if (mine !== powerRun) return; open.set(t < 0.45 ? 1 : 1 - (t - 0.45) / 0.55, Math.max(0.004, 1 - t * 2.3)); if (t >= 1) { show("off"); open.set(1, 1); setSnow(false); } }, ease.out); }
  stage.tv.setLed(on);
}
const notice = text => { if (powered && text) crt.say("bottom", text, 2200); };
function setVolume(value, tell = true) { volume = Math.min(100, Math.max(0, value)); heard = -1; setHissVolume(volume); keep("volume", volume); if (tell && powered) crt.say("bottom", { volume, word: locale === "en" ? "VOL" : "音量" }, 2000); }


// 再生できない動画を自動で飛ばす設定と、長さが分からない動画の仮の長さ。
// 番組候補を取れなかった理由のうち、APIキーを入れる（入れ直す）ことで直るもの。テレビの下に「キーを設定する」を出す。
const KEY_PROBLEMS = ["noKey", "keyInvalid", "accessNotConfigured", "forbidden"];
const SKIP = {
  waitMs: 2500,   // 砂嵐と案内を見せてから次へ進むまで（ミリ秒）
  limit: 5        // 続けて飛ばす上限。これを超えたら止めて「次の番組」を待つ
};
const UNKNOWN_SECONDS = 4 * 3600;  // APIキーなしでURLを貼ったときの仮の長さ。再生が始まると実際の長さに直す
const REQUEST = channels.findIndex(station => station.type === "request");
let liveOnly = localStorage.getItem("liveOnly") === "on";  // カテゴリーの局でライブ配信だけを放送する設定
// 人気やライブ配信から番組を集める局かどうか（カテゴリーの局とマイチャンネル）。
const gathered = station => station.type === "category" || station.type === "mix";
// マイチャンネルで選んだジャンルと、放送から外す言葉。
let myGenres = MIX.initial;
try {
  const saved = JSON.parse(localStorage.getItem("myGenres") || "null");
  if (Array.isArray(saved)) { const known = saved.filter(id => GENRES.some(([code]) => code === id)).slice(0, MIX.max); if (known.length) myGenres = known; }
} catch { /* 壊れた記録は使わず最初の値にする */ }
let blockText = localStorage.getItem("blockWords") ?? MIX.initialBlock;
const blockWords = () => blockText.split(/[、,，\s]+/).map(word => word.trim()).filter(Boolean);
let skips = 0, skipTimer;
let request = null;
try { request = JSON.parse(localStorage.getItem("request") || "null"); } catch { request = null; }
if (request?.id && request.seconds > 0) broadcasts.set(REQUEST, new Broadcast([request])); else request = null;


const slotNow = () => { const b = broadcasts.get(index); return b && powered ? b.current() : null; };
function leaveStation() {
  if (watchingTape()) { saveTapePosition(); return; }
  const position = playerPosition(); if (program && !program.list && !program.live && position !== null) broadcasts.get(index)?.align(program, position);
}
function advance(manual) { if (!program) return; if (program.list) { showTuning(true); revealTimer = setTimeout(() => reveal(revision), 700); nextInList(); return; } if (manual) skips = 0; broadcasts.get(index)?.advance(program); render(true); }
function playRequest(picked) {
  leaveStation(); video.input = "tv"; request = picked; keep("request", JSON.stringify(request)); broadcasts.set(REQUEST, new Broadcast([request]));
  setPower(true); index = REQUEST; skips = 0; render(true); if (stage.view === "shelf") go("tv");
}

let lastShown = "";
function paint() {
  const station = channels[index], channel = two(index + 1), tapeOn = watchingTape();
  $("now-ch").textContent = !powered ? "OFF" : tapeOn ? tr("ビデオ") : "CH " + channel;
  $("station-name").textContent = !powered ? tr("電源オフ") : tapeOn ? deckTape.label.replace(/\n/g, " ") || deckTape.title : tr(station.name);
  $("program").textContent = !powered ? tr("選局位置　CH ") + channel
    : tapeOn ? deckTape.title + " · " + deckTape.credit + (video.state === "stop" ? "　" + tr("停止中（{0}）", clock(deckTape.position || 0)) : "")
    : program ? program.title + " · " + program.credit
    : station.type === "local" ? tr("カラーテストパターン") : station.type === "request" ? tr("動画が選ばれていません") : liveOnly ? tr("ライブ配信からランダムに放送") : station.type === "mix" ? tr("選んだジャンルからランダムに放送") : tr("人気の動画からランダムに放送");
  document.querySelector('[data-key="next"]').disabled = !powered || !program || tapeOn || station.type === "request";
  $("watch").hidden = !powered || !program?.id; if (powered && program?.id) $("watch").href = "https://www.youtube.com/watch?v=" + program.id; else $("watch").removeAttribute("href");
  for (const b of document.querySelectorAll("#remote-nums button")) b.setAttribute("aria-pressed", powered && !tapeOn && Number(b.dataset.ch) === index);
  const key = powered + ":" + (tapeOn ? "video" : index); if (powered && key !== lastShown) crt.say("corner", tapeOn ? tr("ビデオ") : "CH " + channel, 3000); lastShown = key;
}
function render(effect = false) {
  const generation = ++revision; clearTimeout(loadTimer); clearTimeout(revealTimer); clearTimeout(skipTimer); stopPlayer(); if (powered) hideSnow(); else stopHiss();
  program = watchingTape() ? tapeProgram(deckTape) : slotNow()?.program ?? null; paint(); $("status").textContent = ""; $("key-setup").hidden = true;
  if (!powered) return;
  const wait = warmUntil - performance.now(); if (wait > 0) { show("snow"); loadTimer = setTimeout(() => { if (generation === revision) showPicture(generation, effect); }, wait); return; }
  showPicture(generation, effect);
}
function showPicture(generation, effect) {
  const station = channels[index], at = index;
  if (watchingTape()) { if (video.state === "play") { show("video"); showTuning(effect); play(generation, deckTape); } else show("blue"); return; }
  if (station.type === "local") { show("card"); if (effect) { showTuning(true); reveal(generation); } return; }
  if (program) { show("video"); showTuning(effect); play(generation); return; }
  if (station.type === "request") { $("status").textContent = tr("「検索」でURLを貼るか検索して動画を選ぶと、この局で放送します。"); showSnow("リクエストの動画が選ばれていない"); return; }
  show("video"); showTuning(effect); $("status").textContent = tr("番組を探しています…");
  categoryPool(station.type === "mix" ? { ...station, categoryIds: myGenres } : station, liveOnly, blockWords()).then(pool => {
    if (generation !== revision) return; if (!broadcasts.has(at)) broadcasts.set(at, new Broadcast(shuffled(pool, lastId))); program = slotNow().program; paint(); play(generation);
  }, error => { if (generation !== revision) return; if (station.lists && KEY_PROBLEMS.includes(error?.reason)) { openLists(station, at, generation); return; } $("status").textContent = error?.reason === "noKey" ? tr("この局を見るには、APIキーの設定が必要です。") : explain(error); $("key-setup").hidden = !KEY_PROBLEMS.includes(error?.reason); showSnow("番組候補を取得できない（" + (error?.reason || error) + "）"); });
}
// APIキーがないときは、公式チャンネルの新しい動画を順に流す（YouTube の再生リストの仕組みを使うので、キーがいらない）
function openLists(station, at, generation) {
  const [id, name] = station.lists[Math.random() * station.lists.length | 0]; program = { id: null, list: "UU" + id.slice(2), at: Math.random() * 20 | 0, title: name, credit: "YouTube", seconds: UNKNOWN_SECONDS, estimated: true };
  if (!broadcasts.has(at)) broadcasts.set(at, new Broadcast([program])); program = slotNow().program; paint(); play(generation);
}
function play(generation, tape = null) {
  const station = channels[index]; if (!tape) lastId = program.id; $("status").textContent = tr("選局中…");
  loadTimer = setTimeout(async () => {
    try {
      let offset = 0; if (tape) offset = tape.live ? 0 : tape.position || 0; else if (!program.list) { const slot = slotNow(); if (slot.program !== program) { render(); return; } offset = slot.offset; }
      const playing = program;
      startPlayer($("socket"), program, loudness(), {
        offset, notify: message => { $("status").textContent = message; },
        ended: () => { if (generation !== revision) return; if (tape) tapeEnded(); else if (!playing.list) advance(false); },
        failed: reason => {
          if (generation !== revision) return; showSnow(reason); if (tape || !gathered(station) || skips >= SKIP.limit) return; skips++; if (playing.list) { skipTimer = setTimeout(() => { if (generation === revision) { playing.at += 1 + (Math.random() * 3 | 0); render(true); } }, SKIP.waitMs); return; }
          $("status").textContent = tr("この動画は再生できないため、次の番組へ進みます…"); skipTimer = setTimeout(() => { if (generation === revision) advance(false); }, SKIP.waitMs);
        },
        ready: () => { if (generation !== revision) return; if (!tuning) { hideSnow(); show("video"); return; } revealTimer = setTimeout(() => reveal(generation), TUNE.waitPlayMs); },
        playing: () => { skips = 0; if (generation === revision && tuning) reveal(generation); },
        info: ({ duration, title, author, id }) => {
          if (generation !== revision) return; if (playing.list) { if (id && (id !== playing.id || title && title !== playing.title)) { playing.id = id; playing.title = title || playing.title; playing.credit = author || playing.credit; paint(); } return; }
          if (!playing.estimated) return; if (title) playing.title = title; if (author) playing.credit = author;
          if (duration > 0) { playing.seconds = duration; delete playing.estimated; if (!tape) broadcasts.get(index)?.refresh(); }
          if (tape) deckTape = updateTape(tape.id, { title: playing.title, credit: playing.credit, seconds: playing.seconds, estimated: Boolean(playing.estimated) }); else if (playing === request) keep("request", JSON.stringify(request)); paint();
        }
      }); $("status").textContent = tr("YouTubeに接続中…");
    } catch { if (generation !== revision) return; $("status").textContent = tr("YouTubeに接続できませんでした。"); showSnow("YouTubeへの接続準備に失敗"); }
  }, 230);
}
function tune(next) { leaveStation(); video.input = "tv"; index = (next % channels.length + channels.length) % channels.length; skips = 0; render(true); }

// ── テープ ──
function saveTapePosition() { if (!watchingTape() || video.state !== "play" || !program || program.live) return; const p = playerPosition(); if (p !== null && p >= 0) deckTape = updateTape(deckTape.id, { position: Math.floor(p) }) || deckTape; }
setInterval(saveTapePosition, 5000); addEventListener("pagehide", saveTapePosition);
function tapePlay() {
  if (!powered) return ""; if (!deckTape) return tr("テープがありません"); if (deckTape.blank) return tr("空のテープです"); if (watchingTape() && video.state === "play") return tr("再生 ▶");
  leaveStation(); video.input = "video"; video.state = "play"; render(true); return tr("再生 ▶");
}
function tapeStop() { if (!powered) return ""; if (!deckTape) return tr("テープがありません"); if (!watchingTape() || video.state !== "play") return tr("停止 ■"); saveTapePosition(); video.state = "stop"; render(); return tr("停止 ■"); }
function tapeWind(seconds) {
  if (!powered) return ""; if (!watchingTape()) return changeProgram(seconds < 0 ? -1 : 1);
  if (video.state === "play") { if (program?.live) return ""; if (!seekPlayer(seconds)) { $("status").textContent = tr("動画の再生が始まってから操作できます。"); return ""; } saveTapePosition(); setSnow(true); crt.set("snowMix", 0.75); setSnow(false, 700); return seconds < 0 ? tr("◀◀ 巻き戻し") : tr("早送り ▶▶"); }
  const length = deckTape.seconds > 0 && !deckTape.estimated ? deckTape.seconds : Infinity, position = seconds < 0 ? 0 : Math.min((deckTape.position || 0) + 60, Math.max(0, length - 5));
  deckTape = updateTape(deckTape.id, { position }); paint(); return seconds < 0 ? tr("◀◀ 巻き戻し {0}", clock(position)) : tr("早送り ▶▶ {0}", clock(position));
}
function changeProgram(step) { const s = channels[index]; if (!program || s.type === "local" || s.type === "request") return ""; if (program.list && step < 0) { nextInList(-1); return tr("|◀◀ 前の番組"); } if (step > 0) { advance(true); return tr("次の番組 ▶▶|"); } skips = 0; broadcasts.get(index).back(program); render(true); return tr("|◀◀ 前の番組"); }
let deckBusy = false;
function tapeEject() {
  if (deckBusy) return ""; if (!deckTape) return tr("テープがありません"); const was = watchingTape(), recorded = deckTape.fresh; saveTapePosition(); let leaving = deckTape;
  if (recorded) leaving = updateTape(leaving.id, { fresh: false, label: cleanLabel(leaving.title) || tr("録画したテープ"), rev: (leaving.rev || 0) + 1 });
  deckTape = null; setDeckTape(null); video.input = "tv"; video.state = "stop"; vcrSound("eject", volume); deckBusy = true;
  stage.tapes.sync(allTapes(), leaving.id, TAPE_LIMITS.max); stage.tapes.eject(leaving.id, stage.SLOT_AT, stage.tv).finally(() => { deckBusy = false; refreshShelf(); if (recorded) showRecorded(leaving); });
  if (was && powered) render(true); else paint(); return tr("取り出し ⏏");
}
function tapeEnded() { deckTape = updateTape(deckTape.id, { position: 0 }); video.state = "stop"; render(); notice(tr("停止 ■")); }
function playDeckTape() { if (!deckTape) return; if (deckTape.blank) { if (!powered) { setPower(true); render(true); } notice(tr("空のテープです")); return; } if (powered) { notice(tapePlay()); return; } video.input = "video"; video.state = "play"; setPower(true); render(true); }
// 棚から運んできたテープを差し込む。もう入っていれば、当たって戻る
async function insertInto(id) {
  const tape = getTape(id); if (!tape || deckBusy) { stage.tapes.home(id); return; } deckBusy = true; select(null);
  try {
    const full = Boolean(deckTape), run = await stage.tapes.insert(id, stage.SLOT_AT, stage.tv);
    if (full) { vcrSound("refuse", volume); notice(tr("テープが入っています")); say(tr("デッキにはもうテープが入っています。取り出してから入れてください。")); await run.refuse(); return; }
    vcrSound("insert", volume); if (!stage.free) go("tv"); await run.go(); if (tape.blank) { recordOnto(tape); return; }
    leaveStation(); deckTape = tape; setDeckTape(id); video.input = "video"; video.state = "play"; setPower(true); render(true); notice(tr("再生 ▶"));
  } finally { deckBusy = false; refreshShelf(); }
}
function recordOnto(tape) {
  deckTape = tape; setDeckTape(tape.id); if (!powered || watchingTape() || !program?.id || channels[index].type === "local") { paint(); notice(tr("空のテープ")); return; }
  const position = program.live ? 0 : Math.max(0, Math.floor(playerPosition() ?? 0));
  deckTape = updateTape(tape.id, { blank: false, fresh: true, videoId: program.id, title: program.title, credit: program.credit, seconds: program.seconds, live: Boolean(program.live), estimated: Boolean(program.estimated), position, recordedAt: Date.now() }); paint(); notice(tr("録画 ●"));
}
let recordedTape = null;
function showRecorded(tape) { recordedTape = tape.id; paintLabel($("recorded-label"), tape); $("recorded-info").textContent = tr("「{0}」を録画したテープを取り出しました。ラベルには題名を書いておきました。", tape.title); $("tape-recorded").showModal(); $("recorded-shelf").focus(); }
$("recorded-shelf").onclick = () => { $("tape-recorded").close(); notice(tr("棚に置きました")); };
$("recorded-write").onclick = () => { $("tape-recorded").close(); const t = getTape(recordedTape); if (t) openLabelEditor(t); };

// ── ビデオの棚 ──
let selected = null, confirmRemove = false;
function refreshShelf() { const list = allTapes(); stage.tapes.sync(list, deckTape?.id ?? null, TAPE_LIMITS.max); $("shelf-count").textContent = tr("{0}本／{1}本", list.length, TAPE_LIMITS.max); $("blank-tape").disabled = $("new-tape").disabled = list.length >= TAPE_LIMITS.max; paintCard(); }
function select(id) { selected = id; confirmRemove = false; stage.tapes.select(id); if (id) vcrSound("pick", volume); paintCard(); }
function paintCard() {
  const tape = selected && getTape(selected); $("tape-card").hidden = !tape; $("shelf-card").hidden = stage.view !== "shelf" || stage.free || Boolean(tape); if (!tape) return; const inDeck = deckTape?.id === tape.id;
  $("tape-title").textContent = tape.label.replace(/\n/g, " ") || (tape.blank ? tr("空のテープ") : tape.title);
  $("tape-info").textContent = tape.blank ? tr("何も録画していないテープです。テレビで番組を見ているときにデッキに入れると録画します。") : tape.title + " · " + tape.credit + "　" + (tape.live ? tr("ライブ配信") : tr("続き {0}", clock(tape.position || 0)) + (tape.seconds > 0 && !tape.estimated ? " / " + clock(tape.seconds) : "")) + (inDeck ? "　" + tr("（デッキに入っています）") : "");
  $("tape-back").hidden = !tape.spot || inDeck; $("tape-insert").textContent = inDeck ? tr("再生する") : tr("デッキに入れる"); $("tape-remove").textContent = confirmRemove ? tr("本当に捨てる") : tr("捨てる");
  const key = tape.id + ":" + (tape.rev || 0) + ":" + tape.label; $("tape-label").dataset.key = key;
  ensureLabelImage(tape).then(url => { const image = new Image(); image.onload = () => { if ($("tape-label").dataset.key !== key) return; const g = $("tape-label").getContext("2d"); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, 1200, 134); if (lookOf(tape).orientation === "v") { g.translate(0, 134); g.rotate(-Math.PI / 2); g.drawImage(image, 0, 0, 134, 1200); } else g.drawImage(image, 0, 0, 1200, 134); }; image.src = url; });
}
$("tape-close").onclick = () => select(null);
$("tape-back").onclick = () => { const id = selected, slot = stage.tapes.slotNear(stage.tapes.slotAt(0), id); select(null); if (slot < 0) { say(tr("棚がいっぱいです。テープを捨ててから作ってください。")); return; } stage.tapes.toShelf(id, slot).then(refreshShelf); };
$("tape-insert").onclick = () => { const id = selected; if (deckTape?.id === id) { select(null); go("tv"); playDeckTape(); } else insertInto(id); };
$("tape-write").onclick = () => { const t = getTape(selected); if (t) openLabelEditor(t); };
$("tape-remove").onclick = () => {
  if (!confirmRemove) { confirmRemove = true; paintCard(); return; } const id = selected;
  if (deckTape?.id === id) { const was = watchingTape(); deckTape = null; video.input = "tv"; video.state = "stop"; if (was && powered) render(true); else paint(); }
  removeTape(id); forgetLabelArt(id); select(null); refreshShelf(); say(tr("テープを捨てました。"));
};
function takeBlank() { const t = addBlankTape(); if (!t) { say(tr("棚がいっぱいです。テープを捨ててから作ってください。")); return; } refreshShelf(); select(t.id); say(tr("空のテープを棚に置きました。")); }
$("blank-tape").onclick = takeBlank;
initLabelEditor(async (id, { text, look, strokes }) => { const old = getTape(id); if (!old) return; const tape = updateTape(id, { label: cleanLabel(text) || old.label, look, textSize: look.size, rev: (old.rev || 0) + 1 }); await saveLabelArt(tape, strokes); if (deckTape?.id === id) deckTape = tape; paint(); refreshShelf(); say(tr("ラベルを書き直しました。")); });

// ── 立体の操作 ──
const KEYS = {
  power: () => { leaveStation(); setPower(!powered); render(true); }, "ch-up": () => { if (!powered) setPower(true); tune(index + 1); }, "ch-down": () => { if (!powered) setPower(true); tune(index - 1); },
  "vol-up": () => setVolume(volume + 5), "vol-down": () => setVolume(volume - 5), play: () => notice(tapePlay()), stop: () => notice(tapeStop()), rew: () => notice(tapeWind(-10)), ff: () => notice(tapeWind(10)), eject: () => notice(tapeEject()), next: () => advance(true)
};
function press(id) { stage.tv.press(id); vcrSound("click", volume); KEYS[id]?.(); }
function onPick(pick) {
  if (!pick || pick.id === "none") { select(null); return; }
  if (pick.id === "button") press(pick.button); else if (pick.id === "slot") { if (stage.walking) press("eject"); else go("shelf"); } else if (pick.id === "blank") { if (stage.walking) toast(stage.hooks.blank()); else { go("shelf"); takeBlank(); } } else if (pick.id === "sky") { stage.setWalking(false); drawer("scenery", true); }
  else if (pick.id === "tape") { const t = getTape(pick.tape); if (stage.view !== "shelf" && !t?.spot) go("shelf"); select(pick.tape === selected ? null : pick.tape); }
  else if (pick.id === "screen" && stage.walking) { stage.setWalking(false); go("screen"); } else if (pick.id === "screen") { if (selected) select(null); else if (stage.view !== "tv" && stage.view !== "screen") go("tv"); }
}
function onHover(pick, event) {
  const tip = $("tip"); let text = pick?.tip ? tr(pick.tip) : ""; if (pick?.id === "slot" && deckTape) text = tr("ビデオの差し込み口（入っているテープ：{0}）", deckTape.label.replace(/\n/g, " ") || tr("空のテープ"));
  if (pick?.id === "tape" && pick.tape !== selected) { const t = getTape(pick.tape); text = t ? t.label.replace(/\n/g, " ") || tr("空のテープ") : ""; } if (pick?.thing?.id.startsWith("book") && pick.thing.move) text = pick.tip;
  if (stage.walking) { tip.hidden = true; paintAim(pick, text); return; }
  tip.hidden = !text; if (!text) return; if (tip.textContent !== text) tip.textContent = text; const w = tip.offsetWidth; tip.style.left = Math.min(innerWidth - w - 8, Math.max(8, event.clientX - w / 2)) + "px"; tip.style.top = Math.max(8, event.clientY - 46) + "px";
}
let fromShelf = false;
function onDragTape(what, id, how) {
  if (what === "start") { if (deckBusy || deckTape?.id === id) return false; select(null); fromShelf = stage.view === "shelf" && !stage.free; if (fromShelf) { stage.setView("carry"); paintCard(); } return true; }
  if (what === "over") { if (!deckTape) stage.tv.openFlap(how ? 1 : 0, 180); return; }
  if (how === "slot") { insertInto(id); if (deckTape && fromShelf) go("shelf"); return; }
  if (!deckTape) stage.tv.openFlap(0, 180); if (fromShelf && how !== "spot") go("shelf"); if (how === "spot") toast(tr("ここに置いた"));
}
stage.hooks.carry = (on, kind) => { document.body.classList.toggle("carrying", on); $("carry-bar").hidden = !on; $("carry-flip").hidden = kind !== "tape"; $("tip").hidden = true; };
stage.hooks.blank = () => { const t = addBlankTape(); if (!t) return tr("棚がいっぱいです。テープを捨ててから作ってください。"); refreshShelf(); return tr("空のテープを棚に置きました。"); };
stage.hooks.remote = () => { stage.setWalking(false); drawer("remote", true); };
stage.hooks.free = () => { for (const b of document.querySelectorAll("#dock [data-view]")) b.setAttribute("aria-pressed", "false"); $("shelf-card").hidden = true; };
let savedLamps = {}; try { savedLamps = JSON.parse(localStorage.getItem("lamps") || "null") || {}; } catch { savedLamps = {}; }
const lamp = stage.props.lamp, LAMP_WORDS = ["照明：消えている", "照明：点いている", "照明：豆球"];
stage.hooks.lamp = (id, l) => { savedLamps[id] = l.mode; keep("lamps", JSON.stringify(savedLamps)); if (id !== "cha") return; $("lamp").textContent = tr(LAMP_WORDS[l.mode]); };
const pullCord = () => (stage.props.lamps[stage.here] || lamp).next();
// 部屋の物からの短い知らせ
const PHRASES = [[/^(\d+)時の鐘$/, "$1 o'clock"], [/^明日は(\d+)月(\d+)日.*$/, "Tomorrow is $1/$2"], [/^『(.+)』つかむと動かせる$/, "“$1” — drag to move it"], [/^(サクラ|ツバキ|キキョウ|キク|.+)を生けた$/, "Arranged fresh flowers"], [/^ラジオ：(.+)$/, "Radio: $1"]];
let toastTimer; function toast(text) { if (!text) return; let t = tr(text); if (locale === "en" && t === text) for (const [a, b] of PHRASES) t = t.replace(a, b); $("toast").textContent = t; $("toast").classList.add("on"); clearTimeout(toastTimer); toastTimer = setTimeout(() => $("toast").classList.remove("on"), 2600); }

// ── 見る場所と、画面の上のメニュー ──
function go(view) { if (!stage.VIEWS[view]) return; stage.setView(view); if (view !== "shelf") select(null); document.body.dataset.view = view; for (const b of document.querySelectorAll("[data-view]")) if (b.tagName === "BUTTON") b.setAttribute("aria-pressed", b.dataset.view === view); if (view !== "carry") keep("view", view); paintCard(); $("tip").hidden = true; }
for (const b of document.querySelectorAll("#dock [data-view]")) b.onclick = () => go(b.dataset.view);
let sayTimer; function say(text) { $("status").textContent = text; wake(); clearTimeout(sayTimer); sayTimer = setTimeout(() => { if ($("status").textContent === text) $("status").textContent = ""; }, 5000); }
let idle; function wake() { if (!started.on) return; document.body.classList.remove("idle"); clearTimeout(idle); idle = setTimeout(() => { if (stage.view === "shelf" && !stage.free || document.querySelector("dialog[open], .drawer:not([hidden])") || $("hud").contains(document.activeElement) && document.activeElement.matches(":focus-visible") || !$("key-setup").hidden) return; document.body.classList.add("idle"); }, 3800); }
for (const n of ["pointermove", "pointerdown", "keydown"]) addEventListener(n, wake, { passive: true });
function drawer(id, open = $(id).hidden) { for (const d of document.querySelectorAll(".drawer")) { const on = d.id === id && open; d.hidden = !on; $(d.id + "-open").setAttribute("aria-expanded", on); } if (open) $(id).querySelector("button:not(.x), select")?.focus({ preventScroll: true }); else $(id + "-open").focus({ preventScroll: true }); }
for (const id of ["remote", "picture", "settings", "scenery", "places", "tidy"]) $(id + "-open").onclick = () => drawer(id);
for (const b of document.querySelectorAll("[data-close]")) b.onclick = () => drawer(b.dataset.close, false);
for (const b of document.querySelectorAll("[data-key]")) b.onclick = () => press(b.dataset.key);
channels.forEach((s, i) => { const b = document.createElement("button"); b.type = "button"; b.dataset.ch = i; b.textContent = i + 1; b.title = tr(s.name); b.setAttribute("aria-label", "CH " + two(i + 1) + " " + tr(s.name)); b.onclick = () => { vcrSound("click", volume); setPower(true); tune(i); }; $("remote-nums").append(b); });
let whole = localStorage.getItem("fit") !== "fill";
function applyFit() { $("glass").classList.toggle("whole", whole); $("fit").setAttribute("aria-pressed", whole); $("fit").textContent = whole ? tr("映像：オリジナル") : tr("映像：全画面"); }
$("fit").onclick = () => { whole = !whole; keep("fit", whole ? "whole" : "fill"); applyFit(); }; applyFit();
$("fullscreen").onclick = async () => { try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); } catch { say(tr("全画面に切り替えられませんでした。もう一度お試しください。")); } };
document.addEventListener("fullscreenchange", () => { const full = Boolean(document.fullscreenElement); $("fullscreen").setAttribute("aria-pressed", full); $("fullscreen").textContent = full ? tr("全画面を終了") : tr("全画面"); });
addEventListener("keydown", e => {
  if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector("dialog[open]")) return;
  if (e.key === "Escape") { if (stage.walking) return; const d = document.querySelector(".drawer:not([hidden])"); if (d) drawer(d.id, false); else if (selected) select(null); return; }
  if (e.target instanceof Element && e.target.closest("input, select, textarea, [contenteditable]")) return;
  if (stage.walking && !started.on) return;
  const act = { ArrowUp: () => press("ch-up"), ArrowDown: () => press("ch-down"), ArrowRight: () => press("vol-up"), ArrowLeft: () => press("vol-down"), p: () => press("power"), l: pullCord, f: () => $("fullscreen").click(), v: () => { const o = ["room", "tv", "screen", "shelf", "window"]; go(o[(o.indexOf(stage.view) + 1) % 5]); } }[e.key.length === 1 ? e.key.toLowerCase() : e.key];
  if (act) { e.preventDefault(); act(); } else if (/^[1-8]$/.test(e.key)) { setPower(true); tune(Number(e.key) - 1); }
});

// ── 設定 ──
// 窓の外：時間・季節・天気・場所
function paintAir() { for (const b of document.querySelectorAll("[data-air]")) b.setAttribute("aria-pressed", stage.env[b.dataset.air] === b.dataset.value); $("photo-note").hidden = stage.env.place !== "photo" || Boolean(stage.outside.photo.texture); }
function setAir(kind, value) { keep(AIR[kind][0], value); stage.setEnv({ [kind]: value }); paintAir(); }
const AIR_WORDS = { place: stage.PLACES, mode: [["auto", "今の時刻"], ["dawn", "夜明け"], ["morning", "朝"], ["day", "昼"], ["evening", "夕方"], ["night", "夜"]], season: [["auto", "今の季節"], ["spring", "春"], ["summer", "夏"], ["autumn", "秋"], ["winter", "冬"]], weather: [["clear", "晴れ"], ["cloud", "くもり"], ["rain", "雨"], ["snow", "雪"]] };
for (const [kind, list] of Object.entries(AIR_WORDS)) for (const [value, name] of list) { const b = document.createElement("button"); b.type = "button"; b.dataset.air = kind; b.dataset.value = value; b.textContent = tr(name); b.onclick = () => { if (value === "photo" && !stage.outside.photo.texture) { $("photo-file").click(); return; } setAir(kind, value); }; $("air-" + kind).append(b); }
$("scenery-view").onclick = () => { go("window"); for (const s of stage.house.shoji) s.go(1); };
$("open-all").onclick = () => { const open = stage.house.shojiOpen < 0.5 || stage.house.glassOpen < 0.5; for (const t of [...stage.house.shoji, ...stage.house.shojiZ, ...[2, 3, 6, 7].map(i => stage.house.glass[i])]) t.go(open ? 1 : 0); };
// 自分の写真は、このブラウザーの中だけに保存する
const photoDb = () => new Promise((done, fail) => { const r = indexedDB.open("retrotv3d", 1); r.onupgradeneeded = () => r.result.createObjectStore("files"); r.onsuccess = () => done(r.result); r.onerror = () => fail(r.error); });
const photoStore = async (mode, work) => { const db = await photoDb(); return new Promise((done, fail) => { const r = work(db.transaction("files", mode).objectStore("files")); r.onsuccess = () => done(r.result); r.onerror = () => fail(r.error); }); };
$("photo-pick").onclick = () => $("photo-file").click();
$("photo-file").onchange = async () => { const file = $("photo-file").files[0]; $("photo-file").value = ""; if (!file) return; try { await stage.outside.setPhoto(file); setAir("place", "photo"); toast(tr("窓の外を写真に変えた")); photoStore("readwrite", s => s.put(file, "photo")).catch(error => console.warn("[レトロTV] 写真を保存できませんでした。", error)); } catch { toast(tr("この画像は読み込めませんでした。")); } };
photoStore("readonly", s => s.get("photo")).then(async file => { if (file) { await stage.outside.setPhoto(file); if (stage.env.place === "photo") stage.setEnv({}, true); } paintAir(); }).catch(() => {}); paintAir();
setInterval(() => stage.refresh(), 60000);
$("lamp").onclick = () => lamp.next();
// 照明：前に点けた所をそのまま。初めてで外が暗いときは、茶の間・廊下・台所を点けておく
{ const known = Object.keys(savedLamps).length > 0, night = stage.house && new Date().getHours() >= 17 || new Date().getHours() < 6, first = night ? { cha: 1, rou: 1, dai: 1 } : {}, start = { ...(known ? savedLamps : first) }; for (const [id, l] of Object.entries(stage.props.lamps)) l.set(start[id] || 0, true); }
$("cord-type").value = localStorage.getItem("cordType") === "glow" ? "glow" : "wood"; Object.values(stage.props.lamps).forEach(l => l.setGlow?.($("cord-type").value === "glow")); $("cord-type").onchange = () => { keep("cordType", $("cord-type").value); Object.values(stage.props.lamps).forEach(l => l.setGlow?.($("cord-type").value === "glow")); };
const level = Number(localStorage.getItem("roomSound") ?? 60); $("room-sound").value = Number.isFinite(level) ? level : 50; stage.audio.setLevel($("room-sound").value / 100); $("room-sound").oninput = () => { const was = stage.audio.level; keep("roomSound", $("room-sound").value); stage.audio.setLevel($("room-sound").value / 100); if (was <= 0) stage.refreshSounds(); };
$("props-reset").onclick = () => { stage.placing.resetProps(); toast(tr("小物を元の場所に戻した")); };
$("quality").value = localStorage.getItem("quality") || "standard"; if ($("quality").value !== "standard") stage.setQuality($("quality").value); $("quality").onchange = () => { keep("quality", $("quality").value); stage.setQuality($("quality").value); };
for (const [code, name] of LOCALES) $("ui-language").add(new Option(name, code)); $("ui-language").value = locale; $("ui-language").onchange = () => { setLocale($("ui-language").value); location.reload(); };

// ── テレビの光（映像の色が部屋を照らす） ──
// 埋め込みの映像の色は、ブラウザーの決まりで読み取れない。場面が変わるたびに明るさと色が変わる、ふつうの番組らしい光にする
const scene = { now: [0.24, 0.27, 0.34], to: [0.24, 0.27, 0.34], left: 0 };
function sceneLight(dt) { if ((scene.left -= dt) < 0) { scene.left = 1.2 + Math.random() * 5; const v = 0.10 + Math.random() * 0.34, w = Math.random() - 0.5; scene.to = [v * (1 + w * 0.5), v, v * (1.12 - w * 0.6)]; if (Math.random() < 0.6) scene.now = scene.to.map(x => x); } scene.now = scene.now.map((x, i) => x + (scene.to[i] - x) * (1 - Math.exp(-dt * 2))); return scene.now; }
// 聞こえる大きさ：テレビからの距離と、間の戸の開き具合で、動画の音量を変える（左右の向きとこもりは、埋め込みの動画にはかけられない）
const loudness = () => Math.round(Math.min(100, volume * stage.tvHeard()));
stage.onFrame((dt, time) => {
  const level = loudness(); if (level !== heard) { heard = level; setPlayerVolume(level); }
  const mode = crt.uniforms.mode.value, snow = crt.uniforms.snowMix.value, open = crt.uniforms.open.value; let c = [0, 0, 0];
  if (mode === MODE.card) c = [0.30, 0.33, 0.29]; else if (mode === MODE.blue) c = [0.02, 0.06, 0.42];
  else if (mode === MODE.video) c = sceneLight(dt);
  const s = 0.26 + 0.07 * Math.random(), k = open.x * open.y; if (mode === MODE.snow || snow > 0) { const q = mode === MODE.snow ? 1 : snow; c = c.map((v, i) => v * (1 - q) + s * [0.92, 0.97, 1.06][i] * q); }
  stage.setTvLight(c[0] * k, c[1] * k, c[2] * k);
});

// ── チャンネルの一覧と設定 ──

// チャンネルの一覧の「ライブ配信だけ」。切り替えたらカテゴリーの局の番組を取り直す。
$("live-only").checked = liveOnly;
// カテゴリーの局の番組を取り直す（ライブ配信だけ・国・言語の設定を変えたとき）。
function reprogram() {
  channels.forEach((station, i) => { if (gathered(station)) broadcasts.delete(i); });
  if (gathered(channels[index])) { program = null; render(true); } else paint();
}
// チャンネルの一覧の「外す言葉」。
$("block-words").value = blockText;
$("block-words").onchange = () => { blockText = $("block-words").value.trim(); localStorage.setItem("blockWords", blockText); $("block-words").value = blockText; reprogram(); };
// チャンネルの一覧の「マイチャンネルのジャンル」。1つ以上、MIX.max 個まで選べる。
function syncGenres() {
  for (const box of $("genre-list").querySelectorAll("input")) {
    box.checked = myGenres.includes(box.value);
    // 上限まで選んだら残りは押せない。最後の1つは外せない。
    box.disabled = box.checked ? myGenres.length === 1 : myGenres.length >= MIX.max;
  }
}
for (const [code, name] of GENRES) {
  const label = document.createElement("label"), box = document.createElement("input");
  box.type = "checkbox"; box.value = code;
  box.onchange = () => {
    myGenres = box.checked ? [...myGenres, code].slice(0, MIX.max) : myGenres.filter(id => id !== code);
    localStorage.setItem("myGenres", JSON.stringify(myGenres));
    syncGenres();
    const mine = channels.findIndex(station => station.type === "mix");
    broadcasts.delete(mine);
    if (index === mine) { program = null; render(true); }
  };
  label.append(box, " " + tr(name));
  $("genre-list").append(label);
}
syncGenres();
$("live-only").onchange = () => {
  liveOnly = $("live-only").checked;
  localStorage.setItem("liveOnly", liveOnly ? "on" : "off");
  reprogram();
};
// チャンネルの一覧の「動画の国」「動画の言語」。
for (const [select, list, value] of [[$("area-region"), REGIONS, getRegion()], [$("area-language"), LANGUAGES, getLanguage()]]) {
  for (const [code, name] of list) select.add(new Option(tr(name), code));
  select.value = value;
  select.onchange = () => { setArea($("area-region").value, $("area-language").value); reprogram(); };
}
channels.forEach((station, i) => {
  const row = document.createElement("button"), num = document.createElement("b"), name = document.createElement("span"), detail = document.createElement("small");
  row.className = "guide-row";
  num.textContent = two(i + 1);
  name.textContent = tr(station.name);
  detail.textContent = station.type === "local" ? tr("ローカルのテストパターン") : station.type === "request" ? tr("URLや検索で選んだ動画") : station.type === "mix" ? tr("選んだジャンルからランダムに放送") : tr("人気の動画からランダムに放送");
  name.append(detail); row.append(num, name);
  row.onclick = () => { setPower(true); tune(i); $("guide").close(); };
  $("station-list").append(row);
});



// ── 検索・APIキー ──
const clock = seconds => { const s = Math.round(seconds), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return (h ? h + ":" + two(m) : m) + ":" + two(s % 60); };
function listResults(found, ui) {
  ui.results.replaceChildren(...found.map(item => {
    const row = document.createElement("button"), image = document.createElement("img"), name = document.createElement("span"), detail = document.createElement("small");
    row.className = "guide-row finder-row";
    row.type = "button";
    image.alt = ""; image.loading = "lazy"; image.src = item.thumbnail;
    name.textContent = item.title;
    detail.textContent = item.credit + " ・ " + clock(item.seconds);
    name.append(detail); row.append(image, name);
    row.onclick = () => ui.pick(item);
    return row;
  }));
}
// 「検索」を開く。keyFirst：APIキーの設定（作り方の手順）を開いて、そこを見せる。
function openFinder(keyFirst = false) {
  $("key-input").value = getKey();
  $("key-status").textContent = getKey() ? "" : tr("まだ登録されていません。");
  $("key-box").open = keyFirst || !getKey();
  $("finder").showModal();
  if (!keyFirst) { $("finder-input").focus(); return; }
  $("key-box").querySelector("summary").focus();
  $("key-box").scrollIntoView({ block: "start" });
}
$("key-setup").onclick = () => openFinder(true);
$("finder-close").onclick = () => $("finder").close();
$("finder-form").onsubmit = event => { event.preventDefault(); runFinder($("finder-input").value.trim()); };
// URLや検索で選んだ動画の行き先。ふだんは CH 08 で放送する。テレビデオの「新しいテープ」では、テープに書く（ui を差し替える）。
// note：案内を書く場所、results：検索結果を並べる場所、pick：選ばれた動画を受け取る（受け取って処理を始めたら true）、found：見つかった件数の案内。
const finderUi = {
  note: $("finder-status"), results: $("finder-results"),
  pick: item => { $("finder").close(); playRequest(item); return true; },
  found: count => tr("{0}件見つかりました。選ぶと CH {1} で放送します。", count, two(REQUEST + 1))
};
// URLなら pick に渡し、言葉なら検索して結果を並べる。pick に渡して処理が始まったら true。
async function runFinder(text, ui = finderUi) {
  const note = ui.note;
  if (!text) return false;
  ui.results.replaceChildren();
  if (isShortsUrl(text)) { note.textContent = tr("ショート動画は放送しない設定です。"); return false; }
  const id = parseVideoId(text);
  if (id) {
    let picked = null;
    if (getKey()) {
      note.textContent = tr("動画を確認しています…");
      try {
        picked = await lookup(id);
        if (!picked) { note.textContent = tr("この動画は放送できません（見つからない、ほかのサイトでの再生が許可されていない、またはショート動画）。"); return false; }
      } catch (error) { console.warn("[レトロTV] 動画の情報を取得できなかったため、そのまま再生を試します。", error); }
    }
    note.textContent = "";
    return ui.pick(picked || { id, title: tr("YouTubeの動画"), credit: "YouTube", seconds: UNKNOWN_SECONDS, estimated: true });
  }
  if (/^https?:\/\//i.test(text) || /youtu\.?be/i.test(text)) { note.textContent = tr("YouTubeの動画のURLとして読み取れませんでした。動画のページのURLを貼ってください。"); return false; }
  note.textContent = tr("検索しています…");
  try {
    const found = await search(text);
    note.textContent = found.length ? ui.found(found.length) : tr("見つかりませんでした。言葉を変えて試してください。");
    listResults(found, ui);
  } catch (error) { note.textContent = explain(error); }
  return false;
}
$("key-form").onsubmit = async event => {
  event.preventDefault();
  const note = $("key-status");
  setKey($("key-input").value);
  // 取り直せるよう、まだ放送が始まっていないカテゴリーの局はそのまま、失敗表示中なら選局し直す。
  if (!getKey()) { note.textContent = tr("キーを消しました。"); }
  else {
    note.textContent = tr("確認しています…");
    try { await checkKey(); note.textContent = tr("このキーで使えます。保存しました。"); }
    catch (error) { note.textContent = explain(error); }
  }
  if (powered && gathered(channels[index]) && !program) render();
};


$("finder-open").onclick = () => openFinder(); $("guide-open").onclick = () => $("guide").showModal(); $("guide-close").onclick = () => $("guide").close();

// ── 新しいテープ（動画を選んで作る） ──
let candidate = null;
const makerUi = { note: $("tape-status"), results: $("tape-results"), pick: item => { candidate = item; $("tape-results").replaceChildren(); $("tape-status").textContent = ""; $("tape-new").hidden = false; $("tape-new-title").textContent = item.estimated ? tr("URLの動画（題名は再生すると分かります）") : item.title + " · " + item.credit; $("tape-name").value = item.estimated ? "" : cleanLabel(item.title); $("tape-name").focus(); return true; }, found: n => tr("{0}件見つかりました。選ぶとテープに書けます。", n) };
$("new-tape").onclick = () => { $("tape-new").hidden = true; $("tape-status").textContent = ""; $("tape-results").replaceChildren(); $("tape-maker").showModal(); $("tape-source").focus(); };
$("maker-close").onclick = () => $("tape-maker").close(); $("tape-name").maxLength = $("label-text").maxLength = TAPE_LIMITS.labelMax;
$("tape-form").onsubmit = e => { e.preventDefault(); $("tape-new").hidden = true; candidate = null; runFinder($("tape-source").value.trim(), makerUi); };
$("tape-new").onsubmit = e => { e.preventDefault(); if (!candidate) return; const t = addTape(candidate, $("tape-name").value); if (!t) { $("tape-status").textContent = tr("棚がいっぱいです。テープを捨ててから作ってください。"); return; } candidate = null; $("tape-source").value = ""; $("tape-maker").close(); refreshShelf(); select(t.id); say(tr("テープを作って棚に置きました。")); };

// メニューの外側を押したら閉じる（押し始めも外側だったときだけ）
for (const dialog of document.querySelectorAll("dialog")) { let out = false; const outside = e => { const b = dialog.getBoundingClientRect(); return e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom; }; dialog.addEventListener("pointerdown", e => { out = e.target === dialog && outside(e); }); dialog.addEventListener("click", e => { if (out && e.target === dialog && outside(e)) dialog.close(); out = false; }); }

// ── 歩く（マウスで見回す） ──
function paintAim(pick, text) {
  const t = pick?.thing, tape = pick?.id === "tape", keys = []; let name = text; if (tape && !name) name = tr("空のテープ"); if (pick?.id === "screen") name = tr("テレビの画面（近くで見る）");
  if (name) { if (tape) keys.push([tr("クリック"), tr("つかむ")]); else { keys.push([tr("クリック"), t?.slide || t?.hinge ? tr("開け閉め") : tr("使う")]); if (t?.move) keys.push([tr("右クリック"), tr("つかむ")]); if (t?.stow || t?.id?.startsWith("mikan")) keys.push(["X", tr("片付ける")]); } }
  const key = name + keys.join(); if ($("aim").dataset.key === key) return; $("aim").dataset.key = key; $("aim").classList.toggle("on", Boolean(name)); $("aim-name").textContent = name || ""; $("aim-keys").replaceChildren(...keys.flatMap(([k, v]) => { const b = document.createElement("kbd"); b.textContent = k; return [b, document.createTextNode(v)]; }));
}
stage.hooks.walking = on => { document.body.classList.toggle("walking", on); $("aim").hidden = !on; $("walk").setAttribute("aria-pressed", on); if (on) { for (const d of document.querySelectorAll(".drawer")) d.hidden = true; select(null); $("tip").hidden = true; } else { document.body.classList.remove("idle"); wake(); } $("aim").dataset.key = ""; };
$("walk").onclick = () => { if (stage.canLock) stage.setWalking(true); else { stage.visit(stage.here); toast(tr("左下の丸で歩き、画面をなぞって見回す")); } }; $("walk").hidden = false;
let roomTimer; stage.hooks.room = id => { const r = ROOM[id]; $("room-name").textContent = tr(r.name); $("room-name").classList.add("on"); clearTimeout(roomTimer); roomTimer = setTimeout(() => $("room-name").classList.remove("on"), 1600); paintPlan(); };
// 触って使う画面では、左下の丸で歩く
if (matchMedia("(pointer: coarse)").matches) { document.body.classList.add("touch"); const s = $("stick"), k = s.firstElementChild; s.hidden = false; let id = null; const move = e => { const b = s.getBoundingClientRect(), x = (e.clientX - b.left) / b.width * 2 - 1, y = (e.clientY - b.top) / b.height * 2 - 1, l = Math.max(1, Math.hypot(x, y)); stage.stick.x = x / l; stage.stick.y = -y / l; k.style.transform = `translate(${x / l * 34}px,${y / l * 34}px)`; }; s.addEventListener("pointerdown", e => { id = e.pointerId; s.setPointerCapture(id); if (!stage.free) stage.visit(stage.here); move(e); e.stopPropagation(); }); s.addEventListener("pointermove", e => { if (e.pointerId === id) { move(e); e.stopPropagation(); } }); const up = () => { id = null; stage.stick.x = stage.stick.y = 0; k.style.transform = ""; }; s.addEventListener("pointerup", up); s.addEventListener("pointercancel", up); }

// ── 間取り図（押した部屋へ行く） ──
{ const S = 26, w = 11 * S, h = 11 * S, NS = "http://www.w3.org/2000/svg", svg = $("plan"); svg.setAttribute("viewBox", `-2 -2 ${w + 4} ${h + 4}`); for (const r of ROOMS) { const g = document.createElementNS(NS, "g"), b = document.createElementNS(NS, "rect"), x = (11 - r.a[1]) * S, y = (10 - r.b[1]) * S, W = (r.a[1] - r.a[0]) * S, H = (r.b[1] - r.b[0]) * S; Object.entries({ x, y, width: W, height: H }).forEach(([k, v]) => b.setAttribute(k, v)); g.append(b); g.dataset.room = r.id; const go2 = !["toko", "oshiZ", "oshiN"].includes(r.id); if (go2) { const t = document.createElementNS(NS, "text"); t.setAttribute("x", x + W / 2); t.setAttribute("y", y + H / 2 + 4); t.textContent = tr(r.name); if (W < 40) t.setAttribute("font-size", 9); g.append(t); g.setAttribute("tabindex", 0); g.setAttribute("role", "button"); g.setAttribute("aria-label", tr(r.name)); const act = () => { drawer("places", false); stage.visit(r.id); }; g.onclick = act; g.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); act(); } }; } else g.classList.add("closet"); svg.append(g); } }
function paintPlan() { for (const g of $("plan").querySelectorAll("g")) g.classList.toggle("here", g.dataset.room === stage.here); } paintPlan();

// ── 片付け ──
function paintTidy() { $("tidy-list").replaceChildren(...stage.placing.stowList().map(t => { const b = document.createElement("button"), away = stage.placing.isStowed(t); b.type = "button"; b.setAttribute("aria-pressed", !away); b.textContent = tr(t.stow.name); b.onclick = () => { stage.placing.stow(t.id, !away); setTimeout(paintTidy, 330); }; return b; })); }
$("tidy-open").addEventListener("click", paintTidy); stage.hooks.stowed = () => { stage.setWalking(false); paintTidy(); drawer("tidy", true); }; stage.hooks.tidied = t => { toast(locale === "en" ? tr(t.stow.name) + " put away" : t.stow.name + "を片付けた"); setTimeout(paintTidy, 330); };
$("tidy-season").onclick = () => { stage.placing.bySeason(); setTimeout(paintTidy, 60); toast(tr("季節に合わせて入れ替えた")); }; $("tidy-all").onclick = () => { stage.placing.allOut(); setTimeout(paintTidy, 60); };

// ── 歩き心地の設定 ──
for (const [id, key, start, apply] of [["feel-speed", "lookSpeed", 100, v => { stage.feel.speed = v / 100; }], ["feel-fov", "fov", 62, v => { stage.feel.fov = v; if (stage.free) stage.setFov(v); }]]) { const v = Number(localStorage.getItem(key) ?? start); $(id).value = Number.isFinite(v) ? v : start; apply(Number($(id).value)); $(id).oninput = () => { keep(key, $(id).value); apply(Number($(id).value)); }; }
$("feel-bob").checked = localStorage.getItem("bob") !== "off"; stage.feel.bob = $("feel-bob").checked; $("feel-bob").onchange = () => { keep("bob", $("feel-bob").checked ? "on" : "off"); stage.feel.bob = $("feel-bob").checked; };

// ── 起動 ──
initPicture(crt); setVolume(volume, false); stage.tv.setLed(true); refreshShelf(); loadLabelArt().then(refreshShelf);
go(["room", "tv", "screen", "shelf", "window"].includes(localStorage.getItem("view")) ? localStorage.getItem("view") : "room"); render();
{ // 光の計算が済むまで進み具合を見せ、「はじめる」で音と操作を始める
  const timer = setInterval(() => { const p = stage.light.ready ? 1 : stage.light.progress; $("start-bar").style.transform = `scaleX(${p})`; if (p < 1) return; clearInterval(timer); $("start").classList.add("ready"); $("start-go").disabled = $("start-tv").disabled = false; $("start-go").focus({ preventScroll: true }); }, 120);
  const begin = walk => { if (started.on) return; started.on = true; stage.light.calm(); stage.audio.start(); stage.refreshSounds(); $("start").classList.add("gone"); document.body.classList.remove("starting"); setTimeout(() => { $("start").hidden = true; }, 700); wake(); if (walk) { stage.visit("cha"); if (stage.canLock) stage.setWalking(true); } else go("tv"); };
  $("start-go").onclick = () => begin(true); $("start-tv").onclick = () => begin(false); globalThis.__begin = begin;
}
globalThis.__retro = { stage, crt, state: () => ({ index, powered, volume, view: stage.view, program, video: { ...video }, deck: deckTape?.id ?? null, tuning, mode: crt.uniforms.mode.value, snow: crt.uniforms.snowMix.value, osd: crt.texts(), tapes: allTapes() }) }; // 動作確認用
