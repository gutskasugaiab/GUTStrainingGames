// three.js サンプル: 地面の上を glTF モデルのキャラクターが歩く
// 操作: WASD 移動 (カメラ基準) / スペース ジャンプ / 左Shift ダッシュ / ドラッグ 視点回転 / スクロール ズーム
(function () {
  function setStatus(msg, ok) { /* 左上表示は廃止。エラーはフォールバック画面とコンソールで伝える */ if (!ok) console.warn(msg); }

  if (!window.THREE) { setStatus('three.js の読み込みに失敗しました', false); return; }

  var renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true });
  } catch (e) {
    setStatus('three.js 読み込みOK / WebGLが使えません', false);
    document.getElementById('fallback').style.display = 'grid';
    document.getElementById('hint').style.display = 'none';
    console.error(e);
    return;
  }
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  document.body.appendChild(renderer.domElement);

  var scene = new THREE.Scene();
  scene.background = new THREE.Color(0x87bfe8);
  scene.fog = new THREE.Fog(0x87bfe8, 32, 90);

  var camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 500);

  // ---- 光 ----
  scene.add(new THREE.HemisphereLight(0xffffff, 0x4a7c3a, 0.75));
  var sun = new THREE.DirectionalLight(0xffffff, 0.85);
  sun.position.set(6, 12, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -34; sun.shadow.camera.right = 34;
  sun.shadow.camera.top = 34; sun.shadow.camera.bottom = -34;
  scene.add(sun);

  // ---- 舞台: 無人島 (水面 + 砂浜 + 草地) ----
  var GROUND = 60;
  var ISLAND_R = 30;   // 島の半径
  var GRASS_R = 24.5;  // 草地の半径 (外側は砂浜)
  var BIN_POS = { x: 4.5, z: 10 }; // ゴミ箱の位置
  var water = new THREE.Mesh(
    new THREE.CircleGeometry(240, 48),
    new THREE.MeshStandardMaterial({ color: 0x2e7fb8, roughness: 0.55 })
  );
  water.rotation.x = -Math.PI / 2; water.position.y = -0.25;
  scene.add(water);
  var sand = new THREE.Mesh(
    new THREE.CircleGeometry(ISLAND_R, 48),
    new THREE.MeshStandardMaterial({ color: 0xe8d8a0, roughness: 1 })
  );
  sand.rotation.x = -Math.PI / 2; sand.receiveShadow = true;
  scene.add(sand);

  // 波打ち際の泡 (寄せては引くリングを4枚ずらして回す)
  var foamRings = [];
  for (var fi0 = 0; fi0 < 4; fi0++) {
    var foam = new THREE.Mesh(
      new THREE.RingGeometry(0.982, 1.0, 64),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
    );
    foam.rotation.x = -Math.PI / 2;
    scene.add(foam);
    foamRings.push(foam);
  }
  var cvs = document.createElement('canvas'); cvs.width = cvs.height = 256;
  var ctx = cvs.getContext('2d');
  ctx.fillStyle = '#69a84f'; ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#5d9c46'; ctx.fillRect(0, 0, 128, 128); ctx.fillRect(128, 128, 128, 128);
  var tex = new THREE.CanvasTexture(cvs);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(24, 24);
  tex.encoding = THREE.sRGBEncoding;
  var ground = new THREE.Mesh(
    new THREE.CircleGeometry(GRASS_R, 48),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 1 })
  );
  ground.rotation.x = -Math.PI / 2; ground.position.y = 0.02;
  ground.receiveShadow = true;
  scene.add(ground);

  // ---- 障害物 (木・岩・茂み) ----
  // 見た目は「Trees & Rocks」(CC-BY 3.0) モデルから切り出した木と岩を優先し、
  // 読めない場合は同じ雰囲気 (オリーブ色の松・濃い茶の幹・角ばった岩) の自作モデルで代用する
  function tree(x, z, s) {
    var g = new THREE.Group();
    var trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09 * s, 0.14 * s, 0.8 * s, 7),
      new THREE.MeshStandardMaterial({ color: 0x5a4028, roughness: 1, flatShading: true })
    );
    trunk.position.y = 0.4 * s; trunk.castShadow = true; g.add(trunk);
    var leafMat = new THREE.MeshStandardMaterial({ color: 0x8a9436, roughness: 1, flatShading: true });
    [[0.62, 1.1, 0.95], [0.47, 0.95, 1.5], [0.31, 0.85, 2.0]].forEach(function (tier) {
      var cone = new THREE.Mesh(new THREE.ConeGeometry(tier[0] * s, tier[1] * s, 8), leafMat);
      cone.position.y = tier[2] * s; cone.castShadow = true; g.add(cone);
    });
    g.scale.setScalar((4.4 + (s - 0.9)) / (2.43 * s)); // ペンギンの2倍くらいの高さに
    g.position.set(x, 0, z);
    scene.add(g);
  }
  function rock(x, z, s) {
    var m = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.55 * s, 0),
      new THREE.MeshStandardMaterial({ color: 0x736154, roughness: 1, flatShading: true })
    );
    m.position.set(x, 0.30 * s, z);
    m.rotation.set(0.4, x * 1.7, 0.2);
    m.castShadow = true; m.receiveShadow = true;
    scene.add(m);
  }
  function bush(x, z, s) {
    var m = new THREE.Mesh(
      new THREE.SphereGeometry(0.5 * s, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0x7d8c3f, roughness: 1, flatShading: true })
    );
    m.position.set(x, 0.34 * s, z);
    m.scale.y = 0.75;
    m.castShadow = true;
    scene.add(m);
  }

  // 配置を先に決める (当たり判定は見た目より先に有効になる)
  var obstacles = [];
  var layout = [];
  var seed = 12345;
  function rand() { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }
  var AREA = ISLAND_R - 4; // 障害物を置く半径
  var tries = 0;
  while (layout.length < 55 && tries < 600) {
    tries++;
    var ang = rand() * Math.PI * 2, rr = Math.sqrt(rand()) * AREA;
    var ox = Math.cos(ang) * rr, oz = Math.sin(ang) * rr;
    if (Math.hypot(ox - 0, oz - 6) < 3.5) continue; // スタート地点の周りは開ける
    if (Math.hypot(ox - BIN_POS.x, oz - BIN_POS.z) < 3.2) continue; // ゴミ箱の周りも開ける
    if (Math.hypot(ox, oz) < 5.4) continue; // 真ん中はペンギンの小屋用に開ける
    var ok = true;
    for (var k = 0; k < layout.length; k++) {
      if (Math.hypot(ox - layout[k].x, oz - layout[k].z) < 2.6) { ok = false; break; }
    }
    if (!ok) continue;
    var kind = rand(), os = 0.9 + rand() * 0.7, orad, oh = 0, ostand = false, okind;
    if (kind < 0.6) { okind = 'tree'; orad = 0.34 * os; }
    else if (kind < 0.85) { okind = 'rock'; orad = 0.55 * os; oh = 0.62 * os; ostand = true; }
    else { okind = 'bush'; orad = 0.5 * os; oh = (2.7 + (os - 0.9)) * 0.3; ostand = true; } // 庭木 (沈めた分だけ上が地上に出て、上に乗れる)
    var item = { x: ox, z: oz, r: orad, h: oh, stand: ostand, kind: okind, os: os, rot: rand() * Math.PI * 2 };
    layout.push(item);
    obstacles.push(item);
  }

  // 見た目を置く (モデル素材があれば差し替え、なければ自作モデル)
  var pineGeo = null, pineMat = null, rockGeo = null, rockMat = null;
  var palmProto = null, palmH = 1;
  var gtProto = null, gtH = 1;
  function placeVisual(it) {
    if (it.kind === 'tree' && palmProto) {
      var pm = palmProto.clone();
      pm.scale.setScalar((4.4 + (it.os - 0.9)) / palmH); // 高さ4.4〜5.1 (ペンギンの2倍強)
      pm.position.set(it.x, 0, it.z); pm.rotation.y = it.rot;
      scene.add(pm);
    } else if (it.kind === 'bush' && gtProto) {
      var gm = gtProto.clone();
      var gh2 = 2.7 + (it.os - 0.9); // 庭木全体の高さ 2.7〜3.4
      gm.scale.setScalar(gh2 / gtH);
      gm.position.set(it.x, -gh2 * 0.7, it.z); // 7割を地面に埋めて、緑の上部だけ出す
      gm.rotation.y = it.rot;
      scene.add(gm);
    } else if (it.kind === 'rock' && rockGeo) {
      var m2 = new THREE.Mesh(rockGeo, rockMat);
      m2.scale.set((1.05 * it.os) / 4.31, it.h / 5.29, (1.05 * it.os) / 4.31);
      m2.position.set(it.x, 0, it.z); m2.rotation.y = it.rot; m2.castShadow = true; m2.receiveShadow = true;
      scene.add(m2);
    } else if (it.kind === 'tree') { tree(it.x, it.z, it.os); }
    else if (it.kind === 'rock') { rock(it.x, it.z, it.os); }
    else { bush(it.x, it.z, it.os); }
  }
  var placedKinds = {};
  function placeKind(kind) {
    if (placedKinds[kind]) return;
    placedKinds[kind] = true;
    layout.forEach(function (it) { if (it.kind === kind) placeVisual(it); });
  }

  function setupScenery(gltf) {
    // モデル内から「小さな松の木」と「岩」に使えるメッシュを形と色で探す
    function recenter(o) {
      var bb = new THREE.Box3().setFromObject(o);
      var g = o.geometry.clone();
      g.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
      return g;
    }
    gltf.scene.traverse(function (o) {
      if (!o.isMesh || !o.material || !o.material.color) return;
      var bb = new THREE.Box3().setFromObject(o);
      var sx = bb.max.x - bb.min.x, sy = bb.max.y - bb.min.y;
      var col = o.material.color;
      var isGreen = col.g > col.r && col.g > col.b;
      var isDark = col.r < 0.25 && col.g < 0.2 && col.b < 0.2;
      if (!rockGeo && isDark && sx > 3.5 && sx < 6 && sy > 4 && sy < 6.5) { rockGeo = recenter(o); rockMat = o.material; }
    });
    placeKind('rock');
  }
  var sceneryLoader = new THREE.GLTFLoader();
  if (window.SCENERY_B64) {
    try {
      var sbin = atob(window.SCENERY_B64);
      var sbytes = new Uint8Array(sbin.length);
      for (var sbi = 0; sbi < sbin.length; sbi++) sbytes[sbi] = sbin.charCodeAt(sbi);
      sceneryLoader.parse(sbytes.buffer, '', setupScenery, function () { placeKind('rock'); });
    } catch (e) { placeKind('rock'); }
  } else {
    sceneryLoader.load('assets/TreesRocks.glb', setupScenery, undefined, function () { placeKind('rock'); });
  }

  function setupPalm(gltf) {
    var inner = gltf.scene;
    var bb = new THREE.Box3().setFromObject(inner);
    palmH = bb.max.y - bb.min.y;
    inner.position.set(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
    inner.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
    palmProto = new THREE.Group();
    palmProto.add(inner);
    placeKind('tree');
  }
  if (window.PALM_B64) {
    try {
      var pbin = atob(window.PALM_B64);
      var pbytes = new Uint8Array(pbin.length);
      for (var pbi = 0; pbi < pbin.length; pbi++) pbytes[pbi] = pbin.charCodeAt(pbi);
      new THREE.GLTFLoader().parse(pbytes.buffer, '', setupPalm, function () { placeKind('tree'); });
    } catch (e) { placeKind('tree'); }
  } else { placeKind('tree'); }

  function setupGTree(gltf) {
    var inner = gltf.scene;
    var bb = new THREE.Box3().setFromObject(inner);
    gtH = bb.max.y - bb.min.y;
    inner.position.set(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
    inner.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
    gtProto = new THREE.Group();
    gtProto.add(inner);
    placeKind('bush');
  }
  if (window.GTREE_B64) {
    try {
      var gbin = atob(window.GTREE_B64);
      var gbytes = new Uint8Array(gbin.length);
      for (var gbi = 0; gbi < gbin.length; gbi++) gbytes[gbi] = gbin.charCodeAt(gbi);
      new THREE.GLTFLoader().parse(gbytes.buffer, '', setupGTree, function () { placeKind('bush'); });
    } catch (e) { placeKind('bush'); }
  } else { placeKind('bush'); }

  // ---- ゴミ拾いゲーム (日没まで6分のスコアアタック) ----
  var DAY_LEN = 360; // 6時間 = 6分
  var TRASH_INIT = 12, TRASH_CAP = 18;
  // 種類ごとの [容量%, 点数]: 缶 / ペットボトル / 袋 / ビン / 宝箱 / 浮き輪 / サンダル / エナジードリンク
  var TRASH_DEFS = [
    { pct: 3, pts: 10 }, { pct: 5, pts: 20 }, { pct: 4, pts: 10 },
    { pct: 5, pts: 50 }, { pct: 12, pts: 100 }, { pct: 8, pts: 30 }, { pct: 3, pts: 15 },
    { pct: 4, pts: 10 }
  ];
  var boostLeft = 0; // エナジードリンクの効果の残り秒数
  var trashItems = [];
  var score = 0, pickedTotal = 0;
  var carryPct = 0, carryPts = 0, carryCount = 0;
  var gameTime = 0, gameOver = false, waveTimer = 0, msgTimer = 0, lastSpurt = false;
  var TIME_SCALE = 1.5; // 時間の進み (6時間=6分 → 実質4分)
  var animTime = 0;     // 生き物や演出用のアニメーション時計 (実時間)
  var scoreEl = document.getElementById('score');
  var carryFillEl = document.getElementById('carryfill');
  var carryPctEl = document.getElementById('carrypct');
  var timerEl = document.getElementById('timer');
  var msgEl = document.getElementById('msg');
  var clearEl = document.getElementById('clear');
  var promptEl = document.getElementById('prompt');
  var promptArcEl = document.getElementById('promptarc');
  var promptCapEl = document.getElementById('promptcap');
  var PROMPT_CIRC = 226.2; // 〇ゲージの円周 (2π×36)
  var holdTarget = null, holdProgress = 0, holdQuarter = 0;
  var boostEl = document.getElementById('boost');
  var holdingNow = false; // 今まさにEを長押しして拾っているか
  var started = false; // スタート画面の「開始」を押すまで始まらない
  document.getElementById('startbtn').addEventListener('click', function () {
    started = true;
    document.getElementById('startscreen').classList.add('hide');
    SE.click();
    startMusic();
  });

  // ---- 効果音 (WebAudioでその場で合成するので音源ファイル不要) ----
  var AC = null, MG = null;
  var volume = 0.8;
  try { var sv = localStorage.getItem('islandVolume'); if (sv !== null) volume = Math.min(1, Math.max(0, parseFloat(sv) || 0)); } catch (e) {}
  function ac() {
    if (!AC) {
      try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { AC = null; }
      if (AC) { MG = AC.createGain(); MG.gain.value = volume; MG.connect(AC.destination); }
    }
    if (AC && AC.state === 'suspended') AC.resume();
    return AC;
  }
  function outNode(ctx) { return MG || ctx.destination; }
  function tone(freq, dur, type, vol, delay, slideTo) {
    var ctx = ac(); if (!ctx) return;
    var t0 = ctx.currentTime + (delay || 0);
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol || 0.12, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(outNode(ctx));
    o.start(t0); o.stop(t0 + dur + 0.05);
  }
  function noiseBurst(dur, vol, cutoff) {
    var ctx = ac(); if (!ctx) return;
    var len = Math.floor(ctx.sampleRate * dur);
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var src = ctx.createBufferSource(); src.buffer = buf;
    var f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff || 400;
    var g = ctx.createGain(); g.gain.value = vol || 0.1;
    src.connect(f); f.connect(g); g.connect(outNode(ctx));
    src.start();
  }
  var SE = {
    click: function () { tone(700, 0.06, 'square', 0.06); },
    tick: function () { tone(1250, 0.04, 'square', 0.035); },
    pickup: function () { tone(660, 0.09, 'sine', 0.12); tone(880, 0.13, 'sine', 0.12, 0.07); },
    deposit: function () { var n = [523, 659, 784, 1046]; for (var i = 0; i < n.length; i++) tone(n[i], 0.15, 'triangle', 0.11, i * 0.06); },
    jump: function () { tone(300, 0.18, 'sine', 0.07, 0, 620); },
    land: function () { noiseBurst(0.12, 0.09, 380); },
    bloom: function () { tone(1560, 0.1, 'sine', 0.05); tone(2090, 0.14, 'sine', 0.045, 0.05); },
    over: function () { var n = [784, 659, 523, 392]; for (var i = 0; i < n.length; i++) tone(n[i], 0.26, 'triangle', 0.1, i * 0.16); },
    power: function () { var n = [660, 880, 1100, 1320, 1760]; for (var i = 0; i < n.length; i++) tone(n[i], 0.16, 'triangle', 0.11, i * 0.05); }
  };

  // ---- BGM: まったりハワイアン (Web Audio で自動生成、音源ファイルなし) ----
  var musicTimer = null, musicBar = 0, nextBarTime = 0, musicGain = null, curBeat = 60 / 76;
  var BEAT = 60 / 76; // ゆったり 76 BPM
  var CHORDS = [ // C - Am - F - G7 - C - Am - Dm - G7
    { bass: 130.81, tones: [261.63, 329.63, 392.00, 523.25] },
    { bass: 110.00, tones: [220.00, 261.63, 329.63, 440.00] },
    { bass: 174.61, tones: [349.23, 440.00, 523.25, 440.00] },
    { bass: 196.00, tones: [392.00, 493.88, 587.33, 698.46] },
    { bass: 130.81, tones: [261.63, 329.63, 392.00, 523.25] },
    { bass: 110.00, tones: [220.00, 261.63, 329.63, 440.00] },
    { bass: 146.83, tones: [293.66, 349.23, 440.00, 587.33] },
    { bass: 196.00, tones: [392.00, 493.88, 587.33, 698.46] }
  ];
  var MEL = [ // スチールギター風メロディ (バーごと: [拍, 周波数, 長さ(拍)])
    [], [],
    [[0, 659.25, 1.5], [2, 587.33, 1], [3, 523.25, 1]],
    [[0, 587.33, 2], [2.5, 493.88, 1]],
    [[0, 523.25, 1.5], [2, 659.25, 1], [3, 783.99, 1]],
    [[0, 880.00, 2], [3, 783.99, 1]],
    [[0, 659.25, 1.5], [2, 587.33, 1], [3, 523.25, 1]],
    [[0, 587.33, 3]]
  ];
  function pluck(freq, t, vol, dur) { // ウクレレ風の爪弾き
    var o = AC.createOscillator(), g = AC.createGain();
    o.type = 'triangle'; o.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(musicGain);
    o.start(t); o.stop(t + dur + 0.05);
  }
  function steel(freq, t, beats) { // スチールギター風 (滑らかに入ってビブラート)
    var o = AC.createOscillator(), g = AC.createGain(), lfo = AC.createOscillator(), lg = AC.createGain();
    var dur = beats * curBeat;
    o.type = 'sine';
    o.frequency.setValueAtTime(freq * 0.94, t);
    o.frequency.exponentialRampToValueAtTime(freq, t + Math.min(0.25, dur * 0.4));
    lfo.frequency.value = 5.2; lg.gain.value = freq * 0.006;
    lfo.connect(lg); lg.connect(o.frequency);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.045, t + 0.09);
    g.gain.setValueAtTime(0.045, t + Math.max(0.09, dur - 0.25));
    g.gain.linearRampToValueAtTime(0, t + dur + 0.15);
    o.connect(g); g.connect(musicGain);
    o.start(t); o.stop(t + dur + 0.2); lfo.start(t); lfo.stop(t + dur + 0.2);
  }
  function scheduleBar(bar, t0) {
    curBeat = BEAT / (boostLeft > 0 ? 1.5 : 1); // エナジードリンク中は音楽も1.5倍速
    var ch = CHORDS[bar % 8];
    var strums = [0, 1, 1.75, 2, 3, 3.5]; // ゆったりしたストローク
    for (var s = 0; s < strums.length; s++) {
      var st = t0 + strums[s] * curBeat, soft = (s === 0) ? 1 : 0.7;
      for (var n = 0; n < ch.tones.length; n++)
        pluck(ch.tones[n], st + n * 0.014, 0.05 * soft, 0.5);
    }
    var b = AC.createOscillator(), bg = AC.createGain(); // ベースは1拍目にそっと
    b.type = 'sine'; b.frequency.value = ch.bass;
    bg.gain.setValueAtTime(0.055, t0);
    bg.gain.exponentialRampToValueAtTime(0.0001, t0 + curBeat * 1.8);
    b.connect(bg); bg.connect(musicGain);
    b.start(t0); b.stop(t0 + curBeat * 1.9);
    var mel = MEL[bar % 8];
    for (var m = 0; m < mel.length; m++) steel(mel[m][1], t0 + mel[m][0] * BEAT, mel[m][2]);
  }
  function startMusic() {
    if (!ac() || musicTimer) return;
    musicGain = AC.createGain(); musicGain.gain.value = 0.9; musicGain.connect(MG);
    // 波の音 (ブラウンノイズをゆっくり)
    var len = AC.sampleRate * 2, buf = AC.createBuffer(1, len, AC.sampleRate), d = buf.getChannelData(0), last = 0;
    for (var i = 0; i < len; i++) { var w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2; }
    var noise = AC.createBufferSource(); noise.buffer = buf; noise.loop = true;
    var nf = AC.createBiquadFilter(); nf.type = 'lowpass'; nf.frequency.value = 420;
    var ng = AC.createGain(); ng.gain.value = 0.05;
    var nlfo = AC.createOscillator(), nlg = AC.createGain();
    nlfo.frequency.value = 0.09; nlg.gain.value = 0.028;
    nlfo.connect(nlg); nlg.connect(ng.gain);
    noise.connect(nf); nf.connect(ng); ng.connect(MG);
    noise.start(); nlfo.start();
    nextBarTime = AC.currentTime + 0.1; musicBar = 0;
    musicTimer = setInterval(function () {
      while (nextBarTime < AC.currentTime + 0.7) {
        scheduleBar(musicBar, nextBarTime);
        nextBarTime += curBeat * 4; musicBar++;
      }
    }, 200);
  }

  // ---- 一時停止 (Esc / P) ----
  var paused = false;
  var pauseEl = document.getElementById('pause');
  var volEls = [document.getElementById('vol'), document.getElementById('vol2')].filter(function (e) { return !!e; });
  volEls.forEach(function (el) {
    el.value = Math.round(volume * 100);
    el.addEventListener('input', function () {
      volume = el.value / 100;
      volEls.forEach(function (o) { if (o !== el) o.value = el.value; }); // もう一方のゲージも同期
      if (MG) MG.gain.value = volume;
      try { localStorage.setItem('islandVolume', String(volume)); } catch (e) {}
    });
    el.addEventListener('change', function () { SE.pickup(); }); // 音量の目安に鳴らす
  });
  document.getElementById('againbtn').addEventListener('click', function () {
    spawnTrash(); // 結果画面からそのままリスタート
    SE.click();
  });
  document.getElementById('titlebtn').addEventListener('click', function () {
    spawnTrash();
    pos.set(0, 0, 6); charY = 0; vy = 0; grounded = true; heading = 0; // ペンギンも最初の位置と向きへ
    started = false;
    document.getElementById('startscreen').classList.remove('hide');
    SE.click();
  });
  document.getElementById('restartbtn').addEventListener('click', function () {
    spawnTrash(); // 最初からやり直す
    paused = false;
    pauseEl.classList.remove('show');
    SE.click();
  });
  window.addEventListener('keydown', function (ev) {
    if ((ev.code === 'Escape' || ev.code === 'KeyP') && started) {
      paused = !paused;
      pauseEl.classList.toggle('show', paused);
      if (!paused) SE.click();
    }
  });
  function showMsg(text, ms) {
    msgEl.textContent = text;
    msgEl.classList.add('show');
    msgTimer = (ms || 1600) / 1000;
  }
  function makeTrashMesh(type) {
    var g = new THREE.Group();
    if (type === 0) { // 空き缶
      var can = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.24, 12),
        new THREE.MeshStandardMaterial({ color: 0xc0c4c8, roughness: 0.35, metalness: 0.7 }));
      can.position.y = 0.12; can.castShadow = true; g.add(can);
      var band = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.092, 0.09, 12),
        new THREE.MeshStandardMaterial({ color: 0xd43a2f, roughness: 0.5 }));
      band.position.y = 0.12; g.add(band);
    } else if (type === 1) { // ペットボトル
      var mat = new THREE.MeshStandardMaterial({ color: 0x7fd4c9, roughness: 0.15, transparent: true, opacity: 0.75 });
      var body = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.24, 12), mat);
      body.position.y = 0.12; body.castShadow = true; g.add(body);
      var neck = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.06, 0.09, 10), mat);
      neck.position.y = 0.28; g.add(neck);
      var cap = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.035, 12),
        new THREE.MeshStandardMaterial({ color: 0x2f6fd0, roughness: 0.5 }));
      cap.position.y = 0.34; g.add(cap);
    } else if (type === 2) { // ビニール袋 (上に結び目のある袋の形)
      var bagMat = new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.9 });
      var bag = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), bagMat);
      bag.position.y = 0.1; bag.scale.set(1.08, 0.62, 0.95); bag.rotation.z = 0.12; bag.castShadow = true; g.add(bag);
      var knot = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.055, 0.09, 8), bagMat);
      knot.position.set(0.02, 0.22, 0); knot.rotation.z = -0.25; g.add(knot);
      var knotTop = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), bagMat);
      knotTop.scale.y = 0.6; knotTop.position.set(0.045, 0.27, 0); g.add(knotTop);
    } else if (type === 3) { // ビン (手紙入り)
      var gmat = new THREE.MeshStandardMaterial({ color: 0x3f9e58, roughness: 0.1, transparent: true, opacity: 0.85 });
      var gb = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.26, 12), gmat);
      gb.position.y = 0.13; gb.castShadow = true; g.add(gb);
      var gn = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.05, 0.08, 10), gmat);
      gn.position.y = 0.3; g.add(gn);
      var cork = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.04, 10),
        new THREE.MeshStandardMaterial({ color: 0xc9a86a, roughness: 0.9 }));
      cork.position.y = 0.36; g.add(cork);
    } else if (type === 4) { // 宝箱
      var chest = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.26, 0.3),
        new THREE.MeshStandardMaterial({ color: 0x8a5a2b, roughness: 0.8 }));
      chest.position.y = 0.13; chest.castShadow = true; g.add(chest);
      var lid = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.09, 0.32),
        new THREE.MeshStandardMaterial({ color: 0x6e451f, roughness: 0.8 }));
      lid.position.y = 0.3; g.add(lid);
      var gold = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.05, 0.1),
        new THREE.MeshStandardMaterial({ color: 0xffc93c, roughness: 0.3, metalness: 0.8 }));
      gold.position.y = 0.22; g.add(gold);
    } else if (type === 5) { // 浮き輪 (真ん中に穴、赤白の縞模様)
      var ringGroup = new THREE.Group();
      var segMats = [new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55 }),
                     new THREE.MeshStandardMaterial({ color: 0xff5a4d, roughness: 0.55 })];
      for (var segi = 0; segi < 8; segi++) {
        var seg = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.085, 10, 6, Math.PI / 4), segMats[segi % 2]);
        seg.rotation.z = segi * Math.PI / 4; seg.castShadow = true;
        ringGroup.add(seg);
      }
      ringGroup.rotation.x = Math.PI / 2;
      ringGroup.position.y = 0.09;
      g.add(ringGroup);
    } else if (type === 7) { // エナジードリンク (黒い缶 + ネオンの帯 + 小さな白い翼)
      var dbody = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.3, 14),
        new THREE.MeshStandardMaterial({ color: 0x23272e, roughness: 0.35, metalness: 0.4 }));
      dbody.position.y = 0.15; dbody.castShadow = true; g.add(dbody);
      var dband = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.13, 14),
        new THREE.MeshStandardMaterial({ color: 0xaef01f, roughness: 0.4, emissive: 0x5a8a00, emissiveIntensity: 0.4 }));
      dband.position.y = 0.15; g.add(dband);
      var dtop = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 0.03, 14),
        new THREE.MeshStandardMaterial({ color: 0xc0c4c8, roughness: 0.3, metalness: 0.7 }));
      dtop.position.y = 0.31; g.add(dtop);
      var wshape = new THREE.Shape(); // 小さな羽の形 (棒に見えないように)
      wshape.moveTo(0, 0);
      wshape.quadraticCurveTo(0.05, 0.09, 0, 0.26);
      wshape.quadraticCurveTo(-0.05, 0.09, 0, 0);
      var wgeo = new THREE.ShapeGeometry(wshape, 5);
      [-1, 1].forEach(function (sd) {
        var dw = new THREE.Mesh(wgeo,
          new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, side: THREE.DoubleSide }));
        dw.position.set(sd * 0.085, 0.17, 0);
        dw.rotation.z = -sd * 0.7; // 先端が外側・上を向くように
        dw.rotation.y = sd * 0.3;
        g.add(dw);
      });
    } else { // サンダル (つま先の丸い底 + 鼻緒)
      var sole2 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.3),
        new THREE.MeshStandardMaterial({ color: 0x2fb7c9, roughness: 0.7 }));
      sole2.position.y = 0.02; sole2.castShadow = true; g.add(sole2);
      var toe = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8),
        sole2.material);
      toe.scale.set(1, 0.22, 1); toe.position.set(0, 0.02, 0.15); g.add(toe);
      var strapMat = new THREE.MeshStandardMaterial({ color: 0xffd94d, roughness: 0.6 });
      var post = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.055, 8), strapMat);
      post.position.set(0, 0.055, 0.11); g.add(post);
      [-1, 1].forEach(function (sd) {
        var band = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.11, 8), strapMat);
        band.position.set(sd * 0.032, 0.05, 0.075);
        band.rotation.z = sd * 0.95; band.rotation.x = 0.6;
        g.add(band);
      });
    }
    // 大きさをそろえる (目印リングはまだ付けずに測る)
    // 立っているゴミは高さ約1.05、平たいゴミ (浮き輪・サンダル) は幅で合わせる
    var tbb = new THREE.Box3().setFromObject(g);
    var tsize = new THREE.Vector3(); tbb.getSize(tsize);
    var tscale;
    if (type === 5) tscale = 1.15 / Math.max(tsize.x, tsize.z);       // 浮き輪: 直径約1.15
    else if (type === 6) tscale = 0.8 / Math.max(tsize.x, tsize.z);   // サンダル: 長さ約0.8
    else tscale = 1.05 / Math.max(0.01, tsize.y);
    g.scale.setScalar(tscale);
    g.userData.radius = Math.max(tsize.x, tsize.z) * tscale / 2; // 接触判定に使う半径
    var ringR = g.userData.radius + 0.3;
    var ring = new THREE.Mesh(new THREE.RingGeometry((ringR - 0.07) / tscale, ringR / tscale, 24),
      new THREE.MeshBasicMaterial({ color: (type === 7 ? 0xffffff : ((type === 3 || type === 4) ? 0xffd700 : 0xffe14d)), transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03 / tscale;
    g.add(ring);
    g.userData.ring = ring;
    return g;
  }
  function pickTrashType() {
    var r = Math.random();
    if (r < 0.28) return 0;
    if (r < 0.52) return 1;
    if (r < 0.74) return 2;
    if (r < 0.84) return 5;
    if (r < 0.92) return 6;
    if (r < 0.97) return 3;
    return 4;
  }
  function trashSpotOK(x, z) {
    if (Math.hypot(x - 0, z - 6) < 2.5) return false;
    if (Math.hypot(x - BIN_POS.x, z - BIN_POS.z) < 2.0) return false;
    for (var i = 0; i < obstacles.length; i++) {
      if (Math.hypot(x - obstacles[i].x, z - obstacles[i].z) < obstacles[i].r + 1.1) return false;
    }
    for (var j = 0; j < trashItems.length; j++) {
      if (!trashItems[j].taken && Math.hypot(x - trashItems[j].x, z - trashItems[j].z) < 2.4) return false;
    }
    return true;
  }
  function addTrash(x, z, state, ang, forceType) {
    var type = (forceType == null ? pickTrashType() : forceType);
    var mesh = makeTrashMesh(type);
    mesh.position.set(x, 0, z);
    mesh.rotation.y = Math.random() * Math.PI * 2;
    scene.add(mesh);
    trashItems.push({
      mesh: mesh, x: x, z: z, taken: false, phase: Math.random() * Math.PI * 2,
      type: type, pct: TRASH_DEFS[type].pct, pts: TRASH_DEFS[type].pts,
      state: state || 'active', ang: ang || 0, arrT: 0
    });
  }
  // 空から投げ込まれるゴミ (簡易物理: 重力・バウンド・摩擦で制御)
  function addTrashFalling(forceType) {
    for (var ft = 0; ft < 20; ft++) {
      var a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * (ISLAND_R - 4);
      var tx = Math.cos(a) * r, tz = Math.sin(a) * r;
      if (!trashSpotOK(tx, tz)) continue;
      var type = (forceType == null ? pickTrashType() : forceType);
      var mesh = makeTrashMesh(type);
      var az = Math.random() * Math.PI * 2;      // 投げ込まれる向き
      var dist = 8 + Math.random() * 5;           // 着地点までの水平距離
      var H = 13 + Math.random() * 5;             // 投げ込む高さ
      var T = 1.25 + Math.random() * 0.35;        // 滞空時間の目安
      var vx = Math.cos(az) * dist / T, vz = Math.sin(az) * dist / T;
      var vy = (0 - H + 0.5 * 18 * T * T) / T;    // 重力18で着地点に届く初速
      mesh.position.set(tx - Math.cos(az) * dist, H, tz - Math.sin(az) * dist);
      scene.add(mesh);
      trashItems.push({
        mesh: mesh, x: tx, z: tz, taken: false, phase: Math.random() * Math.PI * 2,
        type: type, pct: TRASH_DEFS[type].pct, pts: TRASH_DEFS[type].pts,
        state: 'falling', ang: 0, arrT: 0, vx: vx, vy: vy, vz: vz,
        spin: (Math.random() * 2 - 1) * 3
      });
      return;
    }
  }
  function spawnTrash() {
    trashItems.forEach(function (t) { if (t.mesh) scene.remove(t.mesh); });
    trashItems = [];
    var placed = 0, guard = 0;
    while (placed < TRASH_INIT && guard < 800) {
      guard++;
      var a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * (ISLAND_R - 2.5);
      var x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (!trashSpotOK(x, z)) continue;
      addTrash(x, z, 'active');
      placed++;
    }
    score = 0; pickedTotal = 0;
    carryPct = 0; carryPts = 0; carryCount = 0;
    flowers.forEach(function (fl) { fl.t = -1; fl.g.scale.setScalar(0.001); });
    flowersBloomed = 0;
    gameTime = 0; gameOver = false; waveTimer = 0; lastSpurt = false; boostLeft = 0;
    clearEl.classList.remove('show');
    updateGameHud();
  }
  function fmtClock(t) {
    t = Math.max(0, Math.ceil(t));
    var m = Math.floor(t / 60), s = t - m * 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }
  function updateGameHud() {
    scoreEl.textContent = score;
    carryFillEl.style.width = carryPct + '%';
    carryFillEl.style.background = carryPct >= 100 ? '#ff7a5c' : (carryPct >= 75 ? '#ffb84d' : '#ffd94d');
    carryPctEl.textContent = carryPct + '%';
    timerEl.textContent = fmtClock(DAY_LEN - gameTime);
  }
  window.addEventListener('keydown', function (ev) {
  });

  // ---- ゴミ箱 (大きな↓マーカーつき) ----
  var binGroup = new THREE.Group();
  var binBody = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.48, 1.1, 16),
    new THREE.MeshStandardMaterial({ color: 0x3f7d4e, roughness: 0.6 }));
  binBody.position.y = 0.55; binBody.castShadow = true; binGroup.add(binBody);
  var binRim = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.12, 16),
    new THREE.MeshStandardMaterial({ color: 0x2c5a38, roughness: 0.6 }));
  binRim.position.y = 1.12; binGroup.add(binRim);
  var binRing = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.15, 32),
    new THREE.MeshBasicMaterial({ color: 0xffd700, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }));
  binRing.rotation.x = -Math.PI / 2; binRing.position.y = 0.04; binGroup.add(binRing);
  var arrowCvs = document.createElement('canvas'); arrowCvs.width = arrowCvs.height = 128;
  var actx = arrowCvs.getContext('2d');
  actx.font = '900 104px system-ui, sans-serif';
  actx.textAlign = 'center'; actx.textBaseline = 'middle';
  actx.lineWidth = 14; actx.strokeStyle = '#7a4d00'; actx.strokeText('↓', 64, 70);
  actx.fillStyle = '#ffd94d'; actx.fillText('↓', 64, 70);
  var arrowSpr = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(arrowCvs), transparent: true, depthWrite: false }));
  arrowSpr.scale.setScalar(1.15);
  arrowSpr.position.y = 2.35;
  binGroup.add(arrowSpr);
  binGroup.position.set(BIN_POS.x, 0, BIN_POS.z);
  scene.add(binGroup);

  // ---- 真ん中にペンギンの小屋 ----
  var HUT_R = 3.05, HUT_TOP = 4.28, HUT_EAVE = 2.48; // 屋根の形 (落下ゴミの判定にも使う)
  (function buildHut() {
    var hut = new THREE.Group();
    var wood = new THREE.MeshStandardMaterial({ color: 0xa9743f, roughness: 0.9 });
    var woodDark = new THREE.MeshStandardMaterial({ color: 0x6e4a26, roughness: 0.95 });
    var floor = new THREE.Mesh(new THREE.CylinderGeometry(2.75, 2.85, 0.18, 14), woodDark);
    floor.position.y = 0.09; floor.receiveShadow = true; hut.add(floor);
    var walls = new THREE.Mesh(new THREE.CylinderGeometry(2.25, 2.35, 2.3, 14), wood);
    walls.position.y = 0.18 + 1.15; walls.castShadow = true; walls.receiveShadow = true; hut.add(walls);
    var roof = new THREE.Mesh(new THREE.ConeGeometry(HUT_R, HUT_TOP - HUT_EAVE, 14),
      new THREE.MeshStandardMaterial({ color: 0xc96f4a, roughness: 0.85, flatShading: true }));
    roof.position.y = (HUT_TOP + HUT_EAVE) / 2; roof.castShadow = true; hut.add(roof);
    var door = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.55, 0.08),
      new THREE.MeshStandardMaterial({ color: 0x4a3220, roughness: 0.95 }));
    door.position.set(0, 0.18 + 0.78, 2.3); hut.add(door);
    var knob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0xffc93c, roughness: 0.35, metalness: 0.7 }));
    knob.position.set(0.32, 0.95, 2.36); hut.add(knob);
    var win = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.06, 16),
      new THREE.MeshStandardMaterial({ color: 0xffca7a, roughness: 0.3, emissive: 0xcf8a2e, emissiveIntensity: 0.55 }));
    win.rotation.x = Math.PI / 2; win.rotation.z = 0.6;
    win.position.set(1.62, 1.65, 1.62); win.lookAt(3.4, 1.65, 3.4); hut.add(win);
    var chimney = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.95, 0.42),
      new THREE.MeshStandardMaterial({ color: 0x8d8d93, roughness: 0.9, flatShading: true }));
    chimney.position.set(1.05, 3.75, -0.7); chimney.castShadow = true; hut.add(chimney);
    scene.add(hut);
    obstacles.push({ x: 0, z: 0, r: 2.55, h: 0, stand: false, kind: 'hut', os: 1, rot: 0 });
  })();

  // ---- 島の生き物 (カニとカモメ) ----
  var crabs = [];
  function makeCrab() {
    var g = new THREE.Group();
    var red = new THREE.MeshStandardMaterial({ color: 0xe0563a, roughness: 0.7 });
    var bodyC = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), red);
    bodyC.scale.set(1.15, 0.55, 0.85); bodyC.position.y = 0.17; bodyC.castShadow = true; g.add(bodyC);
    [-1, 1].forEach(function (side) {
      var claw = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), red);
      claw.position.set(0.3, 0.12, side * 0.3); claw.castShadow = true; g.add(claw);
      for (var li = 0; li < 3; li++) {
        var leg = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.015, 0.34, 6), red);
        leg.position.set(-0.08 + li * 0.1, 0.08, side * 0.32);
        leg.rotation.x = side * 0.9; leg.rotation.z = 0.4;
        g.add(leg);
      }
      var stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.12, 6), red);
      stalk.position.set(0.24, 0.32, side * 0.09); g.add(stalk);
      var eye = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8),
        new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.4 }));
      eye.position.set(0.24, 0.4, side * 0.09); g.add(eye);
    });
    g.scale.setScalar(1.5); // 自作カニも少し大きく
    scene.add(g);
    var c = { g: g, ang: Math.random() * Math.PI * 2, r: 25.5 + Math.random() * 3,
              dir: Math.random() < 0.5 ? 1 : -1, speed: 0.05 + Math.random() * 0.05,
              mode: 'walk', timer: 1 + Math.random() * 2, ph: Math.random() * 9, model: false };
    crabs.push(c);
    return c;
  }
  // カニの素材 (Shore Crab) が読めたらそちらを使う。ダメなら自作カニ。
  (function setupCrabs() {
    if (!window.CRAB_B64) { makeCrab(); makeCrab(); makeCrab(); return; }
    try {
      var cbin = atob(window.CRAB_B64);
      var cbytes = new Uint8Array(cbin.length);
      for (var cbi = 0; cbi < cbin.length; cbi++) cbytes[cbi] = cbin.charCodeAt(cbi);
      var failed = 0;
      for (var ci2 = 0; ci2 < 3; ci2++) {
        new THREE.GLTFLoader().parse(cbytes.buffer, '', function (gltf) {
          var inner = gltf.scene;
          var bb = new THREE.Box3().setFromObject(inner);
          var w = Math.max(0.01, bb.max.x - bb.min.x);
          inner.position.set(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
          inner.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
          var wrap = new THREE.Group();
          wrap.add(inner);
          wrap.scale.setScalar(1.15 / w); // 幅1.15くらい (今までの約1.6倍)
          var mixer = new THREE.AnimationMixer(inner);
          var byName = {};
          gltf.animations.forEach(function (a) { byName[a.name] = a; });
          var actIdle = byName['Idle'] ? mixer.clipAction(byName['Idle']) : null;
          var actSide = byName['Walk Sideways'] ? mixer.clipAction(byName['Walk Sideways'])
            : (byName['Walk'] ? mixer.clipAction(byName['Walk']) : null);
          if (actIdle) actIdle.play();
          scene.add(wrap);
          crabs.push({ g: wrap, mixer: mixer, actIdle: actIdle, actSide: actSide, cur: 'idle',
            ang: Math.random() * Math.PI * 2, r: 25.5 + Math.random() * 3,
            dir: Math.random() < 0.5 ? 1 : -1, speed: 0.05 + Math.random() * 0.05,
            mode: 'walk', timer: 1 + Math.random() * 2, ph: Math.random() * 9, model: true });
        }, function () { failed++; if (failed + crabs.length < 3) makeCrab(); });
      }
    } catch (e) { makeCrab(); makeCrab(); makeCrab(); }
  })();
  var gulls = [];
  function makeGull(i) {
    var g = new THREE.Group();
    var white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 });
    var bodyG = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.3, 4, 8), white);
    bodyG.rotation.x = Math.PI / 2; g.add(bodyG);
    var headG = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), white);
    headG.position.set(0, 0.06, 0.24); g.add(headG);
    var beak = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.12, 8),
      new THREE.MeshStandardMaterial({ color: 0xffa726, roughness: 0.6 }));
    beak.rotation.x = Math.PI / 2; beak.position.set(0, 0.05, 0.36); g.add(beak);
    function wing(side) {
      var pivot = new THREE.Group(); pivot.position.set(side * 0.08, 0.05, 0);
      var w = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.02, 0.2), white);
      w.position.x = side * 0.33; pivot.add(w); g.add(pivot);
      return pivot;
    }
    var wl = wing(-1), wr = wing(1);
    scene.add(g);
    var gu = { g: g, wl: wl, wr: wr, r: 15 + i * 4.5, h: 9 + i * 1.6,
               ang: Math.random() * Math.PI * 2, speed: 0.16 + Math.random() * 0.08, ph: Math.random() * 9 };
    gulls.push(gu);
    return gu;
  }
  makeGull(0); makeGull(1); makeGull(2);

  // ---- 島がきれいになる演出: ゴミ箱に入れるほど花が咲く ----
  var FLOWER_TOTAL = 36;
  var flowerSpots = [];
  var flowers = [];
  var flowersBloomed = 0;
  function makeFlower() {
    var g = new THREE.Group();
    var stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.38, 6),
      new THREE.MeshStandardMaterial({ color: 0x3f7d3a, roughness: 1 }));
    stem.position.y = 0.19; g.add(stem);
    var petalColors = [0xff8fab, 0xffffff, 0xffd94d, 0xc9a7eb, 0xff9d6b];
    var pc = petalColors[Math.floor(Math.random() * petalColors.length)];
    var pmat = new THREE.MeshStandardMaterial({ color: pc, roughness: 0.7 });
    for (var i = 0; i < 5; i++) {
      var pet = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), pmat);
      var pa = (i / 5) * Math.PI * 2;
      pet.position.set(Math.cos(pa) * 0.1, 0.42, Math.sin(pa) * 0.1);
      pet.scale.set(1, 0.55, 1);
      g.add(pet);
    }
    var center = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0xffc93c, roughness: 0.6 }));
    center.position.y = 0.44; g.add(center);
    g.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
    return g;
  }
  (function seedFlowers() {
    var guard = 0;
    while (flowerSpots.length < FLOWER_TOTAL && guard < 600) {
      guard++;
      var fa = Math.random() * Math.PI * 2, fr = Math.sqrt(Math.random()) * 22;
      var fx = Math.cos(fa) * fr, fz = Math.sin(fa) * fr;
      if (Math.hypot(fx - 0, fz - 6) < 2.5) continue;
      if (Math.hypot(fx - BIN_POS.x, fz - BIN_POS.z) < 2.2) continue;
      var ok = true;
      for (var i = 0; i < obstacles.length; i++) {
        if (Math.hypot(fx - obstacles[i].x, fz - obstacles[i].z) < obstacles[i].r + 0.8) { ok = false; break; }
      }
      if (!ok) continue;
      for (var j = 0; j < flowerSpots.length; j++) {
        if (Math.hypot(fx - flowerSpots[j].x, fz - flowerSpots[j].z) < 1.8) { ok = false; break; }
      }
      if (!ok) continue;
      var f = makeFlower();
      f.position.set(fx, 0.02, fz);
      f.scale.setScalar(0.001);
      scene.add(f);
      flowerSpots.push({ x: fx, z: fz });
      flowers.push({ g: f, t: -1 }); // t < 0 = まだ咲いていない
    }
  })();
  function bloomCheck() {
    // スコア75点ごとに1本ずつ咲く
    var target = Math.min(flowers.length, Math.floor(score / 75));
    var bloomBefore = flowersBloomed;
    while (flowersBloomed < target) {
      var fl = flowers[flowersBloomed];
      fl.t = 0;
      puffBurst(fl.g.position.x, 0.15, fl.g.position.z, 3, 0.4);
      flowersBloomed++;
    }
    if (flowersBloomed > bloomBefore) SE.bloom();
  }

  // ---- 日没の色変化 ----
  var skyDay = new THREE.Color(0x87bfe8), skyDusk = new THREE.Color(0xff9550);
  var sunDay = new THREE.Color(0xffffff), sunDusk = new THREE.Color(0xffb37a);
  var seaDay = new THREE.Color(0x2e7fb8), seaDusk = new THREE.Color(0x2c5f8a);
  var sunFrom = new THREE.Vector3(6, 12, 4), sunTo = new THREE.Vector3(-9, 2.2, 5);
  function applySunset(k) {
    scene.background.lerpColors(skyDay, skyDusk, k);
    scene.fog.color.copy(scene.background);
    sun.position.lerpVectors(sunFrom, sunTo, k);
    sun.color.lerpColors(sunDay, sunDusk, k);
    water.material.color.lerpColors(seaDay, seaDusk, k);
  }
  function finishGame() {
    gameOver = true;
    var rank = score >= 1800 ? 'S' : (score >= 1200 ? 'A' : (score >= 700 ? 'B' : 'C'));
    document.getElementById('cleartime').textContent = 'スコア ' + score + ' 点 (ランク ' + rank + ')';
    document.getElementById('clearsub').textContent = '拾ったゴミ ' + pickedTotal + ' 個 ・ 咲いた花 ' + flowersBloomed + ' 本 ・ Escの一時停止からリスタートできるよ';
    clearEl.classList.add('show');
    SE.over();
  }

  // ---- キャラクター ----
  var walker = new THREE.Group();
  scene.add(walker);

  // エナジーブースト中のオーラ: 背中に半透明の羽を扇状に広げる
  var aura = new THREE.Group();
  var auraFeathers = [];
  var boostFade = 0;
  (function buildAura() {
    var shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.quadraticCurveTo(0.16, 0.3, 0, 0.85);
    shape.quadraticCurveTo(-0.16, 0.3, 0, 0);
    var fgeo = new THREE.ShapeGeometry(shape, 6);
    for (var s = -1; s <= 1; s += 2) {
      for (var i = 0; i < 3; i++) {
        var fm = new THREE.MeshBasicMaterial({ color: 0xfff2b0, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
        var f = new THREE.Mesh(fgeo, fm);
        f.position.set(s * 0.22, 1.05 + (2 - i) * 0.06, -0.42);
        f.rotation.z = -s * (0.45 + i * 0.5); // 先端が外側へ開く向きに (符号が逆で内向きだった)
        f.rotation.y = s * -0.3;
        f.scale.setScalar(1.2 - i * 0.18);
        f.userData.baseZ = f.rotation.z; f.userData.side = s; f.userData.i = i;
        aura.add(f); auraFeathers.push(f);
      }
    }
    aura.visible = false;
    walker.add(aura);
  })();

  // ---- 足元の煙 (ダッシュ中と着地時) ----
  var puffCvs = document.createElement('canvas'); puffCvs.width = puffCvs.height = 128;
  var pctx = puffCvs.getContext('2d');
  var grad = pctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255,255,255,0.85)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.38)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  pctx.fillStyle = grad; pctx.fillRect(0, 0, 128, 128);
  var puffTex = new THREE.CanvasTexture(puffCvs);
  var puffs = [];
  for (var pi = 0; pi < 48; pi++) {
    var smat = new THREE.SpriteMaterial({ map: puffTex, color: 0xe8e4da, transparent: true, opacity: 0, depthWrite: false });
    var spr = new THREE.Sprite(smat);
    spr.visible = false;
    scene.add(spr);
    puffs.push({ spr: spr, vel: new THREE.Vector3(), life: 0, maxLife: 0.5, active: false, grow: 1 });
  }
  function spawnPuff(x, y, z, vx, vy2, vz, startScale, grow) {
    for (var i = 0; i < puffs.length; i++) {
      var pf = puffs[i];
      if (pf.active) continue;
      pf.active = true; pf.life = 0;
      pf.spr.visible = true;
      pf.spr.position.set(x, y, z);
      pf.spr.scale.setScalar(startScale);
      pf.grow = grow;
      pf.vel.set(vx, vy2, vz);
      return;
    }
  }
  function puffBurst(x, y, z, n, power) {
    for (var i = 0; i < n; i++) {
      var ang = Math.random() * Math.PI * 2;
      var sp = (0.6 + Math.random() * 0.7) * power;
      spawnPuff(x, y + 0.08, z, Math.cos(ang) * sp, 0.5 + Math.random() * 0.5, Math.sin(ang) * sp, 0.32 + Math.random() * 0.2, 1.6);
    }
  }
  function updatePuffs(dt) {
    for (var i = 0; i < puffs.length; i++) {
      var pf = puffs[i];
      if (!pf.active) continue;
      pf.life += dt;
      if (pf.life >= pf.maxLife) { pf.active = false; pf.spr.visible = false; pf.spr.material.opacity = 0; continue; }
      var t = pf.life / pf.maxLife;
      pf.spr.position.addScaledVector(pf.vel, dt);
      pf.vel.multiplyScalar(Math.max(0, 1 - 2.2 * dt));
      pf.spr.scale.setScalar(pf.spr.scale.x + pf.grow * dt);
      pf.spr.material.opacity = 0.5 * (1 - t);
    }
  }

  // モデルが読めなかったとき用の予備 (箱ロボット)
  var fallbackParts = null;
  function buildFallbackCharacter() {
    function box(w, h, d, color, x, y, z) {
      var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: color, roughness: 0.7 }));
      m.position.set(x, y, z); m.castShadow = true; return m;
    }
    function limb(w, h, d, color, px, py, pz) {
      var pivot = new THREE.Group(); pivot.position.set(px, py, pz);
      pivot.add(box(w, h, d, color, 0, -h / 2, 0)); return pivot;
    }
    var g = new THREE.Group();
    var legL = limb(0.16, 0.5, 0.18, 0x34558b, -0.13, 0.5, 0);
    var legR = limb(0.16, 0.5, 0.18, 0x34558b, 0.13, 0.5, 0);
    var armL = limb(0.12, 0.46, 0.14, 0xe0a458, -0.37, 1.22, 0);
    var armR = limb(0.12, 0.46, 0.14, 0xe0a458, 0.37, 1.22, 0);
    g.add(legL); g.add(legR); g.add(armL); g.add(armR);
    g.add(box(0.58, 0.62, 0.34, 0xe0a458, 0, 0.81, 0));
    g.add(box(0.42, 0.38, 0.38, 0xf2f2f2, 0, 1.62, 0));
    g.add(box(0.06, 0.08, 0.02, 0x222222, -0.09, 1.66, 0.20));
    g.add(box(0.06, 0.08, 0.02, 0x222222, 0.09, 1.66, 0.20));
    walker.add(g);
    fallbackParts = { legL: legL, legR: legR, armL: armL, armR: armR };
  }

  // glTF モデルの読み込み (Penguin: Idle / Walk / Run アニメーション付き)
  var mixer = null, actions = {}, currentAction = null;
  var headBone = null, wingLBone = null, wingRBone = null, pickBlend = 0; // 拾い中アクション用
  var A = { idle: null, walk: null, run: null, jump: null }; // 解決済みアニメーション名
  function setAction(name, fade) {
    if (!actions[name] || currentAction === actions[name]) return;
    var next = actions[name];
    next.reset();
    next.setEffectiveWeight(1);
    next.fadeIn(fade == null ? 0.2 : fade);
    next.play();
    if (currentAction && currentAction !== next) currentAction.fadeOut(fade == null ? 0.2 : fade);
    currentAction = next;
  }
  var modelReady = false;
  function onModelLoaded(gltf) {
    var model = gltf.scene;
    model.traverse(function (o) { if (o.isMesh) { o.castShadow = true; } });
    // モデルの大きさを測って、背丈が約2.2になるよう自動調整し、足元を地面に合わせる
    model.updateMatrixWorld(true);
    var bb = new THREE.Box3().setFromObject(model);
    var mh = bb.max.y - bb.min.y;
    if (mh > 0) {
      var ms = 2.2 / mh;
      model.scale.setScalar(ms);
      model.position.set(-(bb.min.x + bb.max.x) / 2 * ms, -bb.min.y * ms, -(bb.min.z + bb.max.z) / 2 * ms);
    }
    walker.add(model);
    model.traverse(function (o) {
      if (o.name === 'Head') headBone = o;
      else if (o.name === 'LeftWing') wingLBone = o;
      else if (o.name === 'RightWing') wingRBone = o;
    });
    mixer = new THREE.AnimationMixer(model);
    gltf.animations.forEach(function (clip) { actions[clip.name] = mixer.clipAction(clip); });
    // クリップ名は 'CharacterArmature|Walk' のような形式なので、'|' の後ろで探す
    function pick(word) {
      for (var key in actions) { if (key.split('|').pop() === word) return key; }
      return null;
    }
    A.idle = pick('Idle'); A.walk = pick('Walk'); A.run = pick('Run'); A.jump = pick('Jump');
    if (A.jump && actions[A.jump]) { actions[A.jump].setLoop(THREE.LoopOnce); actions[A.jump].clampWhenFinished = true; }
    setAction(A.idle, 0);
    modelReady = true;
    setStatus('three.js 動作中 (WebGL OK / モデル読込OK)', true);
  }
  function onModelError(err) {
    console.error(err);
    buildFallbackCharacter();
    setStatus('モデルが読めなかったため予備キャラで動作中' + (err && err.message ? ' (' + err.message + ')' : ''), false);
  }
  setStatus('モデル読み込み中…', true);
  var gltfLoader = new THREE.GLTFLoader();
  if (window.MODEL_B64) {
    // 埋め込みデータから直接パースする (file:// でもパス違いでも読める)
    try {
      var bin = atob(window.MODEL_B64);
      var bytes = new Uint8Array(bin.length);
      for (var bi = 0; bi < bin.length; bi++) bytes[bi] = bin.charCodeAt(bi);
      gltfLoader.parse(bytes.buffer, '', onModelLoaded, onModelError);
    } catch (e) { onModelError(e); }
  } else {
    gltfLoader.load('assets/Penguin.glb', onModelLoaded, undefined, onModelError);
  }

  // ---- 移動ロジック: W/A/S/D キーで移動 (カメラの向き基準) ----
  var pos = new THREE.Vector3(0, 0, 6);
  var heading = 0; // 開始時の向き (以前の反対向き)
  var SPEED = 3.0, TURN = 12;
  var vy = 0, charY = 0, grounded = true; // charY = 足元の高さ (障害物の上では その高さ)
  var STEP = 0.85; // この段差までなら歩いて乗り越えられる
  var keys = {};
  window.addEventListener('keydown', function (ev) {
    if (ev.code === 'KeyW' || ev.code === 'KeyA' || ev.code === 'KeyS' || ev.code === 'KeyD' || ev.code === 'Space' || ev.code === 'ShiftLeft' || ev.code === 'KeyE') {
      keys[ev.code] = true;
      ev.preventDefault();
    }
  });
  window.addEventListener('keyup', function (ev) {
    if (ev.code === 'KeyW' || ev.code === 'KeyA' || ev.code === 'KeyS' || ev.code === 'KeyD' || ev.code === 'Space' || ev.code === 'ShiftLeft' || ev.code === 'KeyE') {
      keys[ev.code] = false;
      ev.preventDefault();
    }
  });
  window.addEventListener('blur', function () { keys = {}; });

  // ---- カメラ操作: ドラッグで視点回転、スクロールでズーム ----
  var camYaw = 0.6, camPitch = 0.42, camDist = 6.5;
  var CAM_DIST0 = 6.5; // 初期の視野距離 (ズームは半分〜2倍まで)
  var dragging = false, lastX = 0, lastY = 0;
  var el = renderer.domElement;
  el.style.touchAction = 'none';
  el.addEventListener('pointerdown', function (ev) { dragging = true; lastX = ev.clientX; lastY = ev.clientY; el.setPointerCapture(ev.pointerId); });
  el.addEventListener('pointermove', function (ev) {
    if (!dragging) return;
    camYaw -= (ev.clientX - lastX) * 0.005;
    camPitch = Math.min(1.2, Math.max(0.08, camPitch + (ev.clientY - lastY) * 0.005));
    lastX = ev.clientX; lastY = ev.clientY;
  });
  el.addEventListener('pointerup', function () { dragging = false; });
  el.addEventListener('pointercancel', function () { dragging = false; });
  el.addEventListener('wheel', function (ev) {
    ev.preventDefault();
    camDist = Math.min(CAM_DIST0 * 2, Math.max(CAM_DIST0 / 2, camDist + ev.deltaY * 0.01));
  }, { passive: false });

  window.addEventListener('resize', function () {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  spawnTrash();

  var clock = new THREE.Clock();
  var walkPhase = 0;
  var dashPuffTimer = 0;
  var camPos = new THREE.Vector3(4, 3, 10);
  var camBaseY = 0; // カメラが追従する高さ (足元の地面基準。ジャンプには追従しない)

  renderer.setAnimationLoop(function () {
    var dt = Math.min(clock.getDelta(), 0.05);
    if (paused) dt = 0; // 一時停止中は世界を止める

    // カメラから見た前方向 (地面に投影) と右方向
    var fx = pos.x - camera.position.x, fz = pos.z - camera.position.z;
    var fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
    var rx = -fz, rz = fx;
    var ikeys = started ? keys : {}; // 開始前は入力なし
    var iz = (ikeys.KeyW ? 1 : 0) - (ikeys.KeyS ? 1 : 0);
    var ix = (ikeys.KeyD ? 1 : 0) - (ikeys.KeyA ? 1 : 0);
    var mx = fx * iz + rx * ix, mz = fz * iz + rz * ix;
    var moving = (mx !== 0 || mz !== 0);
    var dashing = moving && !!ikeys.ShiftLeft;

    if (moving) {
      var ml = Math.hypot(mx, mz); mx /= ml; mz /= ml;
      var want = Math.atan2(mx, mz);
      var diff = want - heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      heading += Math.max(-TURN * dt, Math.min(TURN * dt, diff));
      var curSpeed = (dashing ? SPEED * 2.2 : SPEED) * (boostLeft > 0 ? 1.5 : 1); // ブースト中は移動も1.5倍
      pos.x += mx * curSpeed * dt;
      pos.z += mz * curSpeed * dt;
      var plen = Math.hypot(pos.x, pos.z), pmax = ISLAND_R - 1.2;
      if (plen > pmax) { pos.x *= pmax / plen; pos.z *= pmax / plen; } // 島の外 (水) には出ない
      walkPhase += dt * 9 * (curSpeed / SPEED);
    }

    // 障害物との当たり判定: 木は常に壁。岩・茂みは「上に乗れる」ので、
    // 足元よりずっと高いときだけ壁として押し出す
    for (var oi = 0; oi < obstacles.length; oi++) {
      var ob = obstacles[oi];
      if (ob.stand && ob.h - charY <= STEP) continue;
      var odx = pos.x - ob.x, odz = pos.z - ob.z;
      var od = Math.hypot(odx, odz), minD = ob.r + 0.35;
      if (od > 0.0001 && od < minD) { pos.x = ob.x + (odx / od) * minD; pos.z = ob.z + (odz / od) * minD; }
      else if (od <= 0.0001) { pos.x = ob.x + minD; }
    }

    // 足元の高さ: 乗れる障害物の上にいれば その高さ、いなければ 0
    var gh = 0;
    for (var gi = 0; gi < obstacles.length; gi++) {
      var gob = obstacles[gi];
      if (gob.stand && Math.hypot(pos.x - gob.x, pos.z - gob.z) < gob.r) gh = Math.max(gh, gob.h);
    }

    // ジャンプと落下 (足元の高さを基準にする)
    var justJumped = false;
    if (grounded && gh < charY - 0.01) { grounded = false; vy = 0; } // 端から歩き出たら落ちる
    if (ikeys.Space && grounded) { vy = 17.8; grounded = false; justJumped = true; SE.jump(); } // 滞空 約0.6秒・高さ 約2.5
    if (!grounded) {
      vy -= 59 * dt;
      charY += vy * dt;
      if (charY <= gh) {
        if (vy < -6) { puffBurst(pos.x, gh, pos.z, 10, 1); SE.land(); } // ジャンプからの着地で足元に煙と音
        charY = gh; vy = 0; grounded = true;
      } // 着地 (地面 or 障害物の上)
    } else {
      charY = gh; // 歩いて乗る/降りる
    }

    // ===== ゲーム進行 (タイマー・日没・波のゴミ・拾う・ゴミ箱・生き物) =====
    animTime += dt;
    // 波と潮: 水位がゆっくり上下し (周期約2分半)、泡が波打ち際を寄せては引く
    var tideY = -0.25 + Math.sin(animTime * (Math.PI * 2 / 150)) * 0.13 + Math.sin(animTime * 0.9) * 0.012;
    water.position.y = tideY;
    var foamBase = ISLAND_R + 0.3 - (tideY + 0.25) * 6; // 満潮ほど泡が内側まで届く
    for (var fi2 = 0; fi2 < foamRings.length; fi2++) {
      var fp = ((animTime + fi2 * 1.25) % 5) / 5;
      var fring = foamRings[fi2];
      fring.scale.setScalar(foamBase + 1.7 - fp * 1.7);
      fring.position.y = tideY + 0.02;
      fring.material.opacity = 0.55 * Math.sin(Math.min(1, fp * 1.2) * Math.PI * 0.5) * (1 - fp);
    }
    if (boostLeft > 0) {
      boostLeft = Math.max(0, boostLeft - dt);
      boostEl.textContent = '🪽 翼を授かった！ あと ' + Math.ceil(boostLeft) + ' 秒';
      boostEl.classList.add('show');
    } else {
      boostEl.classList.remove('show');
    }
    if (!gameOver && started) {
      gameTime += dt * TIME_SCALE;
      if (gameTime >= DAY_LEN) { gameTime = DAY_LEN; finishGame(); }
      updateGameHud();
    }
    applySunset(Math.min(1, gameTime / DAY_LEN));
    if (msgTimer > 0) { msgTimer -= dt; if (msgTimer <= 0) msgEl.classList.remove('show'); }

    // ゴミの補充: 波で流れ着く or 空から投げ込まれる
    if (!gameOver && started) {
      waveTimer += dt;
      var activeCount = 0;
      trashItems.forEach(function (t) { if (!t.taken) activeCount++; });
      var spawnEvery = (DAY_LEN - gameTime <= 90) ? 3 : 6; // 残り90秒を切ると補充が2倍
      if (!lastSpurt && DAY_LEN - gameTime <= 90) {
        lastSpurt = true;
        showMsg('ラストスパート！ ゴミが増えてきた', 2000);
      }
      if (waveTimer > spawnEvery && activeCount < TRASH_CAP) {
        waveTimer = 0;
        var wantDrink = Math.random() < 0.08 && !trashItems.some(function (t) { return !t.taken && t.type === 7; });
        if (wantDrink) showMsg('エナジードリンク出現！', 1600);
        if (Math.random() < 0.45) {
          addTrashFalling(wantDrink ? 7 : null);
        } else {
          var wang = Math.random() * Math.PI * 2;
          var wx = Math.cos(wang) * (ISLAND_R + 2.5), wz = Math.sin(wang) * (ISLAND_R + 2.5);
          addTrash(wx, wz, 'arriving', wang, wantDrink ? 7 : null);
          puffBurst(wx * 0.94, 0.05, wz * 0.94, 5, 0.7);
        }
      }
    }

    // ゴミの動き (落下物理・波の漂着・ゆらゆら) と長押し拾いの対象決め
    var bestTarget = null, bestDist = 1e9;
    for (var ti = 0; ti < trashItems.length; ti++) {
      var t = trashItems[ti];
      if (t.taken) continue;
      if (t.state === 'falling') {
        // 簡易物理: 重力で落ちて、地面で跳ねて、転がって止まる
        t.vy -= 18 * dt;
        t.mesh.position.x += t.vx * dt;
        t.mesh.position.y += t.vy * dt;
        t.mesh.position.z += t.vz * dt;
        t.mesh.rotation.x += t.spin * dt;
        t.mesh.rotation.z += t.spin * 0.7 * dt;
        var fpx = t.mesh.position.x, fpz = t.mesh.position.z;
        var hdist = Math.hypot(fpx, fpz);
        var floorY = 0;
        if (hdist < HUT_R + 0.05) floorY = Math.max(0, HUT_TOP - (hdist / HUT_R) * (HUT_TOP - HUT_EAVE));
        if (t.mesh.position.y <= floorY && t.vy < 0) {
          t.mesh.position.y = floorY;
          if (floorY > 0.02) {
            // 小屋の屋根に当たった: 少し跳ねて、外側へ滑り落ちる
            t.vy = Math.abs(t.vy) * 0.3;
            var rdx = fpx / (hdist || 1), rdz = fpz / (hdist || 1);
            var radv = t.vx * rdx + t.vz * rdz;
            if (radv < 2.6) { t.vx += rdx * (2.6 - radv); t.vz += rdz * (2.6 - radv); }
            puffBurst(fpx, floorY + 0.05, fpz, 2, 0.4);
          } else if (Math.abs(t.vy) > 3.2) {
            t.vy = -t.vy * 0.22; t.vx *= 0.45; t.vz *= 0.45;
            puffBurst(t.mesh.position.x, 0.05, t.mesh.position.z, 3, 0.5);
          } else {
            // 障害物の中に落ちていたら外へ押し出してから確定する
            for (var oi2 = 0; oi2 < obstacles.length; oi2++) {
              var ob2 = obstacles[oi2];
              var ddx = t.mesh.position.x - ob2.x, ddz = t.mesh.position.z - ob2.z;
              var dd2 = Math.hypot(ddx, ddz), mm = ob2.r + 0.55;
              if (dd2 > 0.001 && dd2 < mm) { t.mesh.position.x = ob2.x + ddx / dd2 * mm; t.mesh.position.z = ob2.z + ddz / dd2 * mm; }
            }
            t.state = 'active';
            t.x = t.mesh.position.x; t.z = t.mesh.position.z;
            t.mesh.rotation.set(0, Math.random() * Math.PI * 2, 0);
          }
        }
        continue;
      }
      if (t.state === 'arriving') {
        t.arrT += dt / 2.2;
        var rr2 = (ISLAND_R + 2.5) + ((ISLAND_R - 1.6) - (ISLAND_R + 2.5)) * Math.min(1, t.arrT);
        t.x = Math.cos(t.ang) * rr2; t.z = Math.sin(t.ang) * rr2;
        t.mesh.position.set(t.x, -0.06 + Math.min(1, t.arrT) * 0.06, t.z);
        if (t.arrT >= 1) t.state = 'active';
        continue;
      }
      t.mesh.rotation.y += dt * 1.2;
      t.mesh.position.y = Math.abs(Math.sin(animTime * 2.2 + t.phase)) * 0.05;
      t.mesh.userData.ring.material.opacity = 0.45 + Math.sin(animTime * 3 + t.phase) * 0.25;
      if (t.type === 7) t.mesh.userData.ring.material.color.setHSL((animTime * 0.3 + t.phase * 0.1) % 1, 0.9, 0.55); // ドリンクの円は虹色
      if (!gameOver && charY < 1.2) {
        var dd = Math.hypot(pos.x - t.x, pos.z - t.z);
        var reach = (t.mesh.userData.radius || 0.5) + 0.8;
        if (dd < reach && dd < bestDist) { bestDist = dd; bestTarget = t; }
      }
    }

    // Eキー長押しで拾う (通常3秒 / ビンと宝箱は5秒): 近づくと画面中央右に〇Eが出て、〇自体がゲージになる
    if (bestTarget !== holdTarget) { holdTarget = bestTarget; holdProgress = 0; holdQuarter = 0; }
    holdingNow = false;
    if (!gameOver && started && holdTarget) {
      var holdNeed = holdTarget.type === 7 ? 1 : ((holdTarget.type === 3 || holdTarget.type === 4) ? 5 : 3);
      if (keys.KeyE) {
        holdingNow = true;
        holdProgress += dt * (boostLeft > 0 ? 1.5 : 1); // ブースト中は拾うのも速い
        var quarter = Math.floor(holdProgress / holdNeed * 4);
        if (quarter > holdQuarter) { holdQuarter = quarter; if (quarter < 4) SE.tick(); }
        if (holdProgress >= holdNeed) {
          var ht = holdTarget;
          if (ht.type === 7 && carryPct + ht.pct <= 100) {
            // エナジードリンク: 20秒ブースト + 空き缶がゴミになる (所持+4%)
            ht.taken = true;
            scene.remove(ht.mesh);
            boostLeft = 20;
            showMsg('翼を授かった！', 2200);
            SE.power();
            puffBurst(ht.x, 0.3, ht.z, 12, 1);
            carryPct += ht.pct; carryPts += ht.pts; carryCount++;
            pickedTotal++;
            updateGameHud();
          } else if (carryPct + ht.pct > 100) {
            showMsg('もてない！ ゴミ箱に持っていこう', 1200);
          } else {
            ht.taken = true;
            scene.remove(ht.mesh);
            puffBurst(ht.x, 0.1, ht.z, 7, 0.8);
            SE.pickup();
            carryPct += ht.pct; carryPts += ht.pts; carryCount++;
            pickedTotal++;
            updateGameHud();
          }
          holdTarget = null; holdProgress = 0;
        }
      } else {
        holdProgress = 0;
      }
      if (holdTarget) {
        promptEl.classList.add('show');
        promptArcEl.style.strokeDashoffset = (PROMPT_CIRC * (1 - Math.min(1, holdProgress / holdNeed))).toFixed(1);
      } else {
        promptEl.classList.remove('show');
      }
    } else {
      holdProgress = 0;
      promptEl.classList.remove('show');
    }

    // ゴミ箱に近づくと自動で入れて、点数が入る
    if (!gameOver && carryCount > 0 && Math.hypot(pos.x - BIN_POS.x, pos.z - BIN_POS.z) < 1.7) {
      score += carryPts;
      bloomCheck();
      showMsg('ゴミ箱に入れた！ +' + carryPts + '点', 1500);
      SE.deposit();
      puffBurst(BIN_POS.x, 1.2, BIN_POS.z, 8, 0.9);
      carryPct = 0; carryPts = 0; carryCount = 0;
      updateGameHud();
    }
    // 花の開花アニメーション (ぽんっと弾むように咲く)
    for (var fi = 0; fi < flowers.length; fi++) {
      var fl2 = flowers[fi];
      if (fl2.t < 0 || fl2.t >= 1) continue;
      fl2.t = Math.min(1, fl2.t + dt / 0.8);
      var e = 1 + 2.7 * Math.pow(fl2.t - 1, 3) + 1.7 * Math.pow(fl2.t - 1, 2);
      fl2.g.scale.setScalar(Math.max(0.001, e));
    }
    arrowSpr.position.y = 2.35 + Math.sin(animTime * 3) * 0.18;
    binRing.material.opacity = 0.4 + Math.sin(animTime * 3) * 0.2;

    // カニ (砂浜を横歩き)
    for (var ci = 0; ci < crabs.length; ci++) {
      var c = crabs[ci];
      c.timer -= dt;
      if (c.timer <= 0) {
        c.mode = c.mode === 'walk' ? 'pause' : 'walk';
        c.timer = c.mode === 'walk' ? 2 + Math.random() * 2.5 : 0.8 + Math.random() * 1.4;
        if (Math.random() < 0.35) c.dir *= -1;
      }
      if (c.mode === 'walk') c.ang += c.dir * c.speed * dt;
      c.g.position.x = Math.cos(c.ang) * c.r;
      c.g.position.z = Math.sin(c.ang) * c.r;
      if (c.model) {
        // 素材カニ: 体は外向きのまま、アニメーションで横歩き / 待機を切り替える
        c.g.rotation.y = Math.PI / 2 - c.ang;
        var want = c.mode === 'walk' ? 'side' : 'idle';
        if (c.cur !== want) {
          var toAct = want === 'side' ? c.actSide : c.actIdle;
          var fromAct = want === 'side' ? c.actIdle : c.actSide;
          if (toAct) { toAct.reset().setEffectiveWeight(1).fadeIn(0.2).play(); }
          if (fromAct && fromAct !== toAct) fromAct.fadeOut(0.2);
          c.cur = want;
        }
        if (c.mixer) c.mixer.update(dt);
      } else if (c.mode === 'walk') {
        c.g.position.y = Math.abs(Math.sin(animTime * 9 + c.ph)) * 0.03;
        c.g.rotation.z = Math.sin(animTime * 9 + c.ph) * 0.05;
        c.g.rotation.y = -c.ang;
      } else {
        c.g.position.y = 0; c.g.rotation.z = 0;
        c.g.rotation.y = -c.ang;
      }
    }
    // カモメ (島の上を旋回)
    for (var gi2 = 0; gi2 < gulls.length; gi2++) {
      var gu = gulls[gi2];
      gu.ang += gu.speed * dt;
      gu.g.position.set(Math.cos(gu.ang) * gu.r, gu.h + Math.sin(animTime * 0.7 + gu.ph) * 0.6, Math.sin(gu.ang) * gu.r);
      gu.g.rotation.y = -gu.ang;
      var flap = Math.sin(animTime * 7 + gu.ph) * 0.55;
      gu.wl.rotation.z = -flap; gu.wr.rotation.z = flap;
    }

    // ダッシュ中は足元に小さな煙を出し続ける
    if (dashing && grounded) {
      dashPuffTimer += dt;
      if (dashPuffTimer > 0.06) {
        dashPuffTimer = 0;
        spawnPuff(pos.x - mx * 0.2 + (Math.random() - 0.5) * 0.2, gh + 0.07, pos.z - mz * 0.2 + (Math.random() - 0.5) * 0.2,
          -mx * 0.7, 0.35, -mz * 0.7, 0.26 + Math.random() * 0.12, 1.2);
      }
    } else {
      dashPuffTimer = 0.05; // 次にダッシュした瞬間からすぐ出るように
    }
    updatePuffs(dt);

    walker.position.set(pos.x, charY + ((moving && grounded && fallbackParts) ? Math.abs(Math.sin(walkPhase)) * 0.045 : 0), pos.z);
    walker.rotation.y = heading;
    // ブースト中はオーラ (羽) をふわっと出す
    boostFade += ((boostLeft > 0 ? 1 : 0) - boostFade) * Math.min(1, dt * 6);
    aura.visible = boostFade > 0.02;
    if (aura.visible) {
      for (var afi = 0; afi < auraFeathers.length; afi++) {
        var af = auraFeathers[afi];
        af.material.opacity = 0.38 * boostFade;
        af.rotation.z = af.userData.baseZ + af.userData.side * Math.sin(animTime * 6 + af.userData.i * 0.7) * 0.1 * boostFade;
      }
    }

    // アニメーション / 予備キャラの手足
    if (mixer) {
      if (justJumped) setAction(A.jump || A.run, 0.1); // Jump クリップが無いモデルは Run で代用
      else if (grounded) setAction(dashing ? A.run : (moving ? A.walk : A.idle));
      mixer.update(dt);
      // 拾っている間: 頭を下げて、両翼 (手) をパタパタさせる。ミキサーの後に重ねて付ける
      pickBlend += ((holdingNow ? 1 : 0) - pickBlend) * Math.min(1, dt * 8);
      if (pickBlend > 0.01 && headBone) {
        var flapA = (0.35 + Math.sin(animTime * 16) * 0.5) * pickBlend;
        // 頭は「下向きの姿勢」に寄せる (単純な加算だとアニメーションの振れと重なって大きく動くため)
        headBone.rotation.x = headBone.rotation.x * (1 - 0.55 * pickBlend) + 0.5 * pickBlend;
        if (wingLBone) wingLBone.rotation.z += flapA;
        if (wingRBone) wingRBone.rotation.z -= flapA;
      }
    } else if (fallbackParts) {
      var swing = moving ? Math.sin(walkPhase) * 0.55 : 0;
      if (!moving) {
        var decay = Math.pow(0.0001, dt);
        fallbackParts.legL.rotation.x *= decay; fallbackParts.legR.rotation.x *= decay;
        fallbackParts.armL.rotation.x *= decay; fallbackParts.armR.rotation.x *= decay;
      } else {
        fallbackParts.legL.rotation.x = swing;
        fallbackParts.legR.rotation.x = -swing;
        fallbackParts.armL.rotation.x = -swing * 0.8;
        fallbackParts.armR.rotation.x = swing * 0.8;
      }
    }

    // カメラ追従: 高さはキャラのジャンプではなく足元の地面の高さにだけ寄せる
    camBaseY += (gh - camBaseY) * (1 - Math.pow(0.001, dt));
    var cx = pos.x + Math.sin(camYaw) * Math.cos(camPitch) * camDist;
    var cz = pos.z + Math.cos(camYaw) * Math.cos(camPitch) * camDist;
    var cy = Math.sin(camPitch) * camDist + 0.6 + camBaseY;
    camPos.lerp(new THREE.Vector3(cx, cy, cz), 1 - Math.pow(0.001, dt));
    camera.position.copy(camPos);
    camera.lookAt(pos.x, camBaseY + 1.0, pos.z);

    renderer.render(scene, camera);
  });
})();
