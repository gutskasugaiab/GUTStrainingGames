/**
 * ミニゲーム一覧データ
 *
 * 新しいゲームを追加するときは、この配列（GAMES_DATA）に
 * オブジェクトを1件追加するだけで自動的にトップページに反映されます。
 *
 * 各プロパティの意味:
 * - id:         一意の識別子（英数字・ハイフン推奨。URL共有やお気に入り保存に使用）
 * - title:      ゲーム名
 * - description: ひとこと説明文
 * - category:   カテゴリ（例: "アクション", "パズル", "反射神経", "カジュアル"）
 * - tags:       検索用のタグ配列
 * - playTime:   プレイ時間の目安
 * - controls:   操作方法の説明（プレイ画面の下部に表示）
 * - path:       ゲームのHTMLファイルへの相対パス
 * - thumbnail:  サムネイル画像パス（未指定なら下の icon + gradient を自動表示）
 * - icon:       サムネイル画像がないときに表示する絵文字アイコン
 * - gradient:   サムネイル背景グラデーション
 * - isNew:      true にすると「NEW」バッジを表示
 */
window.GAMES_DATA = [
  {
    id: "block-game",
    title: "ブロック積み上げゲーム",
    description: "スライドするブロックをタイミングよく落として高く積み上げる3Dタワーゲーム。ぴったり重なるとPERFECT！",
    category: "アクション",
    tags: ["3D", "タイミング", "スコアアタック", "Three.js"],
    playTime: "1〜3分",
    controls: "クリック / タップ、または Space / Enter キーで落とす（R キーでリスタート）",
    path: "games/block-game/index.html",
    thumbnail: "images/block-game.png",
    icon: "🧱",
    gradient: "linear-gradient(135deg, #0b7285 0%, #15aabf 50%, #e8590c 100%)",
    isNew: true,
  },
  {
    id: "coin-game",
    title: "コインぶっしゃー",
    description: "夜のゲーセン気分で遊べる3Dコインプッシャー。二段プッシャーでコインを押し出し、ルーレットでFEVER大放出を狙おう！",
    category: "アーケード",
    tags: ["3D", "コイン落とし", "物理演算", "スロット"],
    playTime: "3〜10分",
    controls: "マウス移動 / なぞりで狙い、クリック / タップ / Space キーで発射（← → キーでも移動）",
    path: "games/coin-game/index.html",
    thumbnail: "images/coin-game.png",
    icon: "🪙",
    gradient: "linear-gradient(135deg, #131a3d 0%, #be185d 55%, #f59e0b 100%)",
    isNew: true,
  },
  {
    id: "rice-game",
    title: "米",
    description: "お米の計量からクルクル研ぎ、水加減、炊飯までを体験する3D炊飯ゲーム。目指せ「元気モリモリご飯パワー」100%！",
    category: "シミュレーション",
    tags: ["3D", "料理", "タイミング", "お米"],
    playTime: "1〜2分",
    controls: "ゲージはクリック / タップでストップ、研ぐときは画面をクルクルなぞる",
    path: "games/rice-game/index.html",
    thumbnail: "images/rice-game.png",
    icon: "🍚",
    gradient: "linear-gradient(135deg, #5c3a1e 0%, #b45309 55%, #f59e0b 100%)",
    isNew: true,
  },
  {
    id: "meteor-japan",
    title: "避けて日本列島2000",
    description: "太平洋の上を日本列島がつるっと滑る！降り注ぐ隕石や流星群、追尾する巨大隕石をよけてスレスレコンボを狙う3D回避アクション。",
    category: "アクション",
    tags: ["3D", "回避", "スコアアタック", "Three.js"],
    playTime: "2〜5分",
    controls: "ドラッグ / スワイプ（または WASD / 矢印キー）で移動、Space / Enter / ホイールで一時停止",
    path: "games/meteor-japan/index.html",
    thumbnail: "images/meteor-japan.png",
    icon: "☄️",
    gradient: "linear-gradient(135deg, #1d4ed8 0%, #6d28d9 55%, #f97316 100%)",
    isNew: true,
  },
  {
    id: "picking-up-trash",
    title: "ゴミ拾い",
    description: "ペンギンになって日没までに無人島のゴミを拾い集める3Dスコアアタック！ゴミを捨てて島をきれいにするほど花が咲いていきます。",
    category: "カジュアル",
    tags: ["3D", "ペンギン", "スコアアタック", "Three.js"],
    playTime: "約4分",
    controls: "WASD: 移動 ／ E長押し: 拾う ／ Space: ジャンプ ／ Shift: ダッシュ ／ ドラッグ: 視点回転",
    path: "games/picking-up-trash/index.html",
    thumbnail: "images/picking-up-trash.png",
    icon: "🐧",
    gradient: "linear-gradient(135deg, #0284c7 0%, #10b981 55%, #f59e0b 100%)",
    isNew: true,
  },
  {
    id: "train-survival",
    title: "電車耐え。",
    description: "満員電車の激しい揺れや急ブレーキに耐え続ける3Dバランスサバイバル！微動バランスと緊急つり革ホールドで宇宙の果ての駅を目指せ！",
    category: "アクション",
    tags: ["3D", "バランス", "サバイバル", "Three.js"],
    playTime: "1〜3分",
    controls: "← → キー（または画面ボタン）でバランス調整、↑ キーでつり革につかまる（Enter で開始）",
    path: "games/train-survival/index.html",
    thumbnail: "images/train-survival.png",
    icon: "🚃",
    gradient: "linear-gradient(135deg, #0f172a 0%, #3b82f6 55%, #a855f7 100%)",
    isNew: true,
  },
];
