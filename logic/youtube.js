// YouTubeの公式の窓口（YouTube Data API v3）から、カテゴリー別の人気動画・検索結果・動画の情報を取ってくる。
// 利用者が自分で作ったAPIキーを使う。キーはこのブラウザーの中（localStorage）だけに保存する。
import { tr } from "./i18n.js";

const SETTINGS = {
  endpoint: "https://www.googleapis.com/youtube/v3/",
  viewerRegion: "JP",    // 見る人のいる国。その国で見られない動画を番組から外すのに使う
  defaultRegion: "JP",   // 「動画の国」の最初の値（どの国の人気・検索結果を使うか）
  defaultLanguage: "ja", // 「動画の言語」の最初の値
  poolHours: 6,          // カテゴリーごとの番組候補を覚えておく時間。この間は問い合わせをしない（回数の節約）
  poolSize: 50,          // 人気動画を一度に取る本数（上限50）
  searchSize: 20,        // 検索結果の本数
  minSeconds: 61,        // カテゴリーの局で、これより短い動画は番組にしない
  shortSeconds: 60,      // これ以下の長さの動画はショート動画とみなして、検索やURLでも放送しない
  shortTallSeconds: 180, // 縦長（または正方形）で、これ以下の長さの動画もショート動画とみなす
  aspectProbe: 720,      // 縦横比を調べるために問い合わせに付ける高さ（映像の大きさには影響しない）
  maxSeconds: 4 * 3600,  // これより長い動画は番組にしない
  livePoolHours: 2,      // ライブ配信の番組候補を覚えておく時間。配信は終わるので短め（検索は1日100回までなので短くしすぎない）
  liveSlotSeconds: 1800  // ライブ配信1本の持ち時間（秒）。局を離れてこれより長くたつと、戻ったとき次の配信になる
};
const KEY_NAME = "apiKey";

// 「チャンネル」の一覧で選べる「動画の国」と「動画の言語」。国はその国の人気・検索結果を使う。言語は検索で優先し、別の言語と登録された動画を外す。
export const REGIONS = [["JP", "日本"], ["US", "アメリカ"], ["GB", "イギリス"], ["KR", "韓国"], ["TW", "台湾"], ["FR", "フランス"], ["DE", "ドイツ"], ["ES", "スペイン"], ["BR", "ブラジル"], ["IN", "インド"]];
export const LANGUAGES = [["", "指定なし"], ["ja", "日本語"], ["en", "英語"], ["ko", "韓国語"], ["zh-Hant", "中国語（繁体字）"], ["zh-Hans", "中国語（簡体字）"], ["es", "スペイン語"], ["fr", "フランス語"], ["de", "ドイツ語"], ["pt", "ポルトガル語"], ["hi", "ヒンディー語"]];
const pick = (list, value, fallback) => list.some(([code]) => code === value) ? value : fallback;
export const getRegion = () => pick(REGIONS, localStorage.getItem("region"), SETTINGS.defaultRegion);
export const getLanguage = () => pick(LANGUAGES, localStorage.getItem("language"), SETTINGS.defaultLanguage);
export function setArea(region, language) {
  localStorage.setItem("region", pick(REGIONS, region, SETTINGS.defaultRegion));
  localStorage.setItem("language", pick(LANGUAGES, language, SETTINGS.defaultLanguage));
}
// 動画に登録された言語が、選んだ言語と違うかどうか。登録のない動画は「違う」としない（外しすぎを防ぐ）。
function otherLanguage(item) {
  const want = getLanguage().split("-")[0].toLowerCase();
  const declared = String(item.snippet?.defaultAudioLanguage || item.snippet?.defaultLanguage || "").toLowerCase();
  return Boolean(want && declared && declared.split("-")[0] !== want);
}

export class ApiError extends Error {
  constructor(reason, message) { super(message); this.reason = reason; }
}

export const getKey = () => localStorage.getItem(KEY_NAME) || "";
export function setKey(value) {
  const key = value.trim();
  if (key) localStorage.setItem(KEY_NAME, key); else localStorage.removeItem(KEY_NAME);
  // キーが変わったら、覚えていた番組候補は使わない。
  for (const name of Object.keys(localStorage)) if (name.startsWith("pool")) localStorage.removeItem(name);
}

async function call(path, params) {
  const key = getKey();
  if (!key) throw new ApiError("noKey", "APIキーが設定されていません");
  let response;
  try { response = await fetch(SETTINGS.endpoint + path + "?" + new URLSearchParams({ ...params, key })); }
  catch (error) { throw new ApiError("network", String(error?.message || error)); }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = data?.error?.errors?.[0]?.reason || "http" + response.status;
    console.warn("[レトロTV] YouTubeへの問い合わせに失敗しました：" + path + " " + response.status + " " + detail + " " + (data?.error?.message || ""));
    throw new ApiError(/API key not valid/i.test(data?.error?.message || "") ? "keyInvalid" : detail, data?.error?.message || "HTTP " + response.status);
  }
  return data;
}

// 利用者に見せる説明。
export function explain(error) {
  const reason = error?.reason;
  if (reason === "noKey") return tr("APIキーが未設定です。「検索」の中の「APIキーの設定」で登録してください。");
  if (reason === "keyInvalid") return tr("APIキーが正しくありません。「検索」の中の「APIキーの設定」で入れ直してください。");
  if (reason === "quotaExceeded" || reason === "rateLimitExceeded") return tr("今日の問い合わせ回数の上限に達しました。日本時間の夕方ごろ（太平洋時間の0時）に戻ります。URLの貼り付けは使えます。");
  if (reason === "accessNotConfigured" || reason === "forbidden") return tr("このAPIキーではYouTube Data API v3が使えません。Googleの画面でAPIを「有効」にしたか確認してください。");
  if (reason === "network") return tr("YouTubeに接続できませんでした。通信を確認してください。");
  if (reason === "empty") return tr("放送できる動画が見つかりませんでした。「チャンネル」の設定（ライブ配信だけ・国・言語・外す言葉）をゆるめると見つかることがあります。");
  return tr("YouTubeへの問い合わせに失敗しました（{0}）。", reason || tr("不明"));
}

// "PT1H2M3S" のような長さの表記を秒に直す。
export function parseDuration(text) {
  const match = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(text || "");
  if (!match) return 0;
  return (+match[1] || 0) * 86400 + (+match[2] || 0) * 3600 + (+match[3] || 0) * 60 + (+match[4] || 0);
}

// ショート動画かどうか。YouTubeの窓口には「ショート」の印がないため、長さ・縦横比・#shorts の表記から判断する。
function isShort(item, seconds) {
  if (seconds <= SETTINGS.shortSeconds) return true;
  const text = [item.snippet?.title, item.snippet?.description, ...(item.snippet?.tags || [])].join(" ");
  if (/#\s*shorts?\b/i.test(text)) return true;
  const width = Number(item.player?.embedWidth), height = Number(item.player?.embedHeight);
  return width > 0 && height > 0 && width <= height && seconds <= SETTINGS.shortTallSeconds;
}

// 問い合わせ結果の1件を番組にする。埋め込めない・生放送・ショート動画・長さが範囲外のものは null。
// wantLive：ライブ配信だけを番組にする（配信中のものだけ。長さは決まっていないので持ち時間を入れる）。
function toProgram(item, strict = true, wantLive = false, forStation = strict) {
  const id = typeof item.id === "string" ? item.id : item.id?.videoId;
  const seconds = parseDuration(item.contentDetails?.duration);
  if (!id || item.status?.embeddable === false) return null;
  const live = item.snippet?.liveBroadcastContent;
  if (wantLive ? live !== "live" : live && live !== "none") return null;
  const rule = item.contentDetails?.regionRestriction;
  if (rule?.blocked?.includes(SETTINGS.viewerRegion) || (rule?.allowed && !rule.allowed.includes(SETTINGS.viewerRegion))) return null;
  if (forStation && otherLanguage(item)) return null;  // 局の番組だけ。URLで指定したライブ配信は言語で外さない
  if (wantLive) return { id, title: item.snippet?.title || tr("YouTubeのライブ配信"), credit: item.snippet?.channelTitle || "YouTube",
    seconds: SETTINGS.liveSlotSeconds, live: true, thumbnail: item.snippet?.thumbnails?.default?.url || "" };
  if (!(seconds > 0) || isShort(item, seconds)) return null;
  if (strict && (seconds < SETTINGS.minSeconds || seconds > SETTINGS.maxSeconds)) return null;
  return { id, title: item.snippet?.title || tr("YouTubeの動画"), credit: item.snippet?.channelTitle || "YouTube", seconds,
    thumbnail: item.snippet?.thumbnails?.default?.url || "" };
}

async function details(ids, strict, wantLive = false, forStation = strict) {
  if (!ids.length) return [];
  const data = await call("videos", { part: "snippet,contentDetails,status,player", maxHeight: SETTINGS.aspectProbe, id: ids.join(","), maxResults: 50 });
  const found = new Map((data.items || []).map(item => [item.id, toProgram(item, strict, wantLive, forStation)]));
  return ids.map(id => found.get(id)).filter(Boolean);
}

// 言葉で検索する（1日100回まで）。結果は検索順。
// wantLive：いま配信中のライブ配信だけを探す（言葉は空でもよい）。
// forStation：局の番組候補として探す（選んだ言語と違う動画を外す）。
export async function search(words, categoryId, wantLive = false, forStation = wantLive) {
  const params = { part: "snippet", type: "video", videoEmbeddable: "true", regionCode: getRegion(),
    safeSearch: "moderate", maxResults: wantLive ? SETTINGS.poolSize : SETTINGS.searchSize };
  if (getLanguage()) params.relevanceLanguage = getLanguage();
  if (words) params.q = words;
  if (categoryId) params.videoCategoryId = categoryId;
  if (wantLive) params.eventType = "live";
  const data = await call("search", params);
  return details((data.items || []).map(item => item.id?.videoId).filter(Boolean), false, wantLive, forStation);
}

// 動画1本の情報を取る。見つからない・埋め込めない場合は null。
export async function lookup(id) {
  // URLで指定した動画は、応答の配信状態に合わせて変換する。
  const data = await call("videos", { part: "snippet,contentDetails,status,player", maxHeight: SETTINGS.aspectProbe, id, maxResults: 1 });
  const item = (data.items || []).find(item => item.id === id);
  return item ? toProgram(item, false, item.snippet?.liveBroadcastContent === "live", false) : null;
}

// カテゴリーの番組候補。まず人気動画の一覧（軽い問い合わせ）を使い、取れないカテゴリーは検索で補う。
// 局の番組候補。channel.categoryIds（複数のジャンル）があれば、それぞれの候補を混ぜる。
// blockWords：題名か投稿者名にこの言葉を含む動画を外す（保存してある候補にも毎回掛ける）。
export async function categoryPool(channel, wantLive = false, blockWords = []) {
  const ids = channel.categoryIds || [channel.categoryId];
  const lists = await Promise.all(ids.map(categoryId => onePool({ ...channel, categoryId }, wantLive).catch(error => {
    if (error?.reason === "empty" && ids.length > 1) return [];  // ほかのジャンルに候補があれば続ける
    throw error;
  })));
  const words = blockWords.map(word => word.toLowerCase()).filter(Boolean), seen = new Set();
  const programs = lists.flat().filter(program => {
    if (seen.has(program.id)) return false;
    seen.add(program.id);
    const text = (program.title + " " + program.credit).toLowerCase();
    return !words.some(word => text.includes(word));
  });
  if (!programs.length) throw new ApiError("empty", "放送できる動画が見つかりませんでした");
  return programs;
}

// ジャンル1つ分の番組候補。wantLive：ライブ配信だけにする設定。配信中のものを検索で集める。
async function onePool(channel, wantLive) {
  // 言語が日本語か指定なしのときは query、それ以外は queryOther（あれば）の言葉で探す。
  const words = (["", "ja"].includes(getLanguage()) ? channel.query : channel.queryOther || channel.query) || "";
  const name = (wantLive ? "pool3live:" : "pool3:") + getRegion() + ":" + getLanguage() + ":" + channel.categoryId + ":" + words;
  try {
    const saved = JSON.parse(localStorage.getItem(name) || "null");
    if (saved && Date.now() - saved.at < (wantLive ? SETTINGS.livePoolHours : SETTINGS.poolHours) * 3600e3 && saved.programs?.length) return saved.programs;
  } catch { /* 壊れた記録は使わず取り直す */ }
  let programs = [];
  if (wantLive) programs = await search(words, channel.categoryId, true);
  else if (!words) {
    try {
      const data = await call("videos", { part: "snippet,contentDetails,status,player", maxHeight: SETTINGS.aspectProbe, chart: "mostPopular",
        regionCode: getRegion(), videoCategoryId: channel.categoryId, maxResults: SETTINGS.poolSize });
      programs = (data.items || []).map(item => toProgram(item)).filter(Boolean);
    } catch (error) {
      // このカテゴリーに人気一覧がない場合だけ検索に切り替える。ほかの失敗はそのまま伝える。
      if (!["videoChartNotFound", "notFound", "badRequest", "invalidVideoCategoryId"].includes(error.reason)) throw error;
    }
  }
  if (!programs.length && !wantLive) {
    const found = await search(words || channel.name, channel.categoryId, false, true);
    programs = found.filter(program => program.seconds >= SETTINGS.minSeconds && program.seconds <= SETTINGS.maxSeconds);
  }
  if (!programs.length) throw new ApiError("empty", "放送できる動画が見つかりませんでした");
  try { localStorage.setItem(name, JSON.stringify({ at: Date.now(), programs })); }
  catch (error) { console.warn("[レトロTV] 番組候補を保存できませんでした。", error); }
  return programs;
}

// キーが使えるか確かめる（軽い問い合わせを1回）。
export async function checkKey() {
  await call("videos", { part: "id", chart: "mostPopular", regionCode: getRegion(), maxResults: 1 });
}

// 貼り付けられた文字がショート動画のURL（…/shorts/…）かどうか。
export const isShortsUrl = text => /youtube\.com\/shorts\//i.test(text);

// 貼り付けられた文字から動画IDを取り出す。YouTubeのURLか、11文字のIDそのもの。違えば null。
export function parseVideoId(text) {
  const value = text.trim();
  if (/^[\w-]{11}$/.test(value)) return value;
  let url;
  try { url = new URL(/^https?:\/\//i.test(value) ? value : "https://" + value); } catch { return null; }
  const host = url.hostname.replace(/^(www|m|music)\./, "");
  let id = null;
  if (host === "youtu.be") id = url.pathname.split("/")[1];
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    const parts = url.pathname.split("/");
    id = parts[1] === "watch" ? url.searchParams.get("v") : ["shorts", "embed", "live", "v"].includes(parts[1]) ? parts[2] : null;
  }
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}
