/* 効果音 (Web Audio API で合成。音声ファイルは不要)
 *  window.SFX.xxx() を main.js から呼ぶ。最初のタップ/キー入力で自動的に有効化される。 */
(function () {
  'use strict';
  var AC = window.AudioContext || window.webkitAudioContext;
  var ctx = null, master = null, noiseBuf = null, muted = false;
  var loops = {};
  var VOL = 0.8;
  try { muted = localStorage.getItem('sfxMuted') === '1'; } catch (e) {}

  function ensure() {
    if (!AC) return false;
    if (!ctx) {
      try { ctx = new AC(); } catch (e) { return false; }
      master = ctx.createGain();
      master.gain.value = muted ? 0 : VOL;
      var comp = ctx.createDynamicsCompressor();
      master.connect(comp); comp.connect(ctx.destination);
      var len = ctx.sampleRate * 2;
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      var d = noiseBuf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} }
    return true;
  }
  function ok() { return !!ctx && !muted; }

  // ---------- 部品 ----------
  function tone(f, dur, o) {
    if (!ok()) return; o = o || {};
    var t0 = ctx.currentTime + (o.delay || 0);
    var osc = ctx.createOscillator(); osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(f, t0);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t0 + dur);
    var g = ctx.createGain(), v = o.vol == null ? 0.25 : o.vol;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(v, t0 + (o.attack || 0.008));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    var last = osc;
    if (o.lp) { var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = o.lp; osc.connect(lp); last = lp; }
    last.connect(g); g.connect(master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }
  function noise(dur, o) {
    if (!ok()) return; o = o || {};
    var t0 = ctx.currentTime + (o.delay || 0);
    var src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    var f = ctx.createBiquadFilter(); f.type = o.type || 'bandpass';
    f.frequency.setValueAtTime(o.freq || 1000, t0);
    if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t0 + dur);
    f.Q.value = o.q || 1;
    var g = ctx.createGain(), v = o.vol == null ? 0.2 : o.vol;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(v, t0 + (o.attack || 0.01));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t0, Math.random()); src.stop(t0 + dur + 0.05);
  }
  function noiseSrc() {
    var s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.start(0, Math.random()); return s;
  }
  function filt(type, freq, q) {
    var f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q || 1; return f;
  }
  function lfoTo(param, type, rate, depth) {
    var o = ctx.createOscillator(); o.type = type; o.frequency.value = rate;
    var g = ctx.createGain(); g.gain.value = depth;
    o.connect(g); g.connect(param); o.start(); return o;
  }

  // ---------- ループ音 ----------
  var LOOP_DEFS = {
    rice: function (out) {          // お米を入れる: ざらざら
      var trem = ctx.createGain(); trem.gain.value = 0.55;
      lfoTo(trem.gain, 'square', 17, 0.35); lfoTo(trem.gain, 'sawtooth', 29, 0.25);
      var s = noiseSrc(), hp = filt('highpass', 1800, 0.7), bp = filt('bandpass', 4200, 0.9);
      s.connect(hp); hp.connect(bp); bp.connect(trem); trem.connect(out);
    },
    water: function (out) {         // 水を入れる: ざーっ
      var s = noiseSrc(), bp = filt('bandpass', 1800, 0.5), hp = filt('highpass', 500, 0.7);
      lfoTo(bp.frequency, 'sine', 3.1, 350);
      s.connect(hp); hp.connect(bp); bp.connect(out);
    },
    drain: function (out) {         // 水を流す: ごぽごぽ
      var s = noiseSrc(), lp = filt('lowpass', 900, 0.8), g = ctx.createGain(); g.gain.value = 0.6;
      lfoTo(g.gain, 'sine', 6.5, 0.35); lfoTo(lp.frequency, 'sine', 2.3, 300);
      s.connect(lp); lp.connect(g); g.connect(out);
    },
    riceDrain: function (out) {     // お米が流れる: さらさら (低め)
      var trem = ctx.createGain(); trem.gain.value = 0.5; lfoTo(trem.gain, 'square', 13, 0.4);
      var s = noiseSrc(), bp = filt('bandpass', 2600, 0.8);
      s.connect(bp); bp.connect(trem); trem.connect(out);
    },
    wash: function (out) {          // 研ぐ: じゃぶじゃぶ (回す速さで音量と高さが変わる)
      var s = noiseSrc(), bp = filt('bandpass', 800, 0.9), g = ctx.createGain(); g.gain.value = 0.7;
      lfoTo(g.gain, 'sine', 2.6, 0.3);
      s.connect(bp); bp.connect(g); g.connect(out);
      return { filter: bp };
    }
  };
  function getLoop(name) {
    if (loops[name]) return loops[name];
    var gain = ctx.createGain(); gain.gain.value = 0; gain.connect(master);
    var extra = LOOP_DEFS[name](gain) || {};
    loops[name] = { gain: gain, level: 0, filter: extra.filter || null };
    return loops[name];
  }
  function setLevel(name, level) {
    if (!ctx) return;
    var l = getLoop(name);
    if (Math.abs(l.level - level) < 0.003) return;
    l.level = level;
    l.gain.gain.setTargetAtTime(level, ctx.currentTime, 0.06);
  }
  var LOOP_LEVEL = { rice: 0.22, water: 0.28, drain: 0.34, riceDrain: 0.2 };

  // ---------- 公開API ----------
  var SFX = {
    unlock: ensure,
    isMuted: function () { return muted; },
    toggleMute: function () {
      muted = !muted;
      try { localStorage.setItem('sfxMuted', muted ? '1' : '0'); } catch (e) {}
      if (ctx) master.gain.setTargetAtTime(muted ? 0 : VOL, ctx.currentTime, 0.03);
      return muted;
    },
    setLoop: function (name, on) { setLevel(name, on ? LOOP_LEVEL[name] : 0); },
    setWash: function (speed, hasWater) {
      if (!ctx) return;
      var s = Math.max(0, Math.min(1.6, speed));
      var lv = Math.min(1, s / 1.1) * (hasWater ? 0.4 : 0.1);
      setLevel('wash', lv);
      var l = loops.wash;
      if (l && l.filter) l.filter.frequency.setTargetAtTime(450 + s * 900, ctx.currentTime, 0.08);
    },
    silence: function () {
      if (!ctx) return;
      Object.keys(loops).forEach(function (k) { setLevel(k, 0); });
    },

    tick: function (v) { tone(520 + v * 900, 0.04, { type: 'triangle', vol: 0.05 }); },       // ゲージが動く音
    stop: function () { tone(880, 0.09, { type: 'triangle', vol: 0.28 }); tone(1320, 0.16, { type: 'triangle', vol: 0.25, delay: 0.06 }); },
    pop: function () { tone(988, 0.08, { type: 'sine', vol: 0.25 }); tone(1480, 0.18, { type: 'sine', vol: 0.22, delay: 0.07 }); },
    lidOpen: function () { noise(0.1, { type: 'bandpass', freq: 1400, q: 1.5, vol: 0.25 }); tone(330, 0.22, { type: 'triangle', to: 660, vol: 0.2, delay: 0.03 }); },
    lidClose: function () { noise(0.12, { type: 'lowpass', freq: 500, vol: 0.4 }); tone(180, 0.12, { type: 'sine', to: 90, vol: 0.35 }); },
    whoosh: function () { noise(0.4, { type: 'bandpass', freq: 400, to: 1800, q: 0.8, vol: 0.14, attack: 0.12 }); },
    thud: function () { tone(150, 0.2, { type: 'sine', to: 55, vol: 0.4 }); noise(0.08, { type: 'lowpass', freq: 500, vol: 0.25 }); },
    ding: function () {              // 「炊飯」ボタンが出る
      tone(1318, 0.9, { vol: 0.2 }); tone(1976, 0.7, { vol: 0.1 }); tone(2637, 0.5, { vol: 0.05 });
    },
    cookPress: function () { tone(1568, 0.12, { type: 'square', vol: 0.1 }); tone(2093, 0.2, { type: 'square', vol: 0.1, delay: 0.14 }); },
    hop: function (delay) { tone(320, 0.13, { type: 'sine', to: 640, vol: 0.2, delay: delay || 0 }); },
    slap: function () {
      noise(0.07, { type: 'highpass', freq: 1500, vol: 0.5, attack: 0.002 });
      tone(220, 0.18, { type: 'sine', to: 60, vol: 0.5, attack: 0.002 });
      noise(0.5, { type: 'bandpass', freq: 500, to: 2500, q: 0.8, vol: 0.16, delay: 0.04, attack: 0.1 });
    },
    blow: function () {
      noise(0.7, { type: 'lowpass', freq: 4000, to: 500, vol: 0.32, attack: 0.01 });
      tone(110, 0.35, { type: 'sine', to: 45, vol: 0.45, attack: 0.005 });
      noise(0.6, { type: 'bandpass', freq: 600, to: 3000, q: 0.8, vol: 0.14, delay: 0.1, attack: 0.15 });
    },
    // 結果: 得点や演出に関係なく、いつも同じ「中くらい」の音
    result: function () {
      [523, 659, 784].forEach(function (f, i) { tone(f, 0.22, { type: 'triangle', vol: 0.2, delay: 0.05 + i * 0.12 }); });
    }
  };
  window.SFX = SFX;

  // 最初のタップ/キー入力で音を有効化 (iOS/Safari などの自動再生制限への対応)
  ['pointerdown', 'touchend', 'click', 'keydown'].forEach(function (n) {
    window.addEventListener(n, function () { ensure(); }, { passive: true });
  });
  // タブが裏に回ったら止める
  document.addEventListener('visibilitychange', function () {
    if (!ctx) return;
    if (document.hidden) { try { ctx.suspend(); } catch (e) {} }
    else if (!muted) { try { ctx.resume(); } catch (e) {} }
  });
})();

// 左上の 🔊 ボタン
(function () {
  function bind() {
    var b = document.getElementById('btnSound');
    if (!b || !window.SFX) return;
    function paint() { b.textContent = window.SFX.isMuted() ? '🔇' : '🔊'; }
    paint();
    b.addEventListener('click', function () { window.SFX.unlock(); window.SFX.toggleMute(); paint(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind); else bind();
})();
