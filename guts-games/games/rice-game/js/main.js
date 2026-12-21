// お米を研いで炊くゲーム v5 (three.js r147 / file:// で開ける)
// v5の変更点:
//   1. 蛇口の下に置いた釜を少し前へ (蛇口の真下より手前寄り)。
//      水流は釜の後ろ寄りに落ちるが、必ず釜の中に入る
//   2. 研ぎを途中でやめても釜を動かせる。行程の順番は自由:
//      蓋を開けて釜を出したら、あとは好きな順番で何度でも
//      お米を入れる/水を入れる/研ぐ/水を捨てる/運ぶ ができる。
//      ゲートは「蓋を開けないと釜が出ない」「釜をセットしないと
//      スイッチで炊けない」「外へ持ち出すと別エンディング」だけ。
//      研ぎの途中で釜を運ぶと、未採点の研ぎの蓄積はリセットされる
//   3. 背景はシンプルな黒。置く物はテーブル・流し(蛇口付き)・
//      炊飯器・米袋・研ぎ道具・釜・ペンギンだけに最小化した
// v4から引き継いだ仕様:
//   - 研ぐときは道具(木のしゃもじ)を使う。道具なしでは研げない。
//     道具を離すと元の置き場所へ戻り、1回転以上で採点 (10段階)
//   - 釜の中身(お米と水)は釜の内側に見える。最大を超えるとこぼれる
//   - 水を捨てるとき、水がなくなっても傾け続けるとお米が捨てられる
//   - 米袋の注ぎ口は釜の真ん中の真上、米はまっすぐ下に落ちる
//   - 釜は持って運ぶ。炊飯スイッチは釜がセットされたときだけ有効
//   - 炊飯器モデル: "Rice Cooker" by vinish.dev (CC BY 4.0)
// シームレス仕様: 画面下の文字・ボタンは無し。操作は3Dの物そのもの。
//   数値(お米g/水L)は釜の上の浮遊ラベル、今使える物は光るマーカーで示す。
// 素材: Kenney Furniture Kit + Cooking Assets by MilkAndBanana (どちらも CC0)
//       炊飯器のみ vinish.dev (CC BY 4.0, クレジットは結果画面とREADMEに記載)
(function () {
  'use strict';
  function el(id) { return document.getElementById(id); }
  var resultEl = el('result'), resultTextEl = el('resultText'), btnRestart2 = el('btnRestart2');
  var cookBtnEl = el('btnCook'); // v20: 画面中央の大きな丸い「炊飯」ボタン

  if (!window.THREE) { console.error('three.js の読み込みに失敗しました'); return; }

  var renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true });
  } catch (e) {
    el('fallback').style.display = 'grid';
    console.error(e);
    return;
  }
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  document.body.appendChild(renderer.domElement);
  var canvas = renderer.domElement;
  canvas.style.touchAction = 'none';

  var scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);
  var camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 200);
  // FIXED (v5-fixed): カメラを上から見下ろす角度に (釜の中身が見えるよう)。
  //   少量でも中身が見えるよう、2回目の調整でさらに見下ろしを強くした (約35度)。
  var CAM_TARGET = new THREE.Vector3(0, 1.05, -2.5);
  var CAM_OFFSET = new THREE.Vector3(0, 2.5, 3.6);
  var zoom = 1.0;

  scene.add(new THREE.HemisphereLight(0xffffff, 0x1a1a26, 0.75));
  var sun = new THREE.DirectionalLight(0xfff1d6, 1.05);
  sun.position.set(4, 8, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -7; sun.shadow.camera.right = 7;
  sun.shadow.camera.top = 7; sun.shadow.camera.bottom = -7;
  scene.add(sun);
  var rim = new THREE.DirectionalLight(0x7fa8ff, 0.55);
  rim.position.set(-6, 3.5, -5);
  scene.add(rim);
  // FIXED (v5-fixed): 釜の中まで光が届くよう少し明るくした
  var counterLight = new THREE.PointLight(0xffd9a0, 0.85, 9);
  counterLight.position.set(0, 2.6, -2.0);
  scene.add(counterLight);

  // v8: 環境マップ (スタジオ照明の部屋を一度だけ焼いて scene.environment にする)。
  //   これが無いと金属 (蛇口・蓋のステンレス) と光沢 (ガラス・プラスチック) は周囲を
  //   映す物が無く、黒く潰れて見える。背景 (scene.background) は黒のまま変えない。
  var envTex = null;
  function withEnv(mat, intensity) { if (envTex) { mat.envMap = envTex; mat.envMapIntensity = intensity; mat.needsUpdate = true; } return mat; }
  (function buildEnvironment() {
    if (!THREE.PMREMGenerator) return;
    try {
      var envScene = new THREE.Scene();
      var room = new THREE.Mesh(new THREE.BoxGeometry(24, 14, 24),
        new THREE.MeshBasicMaterial({ color: 0x0d0e10, side: THREE.BackSide }));
      room.position.y = 6; envScene.add(room);
      var panel = function (w, h, pos, rx, ry, r, g, b) {
        var m = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
          new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), side: THREE.DoubleSide }));
        m.position.set(pos[0], pos[1], pos[2]); m.rotation.set(rx, ry, 0);
        envScene.add(m);
      };
      panel(9, 9, [0, 12.5, -1], Math.PI / 2, 0, 1.6, 1.5, 1.35);                 // 天井の大きな面光源 (暖色)
      panel(2.2, 8, [-11.5, 6, 3], 0, Math.PI / 2, 3.0, 3.2, 3.6);              // 左の縦長ソフトボックス
      panel(2.2, 8, [11.5, 6, 2], 0, -Math.PI / 2, 3.4, 3.2, 2.8);              // 右の縦長ソフトボックス
      panel(8, 2, [0, 5, 11.5], 0, Math.PI, 2.2, 2.2, 2.2);                      // 手前 (カメラ側) の横長ライト
      panel(6, 3, [-4, 4, -11.5], 0, 0, 1.2, 1.5, 2.2);                          // 奥の青白い反射
      var pm = new THREE.PMREMGenerator(renderer);
      envTex = pm.fromScene(envScene, 0.035).texture; // 全体 (scene.environment) には掛けず、金属・ガラスなど必要な素材だけに掛ける
      pm.dispose();
    } catch (e) { console.warn('environment map failed', e); }
  })();

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  // ---- 床 (真っ黒: 光を受けない MeshBasicMaterial で純黒にする。
  //   v5 では StandardMaterial(0x070707) がライトで明るいグレーに見えていた) ----
  var floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40),
    new THREE.MeshBasicMaterial({ color: 0x000000 }));
  floor.name = 'floor';
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  // ---- テーブル (釜や道具を置く面: ISLAND_TOP が天板の高さ) ----
  var ISLAND_TOP = 1.0;
  var tableGroup = new THREE.Group();
  tableGroup.name = 'table';
  // v7: 流しの場所は天板に本当の穴を開ける (以前はひと続きの板が槽を覆い隠していた)。
  //   天板 (x -2.8..2.8, z -3.55..-1.65) を、穴のまわりの4枚に分けて作る。
  var SINK_HOLE = { cx: -1.9, cz: -2.64, hx: 0.68, hz: 0.58 }; // 穴の中心と半分の幅/奥行き
  var tableTopMat = new THREE.MeshStandardMaterial({ color: 0xa0815c, roughness: 0.7 });
  (function () {
    var x0 = -2.8, x1 = 2.8, z0 = -3.55, z1 = -1.65;
    var hx0 = SINK_HOLE.cx - SINK_HOLE.hx, hx1 = SINK_HOLE.cx + SINK_HOLE.hx;
    var hz0 = SINK_HOLE.cz - SINK_HOLE.hz, hz1 = SINK_HOLE.cz + SINK_HOLE.hz;
    [[x0, hx0, z0, z1], [hx1, x1, z0, z1], [hx0, hx1, z0, hz0], [hx0, hx1, hz1, z1]].forEach(function (r) {
      var piece = new THREE.Mesh(new THREE.BoxGeometry(r[1] - r[0], 0.08, r[3] - r[2]), tableTopMat);
      piece.position.set((r[0] + r[1]) / 2, ISLAND_TOP - 0.04, (r[2] + r[3]) / 2);
      piece.castShadow = true; piece.receiveShadow = true;
      tableGroup.add(piece);
    });
  })();
  var legMat = new THREE.MeshStandardMaterial({ color: 0x6e5638, roughness: 0.85 });
  [[-2.62, -3.38], [2.62, -3.38], [-2.62, -1.82], [2.62, -1.82]].forEach(function (xz) {
    var leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.92, 0.14), legMat);
    leg.position.set(xz[0], 0.46, xz[1]);
    leg.castShadow = true;
    tableGroup.add(leg);
  });
  scene.add(tableGroup);

  // ---- 3Dラベル (固定文字スプライト) ----
  function makeLabel(text, x, y, z, scale) {
    var cvs = document.createElement('canvas'); cvs.width = 256; cvs.height = 80;
    var ctx = cvs.getContext('2d');
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(6, 8, 244, 64, 14); ctx.fill(); } else ctx.fillRect(6, 8, 244, 64);
    ctx.font = '700 40px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffe14d'; ctx.fillText(text, 128, 42);
    var tex = new THREE.CanvasTexture(cvs); tex.encoding = THREE.sRGBEncoding;
    var spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    spr.scale.set(1.05 * (scale || 1), 0.33 * (scale || 1), 1);
    spr.position.set(x, y, z);
    scene.add(spr);
    return spr;
  }

  // ---- 釜の上の浮遊ラベル (お米g / 水L をライブ表示) ----
  var potLabelCvs = document.createElement('canvas'); potLabelCvs.width = 512; potLabelCvs.height = 288;
  var potLabelTex = new THREE.CanvasTexture(potLabelCvs); potLabelTex.encoding = THREE.sRGBEncoding;
  var potLabel = new THREE.Sprite(new THREE.SpriteMaterial({ map: potLabelTex, transparent: true, depthWrite: false }));
  potLabel.scale.set(1.55, 0.87, 1);
  potLabel.visible = false;
  scene.add(potLabel);
  var potLabelLast = '';
  function drawPotLabel(lines) {
    var key = lines.join('|');
    if (key === potLabelLast) return;
    potLabelLast = key;
    var ctx = potLabelCvs.getContext('2d');
    ctx.clearRect(0, 0, 512, 288);
    ctx.fillStyle = 'rgba(25,20,12,0.62)';
    if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(26, 14, 460, 260, 30); ctx.fill(); } else ctx.fillRect(26, 14, 460, 260);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    var many = lines.length > 3;
    lines.forEach(function (line, i) {
      ctx.font = (i === 0 ? '800 74px' : (many ? '700 54px' : '700 62px')) + ' system-ui, sans-serif';
      ctx.fillStyle = i === 0 ? '#ffffff' : '#ffe9a8';
      ctx.fillText(line, 256, (many ? 56 : 78) + i * (many ? 60 : 76));
    });
    potLabelTex.needsUpdate = true;
  }

  // ---- 採点トースト (釜の上にふわっと出て消えるスプライト) ----
  var toastCvs = document.createElement('canvas'); toastCvs.width = 640; toastCvs.height = 160;
  var toastTex = new THREE.CanvasTexture(toastCvs); toastTex.encoding = THREE.sRGBEncoding;
  var toastMat = new THREE.SpriteMaterial({ map: toastTex, transparent: true, depthWrite: false, opacity: 0 });
  var toast = new THREE.Sprite(toastMat);
  toast.scale.set(2.3, 0.58, 1);
  toast.visible = false;
  scene.add(toast);
  var toastT = 0;
  function showToast(text) {
    var ctx = toastCvs.getContext('2d');
    ctx.clearRect(0, 0, 640, 160);
    ctx.fillStyle = 'rgba(122,75,18,0.92)';
    if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(10, 18, 620, 124, 34); ctx.fill(); } else ctx.fillRect(10, 18, 620, 124);
    ctx.font = '800 56px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    ctx.fillText(text, 320, 82);
    toastTex.needsUpdate = true;
    toastT = 4.5;
    toast.visible = true;
  }

  // ---- 次に触る物を示すマーカー (テーブルの上に置く平らな光る輪)
  //   FIXED (v5-fixed): v5 では輪が物の頭上で浮いていて名前ラベルと重なっていた。
  //   輪は物の足元(テーブルの上)に置き、名前ラベル自体を廃止した。
  function makeMarker() {
    var g = new THREE.Group();
    var ring = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.028, 10, 28),
      new THREE.MeshBasicMaterial({ color: 0xffb020, transparent: true, opacity: 0.95 }));
    ring.rotation.x = Math.PI / 2;
    g.add(ring);
    g.visible = false;
    scene.add(g);
    return g;
  }
  var markers = [makeMarker(), makeMarker(), makeMarker(), makeMarker(), makeMarker()];

  // ---- モデル読み込み共通 ----
  var loader = new THREE.GLTFLoader();
  function parseB64(b64, onOk, onErr) {
    try {
      var bin = atob(b64);
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      loader.parse(bytes.buffer, '', onOk, onErr);
    } catch (e) { onErr(e); }
  }
  function normalizeHeight(group, targetH) {
    group.updateMatrixWorld(true);
    var bb = new THREE.Box3().setFromObject(group);
    var h = bb.max.y - bb.min.y;
    if (h <= 0) return 1;
    var s = targetH / h;
    group.scale.setScalar(s);
    group.position.set(-(bb.min.x + bb.max.x) / 2 * s, -bb.min.y * s, -(bb.min.z + bb.max.z) / 2 * s);
    return s;
  }

  // ---- 流し (テーブルの左側: v7 — 天板の穴の下に、深さのあるシンク槽を作った) ----
  // 穴: 中心 (-1.9, -2.64) / 幅 1.36 × 奥行き 1.16。天面 y=1.0 から槽の底 y=0.72 まで深さ 0.28。
  // SINK_POS (釜の置き位置) / FAUCET_TIP (吐水口) の位置は v6 から変えていない。
  var sinkGroup = new THREE.Group();
  sinkGroup.name = 'sink';
  var steelMat = withEnv(new THREE.MeshStandardMaterial({ color: 0xb4bcc2, metalness: 0.45, roughness: 0.42, emissive: 0x000000 }), 0.6);
  var steelBrightMat = withEnv(new THREE.MeshStandardMaterial({ color: 0xd4dae0, metalness: 0.6, roughness: 0.3, emissive: 0x000000 }), 0.8);
  var basinInnerMat = new THREE.MeshStandardMaterial({ color: 0xa9b2b9, metalness: 0.4, roughness: 0.5, side: THREE.DoubleSide, flatShading: true });
  var basinFloorMat = new THREE.MeshStandardMaterial({ color: 0x8f989f, metalness: 0.4, roughness: 0.55 });
  var BASIN_TOP_Y = 1.0, BASIN_BOT_Y = 0.72, BASIN_INSET = 0.10;
  var BX = SINK_HOLE.cx, BZ = SINK_HOLE.cz, BHX = SINK_HOLE.hx, BHZ = SINK_HOLE.hz;
  // 内壁: 開口(上)から底へすぼまる4面の斜面 (中が見える深い槽)
  (function () {
    var tx = BHX, tz = BHZ, bx = BHX - BASIN_INSET, bz = BHZ - BASIN_INSET;
    var T = BASIN_TOP_Y, B = BASIN_BOT_Y;
    var c = [ // 上の四隅 → 下の四隅 (時計回り)
      [-tx, T, -tz], [tx, T, -tz], [tx, T, tz], [-tx, T, tz],
      [-bx, B, -bz], [bx, B, -bz], [bx, B, bz], [-bx, B, bz]];
    var pos = [];
    for (var i = 0; i < 4; i++) {
      var j = (i + 1) % 4;
      var q = [c[i], c[j], c[j + 4], c[i + 4]];
      [0, 1, 2, 0, 2, 3].forEach(function (k) { pos.push(q[k][0], q[k][1], q[k][2]); });
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    var walls = new THREE.Mesh(g, basinInnerMat);
    walls.name = 'sinkBasinWalls';
    walls.position.set(BX, 0, BZ);
    walls.receiveShadow = true;
    sinkGroup.add(walls);
  })();
  // 槽の底
  var sinkBasinFloor = new THREE.Mesh(new THREE.BoxGeometry((BHX - BASIN_INSET) * 2, 0.03, (BHZ - BASIN_INSET) * 2), basinFloorMat);
  sinkBasinFloor.name = 'sinkBasinFloor';
  sinkBasinFloor.position.set(BX, BASIN_BOT_Y - 0.015, BZ);
  sinkBasinFloor.receiveShadow = true;
  sinkGroup.add(sinkBasinFloor);
  // 縁 (天面と面一のステンレスの見切り。穴の端を隠して覆う細い枠)
  var LIP_W = 0.05;
  [[BX, BZ - BHZ - LIP_W / 2 + 0.0, BHX * 2 + LIP_W * 2, LIP_W], [BX, BZ + BHZ + LIP_W / 2, BHX * 2 + LIP_W * 2, LIP_W],
   [BX - BHX - LIP_W / 2, BZ, LIP_W, BHZ * 2], [BX + BHX + LIP_W / 2, BZ, LIP_W, BHZ * 2]].forEach(function (r) {
    var lip = new THREE.Mesh(new THREE.BoxGeometry(r[2], 0.012, r[3]), steelBrightMat);
    lip.position.set(r[0], 1.0 + 0.006, r[1]);
    lip.castShadow = true; lip.receiveShadow = true;
    sinkGroup.add(lip);
  });
  // 蛇口デッキ (槽の奥のステンレスの台。天板の奥端まで)
  var faucetDeck = new THREE.Mesh(new THREE.BoxGeometry(BHX * 2 + LIP_W * 2, 0.05, 0.33 - LIP_W), steelBrightMat);
  faucetDeck.name = 'faucetDeck';
  faucetDeck.position.set(BX, 1.025, -3.55 + (0.33 - LIP_W) / 2);
  faucetDeck.castShadow = true; faucetDeck.receiveShadow = true;
  sinkGroup.add(faucetDeck);
  // 水切りレール: 釜 (y=0.99 に置かれる) が槽の上に浮かないよう、縁に渡した2本のバー
  [-0.36, 0.36].forEach(function (dx) {
    var rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, BHZ * 2 + LIP_W * 2), steelBrightMat);
    rail.name = 'sinkRail';
    rail.position.set(BX + dx, 0.975, BZ);
    rail.castShadow = true; rail.receiveShadow = true;
    sinkGroup.add(rail);
  });
  // 排水口: 蛇口の水が落ちる真下 (z = FAUCET_POS.z + 0.48 = -2.94) の槽底。ストレーナー付き
  var DRAIN_X = BX, DRAIN_Z = -3.42 + 0.48;
  var drainRing = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.012, 24), steelBrightMat);
  drainRing.name = 'sinkDrain';
  drainRing.position.set(DRAIN_X, BASIN_BOT_Y + 0.006, DRAIN_Z);
  sinkGroup.add(drainRing);
  var drainHole = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.014, 20),
    new THREE.MeshStandardMaterial({ color: 0x0c0d0e, metalness: 0.3, roughness: 0.8 }));
  drainHole.position.set(DRAIN_X, BASIN_BOT_Y + 0.008, DRAIN_Z);
  sinkGroup.add(drainHole);
  [-0.045, 0, 0.045].forEach(function (d) { // ストレーナーの格子
    var bar = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.008, 0.012), steelBrightMat);
    bar.position.set(DRAIN_X, BASIN_BOT_Y + 0.016, DRAIN_Z + d);
    sinkGroup.add(bar);
  });
  scene.add(sinkGroup);

  var loadDone = 0, loadTotal = 2, loadFailed = [];
  function fallbackBox(color, w, h, d) {
    var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: color, roughness: 0.8 }));
    m.castShadow = true; m.receiveShadow = true;
    return m;
  }

  // ---- クリック判定用の透明ヒットボックス ----
  var clickTargets = [];
  function makeHitBox(w, h, d, action) {
    var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    m.userData.action = action;
    clickTargets.push(m);
    return m;
  }

  // ---- 米袋 (左・ベージュに大きな「米」) ----
  var BAG_HOME = new THREE.Vector3(-0.75, ISLAND_TOP, -3.3); // v15: 奥へ。釜の作業位置・移動経路と被らない
  var bagGroup = new THREE.Group();
  bagGroup.name = 'bag';
  bagGroup.position.copy(BAG_HOME);
  var bagMat = new THREE.MeshStandardMaterial({ color: 0xf0e2c4, roughness: 0.9, emissive: 0x000000 });
  // v20: 袋らしく — セグメント付き箱を決定的に頂点変形し、中ほどが膨らんで上はすぼまる柔らかい袋にする
  // v23: もう少し細長く (幅0.46 × 高さ0.76 × 奥行0.33)。膨らみ・すぼまり・たるみの性質はそのまま比率を調整
  function makeSackGeometry() {
    var geo = new THREE.BoxGeometry(0.46, 0.76, 0.33, 6, 9, 5);
    var pos = geo.getAttribute('position');
    var v = new THREE.Vector3();
    for (var i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      var t = clamp((v.y + 0.38) / 0.76, 0, 1);           // 0=底, 1=上
      var bulge = Math.sin(Math.PI * Math.pow(t, 0.8));    // 中ほどで最大の膨らみ
      var pinchT = clamp((t - 0.72) / 0.28, 0, 1);         // 上部はすぼまる
      pinchT = pinchT * pinchT * (3 - 2 * pinchT);
      var s = (0.85 + 0.32 * bulge) * (1 - 0.30 * pinchT); // 幅の倍率: 底0.85 / 中ほど最大1.17 / 上は約0.60
      v.x *= s; v.z *= s;
      // 布のしわ・たるみ (決定的な sin うねり) と、わずかな傾ぎ (重さで少し傾ぐ)
      v.x += 0.012 * Math.sin(t * 9 + (v.z > 0 ? 0 : 2.1)) + 0.022 * t * t;
      v.z += 0.010 * Math.sin(t * 7 + v.x * 6);
      v.y += 0.008 * Math.sin(v.x * 9) * t - 0.018 * pinchT; // 上端は少し沈む
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    geo.computeVertexNormals();
    return geo;
  }
  var bagBody = new THREE.Mesh(makeSackGeometry(), bagMat);
  bagBody.name = 'bagBody';
  bagBody.position.y = 0.38; bagBody.castShadow = true;
  bagGroup.add(bagBody);
  // 絞った口: すぼまった首 + 結び目 (折り返したフラップ)。v23: 細長い本体に合わせて小型化・上方へ
  var neckMat = new THREE.MeshStandardMaterial({ color: 0xe4cf9e, roughness: 0.95 });
  var bagNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 0.15, 12), neckMat);
  bagNeck.name = 'bagNeck';
  bagNeck.position.set(0.03, 0.76, 0); bagNeck.rotation.z = 0.10; bagNeck.castShadow = true;
  var bagKnot = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 10),
    new THREE.MeshStandardMaterial({ color: 0xd9b878, roughness: 0.9 }));
  bagKnot.name = 'bagKnot';
  bagKnot.scale.set(1.25, 0.55, 0.9);
  bagKnot.position.set(0.09, 0.845, 0); bagKnot.rotation.z = -0.35; bagKnot.castShadow = true;
  var bagFlap = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.032, 0.11),
    new THREE.MeshStandardMaterial({ color: 0xd9b878, roughness: 0.9 }));
  bagFlap.name = 'bagFlap';
  bagFlap.position.set(0.14, 0.815, 0.02); bagFlap.rotation.z = -0.55; bagFlap.castShadow = true;
  bagGroup.add(bagNeck); bagGroup.add(bagKnot); bagGroup.add(bagFlap);
  var bagTop = bagKnot; // 互換: 旧 bagTop 参照用 (結び目が袋の最上部)
  // 注ぎ口 (スパウト): 袋の口の位置を示す目印。これが釜の真ん中の真上に来るよう袋を動かす
  // v23: 細長い袋の口の縁 (首の右側・結び目の隣) に合わせた位置
  var bagSpout = new THREE.Object3D();
  bagSpout.position.set(0.24, 0.86, 0);
  bagSpout.name = 'bagSpout';
  bagGroup.add(bagSpout);
  // 「米」の字のラベル面
  (function bagLabel() {
    var cvs = document.createElement('canvas'); cvs.width = cvs.height = 256;
    var ctx = cvs.getContext('2d');
    ctx.fillStyle = '#f7efdb'; ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#b03a2e'; ctx.lineWidth = 10; ctx.strokeRect(14, 14, 228, 228);
    ctx.font = '800 150px "Hiragino Sans", system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#b03a2e'; ctx.fillText('米', 128, 138);
    var tex = new THREE.CanvasTexture(cvs); tex.encoding = THREE.sRGBEncoding;
    var plane = new THREE.Mesh(new THREE.PlaneGeometry(0.33, 0.40),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
    plane.name = 'bagLabel';
    plane.position.set(0.02, 0.40, 0.196); // v23: 細長い前面に沿わせる (少し縦長)
    plane.rotation.x = -0.08;
    bagGroup.add(plane);
  })();
  var bagHit = makeHitBox(0.62, 1.0, 0.55, 'bag');
  bagHit.position.y = 0.5;
  bagGroup.add(bagHit);
  scene.add(bagGroup);

  // 米の流れ (まっすぐ下に落ちる: 上端と下端の x/z は常に同じ)
  // v26: 見た目だけの調整 — 描画位置を少し左 (world X -0.04) にずらし、下端を釜の縁より
  //   0.12 下まで伸ばす。注ぎ口の実測・着地判定 (bagSpoutWorld / overPot) はずらさない。
  var RICE_STREAM_OFFSET_X = -0.04;
  var riceStream = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1, 8),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, transparent: true, opacity: 0.9 }));
  riceStream.visible = false;
  scene.add(riceStream);
  var riceStreamTop = new THREE.Vector3(), riceStreamBottom = new THREE.Vector3();
  // 落ちる米粒 (v26: ほんのり粒感 — 14粒に増やし、大きさ・揺れ・速さに決定的なばらつき)
  var riceDrops = [];
  var rdSeed = 1234567;
  function rdRnd() { rdSeed = (rdSeed * 9301 + 49297) % 233280; return rdSeed / 233280; }
  for (var rd = 0; rd < 14; rd++) {
    var rdR = 0.016 + rdRnd() * 0.008; // 粒の半径 0.016〜0.024
    var drop = new THREE.Mesh(new THREE.SphereGeometry(rdR, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }));
    drop.visible = false;
    drop.userData.phase = rd / 14;
    drop.userData.radius = rdR;
    drop.userData.jx = (rdRnd() * 2 - 1) * 0.018; // 流れの軸からの揺れ (±0.018 以内)
    drop.userData.jz = (rdRnd() * 2 - 1) * 0.018;
    drop.userData.rate = 0.85 + rdRnd() * 0.35;   // 落下の速さのばらつき
    scene.add(drop);
    riceDrops.push(drop);
  }

  // ---- 蛇口 (シンクの上・背を高くした自作クローム) ----
  var FAUCET_POS = { x: -1.9, z: -3.42 };
  var faucetGroup = new THREE.Group();
  faucetGroup.name = 'faucet';
  faucetGroup.position.set(FAUCET_POS.x, 1.0, FAUCET_POS.z);
  var chromeMat = withEnv(new THREE.MeshStandardMaterial({ color: 0xe8edf2, metalness: 0.95, roughness: 0.14, emissive: 0x000000 }), 1.0);
  // v6: 蛇口の台 (デッキの上に座るフランジ + 台座カラー)。柱はその上から立ち上がる。
  // 吐水口の先端 (FAUCET_TIP: ローカル (0, 0.72, 0.48)) は v5 と完全に同じ位置。
  // v8: リアルな蛇口。旋盤 (Lathe) で作った台座と本体、TubeGeometry で作った滑らかな
  //   グースネック、エアレーター付きの吐水口、片手レバー。
  //   吐水口の先端 (FAUCET_TIP: ローカル (0, 0.72, 0.48)) の位置は v5 から不変。
  function lathe(profile, seg) {
    return new THREE.LatheGeometry(profile.map(function (p) { return new THREE.Vector2(p[0], p[1]); }), seg || 40);
  }
  // 台座 (デッキ上面 = ローカル y 0.05 に座る。段のついた化粧フランジ)
  var fFlange = new THREE.Mesh(lathe([
    [0, 0], [0.128, 0], [0.134, 0.006], [0.134, 0.018], [0.124, 0.028], [0.112, 0.034],
    [0.098, 0.04], [0.098, 0.052], [0.088, 0.058], [0, 0.058]]), chromeMat);
  fFlange.name = 'faucetBaseFlange';
  fFlange.position.y = 0.05; fFlange.castShadow = true;
  // 本体 (下が太く、上が少し細い胴体。上端は面取り)
  var fBase = new THREE.Mesh(lathe([
    [0, 0], [0.074, 0], [0.070, 0.12], [0.062, 0.34], [0.058, 0.44], [0.055, 0.50],
    [0.050, 0.54], [0, 0.54]]), chromeMat);
  fBase.name = 'faucetColumn';
  fBase.position.y = 0.13; fBase.castShadow = true; // 0.13 → 0.67
  var fCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.081, 0.081, 0.014, 32), chromeMat);
  fCollar.name = 'faucetPedestal';
  fCollar.position.y = 0.135; fCollar.castShadow = true;
  // グースネック: 胴体の上から滑らかに持ち上がって弧を描き、先で真下へ向かう
  var neckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.60, 0), new THREE.Vector3(0, 0.84, 0.0), new THREE.Vector3(0, 0.96, 0.025),
    new THREE.Vector3(0, 1.035, 0.115), new THREE.Vector3(0, 1.055, 0.25), new THREE.Vector3(0, 1.02, 0.375),
    new THREE.Vector3(0, 0.945, 0.455), new THREE.Vector3(0, 0.875, 0.48), new THREE.Vector3(0, 0.80, 0.48)
  ], false, 'centripetal');
  var fArch = new THREE.Mesh(new THREE.TubeGeometry(neckCurve, 72, 0.043, 20, false), chromeMat);
  fArch.name = 'faucetGoose'; fArch.castShadow = true;
  // 吐水口のエアレーター (筒 + 先端の細かい網のディスク)
  var fTip = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.05, 0.085, 28), chromeMat);
  fTip.name = 'faucetAerator';
  fTip.position.set(0, 0.7625, 0.48); // 下端 y=0.72 = FAUCET_TIP の高さ (不変)
  fTip.castShadow = true;
  var fTipRing = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.006, 8, 28), chromeMat);
  fTipRing.rotation.x = Math.PI / 2; fTipRing.position.set(0, 0.805, 0.48);
  var fTipMesh = new THREE.Mesh(new THREE.CircleGeometry(0.043, 24),
    new THREE.MeshStandardMaterial({ color: 0x2b2f33, metalness: 0.7, roughness: 0.55, side: THREE.DoubleSide }));
  fTipMesh.rotation.x = Math.PI / 2; fTipMesh.position.set(0, 0.7195, 0.48);
  // 片手レバー: 胴体の横の軸受 + 斜めに立ち上がる棒 + 丸い先端
  var LEVER_A = 1.05; // 鉛直からの傾き(ラジアン)
  var leverBoss = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.085, 24), chromeMat);
  leverBoss.rotation.z = Math.PI / 2; leverBoss.position.set(0.095, 0.47, 0);
  var leverPivot = new THREE.Vector3(0.12, 0.47, 0);
  var leverLen = 0.30;
  var leverBar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.019, leverLen, 16), chromeMat);
  leverBar.rotation.z = -LEVER_A;
  leverBar.position.set(leverPivot.x + Math.sin(LEVER_A) * leverLen / 2, leverPivot.y + Math.cos(LEVER_A) * leverLen / 2, 0);
  var leverKnob = new THREE.Mesh(new THREE.SphereGeometry(0.026, 18, 14), chromeMat);
  leverKnob.position.set(leverPivot.x + Math.sin(LEVER_A) * leverLen, leverPivot.y + Math.cos(LEVER_A) * leverLen, 0);
  var leverCap = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.004, 16),
    new THREE.MeshStandardMaterial({ color: 0x2f7fd0, metalness: 0.2, roughness: 0.35 })); // 水(青)の印
  leverCap.rotation.z = Math.PI / 2; leverCap.position.set(0.139, 0.47, 0);
  [fFlange, fCollar, fBase, fArch, fTip, fTipRing, fTipMesh, leverBoss, leverBar, leverKnob, leverCap].forEach(function (m) {
    faucetGroup.add(m);
    if (m !== fTipMesh && m !== leverCap) m.castShadow = true;
  });
  var faucetHit = makeHitBox(0.9, 1.25, 1.0, 'faucet');
  faucetHit.position.y = 0.5;
  faucetGroup.add(faucetHit);
  scene.add(faucetGroup);
  // FIXED (v5-fixed): 名前ラベルは廃止 (物そのものが自明で、ラベルが光る輪と重なって潰れていた)
  var FAUCET_TIP = new THREE.Vector3(FAUCET_POS.x, 1.72, FAUCET_POS.z + 0.48);
  var faucetStream = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 1, 8),
    new THREE.MeshStandardMaterial({ color: 0x5db9ff, transparent: true, opacity: 0.8 }));
  faucetStream.visible = false;
  scene.add(faucetStream);
  var sinkSplash = [0, 1, 2].map(function () {
    var ring = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.01, 6, 24),
      new THREE.MeshBasicMaterial({ color: 0xcfeaff, transparent: true, opacity: 0.7, depthWrite: false }));
    ring.rotation.x = Math.PI / 2;
    ring.position.set(FAUCET_TIP.x, BASIN_BOT_Y + 0.03, FAUCET_TIP.z);
    ring.visible = false;
    scene.add(ring);
    return ring;
  });

  // ---- 位置の定義 ----
  var COOKER_POS = { x: 1.55, z: -2.6 };
  var COOKER_H = 0.87; // v1(0.58)の約1.5倍
  var WORK_POS = new THREE.Vector3(0.2, ISLAND_TOP, -2.4);  // v15: 袋 (x -1.0〜-0.5, z -3.5〜-3.1) から離した
  var SINK_POS = new THREE.Vector3(FAUCET_POS.x, 0.99, FAUCET_POS.z + 0.82); // 吐水口(z+0.48)より 0.34 手前
  var INSIDE_POS = new THREE.Vector3(COOKER_POS.x, ISLAND_TOP + 0.215, COOKER_POS.z);
  var POT_H = 0.60;
  var POT_INSERT_K = 0.72; // 炊飯器に入れるときの釜の縮小率 (モデル読み込み時に実測で更新)
  var POT_R_OUT = 0.53;    // 釜の外半径 (POT_Hに合わせたとき・モデル読み込み時に実測で更新)

  // シーンの範囲 (テーブルの外: ここから外に釜を持ち出して離すとゲーム終了)
  var SCENE_BOUNDS = { minX: -3.3, maxX: 3.6, minZ: -4.0, maxZ: 0.9 };
  function isOutside(x, z) {
    return x < SCENE_BOUNDS.minX || x > SCENE_BOUNDS.maxX || z < SCENE_BOUNDS.minZ || z > SCENE_BOUNDS.maxZ;
  }
  function distXZ(ax, az, bx, bz) { var dx = ax - bx, dz = az - bz; return Math.sqrt(dx * dx + dz * dz); }
  // 釜を置けるカウンター面の高さ (範囲外なら null = 床に置く)
  function onCounterY(x, z) {
    if (x >= -2.60 && x <= -1.20 && z >= -3.25 && z <= -2.02) return 0.99; // 流しの上 (レールの高さ)
    if (Math.abs(x) <= 2.8 && z >= -3.55 && z <= -1.65) return ISLAND_TOP; // テーブルの上
    return null;
  }

  // ---- 炊飯器 (右) ----
  var cookerGroup = new THREE.Group();
  cookerGroup.name = 'cooker';
  cookerGroup.position.set(COOKER_POS.x, ISLAND_TOP, COOKER_POS.z);
  scene.add(cookerGroup);
  var cookerHit = makeHitBox(1.4, 1.2, 1.4, 'cooker');
  cookerHit.position.y = 0.45;
  cookerGroup.add(cookerHit);
  // FIXED (v5-fixed): 名前ラベルは廃止 (「炊飯器」ラベルが光る輪と重なって潰れていた)
  var cookerBodyMat = new THREE.MeshStandardMaterial({ color: 0xf7f7f5, roughness: 0.25, metalness: 0.05, emissive: 0x000000 });
  // 炊飯スイッチ (赤いボタン)。釜がセットされた状態で押すと炊飯開始
  var cookBtnMat = new THREE.MeshStandardMaterial({ color: 0xff5a26, roughness: 0.35, emissive: 0x661a00 });
  var cookBtnMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.035, 16), cookBtnMat);
  cookBtnMesh.rotation.x = Math.PI / 2 - 0.15;
  cookBtnMesh.position.set(0, 0.386, 0.478);
  cookerGroup.add(cookBtnMesh);
  var switchHit = makeHitBox(0.62, 0.42, 0.42, 'switch');
  switchHit.position.set(0, 0.39, 0.5);
  cookerGroup.add(switchHit);

  // ---- 釜ピボット ----
  var potPivot = new THREE.Group();
  potPivot.name = 'pot';
  potPivot.position.copy(INSIDE_POS);
  scene.add(potPivot);
  var potInner = new THREE.Group();
  potPivot.add(potInner);
  var potBaseScale = 1, potBasePos = new THREE.Vector3();
  var potShrink = POT_INSERT_K, shrinkTarget = POT_INSERT_K;
  function setPotShrink(k) {
    potShrink = k;
    potInner.scale.setScalar(potBaseScale * k);
    potInner.position.copy(potBasePos).multiplyScalar(k);
    contentsGroup.scale.setScalar(k);
  }
  (function fallbackPot() {
    var m = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.44, POT_H, 24, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x2f3237, roughness: 0.45, metalness: 0.35, side: THREE.DoubleSide }));
    m.position.y = POT_H / 2; m.castShadow = true;
    var rim = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.025, 8, 28),
      new THREE.MeshStandardMaterial({ color: 0xb9bec6, roughness: 0.3, metalness: 0.7 }));
    rim.rotation.x = Math.PI / 2; rim.position.y = POT_H;
    var bottom = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.03, 24),
      new THREE.MeshStandardMaterial({ color: 0x23262b, roughness: 0.6 }));
    bottom.position.y = 0.015;
    potInner.add(m); potInner.add(rim); potInner.add(bottom);
  })();
  var potHit = makeHitBox(1.1, 0.85, 1.1, 'pot');
  potHit.position.y = 0.3;
  potPivot.add(potHit);

  // お米と水 (釜に追従)。半径は実測の釜サイズに合わせて毎フレーム決める
  // 中身の置き場所: 釜の内側の底 (正規化した釜の高さ POT_H 基準)
  // FIXED (v5-fixed): 中身が釜の奥で見えにくかったので、底面を 0.07→0.12 に上げ、
  //   お米は白く発光気味に、水は明るい水色・不透明度アップで黒い釜の中でも読めるようにした。
  //   お米の山 (ドーム) も追加し、面が平らな円盤だけに見えないようにした。
  var CONTENTS_BASE = 0.12;
  var contentsGroup = new THREE.Group();
  potPivot.add(contentsGroup);
  var riceMesh = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 24),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, emissive: 0x808080 }));
  riceMesh.visible = false;
  riceMesh.renderOrder = 2;
  contentsGroup.add(riceMesh);
  var riceMound = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, emissive: 0x808080 }));
  riceMound.visible = false;
  riceMound.renderOrder = 2;
  contentsGroup.add(riceMound);
  // v17: 澄んだ水は「透明に近い水色」から始める (色・不透明度は毎フレーム濁りに応じて更新される)
  var waterMat = new THREE.MeshStandardMaterial({ color: 0x73bfff, transparent: true, opacity: 0.37, roughness: 0.1, depthWrite: false, emissive: 0x061e30 });
  // v16: 水の本体はキャップ無し (開いた円筒) にし、上面は波打つ専用水面メッシュが担う。
  //      固い平らな蓋がアニメーションする水面から突き出るのを防ぐため。
  var waterMesh = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 24, 1, true), waterMat);
  waterMesh.visible = false;
  waterMesh.renderOrder = 3;
  contentsGroup.add(waterMesh);
  // ---- v16: 物理っぽい水面 (波打ち + 排水時の傾き) ----
  // 半径1の円盤 (中心 + 6リング x 28セクタ)。頂点の元位置を覚えておき、
  // 毎フレーム 研ぎの波と排水の傾き (slope) で y をずらす。
  var SURF_RINGS = 6, SURF_SECTORS = 28;
  var surfGeo = (function () {
    var pos = [], idx = [], base = [];
    pos.push(0, 0, 0); base.push({ x: 0, z: 0, r: 0, th: 0 });
    for (var ri = 1; ri <= SURF_RINGS; ri++) {
      var rr = ri / SURF_RINGS;
      for (var si = 0; si < SURF_SECTORS; si++) {
        var th = si / SURF_SECTORS * Math.PI * 2;
        var px = Math.cos(th) * rr, pz = Math.sin(th) * rr;
        pos.push(px, 0, pz); base.push({ x: px, z: pz, r: rr, th: th });
      }
    }
    function vi(ri2, si2) { return 1 + (ri2 - 1) * SURF_SECTORS + ((si2 % SURF_SECTORS + SURF_SECTORS) % SURF_SECTORS); }
    for (var s0 = 0; s0 < SURF_SECTORS; s0++) idx.push(0, vi(1, s0 + 1), vi(1, s0));
    for (var ri3 = 1; ri3 < SURF_RINGS; ri3++) {
      for (var si3 = 0; si3 < SURF_SECTORS; si3++) {
        var a = vi(ri3, si3), b = vi(ri3, si3 + 1), c = vi(ri3 + 1, si3), d = vi(ri3 + 1, si3 + 1);
        idx.push(a, b, c, b, d, c);
      }
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.setIndex(idx);
    g.userData.base = base;
    g.computeVertexNormals();
    return g;
  })();
  var surfMat = waterMat.clone();
  surfMat.side = THREE.DoubleSide; // 傾けたとき裏側から見えても消えないように
  var waterSurf = new THREE.Mesh(surfGeo, surfMat);
  waterSurf.visible = false;
  waterSurf.renderOrder = 4;
  contentsGroup.add(waterSurf);
  // 水面の状態: amp = 波の振幅 (なめらかに増減), slope = 排水時の傾き係数 (y = slope * x_local)
  //   slosh = 排水後に釜が戻るときの「ゆらゆら」の大きさ (戻り始めに立ち、指数で収まる)
  var waterState = { amp: 0, slope: 0, phase: 0, slosh: 0, sloshPhase: 0, prevTilt: 0 };
  var SURF_EDGE_PLUS = 1 + (SURF_RINGS - 1) * SURF_SECTORS;       // 外周 th=0  (x=+1)
  var SURF_EDGE_MINUS = SURF_EDGE_PLUS + SURF_SECTORS / 2;        // 外周 th=π  (x=-1)
  // 釜の縁の水量目盛りバンド (キャンバステクスチャ: 目盛りと数字)
  var tickBand = (function () {
    var cvs = document.createElement('canvas'); cvs.width = 1024; cvs.height = 96;
    var ctx = cvs.getContext('2d');
    ctx.clearRect(0, 0, 1024, 96);
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.font = '700 44px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (var i = 0; i < 16; i++) {
      var x = (i + 0.5) * (1024 / 16);
      ctx.lineWidth = i % 4 === 0 ? 6 : 3;
      ctx.beginPath(); ctx.moveTo(x, 8); ctx.lineTo(x, i % 4 === 0 ? 52 : 34); ctx.stroke();
      if (i % 4 === 0) ctx.fillText(String(i / 4 + 1), x, 74);
    }
    var tex = new THREE.CanvasTexture(cvs); tex.encoding = THREE.sRGBEncoding;
    var band = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 32, 1, true),
      new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.5, side: THREE.DoubleSide, depthWrite: false }));
    band.position.y = 0.53;
    contentsGroup.add(band);
    return band;
  })();
  var drainStream = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.7, 8),
    new THREE.MeshStandardMaterial({ color: 0x9fd4ff, transparent: true, opacity: 0.85 }));
  drainStream.visible = false;
  scene.add(drainStream);
  // 水がなくなっても傾け続けると出てくるお米の流れ (白)
  var riceDrainStream = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.055, 0.7, 8),
    new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 }));
  riceDrainStream.visible = false;
  scene.add(riceDrainStream);
  // 入れすぎて縁からこぼれる水の流れ
  var waterOverflowStream = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 1, 8),
    new THREE.MeshStandardMaterial({ color: 0x5db9ff, transparent: true, opacity: 0.8 }));
  waterOverflowStream.visible = false;
  scene.add(waterOverflowStream);
  // 入れすぎて縁からこぼれる米粒
  var riceOverflowDrops = [];
  for (var od = 0; od < 6; od++) {
    var odrop = new THREE.Mesh(new THREE.SphereGeometry(0.021, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }));
    odrop.visible = false;
    odrop.userData.phase = od / 6;
    scene.add(odrop);
    riceOverflowDrops.push(odrop);
  }

  // ---- 研ぎ道具 (木のしゃもじ) ----
  // 置き場所 (ホーム) はカウンターの右手前。長押しで掴んで釜のまわりで回すと研げる
  var TOOL_HOME = new THREE.Vector3(0.8, ISLAND_TOP, -2.05);
  var toolGroup = new THREE.Group();
  toolGroup.name = 'tool';
  toolGroup.position.copy(TOOL_HOME);
  var toolMat = new THREE.MeshStandardMaterial({ color: 0xc79a5e, roughness: 0.75, emissive: 0x000000 });
  var toolBlade = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), toolMat);
  toolBlade.scale.set(0.085, 0.115, 0.028);
  toolBlade.position.y = 0.03; toolBlade.castShadow = true;
  var toolHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.42, 10), toolMat);
  toolHandle.position.y = 0.33; toolHandle.castShadow = true;
  var toolKnob = new THREE.Mesh(new THREE.SphereGeometry(0.046, 10, 8), toolMat);
  toolKnob.position.y = 0.56;
  toolGroup.add(toolBlade); toolGroup.add(toolHandle); toolGroup.add(toolKnob);
  var toolHit = makeHitBox(0.6, 0.85, 0.6, 'tool');
  toolHit.position.y = 0.28;
  toolGroup.add(toolHit);
  scene.add(toolGroup);
  toolGroup.visible = false; // v9: 研ぎ道具は使わない (お米を洗う工程は自動のアニメーション)
  // v15: 道具立て (しゃもじ置き) は使わなくなったので削除した
  var holdingTool = false;
  var toolTarget = TOOL_HOME.clone();
  var lastToolAngle = null;
  function toolHoverY() { return potPivot.position.y + POT_H * potShrink - 0.02; }
  function startToolReturn() {
    var fromP = toolGroup.position.clone();
    var fromRZ = toolGroup.rotation.z, fromRX = toolGroup.rotation.x;
    addTween(0.45, function (k) {
      toolGroup.position.lerpVectors(fromP, TOOL_HOME, k);
      toolGroup.rotation.z = fromRZ * (1 - k);
      toolGroup.rotation.x = fromRX * (1 - k);
    }, function () {
      toolGroup.position.copy(TOOL_HOME);
      toolGroup.rotation.set(0, 0, 0);
    });
  }

  // ================= アニメーション (トゥイーン) =================
  var tweens = [];
  function addTween(dur, update, done) { tweens.push({ t: 0, dur: dur, update: update, done: done }); }
  function easeInOut(k) { return k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; }
  function stepTweens(dt) {
    for (var i = tweens.length - 1; i >= 0; i--) {
      var tw = tweens[i];
      tw.t += dt;
      var k = Math.min(1, tw.t / tw.dur);
      tw.update(easeInOut(k));
      if (k >= 1) { tweens.splice(i, 1); if (tw.done) tw.done(); }
    }
  }

  // ---- 炊飯器モデルの読み込み ----
  var lidPivot = null, lidCurrent = 0, lidTarget = 0, lidClosing = false;
  var LID_MAX = 1.75; // 約100度
  var cookerModelKind = 'none'; // 'vinish' | 'old' | 'fallback'

  // 釜メッシュを取り出して potInner へ入れ、炊飯器内での位置と縮小率を実測する
  // (potBB はモデル本来の単位で、正規化前に測ったものを受け取る)
  function setupPotFromModel(potMesh, rootBB, protoScale, potBB) {
    var bb = potBB;
    var s = POT_H / (bb.max.y - bb.min.y);
    potMesh.removeFromParent();
    while (potInner.children.length) potInner.remove(potInner.children[0]);
    potInner.add(potMesh);
    potBaseScale = s;
    potBasePos.set(-(bb.min.x + bb.max.x) / 2 * s, -bb.min.y * s, -(bb.min.z + bb.max.z) / 2 * s);
    POT_R_OUT = (bb.max.x - bb.min.x) / 2 * s;
    // 炊飯器の中での釜の位置 (本体基準・正規化後のスケールで換算)
    INSIDE_POS.set(
      COOKER_POS.x + ((bb.min.x + bb.max.x) / 2 - (rootBB.min.x + rootBB.max.x) / 2) * protoScale,
      ISLAND_TOP + (bb.min.y - rootBB.min.y) * protoScale,
      COOKER_POS.z + ((bb.min.z + bb.max.z) / 2 - (rootBB.min.z + rootBB.max.z) / 2) * protoScale);
    POT_INSERT_K = clamp((bb.max.y - bb.min.y) * protoScale / POT_H, 0.4, 1.2);
    shrinkTarget = POT_INSERT_K;
    setPotShrink(POT_INSERT_K);
    if (potLocation === 'inside') potPivot.position.copy(INSIDE_POS);
  }

  function loadCookerVinish(b64) {
    parseB64(b64, function (gltf) {
      var root = gltf.scene;
      root.traverse(function (o) { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      var rootBB = new THREE.Box3().setFromObject(root);
      // 内釜 = Nonstick 素材のメッシュ、蓋 = 'Lid' ノード (ヒンジピボット付き)
      var potMesh = null;
      root.traverse(function (o) { if (o.isMesh && o.material && o.material.name === 'Nonstick') potMesh = o; });
      // v8: 素材の質感を調整 (プラスチックのツヤ、ガラスは強い反射、ステンレスの蓋は金属感)
      (function tuneCookerMaterials() {
        var cache = {};
        root.traverse(function (o) {
          if (!o.isMesh || !o.material) return;
          var m = o.material;
          if (m.name === 'Plastic_White' || m.name === 'Plastic_Grey') {
            if (!cache[m.uuid]) {
              // クリアコート (MeshPhysicalMaterial) は見た目の差が小さいのに描画が重いので使わない
              m.roughness = m.name === 'Plastic_White' ? 0.28 : 0.36;
              withEnv(m, 0.5);
              cache[m.uuid] = m;
            }
            o.material = cache[m.uuid];
          } else if (m.name === 'Black_Glass') {
            m.roughness = 0.04; m.metalness = 0.5; withEnv(m, 1.4);
          } else if (m.name === 'Steel') {
            m.roughness = 0.26; withEnv(m, 1.2);
          }
        });
      })();
      var lidNode = root.getObjectByName('Lid');
      var potBB = potMesh ? new THREE.Box3().setFromObject(potMesh) : null;
      if (potMesh) potMesh.removeFromParent();
      var proto = new THREE.Group();
      proto.add(root);
      var sN = normalizeHeight(proto, COOKER_H);
      cookerGroup.add(proto);
      if (potMesh) setupPotFromModel(potMesh, rootBB, sN, potBB);
      if (lidNode) lidPivot = lidNode; // ピボットがヒンジ位置にあるのでそのまま回せる
      // 前面に「炊飯/保温」の印刷ラベル (モデル本体には文字が無いので足す)
      (function frontLabel() {
        var cvs = document.createElement('canvas'); cvs.width = 512; cvs.height = 128;
        var ctx = cvs.getContext('2d');
        ctx.fillStyle = '#f4f1ea';
        if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(6, 10, 500, 108, 18); ctx.fill(); } else ctx.fillRect(6, 10, 500, 108);
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = '#d23c1e';
        ctx.beginPath(); ctx.arc(96, 64, 26, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.font = '800 34px system-ui, sans-serif'; ctx.fillText('炊', 96, 66);
        ctx.fillStyle = '#333'; ctx.font = '800 44px system-ui, sans-serif'; ctx.fillText('炊飯', 196, 66);
        ctx.fillStyle = '#3f9e58';
        ctx.beginPath(); ctx.arc(330, 64, 16, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#555'; ctx.font = '700 38px system-ui, sans-serif'; ctx.fillText('保温', 420, 66);
        var tex = new THREE.CanvasTexture(cvs); tex.encoding = THREE.sRGBEncoding;
        // v15: 平らな板だと本体の丸みから浮くので、本体表面を実測して同じ曲率の円筒の一部に貼る
        cookerGroup.updateMatrixWorld(true);
        var rc = new THREE.Raycaster(), LY = 0.20;
        function surfZ(x, y) {
          var o = cookerGroup.localToWorld(new THREE.Vector3(x, y, 2));
          var d = new THREE.Vector3(0, 0, -1).transformDirection(cookerGroup.matrixWorld);
          rc.set(o, d);
          var hits = rc.intersectObject(proto, true).filter(function (h) { return h.object.visible; });
          return hits.length ? cookerGroup.worldToLocal(hits[0].point.clone()).z : null;
        }
        var z0 = surfZ(0, LY), zl = surfZ(-0.19, LY), zr = surfZ(0.19, LY), zt = surfZ(0, LY + 0.05), zb = surfZ(0, LY - 0.05);
        var R = 0.46, slope = -0.06;
        if (z0 !== null && zl !== null && zr !== null) {
          var dz = z0 - (zl + zr) / 2;
          if (dz > 0.002) R = clamp((0.19 * 0.19 + dz * dz) / (2 * dz), 0.25, 1.2); // 弦の長さ 0.19 とそのへこみから半径を求める
          else R = 1.5; // ほぼ平ら
        } else z0 = 0.452;
        if (zt !== null && zb !== null) slope = (zt - zb) / 0.10; // 上へ行くほど前へ出る/引っ込む
        var Rl = R + 0.004;
        var labelMesh = new THREE.Mesh(
          new THREE.CylinderGeometry(Rl, Rl, 0.105, 32, 1, true, -(0.42 / Rl) / 2, 0.42 / Rl),
          new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
        labelMesh.position.z = -R; // 円筒の中心は本体の軸、手前の面が本体表面に密着
        var plane = new THREE.Group();
        plane.add(labelMesh);
        plane.position.set(0, LY, z0);
        plane.rotation.x = Math.atan(slope);
        cookerGroup.add(plane);
        console.log('cooker label: surfaceZ=' + (z0 && z0.toFixed(3)) + ' radius=' + R.toFixed(3) + ' slope=' + slope.toFixed(3));
      })();
      cookerModelKind = 'vinish';
      loadDone++;
    }, function (err) {
      console.error('riceCookerV3', err);
      loadFailed.push('炊飯器');
      loadCookerOld();
    });
  }

  function loadCookerOld() {
    var b64 = window.KITCHEN_B64 && window.KITCHEN_B64.riceCooker;
    if (!b64) {
      var fm = fallbackBox(0xf2f2f2, 0.9, 0.7, 0.85); fm.position.y = 0.35; cookerGroup.add(fm);
      loadFailed.push('炊飯器'); loadDone++;
      return;
    }
    parseB64(b64, function (gltf) {
      var root = gltf.scene;
      root.traverse(function (o) { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      var rootBB = new THREE.Box3().setFromObject(root);
      var potMesh = root.getObjectByName('appliance_rice_cooker_pot_Cylinder146');
      var strainer = root.getObjectByName('appliance_rice_cooker_strainer_Cylinder143');
      var lidMesh = root.getObjectByName('appliance_rice_cooker_lid_Cylinder144');
      var bodyMesh = root.getObjectByName('appliance_rice_cooker_Cylinder136');
      var switchMesh = root.getObjectByName('appliance_rice_cooker_switch_Cylinder147');
      if (bodyMesh) bodyMesh.material = cookerBodyMat;
      if (switchMesh) switchMesh.material = cookBtnMat;
      if (lidMesh) lidMesh.material = new THREE.MeshStandardMaterial({ color: 0xdfe3e6, roughness: 0.3, metalness: 0.45 });
      if (potMesh) potMesh.material = new THREE.MeshStandardMaterial({ color: 0x2f3237, roughness: 0.45, metalness: 0.35, side: THREE.DoubleSide });
      var potBB = potMesh ? new THREE.Box3().setFromObject(potMesh) : null;
      if (potMesh) potMesh.removeFromParent();
      var proto = new THREE.Group();
      proto.add(root);
      var sN = normalizeHeight(proto, COOKER_H);
      cookerGroup.add(proto);
      if (potMesh) setupPotFromModel(potMesh, rootBB, sN, potBB);
      if (strainer) strainer.visible = false;
      if (lidMesh) {
        lidMesh.position.y -= 1.30; // 釜を出したぶん蓋を本体の上に下ろす
        scene.updateMatrixWorld(true);
        var lbb = new THREE.Box3().setFromObject(lidMesh);
        var hingeWorld = new THREE.Vector3((lbb.min.x + lbb.max.x) / 2, (lbb.min.y + lbb.max.y) / 2, lbb.min.z);
        var hingeLocal = cookerGroup.worldToLocal(hingeWorld.clone());
        lidPivot = new THREE.Group();
        lidPivot.position.copy(hingeLocal);
        cookerGroup.add(lidPivot);
        lidPivot.attach(lidMesh);
      }
      // 旧モデルには操作パネルが無いので足す
      var panelMesh = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 0.04),
        new THREE.MeshStandardMaterial({ color: 0x22242a, roughness: 0.35 }));
      panelMesh.position.set(0, 0.38, 0.475); panelMesh.rotation.x = -0.15;
      cookerGroup.add(panelMesh);
      cookerModelKind = 'old';
      loadDone++;
    }, function (err) {
      console.error('riceCooker', err);
      var m = fallbackBox(0xf2f2f2, 0.9, 0.7, 0.85); m.position.y = 0.35; cookerGroup.add(m);
      loadFailed.push('炊飯器'); loadDone++;
    });
  }

  if (window.KITCHEN_B64 && window.KITCHEN_B64.riceCookerV3) loadCookerVinish(window.KITCHEN_B64.riceCookerV3);
  else loadCookerOld();
  setPotShrink(POT_INSERT_K);

  // ---- ペンギン (脇に立って見守るだけ) ----
  var penguin = new THREE.Group();
  penguin.name = 'penguin';
  penguin.position.set(2.35, 0, -1.25);
  penguin.rotation.y = -0.35;
  scene.add(penguin);
  var mixer = null;
  function onPenguin(gltf) {
    var model = gltf.scene;
    model.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
    model.updateMatrixWorld(true);
    var bb = new THREE.Box3().setFromObject(model);
    var mh = bb.max.y - bb.min.y;
    if (mh > 0) {
      var ms = 2.2 / mh;
      model.scale.setScalar(ms);
      model.position.set(-(bb.min.x + bb.max.x) / 2 * ms, -bb.min.y * ms, -(bb.min.z + bb.max.z) / 2 * ms);
    }
    penguin.add(model);
    mixer = new THREE.AnimationMixer(model);
    var idleClip = null;
    gltf.animations.forEach(function (clip) { if (clip.name.split('|').pop() === 'Idle') idleClip = clip; });
    if (idleClip) mixer.clipAction(idleClip).play();
    loadDone++;
  }
  if (window.MODEL_B64) {
    parseB64(window.MODEL_B64, onPenguin, function (err) {
      console.error('penguin', err);
      var m = fallbackBox(0x34558b, 0.6, 1.4, 0.5); m.position.y = 0.7; penguin.add(m);
      loadFailed.push('ペンギン'); loadDone++;
    });
  } else { loadDone++; }

  // ================= ゲームの状態 =================
  var RICE_MAX = 600, WATER_MAX = 1.2;
  var SPEED_LABELS = ['すごく遅い', 'とても遅い', '遅い', 'やや遅い', '普通', 'やや早い', '早い', 'とても早い', 'かなり早い', 'すごく早い'];
  var ALT_ENDINGS = [
    { title: '出前を取った', line: '釜を持ってキッチンの外へ出てしまった…。結局、出前を取って済ませた。' },
    { title: '外食に行った', line: '釜を持ったままそのまま外へ…。今日のごはんは外食で済ませた。' },
    { title: 'パンを食べた', line: '釜を持ってキッチンの外へ…。近くのパン屋さんでパンを買って食べた。' }
  ];
  var game = {
    state: 'title',       // title → opening → emerging → rice → toSink → water1 → washing → drain → water2 → toCooker → cooking → result
    rice: 0, water: 0, cycle: 0, cloudiness: 0,
    lastScore: null,
    drainStartWater: 0, drainedThisStep: 0, spillTime: 0,
    spilledRice: 0, spilledWater: 0,
    resultTitle: '', resultDetail: '', altEnding: null,
    clean: 0, damage: 0, washTimeEff: 0, totalDrained: 0, drainFracAvg: 0, drainCount: 0, riceLost: 0, riceAdded: 0, maxRice: 0, drainBase: 0, drainRice0: 0, drainLost0: 0, score: null, awaitCook: false,
    gauge: { on: false, v: 0, t: 0, kind: null, grace: 0 }, pourTarget: null, pouring: false, drainTargetW: 0, drainTargetR: 0
  };
  var potLocation = 'inside'; // inside | counter | sink | floor | moving
  var potSet = false;         // 炊飯器にセット済みか
  var holding = null;         // 'rice' | 'water' | 'drain'
  var tilt = 0;
  var riceDraining = false;      // 水がなくなってお米が捨てられている間
  var drainActive = false;       // 排水を続けている間
  var overflowingRice = false;   // お米を入れすぎてこぼれている間
  var overflowingWater = false;  // 水を入れすぎてこぼれている間

  function dispRice() { return Math.round(game.rice / 10) * 10; }
  function cycleBaseCloud() { return Math.max(0.2, 1 - game.cycle * 0.3); } // cycle = 採点済みの研ぎ回数
  function potUnderFaucet() { return potLocation === 'sink' && !carrying && !potSet; }

  // ================= v9: スマホ縦画面 ガイド進行 =================
  // 流れ: タイトル → スタート (炊飯器から釜が出る) → ①お米(縦ゲージ・合) → ②水(縦ゲージ・ℓ)
  //       → お米を洗う → ③水を流す(湾曲ゲージ) → ④水(縦ゲージ) → 炊飯 → 結果 (元気モリモリご飯パワー 0-100%)
  // 操作は画面下の「押している間だけ動く」ボタン。カメラは釜に追従する。
  var RICE_RATE = 260, WATER_RATE = 0.7, DRAIN_RATE = 0.8, DRAIN_RICE_RATE = 300; // 目標量まで入れる/流す速さ (お米 g/秒、水 ℓ/秒)
  var UNIT_RICE_G = 150;   // お米 1合 = 150g (最大 600g = 4合)
  var titleEl = el('title'), hudEl = el('hud');
  var STEP_INFO = {
    rice:   { no: 'STEP 1', name: 'お米を入れる', gauge: 'rice', hold: 'ストップ',
              hint: 'ゲージが動くよ。ちょうどいい量のところでタップして止めよう (1合=150g)' },
    water1: { no: 'STEP 2', name: '水を入れる', gauge: 'water', blue: true, hold: 'ストップ',
              hint: 'お米を洗うための水の量を、タップで止めて決めよう' },
    wash:   { no: 'STEP 3', name: 'お米を研ぐ', gauge: 'wash', blue: true, hold: '研ぎ終わり',
              hint: '画面をクルクル円を描くようになぞって、お米を研ごう' },
    drain:  { no: 'STEP 4', name: '水を流す', gauge: 'arc', blue: true, hold: 'ストップ',
              hint: 'ゲージをタップで止めて、水を流す量を決めよう。流しすぎには注意！' },
    water2: { no: 'STEP 5', name: '水を入れる', gauge: 'water', blue: true, hold: 'ストップ',
              hint: '残った水に足す量を、タップで止めて決めよう。表示は合計の量だよ' }
  };
  var BUSY_INFO = {
    opening:  { name: '炊飯器をあけるよ', hint: '', chips: false },
    emerging: { name: '釜を出すよ', hint: '', chips: false },
    toSink:   { name: '釜を流しへ運ぶよ', hint: '', chips: true },
    toCooker: { name: '釜を炊飯器へ', hint: '', chips: true },
    cooking:  { name: '炊いています…', hint: '', chips: true }
  };
  // ゲージ値 v(0〜1) → 量。お米は 0.05合刻み、水は 0.01ℓ刻みに丸める (表示と実際の量を一致させる)
  function riceFromV(v) { return Math.round(v * (RICE_MAX / UNIT_RICE_G) * 20) / 20 * UNIT_RICE_G; }
  function waterFromV(v) { return Math.round(v * WATER_MAX * 100) / 100; }
  function fmtRice() { return (game.rice / UNIT_RICE_G).toFixed(2) + '合'; }
  function fmtWater() { return game.water.toFixed(2) + 'ℓ'; }

  var ticksFor = '';
  function buildTicks(kind) {
    if (ticksFor === kind) return;
    ticksFor = kind;
    var box = el('vgTicks'); box.innerHTML = '';
    var max = kind === 'rice' ? RICE_MAX / UNIT_RICE_G : WATER_MAX;
    var minor = kind === 'rice' ? 0.5 : 0.1, majorEvery = kind === 'rice' ? 2 : 2;
    var n = Math.round(max / minor);
    for (var i = 0; i <= n; i++) {
      var v = i * minor, isMajor = (i % majorEvery) === 0;
      var t = document.createElement('div');
      t.className = 'vgTick' + (isMajor ? '' : ' minor');
      t.style.bottom = (v / max * 100) + '%';
      t.textContent = isMajor ? (kind === 'rice' ? v.toFixed(0) + '合' : v.toFixed(1) + 'ℓ') : '';
      box.appendChild(t);
    }
  }
  function renderUI() {
    var st = game.state;
    titleEl.style.display = st === 'title' ? 'flex' : 'none';
    var info = STEP_INFO[st], busy = BUSY_INFO[st];
    var on = !!(info || busy);
    hudEl.style.display = on ? 'block' : 'none';
    if (!on) return;
    var controls = hudEl.querySelector('.controls');
    var chips = hudEl.querySelector('.chips');
    if (info) {
      el('stepNo').textContent = info.no;
      el('stepName').textContent = info.name;
      el('stepHint').textContent = info.hint;
      chips.style.display = 'flex';
      var hb = el('btnHold'); hb.textContent = info.hold; hb.className = 'btn holdBtn ' + (info.gauge === 'wash' ? 'washEnd' : 'stopBtn');
      var isArc = info.gauge === 'arc', isWash = info.gauge === 'wash';
      el('vgaugeWrap').style.display = (isArc || isWash) ? 'none' : 'flex';
      el('arcWrap').style.display = isArc ? 'block' : 'none';
      el('washWrap').style.display = isWash ? 'block' : 'none';
      if (!isArc && !isWash) {
        buildTicks(info.gauge);
        el('vgFill').className = 'vgFill' + (info.gauge === 'water' ? ' water' : '');
      }
    } else {
      el('stepNo').textContent = '';
      el('stepName').textContent = busy.name;
      el('stepHint').textContent = busy.hint;
      chips.style.display = busy.chips ? 'flex' : 'none';
      controls.style.display = 'none';
      el('vgaugeWrap').style.display = 'none';
      el('arcWrap').style.display = 'none';
      el('washWrap').style.display = 'none';
    }
    hudCache = {};
    hudUpdate();
  }

  var hudCache = {};
  function setText(id, v) { if (hudCache[id] !== v) { hudCache[id] = v; el(id).textContent = v; } }
  var arcPathEl = null, arcLen = 0;
  function hudUpdate() {
    if (hudEl.style.display === 'none') return;
    setText('chipRice', 'お米 ' + fmtRice());
    setText('chipWater', '水 ' + fmtWater());
    var st = game.state, info = STEP_INFO[st];
    if (!info) return;
    var g = game.gauge;
    // 「ストップ」ボタンはゲージが動いている間だけ出す (画面のどこをタップしても止まる)
    var showBtn = (g.on || st === 'wash') ? 'flex' : 'none';
    if (hudCache.controls !== showBtn) { hudCache.controls = showBtn; hudEl.querySelector('.controls').style.display = showBtn; }
    if (info.gauge === 'rice' || info.gauge === 'water') {
      var isRice = info.gauge === 'rice';
      var fill = el('vgFill');
      fill.style.height = (clamp(g.v, 0, 1) * 100).toFixed(1) + '%';
      fill.classList.remove('over');
      // water2 では「残り + 足す量 = 合計」を表示する (上限 1.2ℓ)
      var waterShown = st === 'water2' ? Math.min(game.water + waterFromV(g.v), WATER_MAX) : waterFromV(g.v);
      setText('vgValue', isRice ? (riceFromV(g.v) / UNIT_RICE_G).toFixed(2) + '合' : waterShown.toFixed(2) + 'ℓ');
    } else if (info.gauge === 'wash') {
      el('barClean').style.width = (clamp(game.clean, 0, 1) * 100).toFixed(1) + '%';
      el('barDmg').style.width = (clamp(game.damage, 0, 1) * 100).toFixed(1) + '%';
      setText('pctClean', Math.round(game.clean * 100) + '%');
      setText('pctDmg', Math.round(game.damage * 100) + '%');
      var sl = (game.water < 0.02 && game.rice > 0) ? '水がないと研げないよ'
        : rinse.speedRev < 0.15 ? 'クルクル回そう'
        : rinse.speedRev <= 1.0 ? 'いい速さ！ゆっくり研げているよ'
        : rinse.speedRev <= 1.8 ? 'ちょっと速いよ。ゆっくりにしよう'
        : '速すぎ！お米がいたんじゃうよ';
      setText('washSpeed', sl);
    } else if (info.gauge === 'arc') {
      var t = clamp(g.v, 0, 1);
      el('arcBlue').setAttribute('stroke-dasharray', (t * 100).toFixed(2) + ' 200');
      setText('arcValue', Math.round(t * 100) + '%');
      try {
        if (!arcPathEl) arcPathEl = el('arcBg');
        if (!arcLen) arcLen = arcPathEl.getTotalLength();
        if (arcLen) {
          var pt = arcPathEl.getPointAtLength(t * arcLen);
          var dot = el('arcDot'); dot.setAttribute('cx', pt.x.toFixed(1)); dot.setAttribute('cy', pt.y.toFixed(1));
        }
      } catch (e) { /* 描画前は長さが取れないことがある */ }
      setText('arcNote', g.on ? 'タップで止める' : '水を流しています…');
    }
  }

  function setState(next) {
    game.state = next;
    holding = null;
    el('btnHold').classList.remove('active');
    game.gauge.on = false;
    if (next === 'wash') resetRinse();
    renderUI();
    if (STEP_INFO[next]) startGauge();
    penguin.visible = !(next === 'title' || next === 'opening');
    if (next === 'result') showResult(); else resultEl.style.display = 'none';
  }

  // ---- 自動で往復するゲージ (タップ/クリックで止める) ----
  var GAUGE_SWEEP = { rice: 1.5, water: 1.4, arc: 1.7 }; // 0→1 にかかる秒数 (往復する)
  function startGauge() {
    var info = STEP_INFO[game.state];
    if (!info || info.gauge === 'wash') return; // 研ぎはゲージではなく、なぞる操作
    var g = game.gauge;
    g.on = true; g.v = 0; g.t = 0; g.kind = info.gauge; g.grace = 0.3; // 切り替え直後の誤タップを無視する猶予
    game.pouring = false;
  }
  function updateGauge(dt) {
    var g = game.gauge;
    if (!g.on) return;
    g.t += dt; g.grace = Math.max(0, g.grace - dt);
    var ph = (g.t / GAUGE_SWEEP[g.kind]) % 2;
    g.v = ph < 1 ? ph : 2 - ph; // 0→1→0→… の往復
  }
  function retryGauge(msg) {
    var st = game.state;
    startGauge();
    el('stepHint').textContent = msg;
    addTween(1.8, function () {}, function () {
      if (game.state === st && STEP_INFO[st]) el('stepHint').textContent = STEP_INFO[st].hint;
    });
  }
  function stopGauge() {
    var g = game.gauge;
    if (!g.on || g.grace > 0) return false;
    var st = game.state, v = g.v;
    g.on = false;
    if (st === 'rice') {
      var ramt = riceFromV(v); // ゲージは「入れたあとのお米の量」。いまの量以下なら入れない
      if (ramt > game.rice + 3) { game.pourTarget = ramt; game.pouring = true; holding = 'rice'; }
      else { game.pouring = true; finishPour(); }
    } else if (st === 'water1' || st === 'water2') {
      if (st === 'water2') {
        // v20: water2 は「残った水に足す」量がゲージの意味。捨て切らなかった残り水 + 足した水 が合計になる
        var addAmt = waterFromV(v); // ゲージは「足す水の量」
        var wtarget = Math.min(game.water + addAmt, WATER_MAX); // 合計は上限 1.2ℓ を超えない
        if (addAmt > 0.02 && wtarget > game.water + 0.001) { game.pourTarget = wtarget; game.pouring = true; holding = 'water'; }
        else { game.pouring = true; finishPour(); }
      } else {
        var wtot = waterFromV(v); // water1: ゲージは「入れたあとの水の量」(釜は空なので合計と同じ)
        if (wtot > game.water + 0.02) { game.pourTarget = wtot; game.pouring = true; holding = 'water'; }
        else { game.pouring = true; finishPour(); }
      }
    } else if (st === 'drain') {
      var base = game.water;
      game.drainRice0 = game.rice; game.drainLost0 = game.riceLost; game.drainBase = base;
      if (v <= 0.7) { game.drainTargetW = base * (1 - v / 0.7); game.drainTargetR = game.rice; } // 7割で水が全部流れる
      else { game.drainTargetW = 0; game.drainTargetR = game.rice * (1 - (v - 0.7) / 0.3); }   // そこから先はお米も。10割で全部
      game.pouring = true; holding = 'drain';
    }
    return true;
  }
  // 注ぎ・排水が目標に達したら、少し間を置いて次の手順へ自動で進む
  function finishPour() {
    if (!game.pouring) return;
    game.pouring = false; holding = null; game.pourTarget = null;
    var st = game.state;
    if (st === 'drain') {
      // 排水の達成率 (この工程で流した水 ÷ 工程開始時の水) を記録し、完了した排水すべての平均を保つ
      var frac = clamp(game.drainedThisStep / Math.max(game.drainStartWater, 1e-6), 0, 1);
      game.drainFracAvg = (game.drainFracAvg * game.drainCount + frac) / (game.drainCount + 1);
      game.drainCount++;
    }
    addTween(0.8, function () {}, function () { if (game.state === st) nextStep(); });
  }
  function holdBegin() { stopGauge(); }   // 動作確認用の別名
  function holdEnd() {}
  (function bindButtons() {
    el('btnNext').style.display = 'none'; // v10: 「次へ」ボタンは不要 (タップで止めると自動で進む)
    // 画面のどこをタップ/クリックしても止まる (ボタンも含む)。ただし右上のリスタートボタンは除く
    window.addEventListener('pointerdown', function (ev) {
      if (ev.target.closest && ev.target.closest('#btnRestartTop')) return;
      if (!game.gauge.on) return;
      if (resultEl.style.display !== 'none' || titleEl.style.display !== 'none') return;
      ev.preventDefault();
      stopGauge();
    });
    window.addEventListener('keydown', function (ev) {
      if ((ev.code === 'Space' || ev.code === 'Enter') && !ev.repeat && game.gauge.on) { ev.preventDefault(); stopGauge(); }
    });
    el('btnStart').addEventListener('click', startGame);
    el('btnCook').addEventListener('click', pressCook); // v20: 画面中央の「炊飯」ボタン
    el('btnShare').addEventListener('click', shareResult); // v28: 「シェア」ボタン (旧「結果をシェア」と「Xでポスト」を統合)
    el('btnSaveImage').addEventListener('click', saveResultImage); // v26: 結果画像をPNGで保存
    el('btnRestartTop').addEventListener('click', restart); // 右上の常設リスタートボタン
    el('btnHold').addEventListener('click', function () { if (game.state === 'wash') finishWash(); });
    // お米を研ぐ: 画面をクルクルなぞる (ボタン以外ならどこでも)
    window.addEventListener('pointerdown', function (ev) {
      if (game.state !== 'wash' || (ev.target.closest && ev.target.closest('button'))) return;
      rinse.dragging = true; rinse.last = null; rinse.lastVec = null;
      rinseMove(ev.clientX, ev.clientY, ev.timeStamp);
    });
    window.addEventListener('pointermove', function (ev) { if (rinse.dragging && game.state === 'wash') rinseMove(ev.clientX, ev.clientY, ev.timeStamp); });
    ['pointerup', 'pointercancel'].forEach(function (n) { window.addEventListener(n, function () { rinse.dragging = false; rinse.last = null; rinse.lastVec = null; }); });
  })();


  // ================= v13: お米を研ぐ (クルクルなぞる) =================
  // 画面を円を描くようになぞると、ペンギンのフリッパーが釜の中をかき回す。
  //  - 回す速さ: ゆっくり研ぐのが一番いい。0.15回転/秒未満は弱すぎて研げない。
  //    0.4〜1.0回転/秒が「やさしいゾーン」で効率100%。速くなるほど効率が落ち、2.5回転/秒以上は25%まで下がる
  //  - いたみ: やさしいゾーンではほぼいたまない。ゾーンより速いと、研ぎゲージ (きれい度) が
  //    高いほど同じ速さでも傷みやすくなる (ゲージ満タン付近では序盤の数倍の速さでいたむ)
  //  - 時間: 効率のいい研ぎを続けた時間 (washTimeEff) が長いほど研ぎの点数が上がる
  //  - 濁り: 研ぐと水は少しづつ濁っていく (急に真っ白にはならない)。きれい度が上がるほど
  //    濁りの上限は上がるが、近づく速さはゆっくり。お米は白いまま、いたむと黄ばんで粉っぽくなる
  var rinse = { dragging: false, last: null, lastVec: null, lastT: 0, omega: 0, idle: 0, speedRev: 0,
                progress: 0, over: 0, damage: 0, angle: 0, t: 0 };
  function resetRinse() {
    rinse.dragging = false; rinse.last = null; rinse.lastVec = null; rinse.omega = 0; rinse.idle = 0; rinse.speedRev = 0;
    rinse.progress = 0; rinse.over = 0; rinse.damage = 0; rinse.angle = 0; rinse.t = 0;
    game.clean = 0; game.damage = 0;
    flipperState.tipAngle = null; flipperState.bend = 0;
    applyFlipBend(0, rinse.angle); // 形も真っ直ぐに戻す
  }
  // 画面上の軌跡の「曲がる速さ」= 回している角速度 (rad/秒、画面上で時計回りが正)
  function rinseMove(x, y, tMs) {
    var t = tMs / 1000;
    if (!rinse.last) { rinse.last = { x: x, y: y }; rinse.lastT = t; return; }
    var vx = x - rinse.last.x, vy = y - rinse.last.y;
    if (vx * vx + vy * vy < 25) return; // 5px 未満の細かい揺れは無視
    if (rinse.lastVec) {
      var cross = rinse.lastVec.x * vy - rinse.lastVec.y * vx;
      var dot = rinse.lastVec.x * vx + rinse.lastVec.y * vy;
      var turn = Math.atan2(cross, dot);
      var dt = Math.max(0.008, t - rinse.lastT);
      var inst = clamp(turn / dt, -40, 40);
      rinse.omega += (inst - rinse.omega) * 0.3;
      rinse.idle = 0;
    }
    rinse.lastVec = { x: vx, y: vy };
    rinse.last = { x: x, y: y };
    rinse.lastT = t;
  }
  function riceHeight() { return game.rice > 0 ? 0.05 + (game.rice / RICE_MAX) * 0.15 : 0; }
  function waterHeight() { return game.water > 0.001 ? 0.04 + game.water * 0.18 : 0; }

  // フリッパー (ペンギンの手): ペンギンのフリッパーらしい涙型シルエット。
  //   先端 (y=0) は細く尖り、付け根から約4割のところで一番太くなり、付け根は細め。
  //   v21: 上下2ピース+関節ピボットはやめ、本体・白い内側とも「1枚の押し出し形状」にした。
  //   柔らかさは関節ではなく頂点変形で出す: 付け根 (y=FLIP_LEN) は動かず、先端ほど
  //   回転の接線方向へ遅れてたわむ (applyFlipBend)。法線は再計算しない (変形が小さく、
  //   ExtrudeGeometry の面の向きはほぼ保たれるため。毎フレームの再計算も避ける)。
  var FLIP_LEN = 0.92;      // フリッパー全体の長さ
  var flipper = new THREE.Group();    // 付け根グループ (向きは常に手前で固定)
  var flipperState = { tipAngle: null, bend: 0, maxOffset: 0, rootOffset: 0 };
  var flipBody = null, flipBelly = null; // 単一パーツ (本体 / 白い内側)
  (function () {
    var dark = new THREE.MeshStandardMaterial({ color: 0x1d2025, roughness: 0.55, metalness: 0.05 });
    var white = new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.7 });
    // 半幅プロファイル: s = 先端からの割合 (0=先端, 1=付け根)。付け根から約4割 (s≈0.6) で最大
    function halfW(s) {
      var a = Math.sin(Math.PI * (0.08 + 0.84 * s)); // 0.25 → 1 → 0.25 の膨らみ
      var tip = Math.min(1, s / 0.16); tip = tip * tip * (3 - 2 * tip); // 先端は滑らかに閉じる
      return 0.115 * a * (0.25 + 0.75 * tip);
    }
    // s の区間 [s0, s1] の輪郭 (y は flipper ローカルの s*FLIP_LEN で作る)
    // v23: 本体とベリーでステーション (s の刻み) を完全に一致させるため、N を引数にした。
    //   本体は s = k/24 (k=0..24)、ベリーは s = k/24 (k=2..22) で同じ格子点上に頂点が並ぶ
    function flipShape(s0, s1, xScale, N) {
      var sh = new THREE.Shape(), i, s;
      N = N || 24;
      for (i = 0; i <= N; i++) { s = s0 + (s1 - s0) * i / N; var x = -halfW(s) * xScale, y = s * FLIP_LEN; if (i === 0) sh.moveTo(x, y); else sh.lineTo(x, y); }
      for (i = N; i >= 0; i--) { s = s0 + (s1 - s0) * i / N; sh.lineTo(halfW(s) * xScale, s * FLIP_LEN); }
      sh.closePath();
      return sh;
    }
    function extrude(s0, s1, xScale, depth, bevel, curl, N) {
      var geo = new THREE.ExtrudeGeometry(flipShape(s0, s1, xScale, N),
        { depth: depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, steps: 1 });
      // 長さ方向の反り: 先端ほど奥 (-z) へ少し反る
      var pos = geo.getAttribute('position');
      for (var i = 0; i < pos.count; i++) {
        var s = pos.getY(i) / FLIP_LEN;
        pos.setZ(i, pos.getZ(i) - curl * s * s);
      }
      geo.computeVertexNormals();
      // 頂点変形用: 元位置と、共有ステーション s (= y/FLIP_LEN, 0=先端 / 1=付け根) を保存する。
      //   v23: たわみ係数 f は各ジオメトリの寸法からではなく、この共有 s だけから決める
      //   (flipBendF)。本体とベリーで同じ s の断面は必ず同じ変位を受けるので、
      //   たわんでも両者の間隔が変わらない。
      var base = new Float32Array(pos.array), sArr = new Float32Array(pos.count);
      for (var j = 0; j < pos.count; j++) sArr[j] = base[j * 3 + 1] / FLIP_LEN;
      geo.userData.base = base; geo.userData.s = sArr;
      return geo;
    }
    // --- 単一パーツ: 先端から付け根まで1枚の押し出し形状 ---
    flipBody = new THREE.Mesh(extrude(0, 1.0, 1, 0.034, 0.008, 0.05, 24), dark);
    flipBody.castShadow = true;
    flipper.add(flipBody);
    // 白い内側: 本体と同じ輪郭 (幅 0.72 倍)・同じステーション格子 (k=2..22) で作り、
    //   本体の前面 (z = 厚み+ベベル = 0.042、反りは同じ curl で相殺) から
    //   背面が 0.006 浮く位置に置く「面に沿うフォロワー」にする。
    //   旧位置 (offset 0.036) では背面が本体前面より約 0.010 内側に埋まっており、
    //   表面に出ている部分が約 0.004 しかなく、たわみ時に黒に飲み込まれて見えた。
    flipBelly = new THREE.Mesh(extrude(2 / 24, 22 / 24, 0.72, 0.006, 0.004, 0.05, 20), white);
    flipBelly.position.z = 0.052; // 本体前面 +0.042 / ベリー背面 -0.004 → 間隔 0.006
    flipper.add(flipBelly);
    var cap = new THREE.Mesh(new THREE.SphereGeometry(0.045, 14, 10), dark); // 付け根の丸キャップ (付け根端なので変形しない)
    cap.scale.set(1.0, 0.62, 0.55); cap.position.y = FLIP_LEN * 0.995;
    flipper.add(cap);
  })();
  flipper.visible = false;
  contentsGroup.add(flipper);
  // ふにゃふにゃ変形: 遅れ角 B に応じて全頂点を接線方向へずらす。
  //   接線方向はワールドの軌道接線 (-sin th, 0, cos th) を flipper のローカル系へ変換して使う
  //   (付け根の向きはカメラ固定なので、ローカルでもほぼ同じ向きになる)。
  //   変位 = 接線 * (B * 0.38 * f) + 奥向きの垂れ (-z 方向へ 0.25 * B * f)。
  //   v23: f は共有ステーション s だけの関数 flipBendF(s) とし、本体・ベリーとも
  //   ジオメトリ生成時に記録した userData.s から求める。各ジオメトリ自身の寸法からは
  //   決めないので、同じ s の断面は2枚とも寸分違わず同じ変位を受け、間隔が保たれる。
  function flipBendF(s) { var u = 1 - s; return u * u; } // 付け根 (s=1) で 0、先端 (s=0) で 1
  var _fq = new THREE.Quaternion(), _ft = new THREE.Vector3();
  function applyFlipBend(B, th) {
    flipper.updateWorldMatrix(true, false);
    flipper.getWorldQuaternion(_fq).invert();
    _ft.set(-Math.sin(th), 0, Math.cos(th)).applyQuaternion(_fq); // ローカル接線
    var maxOff = 0, rootOff = 0;
    var meshes = [flipBody, flipBelly];
    for (var m = 0; m < meshes.length; m++) {
      var geo = meshes[m].geometry, pos = geo.getAttribute('position');
      var base = geo.userData.base, sArr = geo.userData.s;
      for (var i = 0; i < pos.count; i++) {
        var fi = flipBendF(sArr[i]), lat = B * 0.38 * fi;
        var ox = _ft.x * lat, oy = _ft.y * lat, oz = _ft.z * lat - 0.25 * B * fi;
        pos.setXYZ(i, base[i * 3] + ox, base[i * 3 + 1] + oy, base[i * 3 + 2] + oz);
        var mag = Math.sqrt(ox * ox + oy * oy + oz * oz);
        if (mag > maxOff) maxOff = mag;
        if (fi < 0.02 && mag > rootOff) rootOff = mag;
      }
      pos.needsUpdate = true; // 法線は再計算しない (上のコメント参照)
    }
    flipperState.maxOffset = maxOff;
    flipperState.rootOffset = rootOff;
  }
  // 渦: 水面にういたお米つぶと、波紋の弧
  var swirlGroup = new THREE.Group();
  (function () {
    var grainMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 });
    var seed = 7;
    function rnd() { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; }
    for (var i = 0; i < 22; i++) {
      var gm = new THREE.Mesh(new THREE.SphereGeometry(1, 6, 5), grainMat);
      gm.scale.set(0.024, 0.011, 0.012);
      var a = rnd() * Math.PI * 2, r = 0.07 + rnd() * 0.30;
      gm.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      gm.rotation.y = -a + Math.PI / 2;
      swirlGroup.add(gm);
    }
    var ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, depthWrite: false });
    [0.17, 0.30].forEach(function (rr, k) {
      var arc = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.006, 6, 24, Math.PI * (0.9 - 0.2 * k)), ringMat);
      arc.rotation.x = Math.PI / 2; arc.rotation.z = k * 2.1;
      swirlGroup.add(arc);
    });
  })();
  swirlGroup.visible = false;
  contentsGroup.add(swirlGroup);

  var _rm = new THREE.Matrix4(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
  // 研ぎの効率カーブ (回転/秒 sp → 0〜1): ゆっくりが一番いい
  //   sp < 0.15: 0 / 0.15→0.4: 0→1 に上昇 / 0.4〜1.0: 1.0 (やさしいゾーン)
  //   1.0→2.5: 1.0→0.25 に低下 / sp ≥ 2.5: 0.25
  function washEffCurve(sp) {
    if (sp < 0.15) return 0;
    if (sp < 0.4) return (sp - 0.15) / 0.25;
    if (sp <= 1.0) return 1;
    if (sp < 2.5) return 1 - 0.75 * (sp - 1.0) / 1.5;
    return 0.25;
  }
  function updateRinse(dt) {
    var active = game.state === 'wash';
    flipper.visible = active;
    swirlGroup.visible = active && (game.rice > 0 || game.water > 0.001);
    if (!active) return;
    rinse.t += dt; rinse.idle += dt;
    if (rinse.idle > 0.12) rinse.omega *= Math.exp(-dt * 5); // 指が止まったら回転も止まる
    if (Math.abs(rinse.omega) < 0.05) rinse.omega = 0;
    var sp = Math.abs(rinse.omega) / (Math.PI * 2); // 回転/秒
    rinse.speedRev = sp;
    var eff = washEffCurve(sp);
    var hasWater = game.water > 0.02;
    if (!hasWater) eff *= 0.15; // 水がないとほとんど研げない
    if (rinse.progress < 1) rinse.progress = Math.min(1, rinse.progress + dt * 0.14 * eff);
    if (hasWater) game.washTimeEff += dt * eff; // 効率で重み付けした「研いだ時間」(全サイクル合算)
    // いたみ: やさしいゾーン (sp ≦ 1.0) では 0。速いほど・ゲージが高いほど傷みやすい。
    //   gaugeFactor = 0.3 + 1.9 * progress^1.5 (progress 0 で 0.3倍、1 で 2.2倍)
    //   速すぎ分: 0.05 * max(0, sp - 1.0) * gaugeFactor [/秒]
    //   研ぎすぎ分 (ゲージ満タン後も回し続ける): やさしいゾーンでは 0.002 * min(1, sp) * gaugeFactor [/秒]
    //     とごくわずかにし (ゆっくり長く研ぐ根気強い遊びを罰しない)、ゾーンより速いと従来どおり
    //     0.02 * min(1, sp) * gaugeFactor [/秒] でいたむ
    var gaugeFactor = 0.3 + 1.9 * Math.pow(rinse.progress, 1.5);
    var dmgRate = 0.05 * Math.max(0, sp - 1.0) * gaugeFactor;
    if (rinse.progress >= 1 && sp > 0.15) { rinse.over += dt; dmgRate += (sp <= 1.0 ? 0.002 : 0.02) * Math.min(1, sp) * gaugeFactor; }
    if (dmgRate > 0) rinse.damage = Math.min(1, rinse.damage + dt * dmgRate);
    // 研ぎすぎ (v20): 有効研ぎ時間が12秒を超えたら、ゆっくり研いでいても回し続けるだけで
    //   少しずついたむ (0.012/秒)。14秒を超えると採点でも減点される (computeScore 参照)
    if (hasWater && sp > 0.15 && game.washTimeEff > 12) rinse.damage = Math.min(1, rinse.damage + dt * 0.012);
    game.clean = rinse.progress; game.damage = rinse.damage;
    // 濁り: 目標 (きれい度に連動) へ向けて少しづつ (0.10/秒) だけ近づける
    if (hasWater) {
      var cloudTarget = Math.min(0.97, 0.08 + 0.84 * rinse.progress + 0.06 * Math.min(1, rinse.over / 6));
      if (game.cloudiness < cloudTarget) game.cloudiness = Math.min(cloudTarget, game.cloudiness + 0.10 * dt);
    }
    // フリッパーを回す (v21): 付け根の向きは常に手前 (カメラ側) で固定し、位置だけが
    //   かき回し円の上を回る。形は1パーツのまま、頂点変形でふにゃっとたわむ。
    var w = clamp(rinse.omega, -26, 26);
    rinse.angle += w * dt + (sp < 0.05 ? dt * 0.35 : 0); // 止まっているときはゆっくり漂う
    var th = rinse.angle;
    var surf = CONTENTS_BASE + riceHeight() + waterHeight();
    var R = 0.19 + 0.02 * Math.sin(rinse.t * 5);
    flipper.position.set(Math.cos(th) * R,
      surf - 0.035 + 0.012 * Math.sin(rinse.t * 9) * Math.min(1, sp), Math.sin(th) * R);
    flipper.rotation.set(0.16, 0, 0); // 付け根は常に手前向き (わずかに手前へ傾けるだけ)
    // たわみの遅れ: 遅れ角 tipAngle が rinse.angle を追う。回しているときは追従をゆるく
    //   (約6/秒) して先端が後ろに残り、止まったら速く追いついてほぼ真っ直ぐに戻る
    if (flipperState.tipAngle === null) flipperState.tipAngle = th;
    if (sp < 0.05) flipperState.tipAngle += dt * 0.35; // 漂い回転は遅れ角も一緒に回し、たわみが残らないようにする
    var dA = th - flipperState.tipAngle;
    while (dA > Math.PI) dA -= Math.PI * 2;
    while (dA < -Math.PI) dA += Math.PI * 2;
    var followK = Math.abs(w) > 0.5 ? 6 : 28;
    flipperState.tipAngle += dA * Math.min(1, dt * followK);
    var dB = flipperState.tipAngle - th;
    while (dB > Math.PI) dB -= Math.PI * 2;
    while (dB < -Math.PI) dB += Math.PI * 2;
    var bend = clamp(dB, -0.6, 0.6);
    flipperState.bend = bend;
    applyFlipBend(bend, th); // 1パーツのまま頂点をたわませる (付け根は動かない)
    // かき回す速さでほんの少し潰れる (柔らかい素材感)
    var sq = Math.min(1, sp);
    flipper.scale.set(1 + 0.05 * sq, 1 - 0.03 * sq, 1);
    // 渦: 水面の高さで、回す向きにお米つぶが回る
    swirlGroup.position.y = surf + 0.012;
    swirlGroup.rotation.y -= w * dt * 0.9;
  }
  function finishWash() {
    if (game.state !== 'wash') return;
    rinse.dragging = false;
    game.drainBase = game.water; game.drainRice0 = game.rice; game.drainLost0 = game.riceLost;
    setState('drain');
  }

  // ---- 進行 ----
  function movePotTo(dest, dur, shrink, done) {
    var from = potPivot.position.clone();
    shrinkTarget = shrink;
    potLocation = 'moving';
    addTween(dur, function (k) {
      potPivot.position.lerpVectors(from, dest, k);
      potPivot.position.y = from.y + (dest.y - from.y) * k + Math.sin(k * Math.PI) * 0.32;
    }, function () { potPivot.position.copy(dest); if (done) done(); });
  }
  function startGame() {
    if (game.state !== 'title') return;
    hideCookButton();
    lidTarget = 1;
    setState('opening'); // 蓋が開いたら frame() が emergePot() を呼ぶ
  }
  function emergePot() {
    if (game.state !== 'opening') return;
    setState('emerging');
    movePotTo(new THREE.Vector3(WORK_POS.x, ISLAND_TOP, WORK_POS.z), 1.2, 1, function () {
      potLocation = 'counter';
      setState('rice');
    });
  }
  function nextStep() {
    var st = game.state;
    if (st === 'rice') {
      setState('toSink');
      movePotTo(new THREE.Vector3(SINK_POS.x, SINK_POS.y, SINK_POS.z), 1.1, 1, function () {
        potLocation = 'sink';
        setState('water1');
      });
    } else if (st === 'water1') {
      setState('wash'); // 研ぎ: クルクルなぞって研ぐ
    } else if (st === 'drain') {
      // 水やお米を全部流してしまっても、入れなおしはなく次の工程 (水を入れる → 炊飯) へ進む
      setState('water2');
    } else if (st === 'water2') {
      setPotInCooker();
    }
  }
  // 釜を炊飯器へ戻し、蓋を閉める → 蓋が閉まりきったら「炊飯」ボタンを出す (frame の lidClosing 検知)
  function setPotInCooker() {
    setState('toCooker');
    movePotTo(INSIDE_POS, 1.2, POT_INSERT_K, function () {
      potLocation = 'inside';
      potSet = true;
      lidTarget = 0;
      lidClosing = true;
      setState('cooking');
    });
  }
  // v20: 蓋が閉まりきったら、画面中央に大きな丸い「炊飯」ボタンを出す (まだ炊かない)
  function showCookButton() {
    game.awaitCook = true;
    cookBtnEl.style.display = 'block';
  }
  function hideCookButton() {
    game.awaitCook = false;
    cookBtnEl.style.display = 'none';
  }
  // 「炊飯」ボタンを押す → その場で採点と演出を開始し、ちょうど1秒後に結果を出す (v21)。
  //   演出 (blow / slap / cheer) は1秒の待ち時間の間も裏で進み続け、結果表示後も止まらない。
  function pressCook() {
    if (!game.awaitCook) return false;
    hideCookButton();
    // 結果は押した瞬間に確定させる (この1秒で材料の量は変わらない)
    var s = computeScore();
    game.score = s;
    pressAt = elapsed; resultAt = null;
    pressAction = fxKindForScore(s); // 'blow' | 'slap' | 'cheer'
    if (pressAction === 'cheer') startCheer();
    else startFx(pressAction);
    addTween(1.0, function () {}, function () { if (game.state === 'cooking') cook(); });
    return true;
  }
  // 採点結果から演出の種類を決める (blow 優先、次に slap、どちらでもなければ cheer)
  function fxKindForScore(s) {
    if (game.rice >= 550 && game.water >= 0.9) return 'blow';
    if (s.pct <= 20) return 'slap';
    return 'cheer';
  }
  function pressSwitch() { return false; }
  function openLid() { startGame(); }
  function altEnd() { /* v9: 場外に出る別エンディングは廃止 */ }

  // ---- 採点: 元気モリモリご飯パワー 0〜100% ----
  //  評価はすべて項目ごとの % (0〜100%) で表し、総評はその単純平均 (四捨五入)。
  //  お米の量は評価に入れず、結果画面で総評の左に「○合」とだけ表示する。
  //  項目: 水加減 / 研ぎ (厳しめ: clean の2乗) / 研いだ時間 (厳しめ: ゆっくり12秒で満点、1.4乗) /
  //        水を流した (排水の達成率の平均) / 水の澄み / お米のいたみの少なさ / お米の残り具合
  //  研ぎすぎ減点 (v20): 有効研ぎ時間が14秒を超えた分は 1秒ごとに 3% を総評から引く
  //        (最大30%)。12秒を超えて研ぎ続けると、いたみも少しずつ増える (updateRinse 参照)。
  //        特殊結果 (「無」「お湯」) は減点の対象外。
  function computeScore() {
    var rice = game.rice, w = game.water;
    var out = { pct: 0, ratio: 0, parts: {}, items: [], name: '', overPenalty: 0 };
    // 特殊結果 (v19): お米がほんの少しだけのとき。「無」を先に判定し、次に「お湯」。
    //   「無」: お米 0.1合 (15g) 以下 かつ 水 0.1ℓ 以下 → 0%
    //   「お湯」: お米 0.15合 (22.5g) 以下 かつ 水 0.1ℓ 以上 → 20%
    //   それ以外は通常の7項目評価に進む (わずかな量でも通常採点)。
    var gou = rice / UNIT_RICE_G;
    if (gou <= 0.1 && w <= 0.1) { out.pct = 0; out.name = '無'; return out; }
    if (gou <= 0.15 && w >= 0.1) { out.pct = 20; out.name = 'お湯'; return out; }
    var ratio = (w * 1000) / rice;
    var dev = Math.max(0, Math.abs(ratio - 1.2) - 0.1);
    var waterPct = w < 0.001 ? 0 : 100 * Math.max(0, 1 - dev / 0.8); // 水加減: 1.1〜1.3倍で100%
    var clean = clamp(game.clean, 0, 1);
    var rinsePct = 100 * clean * clean; // 研ぎ (厳しめ): clean 0.8 → 64%、0.5 → 25%
    var timePct = 100 * Math.pow(Math.min(1, (game.washTimeEff || 0) / 12), 1.4); // 研いだ時間 (厳しめ): ゆっくり有効12秒で100%
    var drainPct = 100 * clamp(game.drainFracAvg || 0, 0, 1); // 水を流した: 完了した排水の達成率の平均
    var clarityPct = 100 * (1 - clamp(game.cloudiness, 0, 1)); // 水の澄み
    var damageLessPct = 100 * (1 - clamp(game.damage, 0, 1)); // お米のいたみの少なさ
    var lostFrac = game.riceLost / Math.max(game.riceAdded, 1);
    var remainPct = 100 * (1 - Math.min(1, lostFrac * 3)); // お米の残り具合: 3分の1流すと0%
    out.items = [
      { key: 'water', label: '水加減', pct: waterPct },
      { key: 'rinse', label: '研ぎ', pct: rinsePct },
      { key: 'rinseTime', label: '研いだ時間', pct: timePct },
      { key: 'drain', label: '水を流した', pct: drainPct },
      { key: 'clarity', label: '水の澄み', pct: clarityPct },
      { key: 'damage', label: 'お米のいたみの少なさ', pct: damageLessPct },
      { key: 'remain', label: 'お米の残り具合', pct: remainPct }
    ];
    var sum = 0;
    for (var i = 0; i < out.items.length; i++) sum += out.items[i].pct;
    // 研ぎすぎ減点: 14秒を超えた分 × 3% (最大30%) を平均から引く (0未満にはしない)
    out.overPenalty = Math.min(30, Math.max(0, (game.washTimeEff || 0) - 14) * 3);
    out.pct = Math.max(0, Math.round(sum / out.items.length - out.overPenalty)); // 総評 = 項目 % の単純平均 − 研ぎすぎ減点
    out.ratio = ratio;
    // parts はコメント選択など旧来の参照向け (penalty / damage は従来と同じ点数換算の意味を保つ)
    out.parts = { water: waterPct, rinse: rinsePct, rinseTime: timePct, washTime: game.washTimeEff || 0,
      drain: drainPct, clarity: clarityPct, damageLess: damageLessPct, remain: remainPct, clean: game.clean,
      overPenalty: out.overPenalty,
      penalty: Math.min(15, lostFrac * 40), damage: 10 * clamp(game.damage, 0, 1) };
    return out;
  }
  // お米の量の表記 (評価とは無関係): 整数なら「2合」、そうでなければ小数1桁で「3.4合」
  function fmtGou(riceG) {
    var s = (Math.round((riceG / UNIT_RICE_G) * 10) / 10).toFixed(1);
    if (s.slice(-2) === '.0') s = s.slice(0, -2);
    return s + '合';
  }
  // ================= 結果画面の演出 (v19 / v21) =================
  //  総評20点以下 → ペンギンが炊飯器のそばまで来て ひっぱたいて飛ばす (slap)
  //  お米550g以上 かつ 水0.9L以上で炊いた → 炊飯器が蒸気を吹いて自ら吹っ飛ぶ (blow)。両方なら blow 優先。
  //  どちらでもない通常結果 → ペンギンと炊飯器の小さな喜びアクション (cheer)。
  //  v21: 演出は結果表示と同時ではなく「炊飯」ボタンを押した瞬間に始まる (pressCook 参照)。
  //       結果 (総評) は演出の途中でも、押してからちょうど1秒後に割り込んで表示される。
  //  カメラは動かさない (結果表示のカメラ目標は COOKER_POS 固定で、炊飯器を追わない)。
  //  演出は frame() から updateFx(dt) で進めるステートマシン (トゥイーンではないので restart で消えない)。
  var COOKER_HOME = cookerGroup.position.clone();   // (1.55, 1.0, -2.6)
  var PENGUIN_HOME = penguin.position.clone();      // (2.35, 0, -1.25)
  var PENGUIN_HOME_ROTY = penguin.rotation.y;       // -0.35
  var SLAP_POS = new THREE.Vector3(2.5, ISLAND_TOP, -2.5); // 炊飯器の右隣 (テーブルの上)
  var SLAP_FACE = Math.atan2(COOKER_HOME.x - SLAP_POS.x, COOKER_HOME.z - SLAP_POS.z); // 炊飯器の方を向く角度
  var fx = { kind: 'none', phase: 'idle', t: 0, ft: 0, flown: false,
    vx: 0, vy: 0, vz: 0, spinX: 0, spinZ: 0, ox: 0, oy: 0, oz: 0,
    potHome: null, pengHome: null, pengRotY: 0 };
  var lastFx = 'none';
  // v21: 「炊飯」ボタンを押した瞬間に始める演出の記録 (結果は1秒後に割り込む)
  var pressAction = null;   // 'blow' | 'slap' | 'cheer' | null (未押下)
  var pressAt = null;       // 押した時刻 (elapsed 秒)
  var resultAt = null;      // 結果を表示した時刻 (elapsed 秒)
  // 蒸気の吹き出し (白い球の集まりを膨らませて消す)
  var puffGroup = new THREE.Group(); puffGroup.visible = false; scene.add(puffGroup);
  var puffMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false });
  var PUFF_OFFS = [[0, 0, 0], [0.22, 0.06, 0.1], [-0.2, 0.08, -0.06], [0.1, 0.12, -0.18], [-0.12, 0.04, 0.18],
    [0.3, -0.02, -0.12], [-0.3, 0.1, 0.08], [0.04, 0.16, 0.02], [0.16, -0.04, 0.22], [-0.06, 0.1, -0.26]];
  PUFF_OFFS.forEach(function (o) {
    var pm = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), puffMat);
    pm.position.set(o[0], o[1], o[2]);
    puffGroup.add(pm);
  });
  function fxFlyStart(kind) {
    fx.phase = 'fly'; fx.ft = 0; fx.ox = 0; fx.oy = 0; fx.oz = 0;
    if (kind === 'slap') { fx.vx = -4.4; fx.vy = 5.8; fx.vz = -0.7; fx.spinX = 5.0; fx.spinZ = 4.2; }
    else { fx.vx = 0.8; fx.vy = 8.2; fx.vz = -0.5; fx.spinX = 6.5; fx.spinZ = 5.0; }
  }
  function startFx(kind) {
    fx.kind = kind; fx.t = 0; fx.ft = 0; fx.flown = false;
    fx.potHome = potPivot.position.clone();
    fx.pengHome = penguin.position.clone();
    fx.pengRotY = penguin.rotation.y;
    lastFx = kind;
    if (kind === 'slap') { fx.phase = 'approach'; penguin.visible = true; }
    else { // blow: 炊飯器の上で蒸気が吹き出す
      fx.phase = 'burst';
      puffGroup.position.set(COOKER_HOME.x, COOKER_HOME.y + 0.8, COOKER_HOME.z);
      puffGroup.scale.setScalar(0.6);
      puffMat.opacity = 0.9;
      puffGroup.visible = true;
    }
  }
  // cheer (v21): 通常結果のときの短い喜びアクション。ペンギンがその場で2回跳ねて
  //   小さく回り、炊飯器も小さく跳ねて蒸気をひと吹き出す (約1.7秒)。
  //   lastFx は 'none' のまま (結果演出ではない)。resetFx で中断・復帰できる。
  function startCheer() {
    fx.kind = 'cheer'; fx.phase = 'cheer'; fx.t = 0; fx.ft = 0; fx.flown = false;
    fx.potHome = potPivot.position.clone();
    fx.pengHome = penguin.position.clone();
    fx.pengRotY = penguin.rotation.y;
    penguin.visible = true;
    puffGroup.position.set(COOKER_HOME.x, COOKER_HOME.y + 0.8, COOKER_HOME.z);
    puffGroup.scale.setScalar(0.5);
    puffMat.opacity = 0;
    puffGroup.visible = true;
  }
  function fxFlown() { // 画面の外へ出きったら消して、そのまま結果画面の間は戻さない
    fx.flown = true; fx.phase = 'done'; fx.t = 0;
    cookerGroup.visible = false;
    potPivot.visible = false;
  }
  function resetFx() {
    fx.kind = 'none'; fx.phase = 'idle'; fx.t = 0; fx.ft = 0; fx.flown = false;
    lastFx = 'none';
    pressAction = null; pressAt = null; resultAt = null;
    cookerGroup.position.copy(COOKER_HOME);
    cookerGroup.rotation.set(0, 0, 0);
    cookerGroup.visible = true;
    potPivot.visible = true; potPivot.rotation.x = 0;
    penguin.position.copy(PENGUIN_HOME);
    penguin.rotation.set(0, PENGUIN_HOME_ROTY, 0);
    penguin.scale.set(1, 1, 1);
    puffGroup.visible = false; puffMat.opacity = 0;
  }
  function updateFx(dt) {
    if (fx.kind === 'none') return;
    fx.t += dt;
    if (fx.phase === 'approach') { // ペンギンが炊飯器のそばまで ぴょんぴょん跳んで来る (0.9秒)
      var k = Math.min(1, fx.t / 0.9);
      penguin.position.lerpVectors(fx.pengHome, SLAP_POS, k);
      penguin.position.y += Math.abs(Math.sin(k * Math.PI * 3)) * 0.22;
      var da = SLAP_FACE - fx.pengRotY;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      penguin.rotation.y = fx.pengRotY + da * k;
      if (k >= 1) { fx.phase = 'windup'; fx.t = 0; }
    } else if (fx.phase === 'windup') { // ためる (0.35秒): 後ろに引いて少ししゃがむ
      var w = Math.min(1, fx.t / 0.35), sw = Math.sin(w * Math.PI / 2);
      penguin.position.set(SLAP_POS.x + 0.14 * sw, SLAP_POS.y, SLAP_POS.z);
      penguin.scale.y = 1 - 0.10 * Math.sin(w * Math.PI);
      penguin.rotation.z = 0.22 * sw;
      if (w >= 1) { fx.phase = 'swing'; fx.t = 0; }
    } else if (fx.phase === 'swing') { // 振りかぶって ひっぱたく (0.16秒)
      var s = Math.min(1, fx.t / 0.16);
      penguin.position.set(SLAP_POS.x + 0.14 - 0.46 * s, SLAP_POS.y, SLAP_POS.z);
      penguin.scale.y = 1;
      penguin.rotation.z = 0.22 - 0.58 * s;
      if (s >= 1) fxFlyStart('slap'); // 接触! 炊飯器が飛ぶ
    } else if (fx.phase === 'burst') { // 蒸気が吹き出して炊飯器が震える (0.3秒)
      var b = Math.min(1, fx.t / 0.3);
      puffGroup.scale.setScalar(0.6 + 1.4 * b);
      puffMat.opacity = 0.9 * (1 - 0.45 * b);
      cookerGroup.position.x = COOKER_HOME.x + Math.sin(fx.t * 80) * 0.02 * (1 - b);
      if (b >= 1) { cookerGroup.position.x = COOKER_HOME.x; fxFlyStart('blow'); }
    } else if (fx.phase === 'cheer') { // cheer: ペンギンが2回跳ね、炊飯器も小さく跳ねて蒸気を出す (約1.7秒)
      var ct = fx.t, DUR = 1.7;
      var hop = Math.abs(Math.sin(Math.PI * Math.min(ct / 0.85, 1.999))) * 0.18; // 0.85秒で1回 × 2回
      penguin.position.set(fx.pengHome.x, fx.pengHome.y + hop, fx.pengHome.z);
      var wig = Math.sin(ct * Math.PI * 2.2) * 0.32 * Math.max(0, 1 - ct / DUR); // 小さな回転ゆれ (だんだん収まる)
      penguin.rotation.y = fx.pengRotY + wig;
      penguin.scale.y = 1 - 0.07 * Math.cos(ct * Math.PI * 2 / 0.85) * Math.max(0, 1 - ct / DUR);
      var cb = Math.sin(Math.min(1, ct / 0.55) * Math.PI) * 0.07; // 炊飯器の小バウンス (釜も一緒に)
      cookerGroup.position.y = COOKER_HOME.y + cb;
      if (fx.potHome) potPivot.position.y = fx.potHome.y + cb;
      if (ct > 0.12) { // 蒸気ひと吹き: 広がって消える
        var pb = Math.min(1, (ct - 0.12) / 0.9);
        puffGroup.scale.setScalar(0.5 + 1.7 * pb);
        puffMat.opacity = 0.75 * (1 - pb);
        if (pb >= 1) puffGroup.visible = false;
      }
      if (ct >= DUR) { // きれいに元の姿勢へ戻して終わる
        penguin.position.copy(fx.pengHome);
        penguin.rotation.set(0, fx.pengRotY, 0);
        penguin.scale.set(1, 1, 1);
        cookerGroup.position.y = COOKER_HOME.y;
        if (fx.potHome) potPivot.position.y = fx.potHome.y;
        puffGroup.visible = false; puffMat.opacity = 0;
        fx.phase = 'done'; fx.t = 0;
      }
    } else if (fx.phase === 'fly') { // 炊飯器 (釜ごと) が放物線を描いて飛んでいく
      fx.ft += dt;
      fx.vy -= 8.5 * dt;
      fx.ox += fx.vx * dt; fx.oy += fx.vy * dt; fx.oz += fx.vz * dt;
      cookerGroup.position.set(COOKER_HOME.x + fx.ox, COOKER_HOME.y + fx.oy, COOKER_HOME.z + fx.oz);
      cookerGroup.rotation.x += fx.spinX * dt;
      cookerGroup.rotation.z += fx.spinZ * dt;
      if (fx.potHome) {
        potPivot.position.set(fx.potHome.x + fx.ox, fx.potHome.y + fx.oy, fx.potHome.z + fx.oz);
        potPivot.rotation.x += fx.spinX * dt;
      }
      if (fx.kind === 'blow' && puffGroup.visible) { // 蒸気はその場で広がって消える
        puffGroup.scale.setScalar(2.0 + fx.ft * 2.2);
        puffMat.opacity = Math.max(0, 0.5 - fx.ft * 0.8);
        if (puffMat.opacity <= 0) puffGroup.visible = false;
      }
      var out = fx.kind === 'blow'
        ? (cookerGroup.position.y > COOKER_HOME.y + 6.5 || fx.ft > 1.6)   // 上へ抜ける
        : (fx.ft > 1.5 || Math.abs(fx.ox) > 6.5);                          // 横へ抜ける (約1.5秒)
      if (out) fxFlown();
    } else if (fx.phase === 'done') {
      if (fx.kind === 'slap') { // 飛ばし終えたらカメラの方を向いて小さく跳ぶ
        var d = Math.min(1, fx.t / 0.5);
        penguin.rotation.z = -0.36 * (1 - d);
        penguin.rotation.y = SLAP_FACE + (PENGUIN_HOME_ROTY - SLAP_FACE) * d;
        penguin.position.set(SLAP_POS.x - 0.32, SLAP_POS.y + Math.sin(Math.min(1, fx.t / 0.45) * Math.PI) * 0.13, SLAP_POS.z);
      }
    }
  }

  // ---- 結果コメント (v25): 優先順つきルール表で選ぶ (全33種・決定的) ----
  //  並びの考え方:
  //    1) 特殊結果・演出直結 (無 / お湯 / 水なし / 吹っ飛び / 総評20以下 / 研ぎすぎ / 100点)
  //    2) 低スコア帯 (21〜59%): 項目別の原因コメントより先に置く。原因コメントを全部
  //       先にすると、水加減 (割合1.0〜1.5では75%以上)・いたみの少なさ (>60%)・
  //       残り具合 (>62.5%) の下限に阻まれて 21〜59% の帯に到達できなくなるため。
  //       原因コメントは総評60%以上のときに効く (そちらの方が助言として役立つ)。
  //    3) 項目別の原因コメント (従来の if/else の条件・文面・相対順序をそのまま維持)
  //    4) 状況ボーナス (大盛り / 少量 / 丁寧な研ぎ)
  //    5) スコア帯コメント (60〜99%)
  //  fxk は演出種別 ('blow' | 'slap' | 'cheer')。pressCook 経由なら pressAction、
  //  そうでなければ fxKindForScore(s) で求める (cook 参照)。
  function chooseComment(s, fxk) {
    function itemPct(key) {
      if (s.items) for (var i = 0; i < s.items.length; i++) if (s.items[i].key === key) return s.items[i].pct;
      return 100;
    }
    // 一番弱い項目 (研ぎ / 研いだ時間 / 水を流した / 水の澄み の4つから。同点はこの順で先勝ち)。
    //   水加減は割合ルール (下の ratio 判定)、いたみ・残り具合は専用ルールが先に拾うのでここには入れない:
    //   水加減 <60% ⟺ 割合 <0.78 か >1.62 (ratio ルールがカバー)、いたみの少なさ <60% ⟺ damage >0.4
    //   (専用ルールと同値)、残り具合 <60% ⟺ 流出率 >1/8 ⟺ penalty >5 (専用ルールがカバー)。
    var weakOrder = ['rinse', 'rinseTime', 'drain', 'clarity'];
    var weakTexts = {
      rinse: 'もう少し研ぐと、もっとふっくらつやつやになるよ。',
      rinseTime: '研ぐ時間が短かったみたい。ゆっくり12秒が目安だよ。',
      drain: '水を流しきれてないみたい。しっかり流してから炊こう。',
      clarity: '仕上げの水が濁っていたね。澄んだ水で炊いてみよう。'
    };
    var weakKey = null, weakVal = 60; // 60% 未満のときだけ「弱点」とみなす
    for (var wi = 0; wi < weakOrder.length; wi++) {
      var wp = itemPct(weakOrder[wi]);
      if (wp < weakVal) { weakVal = wp; weakKey = weakOrder[wi]; }
    }
    var rules = [
      // --- 1) 特殊結果・演出直結 ---
      { when: function () { return s.name === '無'; }, text: 'なにも生まれなかった…。' },
      { when: function () { return s.name === 'お湯'; }, text: 'お米はほんの少しだけ。体にしみる美味しいお湯ができた。' },
      { when: function () { return game.water <= 0.001; }, text: '水がないまま炊いて、焦げてしまった…。' },
      { when: function () { return fxk === 'blow'; }, text: '入れすぎて炊飯器が吹っ飛んだ！元気すぎるごはん。' },
      { when: function () { return s.pct <= 20 && game.clean < 0.4; }, text: 'ほとんど研げてないみたい…。まずはクルクル回してみよう。' },
      { when: function () { return s.pct <= 20 && itemPct('remain') < 40; }, text: 'お米がだいぶ流れてしまった…。残ったのはほんの少し。' },
      { when: function () { return s.pct <= 20; }, text: 'うーん、今回は大失敗…。でも次はきっとうまくいくよ。' },
      { when: function () { return (s.overPenalty || 0) >= 6; }, text: '研ぎすぎちゃった…。12秒くらいで止めるのがコツだよ。' },
      { when: function () { return s.pct === 100; }, text: '完璧！文句のつけようがないごはんだ！' },
      // --- 2) 低スコア帯 (21〜59%) ---
      { when: function () { return s.pct >= 50 && s.pct < 60; }, text: '半分くらいはうまくいったね。もうひと頑張り！' },
      { when: function () { return s.pct >= 40 && s.pct < 50; }, text: 'ちょっと残念な出来…。水加減と研ぎを見直そう。' },
      { when: function () { return s.pct >= 30 && s.pct < 40; }, text: 'なかなか厳しい出来…。基本からゆっくりやろう。' },
      { when: function () { return s.pct >= 21 && s.pct < 30; }, text: 'かなり苦戦したね…。次はきっと良くなるよ。' },
      // --- 3) 項目別の原因コメント (従来どおり) ---
      { when: function () { return s.ratio < 1.0; }, text: '水が少なめで、ちょっと硬いごはん。' },
      { when: function () { return s.ratio > 1.5; }, text: '水が多めで、おかゆ風のやわらかいごはん。' },
      { when: function () { return game.totalDrained <= 0.03; }, text: '水を流して洗うと、もっと元気になるよ。' },
      { when: function () { return s.parts.penalty >= 5; }, text: '水を流すときにお米を流しちゃった…。流しすぎに注意！' },
      { when: function () { return game.damage >= 0.4; }, text: '回しすぎ・速すぎでお米がいたんじゃった…。ほどほどに研ごう。' },
      { when: function () { return game.clean < 0.4; }, text: 'お米の研ぎがたりなかったみたい。もっとクルクル回そう。' },
      { when: function () { return weakKey !== null; }, text: weakTexts[weakKey] },
      // --- 4) 状況ボーナス ---
      { when: function () { return game.rice >= 525 && s.pct >= 85; }, text: 'たくさん炊いてこの出来！みんな大満足のごはんだね。' },
      { when: function () { return game.rice <= 45 && s.pct >= 85; }, text: 'ちょっとの量でも丁寧に炊けたね。やさしいごはん。' },
      { when: function () { return game.clean >= 0.95 && game.damage <= 0.05 && game.washTimeEff >= 10 && game.washTimeEff <= 14 && s.pct >= 85; }, text: 'やさしく丁寧に研げたね。職人わざのごはんだ！' },
      // --- 5) スコア帯 (60〜99%) ---
      { when: function () { return s.pct >= 98; }, text: 'ほぼ完璧！あとほんの少しで100点だよ。' },
      { when: function () { return s.pct >= 95; }, text: 'すごくいい出来！つやつやごはんになったね。' },
      { when: function () { return s.pct >= 90; }, text: 'ふっくらつやつや！最高の炊き上がり！' },
      { when: function () { return s.pct >= 85; }, text: 'なかなかの出来！おいしいごはんになったよ。' },
      { when: function () { return s.pct >= 80; }, text: 'いい感じ！あと一歩で最高のごはん。' },
      { when: function () { return s.pct >= 70; }, text: 'ふつうにおいしいごはん。次はもっと上を狙おう。' },
      { when: function () { return s.pct >= 60; }, text: 'まずまずの出来。コツをつかめばもっと良くなるよ。' }
    ];
    for (var ri = 0; ri < rules.length; ri++) if (rules[ri].when()) return rules[ri].text;
    return 'いい感じ！あと一歩で最高のごはん。'; // 到達しないはずの保険
  }

  function cook() {
    // v21: スコアは「炊飯」ボタンを押した瞬間に確定済み (game.score)。あればそれを使う
    var s = game.score || computeScore();
    game.score = s;
    game.resultTitle = '元気モリモリご飯パワー';
    var fxk = pressAction || fxKindForScore(s); // 演出種別 (コメント分岐にも使う)
    game.resultDetail = chooseComment(s, fxk);
    setState('result');
    resultAt = elapsed;
    // 結果の演出 (v19/v21): 通常は pressCook() の時点で開始済みなので、ここでは再開しない。
    //   ボタンを経ずに cook() へ来た場合だけ、従来どおりここで開始する (フォールバック)。
    if (!pressAction) {
      var k = fxKindForScore(s);
      if (k === 'cheer') { lastFx = 'none'; }
      else startFx(k);
    }
    pressAction = null; // 消費済み (fx.kind 側で現在の演出は追える)
  }
  function restart() {
    tweens.length = 0; // 保留中の炊飯 (pressCook の1秒タイマー) もキャンセルされる
    hideCookButton(); // 「炊飯」ボタン待ち状態も解除する
    resetFx(); // 演出で飛ばした炊飯器・動かしたペンギンを元の位置へ戻す
    game.rice = 0; game.water = 0; game.cycle = 0; game.cloudiness = 0;
    game.lastScore = null; game.drainStartWater = 0; game.drainedThisStep = 0; game.spillTime = 0;
    game.spilledRice = 0; game.spilledWater = 0;
    game.totalDrained = 0; game.drainFracAvg = 0; game.drainCount = 0; game.riceLost = 0; game.riceAdded = 0; game.maxRice = 0; game.clean = 0; game.damage = 0; game.washTimeEff = 0; resetRinse();
    game.drainBase = 0; game.drainRice0 = 0; game.drainLost0 = 0; game.score = null;
    game.gauge.on = false; game.gauge.v = 0; game.pourTarget = null; game.pouring = false;
    riceDraining = false; overflowingRice = false; overflowingWater = false;
    holdingTool = false; lastToolAngle = null;
    toolGroup.position.copy(TOOL_HOME);
    toolGroup.rotation.set(0, 0, 0);
    game.altEnding = null;
    wash.absAngle = 0; wash.time = 0; wash.strokeAngle = 0; wash.dragging = false;
    drainActive = false;
    tilt = 0; holding = null;
    carrying = false; potPress = null; pressInfo = null; pressDur = 0;
    potSet = false;
    lidTarget = 0; lidCurrent = 0; lidClosing = false;
    if (lidPivot) lidPivot.rotation.x = 0;
    potPivot.position.copy(INSIDE_POS);
    potPivot.rotation.z = 0;
    potInner.position.x = 0;
    shrinkTarget = POT_INSERT_K;
    setPotShrink(POT_INSERT_K);
    potLocation = 'inside';
    bagGroup.position.copy(BAG_HOME);
    bagGroup.rotation.z = 0;
    toastT = 0; toast.visible = false;
    setState('title');
  }
  // 水とお米の計算評価: 水の割合 (水ml ÷ お米g) の目安は 1.1〜1.3倍 (1合=150gなら 0.165〜0.195ℓ)
  function buildCalcBlock(s, div) {
    var riceG = game.rice, ratio = s.ratio;
    var box = div('resultCalc');
    box.appendChild(div('calcTitle', '水とお米の計算'));
    function row(label, value) { var r = div('calcRow'); r.appendChild(div('', label)); var b = document.createElement('b'); b.textContent = value; r.appendChild(b); box.appendChild(r); }
    var cooked = riceG * 2.1; // 炊き上がりはお米の約2.1倍の重さ
    row('お米', (riceG / UNIT_RICE_G).toFixed(2) + '合 (' + Math.round(riceG) + 'g) → ごはん約' + (cooked / 150).toFixed(1) + '杯分');
    row('ちょうどいい水', (1.1 * riceG / 1000).toFixed(2) + '〜' + (1.3 * riceG / 1000).toFixed(2) + 'ℓ (お米の1.1〜1.3倍)');
    row('あなたの水', game.water.toFixed(2) + 'ℓ → ' + ratio.toFixed(2) + '倍');
    // 水の割合メーター (0.5〜2.0倍)。緑がちょうどいい範囲
    var lo = 0.5, hi = 2.0, span = hi - lo;
    var meter = div('ratioMeter');
    var zone = div('ratioZone'); zone.style.left = ((1.1 - lo) / span * 100) + '%'; zone.style.width = (0.2 / span * 100) + '%'; meter.appendChild(zone);
    var mark = div('ratioMark'); mark.style.left = (clamp((ratio - lo) / span, 0, 1) * 100) + '%'; meter.appendChild(mark);
    box.appendChild(meter);
    var sc = div('ratioScale'); ['少なめ', 'ちょうどいい', '多め'].forEach(function (t) { sc.appendChild(div('', t)); }); box.appendChild(sc);
    var cls = ratio < 1.1 ? 'low' : ratio > 1.3 ? 'high' : 'good';
    var verdict = ratio < 1.1 ? (ratio < 0.8 ? '水がかなり少ない' : '水が少なめ') : ratio > 1.3 ? (ratio > 1.7 ? '水がかなり多い' : '水が多め') : '水加減ばっちり！';
    box.appendChild(div('ratioVerdict ' + cls, verdict));
    // 評価の内訳: すべて項目ごとの % で表示。研ぎすぎ減点があるときだけ減点行を出す (v20)
    var pt = div('calcPts');
    (s.items || []).forEach(function (it) {
      var d = div('');
      d.appendChild(div('', it.label));
      d.appendChild(div('', Math.round(it.pct) + '%'));
      pt.appendChild(d);
    });
    if (s.overPenalty > 0) {
      var dm = div('minus');
      dm.appendChild(div('', '研ぎすぎ'));
      dm.appendChild(div('', '−' + Math.round(s.overPenalty) + '%'));
      pt.appendChild(dm);
    }
    box.appendChild(pt);
    return box;
  }
  function showResult() {
    var s = game.score || computeScore();
    resultTextEl.innerHTML = '';
    function div(cls, text) { var d = document.createElement('div'); d.className = cls; if (text !== undefined) d.textContent = text; return d; }
    resultTextEl.appendChild(div('resultLabel', game.resultTitle));
    // 総評の左に、お米の量 (○合) を総評と同じ大きさで表示する (評価には含めない)
    var head = div('resultHead');
    head.appendChild(div('resultRiceAmt', fmtGou(game.rice)));
    var pc = div('resultPercent'); pc.appendChild(document.createTextNode(String(s.pct)));
    var sp = document.createElement('span'); sp.textContent = '%'; pc.appendChild(sp);
    head.appendChild(pc);
    resultTextEl.appendChild(head);
    var bar = div('resultBar'); var fill = div('resultBarFill'); fill.style.width = s.pct + '%'; bar.appendChild(fill);
    resultTextEl.appendChild(bar);
    var sc = div('resultScale'); sc.appendChild(div('', '0%')); sc.appendChild(div('', '100%'));
    resultTextEl.appendChild(sc);
    if (s.name) resultTextEl.appendChild(div('resultName', '『' + s.name + '』'));
    resultTextEl.appendChild(div('resultComment', game.resultDetail));
    if (game.rice >= 1) resultTextEl.appendChild(buildCalcBlock(s, div));
    resultTextEl.appendChild(div('resultStats', 'お米 ' + fmtRice() + ' ・ 水 ' + fmtWater() +
      (game.rice >= 1 ? ' ・ 水の割合 ' + s.ratio.toFixed(2) + '倍' : '') + (game.rice >= 1 ? ' ・ 研ぎ きれい' + Math.round(game.clean * 100) + '% いたみ' + Math.round(game.damage * 100) + '%' : '')));
    resultEl.style.display = 'grid';
  }

  // ---- v20→v28: 結果をシェア ----
  //   v28: 「結果をシェア」と「Xでポスト」を1つの「シェア」ボタンに統合した。
  //   文面は常に短文: 「元気モリモリごはんパワー」+ 総評% (全角％) のみ。
  //   詳細 (合数・各項目・コメント) は結果画像 (PNG カード) 側に載っているので、
  //   テキストは短く保つ。旧来の詳細文 buildShareText() は廃止し、この短文に一本化した
  //   (__game.shareText() / __game.xShareText() はどちらもこの短文を返す)。
  function buildShareText() {
    var s = game.score || computeScore();
    return '元気モリモリごはんパワー' + s.pct + '％';
  }
  // v27 互換: X 用文面も同じ短文 (buildShareText と同値)
  function buildXShareText() { return buildShareText(); }
  function buildShareXUrl() {
    return 'https://twitter.com/intent/tweet?text=' + encodeURIComponent(buildShareText());
  }
  // ---- v26: 結果画面の画像化 (PNG 1200x630) ----
  //   背景 = いまの WebGL 画面、前景 = 結果カードを 2D canvas に描く。
  //   WebGL キャンバスの取り込み: preserveDrawingBuffer:true は常時コストがかかるので使わず、
  //   「描画した直後 (同じタスク内) に drawImage する」方式にする。レンダーループが止まって
  //   いる結果画面でも、この方式なら確実に現在のフレームを取り込める。
  var RESULT_IMG_W = 1200, RESULT_IMG_H = 630;
  function rrPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y); ctx.arcTo(x + w, y, x + w, y + r, r);
    ctx.lineTo(x + w, y + h - r); ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    ctx.lineTo(x + r, y + h); ctx.arcTo(x, y + h, x, y + h - r, r);
    ctx.lineTo(x, y + r); ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
  }
  // コメント文を maxW に収まるよう折り返す (最大 maxLines 行、溢れたら末尾に …)
  function wrapForImage(ctx, text, maxW, maxLines) {
    var lines = [], cur = '';
    for (var i = 0; i < text.length; i++) {
      var t = cur + text[i];
      if (cur && ctx.measureText(t).width > maxW) { lines.push(cur); cur = text[i]; if (lines.length >= maxLines) break; }
      else cur = t;
    }
    if (lines.length < maxLines && cur) lines.push(cur);
    if (lines.length === maxLines && i < text.length) lines[maxLines - 1] += '…';
    return lines;
  }
  function buildResultImageCanvas() {
    var s = game.score || computeScore();
    var cvs = document.createElement('canvas');
    cvs.width = RESULT_IMG_W; cvs.height = RESULT_IMG_H;
    var ctx = cvs.getContext('2d');
    // 背景: WebGL 画面を cover で全面に (描画直後に取り込む)
    ctx.fillStyle = '#2a1a05'; ctx.fillRect(0, 0, RESULT_IMG_W, RESULT_IMG_H);
    try {
      renderer.render(scene, camera);
      var src = renderer.domElement;
      var sw = src.width || RESULT_IMG_W, sh = src.height || RESULT_IMG_H;
      var scale = Math.max(RESULT_IMG_W / sw, RESULT_IMG_H / sh);
      var dw = sw * scale, dh = sh * scale;
      ctx.drawImage(src, (RESULT_IMG_W - dw) / 2, (RESULT_IMG_H - dh) / 2, dw, dh);
    } catch (e) { /* WebGL が取り込めなくてもカードだけの画像にする */ }
    ctx.fillStyle = 'rgba(40,25,5,0.35)'; ctx.fillRect(0, 0, RESULT_IMG_W, RESULT_IMG_H);
    // 結果カード (DOM の結果ボックスと同じ配色: 白・茶 #7a4b12・オレンジ #e0661a)
    var cx = 110, cy = 36, cw = 980, ch = 558;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 8;
    rrPath(ctx, cx, cy, cw, ch, 28);
    ctx.fillStyle = 'rgba(255,255,255,0.97)'; ctx.fill();
    ctx.restore();
    var midX = RESULT_IMG_W / 2, y = cy;
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    // タイトル
    y += 66;
    ctx.fillStyle = '#7a4b12';
    ctx.font = '900 42px "Hiragino Sans", "Hiragino Kaku Gothic ProN", system-ui, sans-serif';
    ctx.fillText(game.resultTitle || '元気モリモリご飯パワー', midX, y);
    // お米の量 + 総評% (DOM と同じ並び・色)
    y += 108;
    ctx.font = '900 92px "Hiragino Sans", "Hiragino Kaku Gothic ProN", system-ui, sans-serif';
    var gouTxt = fmtGou(game.rice), pctTxt = String(s.pct) + '%';
    var wGou = ctx.measureText(gouTxt).width, wPct = ctx.measureText(pctTxt).width, gap = 28;
    var headX = midX - (wGou + gap + wPct) / 2;
    ctx.textAlign = 'left'; ctx.fillStyle = '#7a4b12';
    ctx.fillText(gouTxt, headX, y);
    ctx.fillStyle = '#e0661a';
    ctx.fillText(pctTxt, headX + wGou + gap, y);
    ctx.textAlign = 'center';
    // スコアバー
    var barX = cx + 80, barW = cw - 160, barY = y + 22;
    rrPath(ctx, barX, barY, barW, 18, 9);
    ctx.fillStyle = '#eeeeee'; ctx.fill();
    if (s.pct > 0) {
      var fw = Math.max(18, barW * Math.min(100, s.pct) / 100);
      var grad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
      grad.addColorStop(0, '#ffcf5a'); grad.addColorStop(1, '#ff7a2a');
      rrPath(ctx, barX, barY, fw, 18, 9);
      ctx.fillStyle = grad; ctx.fill();
    }
    y = barY + 18;
    // 特殊結果の名前 (『無』『お湯』)
    if (s.name) {
      y += 62;
      ctx.fillStyle = '#7a4b12';
      ctx.font = '900 44px "Hiragino Sans", "Hiragino Kaku Gothic ProN", system-ui, sans-serif';
      ctx.fillText('『' + s.name + '』', midX, y);
    }
    // 7項目 (2列グリッド)
    if (s.items && s.items.length) {
      var gridTop = y + 30, rowH = 43, colW = (cw - 160) / 2;
      ctx.font = '700 26px "Hiragino Sans", "Hiragino Kaku Gothic ProN", system-ui, sans-serif';
      s.items.forEach(function (it, i) {
        var col = i % 2, row = Math.floor(i / 2);
        var gx = cx + 80 + col * colW, gy = gridTop + row * rowH + 28;
        ctx.textAlign = 'left'; ctx.fillStyle = '#333333';
        ctx.fillText(it.label, gx, gy);
        ctx.textAlign = 'right'; ctx.fillStyle = '#e0661a';
        ctx.fillText(Math.round(it.pct) + '%', gx + colW - 24, gy);
      });
      y = gridTop + Math.ceil(s.items.length / 2) * rowH;
      if (s.overPenalty > 0) {
        y += 30;
        ctx.textAlign = 'center'; ctx.fillStyle = '#c0392b';
        ctx.font = '700 24px "Hiragino Sans", "Hiragino Kaku Gothic ProN", system-ui, sans-serif';
        ctx.fillText('研ぎすぎ −' + Math.round(s.overPenalty) + '%', midX, y);
      }
    }
    // 結果コメント (最大2行)
    if (game.resultDetail) {
      ctx.fillStyle = '#444444';
      ctx.font = '700 27px "Hiragino Sans", "Hiragino Kaku Gothic ProN", system-ui, sans-serif';
      ctx.textAlign = 'center';
      var lines = wrapForImage(ctx, game.resultDetail, cw - 120, 2);
      var commentY = Math.max(y + 52, cy + ch - 30 - (lines.length - 1) * 36);
      lines.forEach(function (ln, i) { ctx.fillText(ln, midX, commentY + i * 36); });
    }
    return cvs;
  }
  function buildResultImage(cb) {
    var cvs;
    try { cvs = buildResultImageCanvas(); } catch (e) { cb(null); return; }
    if (typeof cvs.toBlob === 'function') {
      try { cvs.toBlob(function (b) { cb(b || null); }, 'image/png'); return; }
      catch (e) { /* toBlob が使えなければ dataURL 経由にフォールバック */ }
    }
    try {
      var durl = cvs.toDataURL('image/png');
      var bin = atob(durl.split(',')[1]), arr = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      cb(new Blob([arr], { type: 'image/png' }));
    } catch (e) { cb(null); }
  }
  function downloadImageBlob(blob) {
    try {
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = 'rice-result.png';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) {} }, 4000);
      return true;
    } catch (e) { return false; }
  }
  function saveResultImage() {
    buildResultImage(function (blob) {
      if (blob && downloadImageBlob(blob)) showToast('結果の画像を保存したよ');
      else showToast('画像を作れなかった…');
    });
  }
  // ---- v28: 「シェア」ボタンの統合フロー ----
  //   旧「結果をシェア」と旧「Xでポスト」は、環境によっては (Windows/Edge 等)
  //   どちらも同じ共有シートが開いて区別がつかなかったため、1ボタンに統合した。
  //   環境に応じてプラットフォームの許す限り自動で画像を載せる:
  //     (a) ファイル共有できる環境 (モバイル等) → navigator.share で画像付きシェア
  //         (シートで X を選べば画像付きで投稿できる)。
  //     (b) テキスト共有のみできる環境 → navigator.share で短文だけシェア。
  //     (c) 共有APIが無い環境 (デスクトップ等) → 結果画像をクリップボードに
  //         コピーしてから X のインテントを開き、投稿画面で Ctrl+V で貼って
  //         もらう。コピーできなければ画像をダウンロードして添付してもらう。
  //     (d) 画像が作れなかった場合 → テキストだけで共有/インテントを開く
  //         (投稿を止めない)。X の Web インテントは仕様上テキストしか渡せず、
  //         画像を添付するパラメータは存在しないため、この形が最も自動に近い。
  //   文面は常に短文 (buildShareText)。全ステップ機能ガード付きで例外は投げない。
  function shareResult() {
    var text = buildShareText();
    var url = buildShareXUrl();
    var nav = (typeof navigator !== 'undefined') ? navigator : null;
    function openIntent() {
      if (typeof window !== 'undefined' && typeof window.open === 'function') {
        window.open(url, '_blank', 'noopener');
      }
    }
    buildResultImage(function (blob) {
      var file = null;
      if (blob && typeof File === 'function') {
        try { file = new File([blob], 'rice-result.png', { type: 'image/png' }); } catch (e) { file = null; }
      }
      // (a) ファイル共有できる環境: 共有シート経由で画像付きシェアして終わる
      if (file && nav && typeof nav.canShare === 'function' && typeof nav.share === 'function') {
        var canFiles = false;
        try { canFiles = nav.canShare({ files: [file] }); } catch (e) { canFiles = false; }
        if (canFiles) {
          var pf = nav.share({ files: [file], text: text });
          if (pf && typeof pf.catch === 'function') pf.catch(function () {});
          return;
        }
      }
      // (b) テキスト共有のみできる環境: 短文だけシェア
      if (nav && typeof nav.share === 'function') {
        var p = nav.share({ text: text });
        if (p && typeof p.catch === 'function') p.catch(function () {});
        return;
      }
      // (c) 共有APIが無い環境: 画像をクリップボードへコピー → 成否どちらでもインテントを開く
      if (!blob) { openIntent(); return; } // (d) 画像なしでも投稿は開く
      function fallbackDownload() {
        if (downloadImageBlob(blob)) showToast('画像を保存したよ。投稿画面で添付してね');
        openIntent();
      }
      if (nav && nav.clipboard && typeof nav.clipboard.write === 'function' && typeof ClipboardItem !== 'undefined') {
        var pending = null;
        try { pending = nav.clipboard.write([new ClipboardItem({ 'image/png': blob })]); }
        catch (e) { pending = null; }
        if (pending && typeof pending.then === 'function') {
          pending.then(function () {
            showToast('画像をコピーしたよ。投稿画面で Ctrl+V で貼ってね');
            openIntent();
          }, function () { fallbackDownload(); });
          return;
        }
      }
      fallbackDownload();
    });
  }

  // ---- 研ぎの計測 ----
  var wash = { dragging: false, lastAngle: null, lastT: 0, downT: 0, absAngle: 0, time: 0, strokeAngle: 0 };
  function potScreenPos() {
    camera.updateMatrixWorld();
    var v = potPivot.position.clone(); v.y += 0.3;
    v.project(camera);
    return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight };
  }
  // 研ぎの計測は frame() 内で道具の位置から行う (道具を掴んでいないと研げない)
  function scoreWash() {
    var rotations = wash.absAngle / (Math.PI * 2);
    var avg = wash.time > 0.05 ? wash.absAngle / wash.time : 0;
    var level = Math.max(1, Math.min(10, Math.round(avg / 0.8)));
    game.lastScore = { level: level, label: SPEED_LABELS[level - 1], rotations: rotations, avgSpeed: avg };
    game.cycle++;
    wash.absAngle = 0; wash.time = 0; wash.strokeAngle = 0; wash.dragging = false;
    showToast('研ぎ レベル' + level + '「' + SPEED_LABELS[level - 1] + '」');
  }

  // ---- 入力 ----
  var raycaster = new THREE.Raycaster();
  function pickAction(x, y) {
    scene.updateMatrixWorld(true);
    camera.updateMatrixWorld();
    var ndc = new THREE.Vector2((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    var hits = raycaster.intersectObjects(clickTargets, false);
    if (!hits.length) return null;
    var actions = hits.map(function (h) { return h.object.userData.action; });
    // 当たり判定が重なるので、状態ではなく「今の文脈」で優先する物を選ぶ
    var prefs;
    if (game.state === 'lid') prefs = ['cooker', 'pot'];
    else if (game.state === 'set') prefs = ['switch', 'cooker', 'pot'];
    else if (potLocation === 'sink') prefs = ['faucet', 'pot', 'tool', 'bag', 'cooker', 'switch'];
    else prefs = ['bag', 'tool', 'pot', 'faucet', 'cooker', 'switch']; // 袋と道具は釜より手前に出ることがあるので先に拾う
    for (var i = 0; i < prefs.length; i++) if (actions.indexOf(prefs[i]) >= 0) return prefs[i];
    return actions[0];
  }
  function pointerToYPlane(x, y, planeY) {
    camera.updateMatrixWorld();
    var ndc = new THREE.Vector2((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    var plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -planeY);
    var pt = new THREE.Vector3();
    return raycaster.ray.intersectPlane(plane, pt) ? pt : null;
  }
  function pointerToPlane(x, y) { return pointerToYPlane(x, y, 1.0); }

  var pressInfo = null;   // {action, t, x, y} タップ判定用
  var potPress = null;    // 釜を押している間 (運ぶ or 捨てる の判定待ち)
  var pressDur = 0;       // 釜を押してからの秒数 (排水の開始判定)
  var carrying = false;
  var carryTarget = new THREE.Vector3();
  var carryOutside = false;

  function startCarry(x, y) {
    carrying = true;
    carryRawPt = null;
    holding = null;
    tilt = 0;
    shrinkTarget = 1;
    potLocation = 'moving';
    // 運び始めると、未採点の研ぎの蓄積はリセットされる (採点済みの回数とスコアは残る)
    wash.absAngle = 0; wash.time = 0; wash.strokeAngle = 0; lastToolAngle = null;
    updateCarry(x, y);
  }
  var carryRawPt = null; // 運搬中のポインタの生の投影点 (スナップ判定用)
  function updateCarry(x, y) {
    var pt = pointerToPlane(x, y);
    var edge = x <= 5 || y <= 5 || x >= window.innerWidth - 5 || y >= window.innerHeight - 5;
    if (!pt) { carryOutside = true; return; }
    carryRawPt = pt.clone();
    // FIXED (v5-fixed): 運搬の罠 — 蛇口の先は背が高い (y≈1.7) ので、その画面位置は
    // y=1.0 平面では z≈-4.8 に写り、範囲外 (minZ=-4.0) と判定されて別エンディングに
    // なっていた。運ぶ先はまずシーン範囲内にクランプし、範囲外判定は「明らかに
    // 場外 (範囲から 1.5 以上外)」か「画面端までドラッグ」したときだけにする。
    carryTarget.set(
      clamp(pt.x, SCENE_BOUNDS.minX, SCENE_BOUNDS.maxX), 0,
      clamp(pt.z, SCENE_BOUNDS.minZ, SCENE_BOUNDS.maxZ));
    carryOutside = edge ||
      pt.x < SCENE_BOUNDS.minX - 1.5 || pt.x > SCENE_BOUNDS.maxX + 1.5 ||
      pt.z < SCENE_BOUNDS.minZ - 1.5 || pt.z > SCENE_BOUNDS.maxZ + 1.5;
  }
  function releasePot() {
    var p = potPivot.position;
    // FIXED (v5-fixed): スナップ判定を範囲外判定より先に行う。蛇口へ向けたドラッグは
    // クランプで釜がシンクの列 (x がシンク範囲内) の奥端に来るので、そこでも流しに吸着する。
    if (distXZ(p.x, p.z, COOKER_POS.x, COOKER_POS.z) < 0.95) {
      setPotInCooker();
      return;
    }
    // 蛇口の下で離す → 流しにセット (蛇口へ向けたドラッグはクランプで
    // シンクの列の奥端に来るので、その列に入っていれば吸着する)
    var nearSink = distXZ(p.x, p.z, SINK_POS.x, SINK_POS.z) < 0.85 ||
      (Math.abs(p.x - SINK_POS.x) < 0.85 && p.z <= SINK_POS.z + 0.9);
    if (nearSink) {
      potPivot.position.set(SINK_POS.x, SINK_POS.y, SINK_POS.z);
      potLocation = 'sink';
      carryRawPt = null;
      return;
    }
    if (carryOutside || isOutside(p.x, p.z)) { altEnd(); return; }
    carryRawPt = null;
    // それ以外はその場に置く (テーブルの上か床)
    var cy = onCounterY(p.x, p.z);
    if (cy !== null) { potPivot.position.y = cy; potLocation = 'counter'; }
    else { potPivot.position.y = 0; potLocation = 'floor'; }
  }

  function onPointerDown(ev) {
    var x = ev.clientX, y = ev.clientY, t = ev.timeStamp || 0;
    var st = game.state;
    if (st === 'result' || st === 'altEnd' || st === 'cooking' || st === 'setting') return;
    var action = pickAction(x, y);
    // FIXED (v5-fixed): 蓋が開いている最中 (~2-4秒) のタップが全部無視されていた。
    // 蓋が半分以上 (>50%) 開いたら、釜へのタップは受け付けて持ち出しを始められる。
    if (st === 'lidOpening') {
      if (action === 'pot' && lidCurrent > 0.5) {
        // このまま下の自由行程の処理へ進む (st は lidOpening のまま扱う)
      } else return;
    }
    pressInfo = { action: action, t: t, x: x, y: y };
    if (st === 'lid') {
      if (action === 'cooker' || action === 'pot') openLid();
      return;
    }
    if (action === 'switch' || (st === 'set' && action === 'cooker')) { pressSwitch(); return; }
    if (st !== 'free' && !(st === 'lidOpening' && action === 'pot' && lidCurrent > 0.5)) return;
    // ここから先は自由行程: 触った物そのものが動作になる
    if (action === 'tool') {
      holdingTool = true;
      lastToolAngle = null;
      var pt0 = pointerToYPlane(x, y, toolHoverY());
      if (pt0) toolTarget.set(pt0.x, toolHoverY(), pt0.z);
      return;
    }
    if (action === 'bag') { holding = 'rice'; return; }
    if (action === 'faucet') {
      holding = 'water';
      // 流しでは蛇口と釜の当たり判定が重なる: 蛇口を押したままドラッグしたら
      // 釜を持って運べるようにする (じっとしていれば水が出る)
      if (potLocation === 'sink') { potPress = { t: t, x: x, y: y }; pressDur = 0; }
      return;
    }
    if (action === 'pot') { potPress = { t: t, x: x, y: y }; pressDur = 0; return; }
  }
  function onPointerMove(ev) {
    var x = ev.clientX, y = ev.clientY;
    if (holdingTool) {
      var pt = pointerToYPlane(x, y, toolHoverY());
      if (pt) toolTarget.set(pt.x, toolHoverY(), pt.z);
      return;
    }
    if (!potPress) return;
    if (!carrying && Math.hypot(x - potPress.x, y - potPress.y) > 14) startCarry(x, y);
    if (carrying) updateCarry(x, y);
  }
  function onPointerUp(ev) {
    if (holdingTool) {
      // 道具を離すと元の置き場所へ戻る。1回転以上回していたら採点する
      // (研ぎはそこで区切れるが、釜はそのまま自由に動かせる)
      holdingTool = false;
      lastToolAngle = null;
      pressInfo = null;
      startToolReturn();
      if (wash.absAngle >= Math.PI * 2) scoreWash();
      return;
    }
    if (!pressInfo && !carrying && !potPress && !holding) return;
    holding = null;
    if (carrying) {
      carrying = false; potPress = null; pressInfo = null; pressDur = 0;
      releasePot();
      return;
    }
    pressInfo = null; potPress = null; pressDur = 0;
  }
  // v9: 3Dの物を直接触る操作は廃止 (画面下のボタンで操作する)。onPointer* は動作確認用に残してある。
  if (btnRestart2) btnRestart2.addEventListener('click', restart);
  window.addEventListener('keydown', function (ev) { if (ev.code === 'KeyR') restart(); });
  window.addEventListener('resize', function () {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // ---- マーカーの行き先 (FIXED v5-fixed: 物の足元・テーブルの上に平らに置く) ----
  function targetPos(name) {
    if (name === 'bag') return bagGroup.position.clone().add(new THREE.Vector3(0, 0.03, 0));
    if (name === 'faucet') return new THREE.Vector3(FAUCET_POS.x, 1.02, FAUCET_POS.z + 0.25);
    if (name === 'cooker') return cookerGroup.position.clone().add(new THREE.Vector3(0, 0.03, 0));
    if (name === 'switch') return cookerGroup.position.clone().add(new THREE.Vector3(0, 0.03, 0.55));
    if (name === 'tool') return toolGroup.position.clone().add(new THREE.Vector3(0, 0.03, 0));
    return potPivot.position.clone().add(new THREE.Vector3(0, 0.03, 0));
  }
  // マーカーの輪の大きさ (物の大きさに合わせる)
  var MARKER_SCALE = { bag: 2.0, faucet: 1.8, cooker: 3.6, switch: 1.8, tool: 1.5, pot: 2.6 };
  function currentTargets() { return []; } // v9: 光るマーカーは使わない (ボタンで案内する)

  // ---- 流れの見た目ヘルパー (必ず真下: 上端と下端で x/z をそろえる) ----
  function setVerticalStream(mesh, x, topY, z, bottomY) {
    var h = Math.max(topY - bottomY, 0.01);
    mesh.position.set(x, bottomY + h / 2, z);
    mesh.scale.set(1, h, 1);
  }
  function bagSpoutWorld() {
    bagGroup.updateMatrixWorld(true);
    return bagSpout.getWorldPosition(new THREE.Vector3());
  }

  // v16: 水面メッシュの更新 (波打ち + 排水時の傾き)。updateVisuals から毎フレーム呼ばれる。
  //  - 研ぎ中は回す速さ (rinse.speedRev) に応じて波が立ち、止めるとなめらかに収まる。
  //  - 排水で釜が傾くと、水面は水平を保とうとして釜に対して斜めになる。
  //    傾き係数 slope (頂点 y = slope * x_local) は回転を約80%打ち消す方向に働く:
  //    傾き tilt・半径R のとき端点の世界高さ差は 2*sin(tilt)*R + 2*cos(tilt)*slope なので、
  //    slope = -0.8*tan(tilt)*R で差が約20%まで減る (符号はこの式から決定)。
  function updateWaterSurface(dt, contentR, riceH, waterH) {
    var hasWater = game.water > 0.001;
    // 波の振幅: 研ぎの回転が速いほど大きい。なめらかに立ち上がり、なめらかに収まる
    var targetAmp = (hasWater && game.state === 'wash') ? clamp(rinse.speedRev * 0.014, 0, 0.034) : 0;
    var rate = targetAmp > waterState.amp ? 2.6 : 1.7;
    waterState.amp += (targetAmp - waterState.amp) * Math.min(1, dt * rate);
    if (targetAmp === 0 && waterState.amp < 0.0004) waterState.amp = 0;
    // 波のパターンは渦 (swirlGroup) と同じ向き・速さで回る (位相だけ回し、メッシュ自体は回さない:
    // メッシュを回すと slope の向きまで回って傾き補正がずれるため)
    if (hasWater && game.state === 'wash') waterState.phase += -clamp(rinse.omega, -26, 26) * dt * 0.9;
    // 排水の傾き: tilt に応じて徐々に付く。離して釜が戻れば徐々に戻る。
    // 水が空になっても係数はここでなめらかに戻し続ける (見えていない間も含め、ポップさせない)
    // v17: 戻すときは意図的に遅くする (レート 1.45、時定数 約0.7秒)。釜本体の戻り (tilt) より
    //   水面が遅れて水平に戻るので「ぱっと元の形に戻る」違和感がなくなる。
    var slopeTarget = -0.8 * Math.tan(tilt) * contentR;
    var slopeRate = Math.abs(slopeTarget) < Math.abs(waterState.slope) ? 1.45 : 3.2;
    waterState.slope += (slopeTarget - waterState.slope) * Math.min(1, dt * slopeRate);
    if (tilt === 0 && Math.abs(waterState.slope) < 0.0004) waterState.slope = 0;
    // v17: ゆらゆら (slosh): 傾いた釜が戻り始めると、残っている傾きに比例して水面が揺れる。
    //   揺れは exp(-1.8*dt) で収まり、位相は速めに進むので「ちゃぷんと揺れて落ち着く」動きになる。
    if (waterState.prevTilt > 0.3 && tilt < waterState.prevTilt - 1e-6) {
      waterState.slosh = Math.min(0.02, Math.max(waterState.slosh, Math.abs(waterState.slope) * 0.22));
    }
    waterState.prevTilt = tilt;
    if (waterState.slosh > 0) {
      waterState.sloshPhase += dt * 7;
      waterState.slosh *= Math.exp(-dt * 1.8);
      if (waterState.slosh < 0.0004) waterState.slosh = 0;
    }
    waterSurf.visible = hasWater;
    if (!hasWater) return;
    var tiltN = clamp(Math.abs(tilt) / 0.95, 0, 1);
    // 大きく傾いたときは水面を少し縮め・下げて、高い側が釜の壁を突き抜けないようにする
    var shrink = 1 - 0.08 * tiltN;
    var topY = CONTENTS_BASE + riceH + waterH - 0.02 * tiltN;
    waterSurf.scale.set(contentR * shrink, 1, contentR * shrink);
    waterSurf.position.y = topY;
    surfMat.color.copy(waterMat.color);
    surfMat.opacity = Math.min(0.97, waterMat.opacity + 0.08); // 水面は本体よりほんの少しだけ濃く
    surfMat.emissive.copy(waterMat.emissive);
    // 水の本体 (開いた円筒): 上端は水面の中心高さより少し下に留め、
    // 斜めになった水面との境目に大きな隙間が出ないようにする
    var bodyTop = topY - Math.abs(waterState.slope) * 0.35;
    var bodyBase = CONTENTS_BASE + riceH;
    var bodyH = Math.max(bodyTop - bodyBase, 0.005);
    waterMesh.scale.set(contentR, bodyH, contentR);
    waterMesh.position.y = bodyBase + bodyH / 2;
    // 頂点変形: 進行波 (角度波 + 外向きリング波) x 半径重み (中心は穏やか) + 傾き
    var posAttr = surfGeo.getAttribute('position');
    var base = surfGeo.userData.base;
    var t = elapsed, amp = waterState.amp, slope = waterState.slope, ph = waterState.phase;
    var sl = waterState.slosh, sph = waterState.sloshPhase;
    for (var i = 0; i < base.length; i++) {
      var b = base[i];
      var wgt = 0.25 + 0.75 * b.r;
      var wave = amp * (Math.sin(2 * (b.th + ph) + b.r * 5 - t * 9) * 0.6 + Math.sin(b.r * 9 - t * 12) * 0.4) * wgt;
      // ゆらゆら: 面全体が左右にうねる項 + 外向きのさざ波項 (どちらも slosh の大きさで減衰)
      var sloshWave = sl * (Math.sin(sph) * b.x + 0.5 * Math.sin(b.r * 8 - sph * 1.6) * b.r);
      posAttr.setY(i, wave + slope * b.x + sloshWave);
    }
    posAttr.needsUpdate = true;
    surfGeo.computeVertexNormals();
  }

  var elapsed = 0;
  function updateVisuals(dt) {
    elapsed += dt;
    // お米と水 (半径は釜の内側に収まるよう外半径の0.80、水はお米の上に重なる)
    var contentR = POT_R_OUT * 0.80;
    // FIXED (v5-fixed, 2回目): 少量でも面が見えるよう最小の厚みを持たせる
    // (最大でも水面 0.12+0.20+0.256=0.576 < 縁 0.60 に収まる)
    var riceH = game.rice > 0 ? 0.05 + (game.rice / RICE_MAX) * 0.15 : 0;
    riceMesh.visible = game.rice > 0;
    if (riceMesh.visible) {
      riceMesh.scale.set(contentR, Math.max(riceH, 0.005), contentR);
      riceMesh.position.y = CONTENTS_BASE + riceH / 2;
    }
    var waterH = game.water > 0.001 ? 0.04 + game.water * 0.18 : 0;
    waterMesh.visible = game.water > 0.001;
    if (waterMesh.visible) {
      var c = clamp(game.cloudiness, 0, 1);
      // v17: 澄んだ水 (c≈0) は透明に近い水色 (0.45, 0.75, 1.00)・不透明度 0.35 で、下のお米が透けて見える。
      //   研いで濁る (c→1) につれて白く濁った色 (0.97, 0.97, 0.98)・不透明度 0.92 へ移るので、
      //   「水色 → 少しづつ白く濁る」変化が見て分かる。発光は弱い青に抑え、白飛びさせない。
      waterMat.color.setRGB(0.45 + 0.52 * c, 0.75 + 0.22 * c, 1.0 - 0.02 * c);
      waterMat.opacity = 0.35 + 0.57 * c;
      waterMat.emissive.setRGB(0.02 + 0.05 * c, 0.09 + 0.03 * c, 0.15 - 0.03 * c);
    }
    // v16: 本体円筒の大きさ・位置と波打つ水面は updateWaterSurface が担う
    updateWaterSurface(dt, contentR, riceH, waterH);
    // お米の状態: お米は白 (研ぐ前から白いまま) → いたむと黄ばんで粉っぽい色
    (function () {
      var cl = clamp(game.clean, 0, 1), dm = clamp(game.damage, 0, 1);
      var r = 1, g = 1, b = 1;
      r = r + (0.93 - r) * dm * 0.8; g = g + (0.84 - g) * dm * 0.8; b = b + (0.58 - b) * dm * 0.8;
      var e = 0.36 + 0.14 * cl;
      riceMesh.material.color.setRGB(r, g, b); riceMesh.material.emissive.setRGB(e * r, e * g, e * b);
      riceMound.material.color.copy(riceMesh.material.color); riceMound.material.emissive.copy(riceMesh.material.emissive);
    })();
    // お米の山 (米面の上にふくらませるドーム: 平らな面だけより米らしく見える)
    riceMound.visible = riceMesh.visible;
    if (riceMound.visible) {
      riceMound.scale.set(contentR, 0.10, contentR);
      riceMound.position.y = CONTENTS_BASE + riceH;
    }
    // 目盛りバンドは釜の縁に合わせる
    tickBand.scale.set(POT_R_OUT * 1.02, 0.12, POT_R_OUT * 1.02);
    // 釜の傾き
    potPivot.rotation.z = tilt;
    // v15: 流しで傾けるとき、釜を少し右上へ持ち上げる。縁 (水の出口) が槽の真上に来て、
    //      釜の底が流しの底にめり込まず、水が真下へ落ちる距離も取れる
    if (potLocation === 'sink') {
      var tk = clamp(tilt / 0.95, 0, 1);
      potPivot.position.x = SINK_POS.x + 0.40 * tk;
      potPivot.position.y = SINK_POS.y + 0.20 * tk;
    }
    // 米袋: 長押し中は注ぎ口が釜の真ん中の真上に来るよう移動して傾く
    var bagTiltGoal = 0;
    if (holding === 'rice') {
      bagTiltGoal = -0.95;
      bagGroup.rotation.z += (bagTiltGoal - bagGroup.rotation.z) * Math.min(1, dt * 8);
      // 注ぎ口のワールド位置と袋の原点の差を求め、注ぎ口が釜の真上になる原点位置を逆算する
      bagGroup.updateMatrixWorld(true);
      var spoutW = bagSpout.getWorldPosition(new THREE.Vector3());
      var offX = spoutW.x - bagGroup.position.x;
      var offY = spoutW.y - bagGroup.position.y;
      var offZ = spoutW.z - bagGroup.position.z;
      var spoutTopY = potPivot.position.y + POT_H * potShrink + 0.55;
      var goal = new THREE.Vector3(
        potPivot.position.x - offX,
        spoutTopY - offY,
        potPivot.position.z - offZ);
      bagGroup.position.lerp(goal, Math.min(1, dt * 7));
    } else {
      bagGroup.rotation.z += (0 - bagGroup.rotation.z) * Math.min(1, dt * 8);
      bagGroup.position.lerp(BAG_HOME, Math.min(1, dt * 6));
    }
    // 米の流れ: 注ぎ口からまっすぐ下へ。判定 (overPot) は実測の注ぎ口のまま、
    //   描画だけ RICE_STREAM_OFFSET_X だけ左にずらす (v26)。下端は釜の縁より 0.12 下まで。
    var spoutNow = bagSpoutWorld();
    var overPot = Math.hypot(spoutNow.x - potPivot.position.x, spoutNow.z - potPivot.position.z) < 0.2;
    riceStream.visible = holding === 'rice' && bagGroup.position.distanceTo(BAG_HOME) > 0.3 && overPot;
    riceDrops.forEach(function (d) { d.visible = riceStream.visible; });
    if (riceStream.visible) {
      riceStreamTop.set(spoutNow.x + RICE_STREAM_OFFSET_X, spoutNow.y, spoutNow.z);
      riceStreamBottom.set(spoutNow.x + RICE_STREAM_OFFSET_X, potPivot.position.y + POT_H * potShrink - 0.12, spoutNow.z);
      setVerticalStream(riceStream, riceStreamTop.x, riceStreamTop.y, riceStreamTop.z, riceStreamBottom.y);
      riceDrops.forEach(function (d) {
        var ph = (elapsed * 1.6 * d.userData.rate + d.userData.phase) % 1;
        d.position.set(riceStreamTop.x + d.userData.jx,
          riceStreamTop.y - (riceStreamTop.y - riceStreamBottom.y) * ph,
          riceStreamTop.z + d.userData.jz);
      });
    }
    // 蛇口の水流: 蛇口の先からまっすぐ下へ (釜が下にあれば釜へ、なければシンクへ)
    faucetStream.visible = holding === 'water';
    if (faucetStream.visible) {
      var fBottomY = potUnderFaucet() ? potPivot.position.y + POT_H * potShrink * 0.8 : BASIN_BOT_Y + 0.02;
      setVerticalStream(faucetStream, FAUCET_TIP.x, FAUCET_TIP.y, FAUCET_TIP.z, fBottomY);
    }
    // 排水の流れ
    // v7: 釜が下にないとき、水は槽の底に落ちて水しぶき (広がる輪) を出す
    var splashOn = faucetStream.visible && !potUnderFaucet();
    for (var si = 0; si < sinkSplash.length; si++) {
      var sp = sinkSplash[si];
      sp.visible = splashOn;
      if (splashOn) {
        var sph = (elapsed * 1.8 + si / sinkSplash.length) % 1;
        sp.scale.setScalar(0.4 + sph * 1.6);
        sp.material.opacity = 0.75 * (1 - sph);
      }
    }
    // v15: 流れる水は、傾けた釜の縁 (いちばん低い点) から真下へ落ちて、流しの底に届く
    potPivot.updateMatrixWorld(true);
    var lipW = potPivot.localToWorld(new THREE.Vector3(-POT_R_OUT * potShrink, POT_H * potShrink, 0));
    var floorY = BASIN_BOT_Y + 0.02;
    drainStream.visible = holding === 'drain' && game.water > 0.001 && tilt > 0.35;
    if (drainStream.visible) {
      drainStream.rotation.set(0, 0, 0);
      setVerticalStream(drainStream, lipW.x - 0.02, lipW.y, lipW.z, floorY);
    }
    // 水がなくなってお米が捨てられているときの流れ (白)。これも真下へ
    riceDrainStream.visible = riceDraining && tilt > 0.35;
    if (riceDrainStream.visible) {
      riceDrainStream.rotation.set(0, 0, 0);
      setVerticalStream(riceDrainStream, lipW.x - 0.02, lipW.y, lipW.z, floorY);
    }
    // 入れすぎのこぼれ: お米は縁から粒が落ち、水は縁から伝って流れる
    riceOverflowDrops.forEach(function (d) { d.visible = overflowingRice; });
    if (overflowingRice) {
      var oR = (POT_R_OUT + 0.05) * potShrink;
      var rimY = potPivot.position.y + POT_H * potShrink;
      riceOverflowDrops.forEach(function (d, i) {
        var ang = elapsed * 2.0 + i * (Math.PI * 2 / 6);
        var ph = (elapsed * 1.5 + d.userData.phase) % 1;
        d.position.set(
          potPivot.position.x + Math.cos(ang) * oR,
          rimY - (rimY - potPivot.position.y - 0.02) * ph,
          potPivot.position.z + Math.sin(ang) * oR);
      });
    }
    waterOverflowStream.visible = overflowingWater;
    if (overflowingWater) {
      setVerticalStream(waterOverflowStream,
        potPivot.position.x - (POT_R_OUT + 0.03) * potShrink,
        potPivot.position.y + POT_H * potShrink, potPivot.position.z + 0.12,
        potPivot.position.y + 0.02);
    }
    // 浮遊ラベル (釜が出ている間)
    potLabel.visible = false; // v9: 数値は画面のゲージ・チップで表示する
    if (potLabel.visible) {
      potLabel.position.copy(potPivot.position).add(new THREE.Vector3(0, POT_H * potShrink + 0.62, 0));
      var lines = ['お米 ' + dispRice() + 'g', '水 ' + game.water.toFixed(2) + 'L'];
      if (wash.absAngle > 0.05) lines.push('研ぎ' + (game.cycle + 1) + '回目 ' + (wash.absAngle / (Math.PI * 2)).toFixed(1) + '回転');
      else if (game.cycle > 0) lines.push('研ぎ ' + game.cycle + '回');
      if (game.spilledRice >= 5) lines.push('こぼれた米 ' + Math.round(game.spilledRice) + 'g');
      drawPotLabel(lines);
      toast.position.copy(potPivot.position).add(new THREE.Vector3(0, POT_H * potShrink + 1.35, 0));
    }
    // トーストのフェード
    if (toastT > 0) {
      toastT -= dt;
      toastMat.opacity = Math.min(1, Math.max(0, toastT));
      toast.visible = toastT > 0;
    } else toast.visible = false;
    // マーカーと脈動
    var targets = currentTargets();
    var pulse = 0.5 + 0.5 * Math.sin(elapsed * 5);
    markers.forEach(function (mk, i) {
      if (i < targets.length) {
        mk.visible = true;
        mk.position.copy(targetPos(targets[i]));
        // FIXED (v5-fixed): 輪はテーブルの上で上下させない (浮遊させない)。
        // 大きさは物の大きさに合わせ、脈動だけ残す。
        var sc = (MARKER_SCALE[targets[i]] || 1) * (1 + 0.15 * pulse);
        mk.scale.set(sc, sc, sc);
      } else mk.visible = false;
    });
    bagMat.emissive.setRGB(0, 0, 0);
    chromeMat.emissive.setRGB(0, 0, 0);
    cookerBodyMat.emissive.setRGB(0, 0, 0);
    toolMat.emissive.setRGB(0, 0, 0);
    cookBtnMat.emissive.setRGB(0.4, 0.1, 0);
    targets.forEach(function (name) {
      var v = 0.10 + 0.12 * pulse;
      if (name === 'bag') bagMat.emissive.setRGB(v, v * 0.6, 0);
      if (name === 'faucet') chromeMat.emissive.setRGB(0, v * 0.7, v);
      if (name === 'cooker') cookerBodyMat.emissive.setRGB(v, v * 0.75, v * 0.4);
      if (name === 'tool') toolMat.emissive.setRGB(v, v * 0.65, v * 0.2);
      if (name === 'switch') cookBtnMat.emissive.setRGB(0.4 + v * 2, 0.1 + v, 0);
    });
  }

  // ---- カメラ: 画面の縦横比に合わせて距離を決め、釜に追従する (縦画面でも釜が収まる) ----
  var CAM_DIR = CAM_OFFSET.clone().normalize();
  var camTargetNow = new THREE.Vector3(), camDistNow = 4, camInit = false;
  function camFit(w, h) { // 幅 w × 高さ h の範囲が画面に収まる距離
    var halfV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    var aspect = window.innerWidth / window.innerHeight;
    return Math.max(w / (2 * halfV * aspect), h / (2 * halfV));
  }
  function camGoal() {
    var st = game.state, p = potPivot.position;
    if (st === 'title' || st === 'opening') {
      return { t: new THREE.Vector3(COOKER_POS.x, ISLAND_TOP + 0.55, COOKER_POS.z), d: camFit(2.0, 2.0) };
    }
    if (st === 'water1' || st === 'wash' || st === 'drain' || st === 'water2') {
      var cp = potLocation === 'sink' ? SINK_POS : p; // 流しでは、傾けて釜が少し動いてもカメラは動かさない
      return { t: new THREE.Vector3(cp.x, cp.y + 0.62, cp.z - 0.1), d: camFit(2.4, 2.7) };
    }
    if (st === 'toCooker' || st === 'cooking' || st === 'result') {
      return { t: new THREE.Vector3(COOKER_POS.x, ISLAND_TOP + 0.5, COOKER_POS.z), d: camFit(2.2, 2.3) };
    }
    return { t: new THREE.Vector3(p.x, p.y + 0.6, p.z), d: camFit(2.6, 2.7) }; // emerging / rice / toSink
  }
  function updateCamera(dt) {
    var g = camGoal();
    if (!camInit) { camTargetNow.copy(g.t); camDistNow = g.d; camInit = true; }
    var k = 1 - Math.exp(-dt * 3.2);
    camTargetNow.lerp(g.t, k);
    camDistNow += (g.d - camDistNow) * k;
    camera.position.copy(camTargetNow).addScaledVector(CAM_DIR, camDistNow);
    camera.lookAt(camTargetNow);
  }

  // ---- 1フレーム分 (テストからも呼べる) ----
  function frame(dt) {
    stepTweens(dt);
    // 蓋の開閉
    if (lidPivot) {
      lidCurrent += (lidTarget - lidCurrent) * Math.min(1, dt * 3.2);
      if (Math.abs(lidTarget - lidCurrent) < 0.003) lidCurrent = lidTarget;
      lidPivot.rotation.x = -LID_MAX * lidCurrent;
      if (game.state === 'opening' && lidCurrent > 0.8) emergePot();
      if (lidClosing && lidCurrent < 0.03) { lidClosing = false; showCookButton(); } // v20: 即炊飯せず「炊飯」ボタンを出す
    }
    // 釜の縮小率を目標へなめらかに
    if (Math.abs(potShrink - shrinkTarget) > 0.002) {
      setPotShrink(potShrink + (shrinkTarget - potShrink) * Math.min(1, dt * 6));
    }
    // 釜を持っている間はポインタについてくる (少し浮かせて・傾けない)
    if (carrying) {
      var kf = Math.min(1, dt * 10);
      potPivot.position.x += (carryTarget.x - potPivot.position.x) * kf;
      potPivot.position.z += (carryTarget.z - potPivot.position.z) * kf;
      potPivot.position.y += (1.30 - potPivot.position.y) * kf;
    }
    // 釜を押し続けている時間 (シンクでじっと長押し → 排水開始の判定)
    if (potPress && !carrying) {
      pressDur += dt;

    } else pressDur = 0;
    // 道具を持っている間はポインタについてきて、釜のまわりを回ると研げる
    if (holdingTool) {
      var tf = Math.min(1, dt * 14);
      toolGroup.position.x += (toolTarget.x - toolGroup.position.x) * tf;
      toolGroup.position.z += (toolTarget.z - toolGroup.position.z) * tf;
      toolGroup.position.y += (toolHoverY() - toolGroup.position.y) * tf;
      toolGroup.rotation.z += (0.45 - toolGroup.rotation.z) * Math.min(1, dt * 8);
      toolGroup.rotation.x += (0.15 - toolGroup.rotation.x) * Math.min(1, dt * 8);
      if (game.state === 'free') {
        var tdx = toolGroup.position.x - potPivot.position.x;
        var tdz = toolGroup.position.z - potPivot.position.z;
        var tdist = Math.hypot(tdx, tdz);
        var tang = Math.atan2(tdz, tdx);
        if (lastToolAngle !== null && tdist < 1.35) {
          var td = tang - lastToolAngle;
          while (td > Math.PI) td -= Math.PI * 2;
          while (td < -Math.PI) td += Math.PI * 2;
          wash.absAngle += Math.abs(td); wash.time += dt; wash.strokeAngle += Math.abs(td);
          waterMesh.rotation.y += td * 0.7;
          riceMesh.rotation.y += td * 0.7;
          var prog = Math.min(1, (wash.absAngle / (Math.PI * 2)) / 3);
          // 濁りは少しづつ: 目標へ 0.10/秒 で近づける (STEP式の研ぎと同じ)
          var cloudT = cycleBaseCloud() * prog;
          if (game.cloudiness < cloudT) game.cloudiness = Math.min(cloudT, game.cloudiness + 0.10 * dt);
          // 研いだ時間も同じ効率カーブで積算する
          if (game.water > 0.02) game.washTimeEff += dt * washEffCurve(Math.abs(td) / Math.max(dt, 1e-4) / (Math.PI * 2));
          if (wash.absAngle >= Math.PI * 2 * 6) scoreWash(); // 6回転で自動で採点へ
        }
        lastToolAngle = tang;
      }
    } else lastToolAngle = null;
    // 注ぎ・排水の処理 (ゲージで決めた目標量まで。入れすぎ/こぼれは起きない)
    overflowingRice = false;
    overflowingWater = false;
    updateGauge(dt);
    if (holding === 'rice') {
      var rt = game.pourTarget !== null ? game.pourTarget : RICE_MAX;
      if (game.rice < rt) { var r0 = game.rice; game.rice = Math.min(rt, game.rice + RICE_RATE * dt); game.riceAdded += game.rice - r0; }
      if (game.rice >= rt - 1e-6) finishPour();
    } else if (holding === 'water') {
      if (potUnderFaucet()) {
        var wt = game.pourTarget !== null ? game.pourTarget : WATER_MAX;
        if (game.water < wt) {
          var w0 = game.water;
          game.water = Math.min(wt, game.water + WATER_RATE * dt);
          if (w0 <= 0.001) game.cloudiness = 0.05;         // 空の釜への水は澄んでいる
          else game.cloudiness *= (w0 / game.water);       // 水を足すと濁りが薄まる
        }
        if (game.water >= wt - 1e-6) finishPour();
      }
    } else if (holding === 'drain') {
      tilt = Math.min(0.95, tilt + dt * 1.6);
      riceDraining = false;
      var tw = game.drainTargetW, tr = game.drainTargetR;
      if (tilt > 0.35) {
        if (game.water > tw + 1e-4) {
          var drain = Math.min(game.water - tw, dt * DRAIN_RATE * (tilt / 0.95));
          game.water -= drain;
          game.drainedThisStep += drain;
          game.totalDrained += drain;
          if (game.water < 0.001 && tw <= 0) game.water = 0;
        } else if (game.water <= 0.001 && game.rice > tr + 0.01) {
          // 水が全部流れたあと、赤い帯まで進めた分だけお米も流れる
          riceDraining = true;
          var lostNow = Math.min(game.rice - tr, dt * DRAIN_RICE_RATE * (tilt / 0.95));
          game.rice -= lostNow; game.riceLost += lostNow;
        } else finishPour();
      }
    }
    if (holding === 'drain') {
      if (!drainActive) { drainActive = true; game.drainStartWater = game.water; game.drainedThisStep = 0; game.spillTime = 0; }
    } else {
      drainActive = false;
      // v17: 釜の戻りをゆっくりにする (2.2 → 1.1/秒、約0.9秒かけて戻る)。
      //   水面の傾き (slope) の戻りも別に遅くしてあるので、水が遅れてなめらかに水平に戻る。
      tilt = Math.max(0, tilt - dt * 1.1); riceDraining = false;
    }

    if (game.rice > game.maxRice) game.maxRice = game.rice;
    updateRinse(dt);
    updateVisuals(dt);
    updateFx(dt); // 結果画面の演出 (v19): updateVisuals の後に進める (釜の位置を上書きしないため)
    hudUpdate();
    if (mixer) mixer.update(dt);

    updateCamera(dt);
    renderer.render(scene, camera);
  }
  penguin.visible = false;
  renderUI(); // 初期表示 (タイトル画面)
  var clock = new THREE.Clock();
  renderer.setAnimationLoop(function () { frame(Math.min(clock.getDelta(), 0.05)); });

  // テスト・確認用
  function worldToScreen(x, y, z) {
    camera.updateMatrixWorld();
    var v = new THREE.Vector3(x, y, z);
    v.project(camera);
    return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight };
  }
  function screenPosOf(name) {
    if (name === 'bag') return worldToScreen(bagGroup.position.x, bagGroup.position.y + 0.45, bagGroup.position.z);
    if (name === 'faucet') return worldToScreen(faucetGroup.position.x, faucetGroup.position.y + 0.5, faucetGroup.position.z + 0.2);
    if (name === 'cooker') return worldToScreen(cookerGroup.position.x, cookerGroup.position.y + 0.45, cookerGroup.position.z);
    if (name === 'switch') return worldToScreen(cookerGroup.position.x, cookerGroup.position.y + 0.39, cookerGroup.position.z + 0.5);
    if (name === 'tool') return worldToScreen(toolGroup.position.x, toolGroup.position.y + 0.28, toolGroup.position.z);
    return worldToScreen(potPivot.position.x, potPivot.position.y + 0.3, potPivot.position.z);
  }
  window.__game = {
    game: game,
    get state() { return game.state; },
    get rice() { return game.rice; },
    get water() { return game.water; },
    get cycle() { return game.cycle; },
    get tilt() { return tilt; },
    get holding() { return holding; },
    get carrying() { return carrying; },
    get lastScore() { return game.lastScore; },
    get lidAngle() { return lidPivot ? Math.abs(lidPivot.rotation.x) : 0; },
    get lidCurrent() { return lidCurrent; },
    get potPos() { return potPivot.position; },
    get potLocation() { return potLocation; },
    get potSet() { return potSet; },
    get bagPos() { return bagGroup.position; },
    get bagHome() { return BAG_HOME; },
    get holdingTool() { return holdingTool; },
    get toolPos() { return toolGroup.position; },
    get toolHome() { return TOOL_HOME; },
    get washAbs() { return wash.absAngle; },
    get spilledRice() { return game.spilledRice; },
    get spilledWater() { return game.spilledWater; },
    drainInfo: function () {
      return {
        riceDraining: riceDraining, overflowingRice: overflowingRice, overflowingWater: overflowingWater,
        drainVisible: drainStream.visible, riceDrainVisible: riceDrainStream.visible,
        waterOverflowVisible: waterOverflowStream.visible,
        riceOverflowVisible: riceOverflowDrops.some(function (d) { return d.visible; })
      };
    },
    contentsInfo: function () {
      scene.updateMatrixWorld(true);
      var rw = new THREE.Vector3(); riceMesh.getWorldPosition(rw);
      var ww = new THREE.Vector3(); waterMesh.getWorldPosition(ww);
      var riceH = game.rice > 0 ? 0.05 + (game.rice / RICE_MAX) * 0.15 : 0;
      var waterH = game.water > 0.001 ? 0.04 + game.water * 0.18 : 0;
      return {
        riceVisible: riceMesh.visible, waterVisible: waterMesh.visible,
        contentR: POT_R_OUT * 0.80, potROut: POT_R_OUT, shrink: potShrink,
        worldRadius: POT_R_OUT * 0.80 * potShrink, potWorldRadius: POT_R_OUT * potShrink,
        baseLocal: CONTENTS_BASE, rimLocal: POT_H,
        riceTopLocal: CONTENTS_BASE + riceH, waterTopLocal: CONTENTS_BASE + riceH + waterH,
        riceScaleY: riceMesh.scale.y, waterScaleY: waterMesh.scale.y,
        moundVisible: riceMound.visible,
        riceWorld: { x: rw.x, y: rw.y, z: rw.z }, waterWorld: { x: ww.x, y: ww.y, z: ww.z },
        potPos: { x: potPivot.position.x, y: potPivot.position.y, z: potPivot.position.z },
        tilt: tilt
      };
    },
    waterSurfaceInfo: function () {
      scene.updateMatrixWorld(true);
      var posAttr = surfGeo.getAttribute('position');
      var mn = Infinity, mx = -Infinity;
      for (var i = 0; i < posAttr.count; i++) {
        var yy = posAttr.getY(i);
        if (yy < mn) mn = yy;
        if (yy > mx) mx = yy;
      }
      var vp = new THREE.Vector3().fromBufferAttribute(posAttr, SURF_EDGE_PLUS);
      var vm = new THREE.Vector3().fromBufferAttribute(posAttr, SURF_EDGE_MINUS);
      waterSurf.localToWorld(vp);
      waterSurf.localToWorld(vm);
      return {
        visible: waterSurf.visible,
        amp: waterState.amp,
        slope: waterState.slope,
        slosh: waterState.slosh,
        opacity: waterMat.opacity,
        surfOpacity: surfMat.opacity,
        maxLocalWave: waterSurf.visible ? (mx - mn) : 0,
        worldLevelDiff: Math.abs(vp.y - vm.y),
        vertexCount: posAttr.count
      };
    },
    get sinkPos() { return SINK_POS; },
    get workPos() { return WORK_POS; },
    get insidePos() { return INSIDE_POS; },
    get cookerPos() { return COOKER_POS; },
    get cookerKind() { return cookerModelKind; },
    get loadDone() { return loadDone; },
    get loadTotal() { return loadTotal; },
    get loadFailed() { return loadFailed; },
    canvas: canvas,
    scene: scene,
    camera: camera,
    faucetTip: FAUCET_TIP,
    penguinPos: penguin.position,
    targetsNow: function () { return currentTargets(); },
    pickAction: pickAction,
    screenPosOf: screenPosOf,
    worldToScreen: worldToScreen,
    potScreenPos: potScreenPos,
    spoutWorld: function () { return bagSpoutWorld(); },
    riceStreamInfo: function () {
      return {
        visible: riceStream.visible,
        top: { x: riceStreamTop.x, y: riceStreamTop.y, z: riceStreamTop.z },
        bottom: { x: riceStreamBottom.x, y: riceStreamBottom.y, z: riceStreamBottom.z },
        offsetX: RICE_STREAM_OFFSET_X, // v26: 描画だけの左ずらし量
        potTopY: potPivot.position.y + POT_H * potShrink, // v26: 釜の縁の高さ (検証用)
        grainCount: riceDrops.length,
        grains: riceDrops.map(function (d) {
          return { x: d.position.x, y: d.position.y, z: d.position.z, r: d.userData.radius, visible: d.visible };
        })
      };
    },
    pointerDown: function (x, y, t) { onPointerDown({ clientX: x, clientY: y, timeStamp: t }); },
    pointerMove: function (x, y, t) { onPointerMove({ clientX: x, clientY: y, timeStamp: t }); },
    pointerUp: function (t) { onPointerUp({ timeStamp: t }); },
    tick: frame,
    restart: restart,
    startGame: startGame, nextStep: nextStep, holdBegin: holdBegin, holdEnd: holdEnd,
    get phase() { return game.state; },
    get score() { return game.score; },
    get riceLost() { return game.riceLost; },
    get totalDrained() { return game.totalDrained; },
    computeScore: computeScore,
    chooseComment: chooseComment, // v25: 結果コメント選択 (検証用)
    tapStop: function () { return stopGauge(); },
    rinseMove: rinseMove, finishWash: finishWash,
    get rinse() { return rinse; }, get clean() { return game.clean; }, get damage() { return game.damage; },
    get washTime() { return game.washTimeEff; },
    fmtGou: fmtGou,
    get drainFrac() { return game.drainFracAvg; },
    riceColor: function () { var c = riceMesh.material.color; return { r: c.r, g: c.g, b: c.b }; },
    waterColor: function () { var c = waterMat.color; return { r: c.r, g: c.g, b: c.b }; },
    get cloud() { return game.cloudiness; },
    get gauge() { return game.gauge; },
    get pouring() { return game.pouring; },
    get lastFx() { return lastFx; },
    pressCook: pressCook,
    get awaitCook() { return game.awaitCook; },
    shareText: buildShareText, // v28: 統合後の短文を返す (旧詳細文は廃止)
    xShareText: buildXShareText, // v28: shareText と同値 (互換のため残置)
    shareXUrl: buildShareXUrl, // v28: 短文入りのX投稿インテントURL (互換のため残置)
    shareX: shareResult, // v28: 旧「Xでポスト」ハンドラは統合ハンドラへの別名
    shareResult: shareResult, // v28: 「シェア」ボタンの統合ハンドラそのもの (検証用)
    saveImage: saveResultImage, // v26: 「画像を保存」ボタンのハンドラそのもの (検証用)
    buildResultImageDataUrl: function () { return buildResultImageCanvas().toDataURL('image/png'); }, // v26: 結果画像を同期生成 (検証用)
    resultImageInfo: function () { // v26: 結果画像のメタ情報 (検証用)
      var s = game.score || computeScore();
      return { width: RESULT_IMG_W, height: RESULT_IMG_H, hasScoreData: !!(s.items && s.items.length),
        pct: s.pct, name: s.name || '', title: game.resultTitle || '', comment: game.resultDetail || '' };
    },
    flipperInfo: function () {
      scene.updateMatrixWorld(true);
      var q = new THREE.Quaternion(); flipper.getWorldQuaternion(q);
      var e = new THREE.Euler().setFromQuaternion(q, 'YXZ');
      // flipper ローカル空間での y 区間ごとの最大半幅 (先端→付け根の4帯) と形状タイプ
      var inv = new THREE.Matrix4().copy(flipper.matrixWorld).invert();
      var widths = [0, 0, 0, 0], types = [];
      var v = new THREE.Vector3();
      flipper.traverse(function (o) {
        if (!o.isMesh) return;
        if (types.indexOf(o.geometry.type) < 0) types.push(o.geometry.type);
        var pos = o.geometry.getAttribute('position');
        for (var i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).applyMatrix4(inv);
          var band = Math.max(0, Math.min(3, Math.floor(v.y / FLIP_LEN * 4)));
          var ax = Math.abs(v.x);
          if (ax > widths[band]) widths[band] = ax;
        }
      });
      var meshCount = 0;
      flipper.traverse(function (o) { if (o.isMesh) meshCount++; });
      return {
        visible: flipper.visible,
        rootRotY: e.y,
        tipBend: flipperState.bend,
        maxBendOffset: flipperState.maxOffset,
        rootOffset: flipperState.rootOffset,
        segments: meshCount,
        hasTipPivot: false,
        orbitAngle: rinse.angle,
        widths: widths,
        geoTypes: types,
        length: FLIP_LEN
      };
    },
    // v23: 白い内側が黒い本体にめり込んでいないかの検証用。
    //   共有ステーション k (s = k/24) ごとに、現在の (たわみ適用後の) 頂点から
    //   本体前面の最大 z とベリー背面の最小 z (ベリーのメッシュ offset 込み) を取り、
    //   その差 (間隔) の最小値を返す。たわみ変位は s だけの関数なので間隔は不変のはず
    flipperGap: function () {
      function stationZ(geo, wantMax) {
        var pos = geo.getAttribute('position'), sArr = geo.userData.s, map = {};
        for (var i = 0; i < pos.count; i++) {
          var k = Math.round(sArr[i] * 24), z = pos.getZ(i);
          if (map[k] === undefined || (wantMax ? z > map[k] : z < map[k])) map[k] = z;
        }
        return map;
      }
      var bf = stationZ(flipBody.geometry, true);
      var bb = stationZ(flipBelly.geometry, false);
      var min = Infinity;
      for (var k in bb) {
        if (bf[k] === undefined) continue;
        var gap = (bb[k] + flipBelly.position.z) - bf[k];
        if (gap < min) min = gap;
      }
      return min === Infinity ? null : min;
    },
    fxInfo: function () {
      return {
        kind: fx.kind, phase: fx.phase, flown: fx.flown, lastFx: lastFx,
        // v21: 押下時に始めた演出 (fx.kind が現在の演出、pressAt/resultAt は elapsed 秒)
        action: fx.kind !== 'none' ? fx.kind : (pressAction || 'none'),
        actionStartedAtPress: pressAt !== null && (fx.kind !== 'none' || resultAt !== null),
        pressAt: pressAt, resultAt: resultAt,
        cookerPos: { x: cookerGroup.position.x, y: cookerGroup.position.y, z: cookerGroup.position.z },
        cookerRot: { x: cookerGroup.rotation.x, y: cookerGroup.rotation.y, z: cookerGroup.rotation.z },
        cookerHome: { x: COOKER_HOME.x, y: COOKER_HOME.y, z: COOKER_HOME.z },
        cookerVisible: cookerGroup.visible,
        potVisible: potPivot.visible,
        penguinVisible: penguin.visible,
        penguinPos: { x: penguin.position.x, y: penguin.position.y, z: penguin.position.z },
        penguinHome: { x: PENGUIN_HOME.x, y: PENGUIN_HOME.y, z: PENGUIN_HOME.z }
      };
    }
  };
})();
