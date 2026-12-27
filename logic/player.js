import { tr } from "./i18n.js";
const youtube = "https://www.youtube.com";
let active;

function send(data) {
  active?.frame.contentWindow?.postMessage(JSON.stringify({ ...data, id: "retro-player", channel: "widget" }), youtube);
}
function command(func, args = []) { send({ event: "command", func, args }); }

export function stopPlayer() {
  if (!active) return;
  clearInterval(active.handshake);
  clearTimeout(active.timeout);
  active.frame.remove();
  active = null;
}
export function setPlayerVolume(volume) {
  if (!active) return;
  active.volume = volume;
  if (active.ready) command("setVolume", [volume]);
}

// 再生リストの次（-1 なら前）の動画へ
export function nextInList(step = 1) { if (active?.ready) command(step < 0 ? "previousVideo" : "nextVideo"); }

export function playerPosition() {
  if (!active || !Number.isFinite(active.position)) return null;
  const elapsed = active.state === 1 ? (performance.now() - active.sampledAt) * active.rate / 1000 : 0;
  return active.position + elapsed;
}

// 再生位置を seconds 秒だけ進める（負の値で戻す）。動かせたら true。
export function seekPlayer(seconds) {
  const position = playerPosition();
  if (position === null || !active.ready) return false;
  const target = Math.max(0, position + seconds);
  command("seekTo", [target, true]);
  active.position = target;
  active.sampledAt = performance.now();
  return true;
}

export function startPlayer(socket, program, volume, { offset, notify, ended, failed, ready, playing, info }) {
  stopPlayer();
  const frame = document.createElement("iframe");
  frame.title = "YouTube · " + program.title;
  frame.allow = "autoplay; encrypted-media; fullscreen; picture-in-picture";
  frame.allowFullscreen = true;
  frame.referrerPolicy = "strict-origin-when-cross-origin";
  const query = new URLSearchParams({ enablejsapi: "1", origin: location.origin, controls: "0", rel: "0", playsinline: "1", autoplay: "0" }); if (program.list) { query.set("listType", "playlist"); query.set("list", program.list); query.set("index", String(program.at || 0)); }
  if (!program.live && !program.list) query.set("start", String(Math.floor(offset)));  // ライブ配信は今の放送位置から
  frame.src = youtube + "/embed/" + (program.list ? "videoseries" : program.id) + "?" + query;
  active = { frame, volume, notify, ended, failed, onReady: ready, onPlaying: playing, onInfo: info, ready: false, state: -1, rate: 1, position: null };
  socket.replaceChildren(frame);
  active.handshake = setInterval(() => send({ event: "listening" }), 300);
  active.timeout = setTimeout(() => {
    clearInterval(active?.handshake);
    notify(tr("接続を確認してください。次の番組か「YouTubeで見る」も選べます。"));
    failed?.("12秒待っても接続できない");
  }, 12000);
  // 遅い回線でタイムアウト後にフレームが届いた場合も再接続する。
  frame.addEventListener("load", () => {
    if (frame === active?.frame && !active.ready) send({ event: "listening" });
  });
}

window.addEventListener("message", event => {
  if (!active || event.origin !== youtube || event.source !== active.frame.contentWindow) return;
  let data;
  try { data = typeof event.data === "string" ? JSON.parse(event.data) : event.data; } catch { return; }
  if (!data) return;
  if ((data.event === "onReady" || data.event === "initialDelivery") && !active.ready) {
    active.ready = true;
    clearInterval(active.handshake); clearTimeout(active.timeout);
    command("addEventListener", ["onError"]);
    command("addEventListener", ["onStateChange"]);
    command("setVolume", [active.volume]);
    active.onReady?.();
    active.notify(tr("映像の ▶ で再生できます。"));
    const box = active.frame.getBoundingClientRect();
    const visibleWidth = Math.max(0, Math.min(innerWidth, box.right) - Math.max(0, box.left));
    const visibleHeight = Math.max(0, Math.min(innerHeight, box.bottom) - Math.max(0, box.top));
    if (!document.hidden && visibleWidth * visibleHeight > box.width * box.height / 2) command("playVideo");
  }
  if (data.event === "infoDelivery" && data.info) {
    if (Number.isFinite(data.info.currentTime) && data.info.currentTime >= 0) {
      active.position = data.info.currentTime;
      active.sampledAt = performance.now();
    }
    if (Number.isFinite(data.info.playbackRate)) active.rate = data.info.playbackRate;
    if (data.info.duration > 0 || data.info.videoData?.title) active.onInfo?.({ duration: Number(data.info.duration) || 0, title: data.info.videoData?.title, author: data.info.videoData?.author, id: data.info.videoData?.video_id });
  }
  if (data.event === "onStateChange") {
    active.position = playerPosition();
    active.sampledAt = performance.now();
    active.state = data.info;
    if (data.info === 1) { active.notify(""); active.onPlaying?.(); }
    if (data.info === 0) active.ended();
  }
  if (data.event === "onError") {
    clearInterval(active.handshake); clearTimeout(active.timeout);
    active.notify(tr("この番組は埋め込みで再生できません（{0}）。", String(data.info)));
    active.failed?.("YouTubeのエラー " + String(data.info));
  }
});
