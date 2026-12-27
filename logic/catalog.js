// 局の一覧。category の局は、YouTubeのそのカテゴリーの人気動画からランダムに放送する（取得は youtube.js）。
// categoryId はYouTubeの動画カテゴリー番号。query を書いた局は、人気一覧の代わりにその言葉の検索結果を使う。
// queryOther は「動画の言語」が日本語・指定なし以外のときに使う言葉。
// TODO: カテゴリー番号は一般に知られている値で、公式資料の一覧では未確認。実際のAPIキーで各局が意図どおりの内容になるか確かめる。
// type が "mix" の局（マイチャンネル）は、利用者が「チャンネル」の一覧で選んだジャンル（下の GENRES から3つまで）を混ぜて放送する。
// lists：APIキーがないときに流す公式チャンネル（番号, 名前）。番号は 2026-12-27 に YouTube のページで確かめた。
// 局を増減しても、選局盤の数字は tv.js が局の数に合わせて作る。
export const channels = [
  { name: "試験放送", type: "local" },
  { name: "音楽", type: "category", categoryId: "10", lists: [["UC9zY_E8mcAo_Oq772LEZq8Q", "THE FIRST TAKE"]] },
  { name: "ニュース", type: "category", categoryId: "25", lists: [["UCGCZAYq5Xxojl_tSXcVJhiQ", "ANNnewsCH"]] },
  { name: "ゲーム", type: "category", categoryId: "20", lists: [["UCkH3CcMfqww9RsZvPRPkAJA", "Nintendo 公式チャンネル"]] },
  { name: "アニメ", type: "category", categoryId: "1", query: "アニメ", queryOther: "anime", lists: [["UC7wu64jFsV02bbu6UHUd7JA", "ガンダムチャンネル"]] },
  { name: "スポーツ", type: "category", categoryId: "17", lists: [["UC0v-pxTo1XamIDE-f__Ad0Q", "パ・リーグTV"]] },
  { name: "マイチャンネル", type: "mix", lists: [["UC9zY_E8mcAo_Oq772LEZq8Q", "THE FIRST TAKE"], ["UCkH3CcMfqww9RsZvPRPkAJA", "Nintendo 公式チャンネル"], ["UC7wu64jFsV02bbu6UHUd7JA", "ガンダムチャンネル"], ["UC0v-pxTo1XamIDE-f__Ad0Q", "パ・リーグTV"]] },
  { name: "リクエスト", type: "request" }
];

// マイチャンネルで選べるジャンル（YouTubeの動画カテゴリー番号と名前）。専用の局があるもの（音楽・ニュース・ゲーム・アニメ・スポーツ）は入れていない。
// TODO: カテゴリー番号は一般に知られている値で、公式資料の一覧では未確認。
export const GENRES = [["24", "エンターテイメント"], ["23", "コメディ"], ["22", "ブログ・人物"], ["26", "ハウツーとスタイル"], ["19", "旅行とイベント"], ["15", "ペットと動物"], ["28", "科学と技術"], ["27", "教育"], ["2", "自動車"]];
export const MIX = {
  max: 3,                        // 選べるジャンルの数の上限
  initial: ["24", "23", "22"],   // 最初に選ばれているジャンル
  initialBlock: ""               // 「外す言葉」の最初の値（未入力）
};

// 並べ替えた新しい一覧を返す。previousId の番組が先頭に来ないようにする。
export function shuffled(programs, previousId) {
  const remaining = [...programs];
  const order = [];
  while (remaining.length) {
    const choices = !order.length && remaining.length > 1
      ? remaining.filter(p => p.id !== previousId) : remaining;
    const pick = choices[Math.floor(Math.random() * choices.length)];
    order.push(pick);
    remaining.splice(remaining.indexOf(pick), 1);
  }
  return order;
}
