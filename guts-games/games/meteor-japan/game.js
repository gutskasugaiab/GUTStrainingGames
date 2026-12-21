(function () {
        "use strict";
        var errBox = document.getElementById("err");
        window.addEventListener("error", function (e) {
          errBox.textContent = "Error: " + e.message;
        });

        /* ================= 基本セットアップ =================
   座標: u=東(+x), v=北(奥が -z), 高さは +y。地図の北の先は空。 */
        var container = document.getElementById("game");
        var scene = new THREE.Scene();
        scene.background = new THREE.Color(0x9fd4e8);
        var camera = new THREE.PerspectiveCamera(
          50,
          innerWidth / innerHeight,
          0.1,
          300,
        );
        var CAM_DIR = new THREE.Vector3(0, 11.5, 10.5).normalize();
        var camBase = new THREE.Vector3();
        var camLookCur = new THREE.Vector3(0, 0, -0.8);
        var camGoalPos = new THREE.Vector3();
        var camGoalLook = new THREE.Vector3();
        var timeAll = 0;
        function fitCamera() {
          var aspect = innerWidth / innerHeight;
          var k = Math.min(2.2, Math.max(1, 1.15 / aspect));
          camera.position.copy(CAM_DIR).multiplyScalar(15.6 * k);
          camBase.copy(camera.position);
          camera.aspect = aspect;
          camera.updateProjectionMatrix();
          camera.lookAt(0, 0, -0.8);
        }
        var renderer = new THREE.WebGLRenderer({ antialias: true });
        renderer.setSize(innerWidth, innerHeight);
        renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
        container.appendChild(renderer.domElement);
        fitCamera();

        var ambient = new THREE.AmbientLight(0xffffff, 1.05);
        scene.add(ambient);
        var sunLight = new THREE.DirectionalLight(0xfff6e0, 0.55);
        sunLight.position.set(6, 12, 4);
        scene.add(sunLight);

        function shapeFromPoints(pts) {
          var s = new THREE.Shape();
          pts.forEach(function (p, i) {
            if (i === 0) s.moveTo(p[0], p[1]);
            else s.lineTo(p[0], p[1]);
          });
          s.closePath();
          return s;
        }
        var FLAT = new THREE.Quaternion().setFromEuler(
          new THREE.Euler(-Math.PI / 2, 0, 0),
        );

        /* ================= 昼と夜（空・海・陸の色が時間で変わる） ================= */
        var DN = { t: 0.1, period: 120 }; // t: 0..1（0.1=朝、0.46=夕方、0.54〜0.88=夜、0.96=日の出）
        var SKY_STOPS = [
          { t: 0.0, top: "#7fb2e8", hor: "#ffd9a8", f: 0.55 },
          { t: 0.08, top: "#3f9be0", hor: "#d6f2ff", f: 1.0 },
          { t: 0.38, top: "#3f9be0", hor: "#d6f2ff", f: 1.0 },
          { t: 0.46, top: "#3a4a8a", hor: "#ff9a3d", f: 0.45 },
          { t: 0.54, top: "#050914", hor: "#101c38", f: 0.08 },
          { t: 0.88, top: "#050914", hor: "#101c38", f: 0.08 },
          { t: 0.96, top: "#7fb2e8", hor: "#ffd9a8", f: 0.55 },
          { t: 1.0, top: "#7fb2e8", hor: "#ffd9a8", f: 0.55 },
        ];
        var _ca = new THREE.Color(),
          _cb = new THREE.Color();
        function skyState(tt) {
          var a = SKY_STOPS[0],
            b = SKY_STOPS[SKY_STOPS.length - 1];
          for (var i = 0; i < SKY_STOPS.length - 1; i++) {
            if (tt >= SKY_STOPS[i].t && tt <= SKY_STOPS[i + 1].t) {
              a = SKY_STOPS[i];
              b = SKY_STOPS[i + 1];
              break;
            }
          }
          var span = Math.max(b.t - a.t, 0.0001);
          var k = THREE.MathUtils.clamp((tt - a.t) / span, 0, 1);
          k = k * k * (3 - 2 * k); // 境目で色の変わり方が折れないように滑らかに
          return {
            top: _ca.set(a.top).lerp(_cb.set(b.top), k).clone(),
            hor: _ca.set(a.hor).lerp(_cb.set(b.hor), k).clone(),
            f: a.f + (b.f - a.f) * k,
          };
        }

        /* ================= 空（上部の進行不能エリア） ================= */
        var skyCanvas = document.createElement("canvas");
        skyCanvas.width = 1024;
        skyCanvas.height = 512;
        var skyTex = new THREE.CanvasTexture(skyCanvas);
        var skyStars = [];
        (function () {
          var s = 99;
          function rnd() {
            s = (s * 16807) % 2147483647;
            return s / 2147483647;
          }
          for (var i = 0; i < 170; i++)
            skyStars.push({
              x: rnd() * 1024,
              y: rnd() * 330,
              r: 0.6 + rnd() * 1.5,
              tw: rnd() * 6,
            });
        })();
        function drawSky() {
          var x = skyCanvas.getContext("2d");
          var st = skyState(DN.t);
          var grad = x.createLinearGradient(0, 0, 0, 512);
          grad.addColorStop(0, "#" + st.top.getHexString());
          grad.addColorStop(1, "#" + st.hor.getHexString());
          x.fillStyle = grad;
          x.fillRect(0, 0, 1024, 512);
          // 星（夜だけ）
          if (st.f < 0.6) {
            var alpha = (0.6 - st.f) / 0.6;
            x.fillStyle = "#ffffff";
            skyStars.forEach(function (s) {
              x.globalAlpha = alpha * (0.5 + 0.5 * Math.sin(DN.t * 40 + s.tw));
              x.beginPath();
              x.arc(s.x, s.y, s.r, 0, 7);
              x.fill();
            });
            x.globalAlpha = 1;
          }
          // 太陽（昼）／月（夜）
          function body(p, isMoon) {
            var bx = p * 1024,
              by = 400 - Math.sin(p * Math.PI) * 300;
            if (isMoon) {
              x.fillStyle = "rgba(240,244,255,0.25)";
              x.beginPath();
              x.arc(bx, by, 46, 0, 7);
              x.fill();
              x.fillStyle = "#eef2ff";
              x.beginPath();
              x.arc(bx, by, 30, 0, 7);
              x.fill();
              x.fillStyle = "rgba(190,200,225,0.6)";
              x.beginPath();
              x.arc(bx - 9, by - 6, 6, 0, 7);
              x.fill();
              x.beginPath();
              x.arc(bx + 8, by + 9, 4, 0, 7);
              x.fill();
            } else {
              x.fillStyle = "rgba(255,220,120,0.35)";
              x.beginPath();
              x.arc(bx, by, 62, 0, 7);
              x.fill();
              x.fillStyle = "#ffd94d";
              x.beginPath();
              x.arc(bx, by, 38, 0, 7);
              x.fill();
            }
          }
          if (DN.t >= 0.02 && DN.t <= 0.5) body((DN.t - 0.02) / 0.48, false);
          if (DN.t >= 0.52 && DN.t <= 0.98) body((DN.t - 0.52) / 0.46, true);
          skyTex.needsUpdate = true;
          return st;
        }
        var sky = new THREE.Mesh(
          new THREE.PlaneGeometry(90, 26),
          new THREE.MeshBasicMaterial({ map: skyTex, fog: false }),
        );
        sky.position.set(0, 8.5, -9.5); // 地平線（海の北端 z=-8）のすぐ後ろ
        sky.rotation.x = -0.06;
        scene.add(sky);
        // 空を漂う雲
        var skyClouds = [];
        (function () {
          var c = document.createElement("canvas");
          c.width = 256;
          c.height = 128;
          var x = c.getContext("2d");
          x.fillStyle = "rgba(255,255,255,0.9)";
          [
            [70, 80, 42],
            [120, 66, 52],
            [175, 80, 40],
            [100, 88, 46],
            [150, 90, 44],
          ].forEach(function (b) {
            x.beginPath();
            x.arc(b[0], b[1], b[2], 0, 7);
            x.fill();
          });
          var tex = new THREE.CanvasTexture(c);
          for (var i = 0; i < 6; i++) {
            var m = new THREE.Mesh(
              new THREE.PlaneGeometry(
                7 + Math.random() * 5,
                3 + Math.random() * 1.6,
              ),
              new THREE.MeshBasicMaterial({
                map: tex,
                transparent: true,
                opacity: 0.85,
                depthWrite: false,
                fog: false,
              }),
            );
            m.position.set(
              -30 + i * 11 + Math.random() * 4,
              10 + Math.random() * 6,
              -9.0 + Math.random() * 0.4,
            );
            scene.add(m);
            skyClouds.push({ mesh: m, speed: 0.14 + Math.random() * 0.2 });
          }
        })();

        /* ================= 海（太平洋） ================= */
        function oceanTexture() {
          var c = document.createElement("canvas");
          c.width = 1024;
          c.height = 640;
          var x = c.getContext("2d");
          x.fillStyle = "#c9f2ef";
          x.fillRect(0, 0, 1024, 640);
          var seed = 7;
          function rnd() {
            seed = (seed * 16807) % 2147483647;
            return seed / 2147483647;
          }
          x.strokeStyle = "rgba(90,180,175,0.13)";
          x.lineWidth = 2;
          for (var i = 0; i < 90; i++) {
            var bx = rnd() * 1024,
              by = rnd() * 640,
              len = 20 + rnd() * 60;
            x.beginPath();
            x.moveTo(bx, by);
            x.quadraticCurveTo(bx + len / 2, by - 4 - rnd() * 5, bx + len, by);
            x.stroke();
          }
          x.fillStyle = "rgba(255,255,255,0.10)";
          for (var j = 0; j < 40; j++) {
            x.beginPath();
            x.ellipse(
              rnd() * 1024,
              rnd() * 640,
              30 + rnd() * 80,
              8 + rnd() * 16,
              rnd() * 3,
              0,
              7,
            );
            x.fill();
          }
          return new THREE.CanvasTexture(c);
        }
        var oceanMat = new THREE.MeshBasicMaterial({ map: oceanTexture() });
        var ocean = new THREE.Mesh(new THREE.PlaneGeometry(46, 26), oceanMat);
        ocean.quaternion.copy(FLAT);
        ocean.position.set(0, -0.05, 5); // 北の端は v=8（z=-8）＝大陸の上端とそろえた地平線。その先は空
        scene.add(ocean);

        /* ================= 大陸と島 ================= */
        var CONTINENT_MAT = new THREE.MeshStandardMaterial({
          color: 0x1d8a3e,
          roughness: 0.9,
        });
        var SAND_MAT = new THREE.MeshStandardMaterial({
          color: 0xf2e3ae,
          roughness: 0.9,
        });
        var ROCK_MAT = new THREE.MeshStandardMaterial({
          color: 0x8d8378,
          roughness: 0.95,
          flatShading: true,
        });
        var LAND_POLYS = []; // {name, pts} 隕石の着陸判定用
        function addLandShape(pts, name) {
          var g = new THREE.Group();
          var shape = shapeFromPoints(pts);
          var rim = new THREE.Mesh(
            new THREE.ExtrudeGeometry(shape, {
              depth: 0.05,
              bevelEnabled: true,
              bevelThickness: 0.04,
              bevelSize: 0.12,
              bevelSegments: 1,
            }),
            SAND_MAT,
          );
          rim.position.z = -0.03;
          g.add(rim);
          var land = new THREE.Mesh(
            new THREE.ExtrudeGeometry(shape, {
              depth: 0.1,
              bevelEnabled: true,
              bevelThickness: 0.03,
              bevelSize: 0.05,
              bevelSegments: 1,
            }),
            CONTINENT_MAT,
          );
          g.add(land);
          g.quaternion.copy(FLAT);
          scene.add(g);
          var cxAvg = 0;
          pts.forEach(function (p) { cxAvg += p[0]; });
          cxAvg /= pts.length;
          landGroups.push({ grp: g, cx: cxAvg });
          if (name) LAND_POLYS.push({ name: name, pts: pts, cx: cxAvg });
          return g;
        }
        var landGroups = []; // 地殻変動で大陸を動かすための登録簿
        function blobPts(cx, cy, r, seed, stretchX) {
          var pts = [],
            n = 9,
            s = seed;
          function rnd() {
            s = (s * 16807) % 2147483647;
            return s / 2147483647;
          }
          for (var i = 0; i < n; i++) {
            var a = (i / n) * Math.PI * 2,
              rr = r * (0.75 + rnd() * 0.45);
            pts.push([
              cx + Math.cos(a) * rr * (stretchX || 1),
              cy + Math.sin(a) * rr,
            ]);
          }
          return pts;
        }
        addLandShape(
          [
            [-23, 8],
            [-4.0, 8],
            [-3.6, 6.2],
            [-4.4, 5.2],
            [-5.3, 5.8],
            [-5.7, 4.7],
            [-6.7, 5.1],
            [-7.0, 4.0],
            [-7.7, 3.4],
            [-7.3, 2.7],
            [-7.0, 2.2],
            [-7.5, 1.7],
            [-8.1, 1.2],
            [-8.3, 0.4],
            [-8.7, -0.6],
            [-8.3, -1.4],
            [-7.7, -2.2],
            [-8.0, -3.5],
            [-8.5, -3.2],
            [-8.9, -1.9],
            [-9.5, -1.1],
            [-10.6, -0.7],
            [-23, -0.9],
          ],
          "アジア",
        );
        addLandShape(
          [
            [2.2, 8],
            [23, 8],
            [23, -2.2],
            [12.2, -2.0],
            [11.6, -1.2],
            [10.8, -1.7],
            [10.0, -0.8],
            [9.4, 0.0],
            [9.8, 0.9],
            [10.8, 1.4],
            [11.2, 2.4],
            [10.4, 3.4],
            [9.2, 3.8],
            [9.6, 4.6],
            [8.6, 5.4],
            [7.0, 5.0],
            [6.2, 5.9],
            [5.4, 5.6],
            [4.6, 6.2],
          ],
          "北アメリカ",
        );
        addLandShape(
          [
            [11.8, -1.6],
            [23, -1.8],
            [23, -9],
            [11.0, -9],
            [10.6, -5.0],
            [10.9, -3.4],
            [11.3, -2.4],
          ],
          "南アメリカ",
        );
        addLandShape(
          [
            [-10.8, -5.0],
            [-9.6, -4.6],
            [-8.0, -4.9],
            [-6.6, -4.7],
            [-5.6, -5.3],
            [-5.9, -6.4],
            [-7.0, -7.4],
            [-9.0, -7.6],
            [-10.6, -6.8],
          ],
          "オーストラリア",
        );
        addLandShape(blobPts(-9.6, -2.9, 0.55, 41, 1.7), "スマトラ");
        addLandShape(blobPts(-7.7, -4.0, 0.8, 87), "ボルネオ");
        addLandShape(blobPts(-6.3, -4.1, 0.45, 123), "スラウェシ");
        addLandShape(blobPts(-8.3, -4.95, 0.5, 151, 1.8), "ジャワ");
        addLandShape(blobPts(-4.3, -4.4, 0.85, 199, 1.7), "ニューギニア");
        addLandShape(blobPts(2.9, 1.7, 0.38, 233), "ハワイ");
        addLandShape(blobPts(3.45, 1.35, 0.27, 267), "ハワイ");
        var rockGrp = null;
        (function addRock() {
          var g = new THREE.Group();
          var base = new THREE.Mesh(
            new THREE.CylinderGeometry(0.5, 0.58, 0.1, 12),
            SAND_MAT,
          );
          base.position.y = 0.03;
          g.add(base);
          var rock = new THREE.Mesh(
            new THREE.IcosahedronGeometry(0.36, 0),
            CONTINENT_MAT,
          );
          rock.scale.y = 0.75;
          rock.position.y = 0.18;
          rock.rotation.set(1.3, 0.7, 0);
          g.add(rock);
          g.position.set(-1.8, 0, 2.6);
          scene.add(g);
          rockGrp = g;
          LAND_POLYS.push({ name: "岩", pts: blobPts(-1.8, -2.6, 0.45, 311), cx: -1.8 });
        })();
        function landShift() {
          // 500秒を過ぎると地殻変動で左右の大陸が中央へゆっくり迫る（最大3.2）
          if (game.time <= 500) return 0;
          return Math.min(3.2, (game.time - 500) * 0.02);
        }
        function isLand(u, v) {
          var sh = landShift();
          for (var i = 0; i < LAND_POLYS.length; i++) {
            var pts = LAND_POLYS[i].pts,
              inside = false;
            var uu = u - ((LAND_POLYS[i].cx || 0) < 0 ? sh : -sh);
            for (var a = 0, b = pts.length - 1; a < pts.length; b = a++) {
              var xa = pts[a][0],
                ya = pts[a][1],
                xb = pts[b][0],
                yb = pts[b][1];
              if (
                ya > v !== yb > v &&
                uu < ((xb - xa) * (v - ya)) / (yb - ya) + xa
              )
                inside = !inside;
            }
            if (inside) return LAND_POLYS[i].name;
          }
          return null;
        }

        /* 障害物の当たり判定は、大陸ポリゴンの内側だけに置いた円で作る（海には置かない） */
        function pointInPoly(u, v, pts) {
          var inside = false;
          for (var a = 0, b = pts.length - 1; a < pts.length; b = a++) {
            var xa = pts[a][0],
              ya = pts[a][1],
              xb = pts[b][0],
              yb = pts[b][1];
            if (
              ya > v !== yb > v &&
              u < ((xb - xa) * (v - ya)) / (yb - ya) + xa
            )
              inside = !inside;
          }
          return inside;
        }
        function distToPolyEdge(u, v, pts) {
          var best = 1e9;
          for (var a = 0, b = pts.length - 1; a < pts.length; b = a++) {
            var xa = pts[b][0],
              ya = pts[b][1],
              xb = pts[a][0],
              yb = pts[a][1];
            var dx = xb - xa,
              dy = yb - ya;
            var L2 = dx * dx + dy * dy;
            var tt =
              L2 > 0
                ? Math.max(0, Math.min(1, ((u - xa) * dx + (v - ya) * dy) / L2))
                : 0;
            var px = xa + dx * tt,
              py = ya + dy * tt;
            var d = Math.hypot(u - px, v - py);
            if (d < best) best = d;
          }
          return best;
        }
        var OBSTACLES = [];
        LAND_POLYS.forEach(function (lp) {
          var lpDir = (lp.cx || 0) < 0 ? 1 : -1;
          var minU = 1e9,
            maxU = -1e9,
            minV = 1e9,
            maxV = -1e9;
          lp.pts.forEach(function (p) {
            if (p[0] < minU) minU = p[0];
            if (p[0] > maxU) maxU = p[0];
            if (p[1] < minV) minV = p[1];
            if (p[1] > maxV) maxV = p[1];
          });
          var bestPt = null,
            bestD = -1;
          minU = Math.max(minU, -14);
          maxU = Math.min(maxU, 14);
          minV = Math.max(minV, -10);
          maxV = Math.min(maxV, 8.5);
          for (var gu = minU + 0.45; gu <= maxU; gu += 0.9) {
            for (var gv = minV + 0.45; gv <= maxV; gv += 0.9) {
              if (!pointInPoly(gu, gv, lp.pts)) continue;
              var dE = distToPolyEdge(gu, gv, lp.pts);
              if (dE > bestD) {
                bestD = dE;
                bestPt = { u: gu, v: gv };
              }
              if (dE >= 0.3)
                OBSTACLES.push({
                  u: gu,
                  v: gv,
                  r: Math.min(0.8, dE),
                  name: lp.name,
                  dir: lpDir,
                });
            }
          }
          // 小さな島でも必ず1つは判定を持つ（一番内側の点）
          if (
            bestPt &&
            !OBSTACLES.some(function (o) {
              return (
                o.name === lp.name &&
                Math.hypot(o.u - bestPt.u, o.v - bestPt.v) < 0.9
              );
            })
          ) {
            OBSTACLES.push({
              u: bestPt.u,
              v: bestPt.v,
              r: Math.max(0.15, Math.min(0.8, bestD)),
              name: lp.name,
              dir: lpDir,
            });
          }
        });

        /* ================= 大陸の焦げ跡（茶色くなる・沈まない） ================= */
        var spots = []; // 隕石が当たって茶色くなった場所（リスタートまで残る）
        function scorchSpot(u, v, r) {
          var grp = new THREE.Group();
          var outer = new THREE.Mesh(
            new THREE.CircleGeometry(r, 28),
            new THREE.MeshStandardMaterial({ color: 0x9c6a30, roughness: 1 }),
          );
          outer.quaternion.copy(FLAT);
          grp.add(outer);
          var inner = new THREE.Mesh(
            new THREE.CircleGeometry(r * 0.62, 24),
            new THREE.MeshStandardMaterial({ color: 0x6e451d, roughness: 1 }),
          );
          inner.quaternion.copy(FLAT);
          inner.position.y = 0.012;
          grp.add(inner);
          var glow = new THREE.Mesh(
            new THREE.RingGeometry(0.82, 1.0, 36),
            new THREE.MeshBasicMaterial({
              color: 0xff6a22,
              transparent: true,
              opacity: 0.9,
              side: THREE.DoubleSide,
              depthWrite: false,
            }),
          );
          glow.quaternion.copy(FLAT);
          glow.scale.setScalar(r);
          grp.add(glow);
          grp.position.set(u, 0.145, -v);
          scene.add(grp);
          spots.push({ grp: grp, glow: glow, u: u, v: v, r: r, t: 0 });
          if (spots.length > 60) {
            var old = spots.shift();
            scene.remove(old.grp);
          }
        }

        /* ================= 日本列島（簡略化したブロック形・1/3サイズ） ================= */
        var JAPAN_SCALE = 1 / 3;
        // 角丸の四角ブロックでできた日本：北海道／本州（横棒＋段）／九州／四国
        var BLOCKS = [
          {
            name: "北海道",
            w: 1.35,
            h: 1.3,
            r: 0.32,
            cx: 1.3,
            cy: 2.42,
            hit: [[1.3, 2.42, 0.72]],
          },
          {
            name: "本州右",
            w: 1.25,
            h: 1.75,
            r: 0.3,
            cx: 1.3,
            cy: 0.28,
            hit: [[1.3, 0.28, 0.72]],
          },
          {
            name: "本州棒",
            w: 1.63,
            h: 0.62,
            r: 0.26,
            cx: 0.19,
            cy: 0.62,
            hit: [
              [-0.25, 0.62, 0.4],
              [0.55, 0.62, 0.42],
            ],
          },
          {
            name: "九州",
            w: 1.0,
            h: 1.35,
            r: 0.3,
            cx: -1.17,
            cy: 0.2,
            hit: [[-1.17, 0.2, 0.6]],
          },
          {
            name: "四国",
            w: 0.95,
            h: 0.5,
            r: 0.22,
            cx: -0.15,
            cy: -0.2,
            hit: [[-0.15, -0.2, 0.38]],
          },
        ];
        var HIT_CIRCLES = [];
        BLOCKS.forEach(function (b) {
          b.hit.forEach(function (c) {
            HIT_CIRCLES.push({
              x: c[0] * JAPAN_SCALE,
              y: c[1] * JAPAN_SCALE,
              r: c[2] * JAPAN_SCALE,
              name: b.name,
            });
          });
        });
        function roundedRectShape(w, h, r) {
          var s = new THREE.Shape();
          var x = -w / 2,
            y = -h / 2;
          s.moveTo(x + r, y);
          s.lineTo(x + w - r, y);
          s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
          s.lineTo(x + w, y + h - r);
          s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
          s.lineTo(x + r, y + h);
          s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
          s.lineTo(x, y + r);
          s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
          return s;
        }
        var japan = new THREE.Group();
        var japanMats = [];
        var blockGroups = {}; // 島ごとのグループ（ライフを失うと沈む）
        (function buildJapan() {
          var landMat = new THREE.MeshStandardMaterial({
            color: 0x58b84c,
            roughness: 0.8,
          });
          var edgeMat = new THREE.MeshStandardMaterial({
            color: 0x2e2a26,
            roughness: 0.9,
          });
          japanMats.push(landMat);
          BLOCKS.forEach(function (b) {
            var bg = new THREE.Group();
            // 濃い色の土台を少し大きく作って、黒っぽい縁取りに見せる
            var base = new THREE.Mesh(
              new THREE.ExtrudeGeometry(
                roundedRectShape(b.w * 1.1, b.h * 1.1, b.r * 1.1),
                { depth: 0.16, bevelEnabled: false },
              ),
              edgeMat,
            );
            base.position.set(b.cx, b.cy, 0);
            bg.add(base);
            var top = new THREE.Mesh(
              new THREE.ExtrudeGeometry(roundedRectShape(b.w, b.h, b.r), {
                depth: 0.16,
                bevelEnabled: false,
              }),
              landMat,
            );
            top.position.set(b.cx, b.cy, 0.045);
            bg.add(top);
            japan.add(bg);
            blockGroups[b.name] = bg;
          });
          japan.scale.setScalar(JAPAN_SCALE);
        })();
        scene.add(japan);
        // 無敵＆浮上中の光る膜
        var shieldHalo = new THREE.Mesh(
          new THREE.SphereGeometry(1.15, 24, 18),
          new THREE.MeshBasicMaterial({ color: 0x7fe7ff, transparent: true, opacity: 0.16, depthWrite: false }),
        );
        shieldHalo.visible = false;
        scene.add(shieldHalo);
        var nextSparkle = 0;

        /* ================= ゲーム状態と日本の滑走物理 ================= */
        var HOME = { u: -5.2, v: 1.2 };
        var BOUNDS = { uMin: -10.8, uMax: 10.8, vMin: -6.0, vMax: 6.4 };
        var game = {
          state: "title",
          score: 0,
          dodged: 0,
          hp: 3,
          time: 0,
          spawnTimer: 0,
          invincible: 0,
          shake: 0,
          flashT: 0,
          rippleTimer: 0,
          bumpCooldown: 0,
          nextDrift: 34,
          bonus: 0,
          combo: 0,
          comboTimer: 0,
          nearMiss: 0,
          showerT: 40,
          showerUntil: 0,
          showerPattern: null,
          giantT: 70,
          floatT: 0,
          quakeShown: false,
          paused: false,
          lost: [],
          overT: 0,
          sinkY: 0,
          escapeY: 0,
        };
        var japanUV = { u: HOME.u, v: HOME.v };
        var japanVel = { u: 0, v: 0 };
        var japanTarget = { u: HOME.u, v: HOME.v };
        var spin = { angle: 0, vel: 0 };
        var tilt = { x: 0, y: 0, vx: 0, vy: 0 };
        var hop = { t: -1 }; // 大陸に乗り上げたときのピョンピョン（t<0 は停止中）
        var japanLift = 0; // アイテムで浮上しているときの持ち上がり量
        function clampTarget() {
          japanTarget.u = Math.max(
            BOUNDS.uMin,
            Math.min(BOUNDS.uMax, japanTarget.u),
          );
          japanTarget.v = Math.max(
            BOUNDS.vMin,
            Math.min(BOUNDS.vMax, japanTarget.v),
          );
        }
        function japanCirclesWorld() {
          var cs = Math.cos(spin.angle),
            sn = Math.sin(spin.angle);
          return HIT_CIRCLES.filter(function (c) {
            return game.lost.indexOf(c.name) < 0; // 失った島は当たり判定も消える
          }).map(function (c) {
            return {
              u: japanUV.u + c.x * cs - c.y * sn,
              v: japanUV.v + c.x * sn + c.y * cs,
              r: c.r,
            };
          });
        }
        var sinkAnims = []; // 沈んでいく島のアニメーション
        var sinkSplashTimer = 0; // 本州が沈むときの水しぶき用タイマー
        var sinkBubbleTimer = 0; // 沈むときのボコボコ音用タイマー
        function loseIsland() {
          var candidates = ["九州", "北海道", "四国"].filter(function (n) {
            return game.lost.indexOf(n) < 0;
          });
          if (!candidates.length) return;
          var name = candidates[Math.floor(Math.random() * candidates.length)];
          game.lost.push(name);
          sinkAnims.push({ name: name, t: 0 });
          var blk = null;
          BLOCKS.forEach(function (b) { if (b.name === name) blk = b; });
          if (blk) {
            var wu = japanUV.u + blk.cx * JAPAN_SCALE,
              wv = japanUV.v + blk.cy * JAPAN_SCALE;
            burst(wu, wv, 0.3, 0xffffff, 12, 1.8);
            burst(wu, wv, 0.3, 0x58b84c, 8, 1.4);
            addRipple(wu, wv, 0xffffff, 2.0, 0.8);
          }
        }

        /* ================= 波紋（波打った輪） ================= */
        var ripples = [];
        function wavyRingGeo() {
          // 半径を角度で波打たせた輪のジオメトリ
          var geo = new THREE.RingGeometry(0.84, 1.0, 72);
          var pos = geo.attributes.position;
          for (var i = 0; i < pos.count; i++) {
            var px = pos.getX(i),
              py = pos.getY(i);
            var ang = Math.atan2(py, px);
            var w =
              1 +
              0.075 * Math.sin(ang * 7) +
              0.045 * Math.sin(ang * 13 + 1.7) +
              0.02 * Math.sin(ang * 23 + 0.6);
            pos.setXY(i, px * w, py * w);
          }
          geo.computeVertexNormals();
          return geo;
        }
        var rippleGeo = wavyRingGeo();
        function addRipple(u, v, color, maxR, life) {
          var mat = new THREE.MeshBasicMaterial({
            color: color,
            transparent: true,
            opacity: 0.75,
            side: THREE.DoubleSide,
            depthWrite: false,
          });
          var grp = new THREE.Group();
          grp.quaternion.copy(FLAT);
          grp.position.set(u, 0.03, -v);
          var m = new THREE.Mesh(rippleGeo, mat);
          grp.add(m);
          // 内側にもう一重、小さな波紋
          var mat2 = new THREE.MeshBasicMaterial({
            color: color,
            transparent: true,
            opacity: 0.5,
            side: THREE.DoubleSide,
            depthWrite: false,
          });
          var m2 = new THREE.Mesh(rippleGeo, mat2);
          m2.scale.setScalar(0.62);
          m2.rotation.z = 1.1;
          grp.add(m2);
          scene.add(grp);
          ripples.push({
            grp: grp,
            mesh: m,
            mesh2: m2,
            mats: [mat, mat2],
            t: 0,
            life: life || 0.7,
            maxR: maxR,
            rotSpeed: 1.6 + Math.random() * 1.4,
          });
        }

        /* ================= パーティクル ================= */
        var particles = [];
        var partGeo = new THREE.SphereGeometry(1, 6, 5);
        function burst(u, v, h, color, n, power) {
          for (var i = 0; i < n; i++) {
            var mat = new THREE.MeshBasicMaterial({
              color: color,
              transparent: true,
              opacity: 1,
            });
            var p = new THREE.Mesh(partGeo, mat);
            p.scale.setScalar(0.04 + Math.random() * 0.07);
            p.position.set(u, h, -v);
            var a = Math.random() * Math.PI * 2,
              sp = (0.4 + Math.random() * 0.6) * power;
            scene.add(p);
            particles.push({
              mesh: p,
              vel: new THREE.Vector3(
                Math.cos(a) * sp,
                power * (0.5 + Math.random() * 0.6),
                Math.sin(a) * sp,
              ),
              life: 0.55 + Math.random() * 0.3,
              t: 0,
            });
          }
        }

        /* ================= 隕石（5タイプ＋着地ゲージ） ================= */
        var METEOR_TYPES = [
          { r: 0.15, speed: 5.4 },
          { r: 0.21, speed: 4.4 },
          { r: 0.28, speed: 3.7 },
          { r: 0.36, speed: 3.0 },
          { r: 0.46, speed: 2.4 },
          // 400秒以降に混ざる、大きくて遅いタイプ
          { r: 0.55, speed: 1.9 },
          { r: 0.68, speed: 1.5 },
        ];
        function lateSpeedMult() {
          // 400秒から全ての落下隕石が徐々に速くなる（最大3倍、900秒で到達）
          if (game.time < 400) return 1;
          return Math.min(3, 1 + (game.time - 400) * 0.004);
        }
        var meteors = [];
        var rockGeo = new THREE.IcosahedronGeometry(1, 0);
        var rockMat = new THREE.MeshStandardMaterial({
          color: 0x9a7a5e,
          roughness: 0.95,
          flatShading: true,
        });
        var glowMat = new THREE.MeshBasicMaterial({ color: 0xffa63d });
        var trailMat = new THREE.MeshBasicMaterial({
          color: 0xff7b2e,
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
        });
        function spawnMeteor(opt) {
          opt = opt || {};
          var pool = game.time >= 400 ? METEOR_TYPES.length : 5;
          var type = Math.floor(Math.random() * pool);
          var def = opt.giant ? { r: 1.35, speed: 1.7 } : METEOR_TYPES[type];
          var ramp =
            (opt.giant
              ? 1
              : 1 + Math.min(game.time * 0.004, game.time >= 100 ? 0.8 : 0.5)) *
            lateSpeedMult();
          var grp = new THREE.Group();
          var rock = new THREE.Mesh(rockGeo, rockMat);
          rock.scale.setScalar(def.r);
          rock.rotation.set(
            Math.random() * 3,
            Math.random() * 3,
            Math.random() * 3,
          );
          grp.add(rock);
          grp.add(
            new THREE.Mesh(
              new THREE.SphereGeometry(def.r * 0.55, 10, 8),
              glowMat,
            ),
          );
          var trail = new THREE.Mesh(
            new THREE.ConeGeometry(
              def.r * 0.85,
              1.5 + Math.random() * 0.7,
              10,
              1,
              true,
            ),
            trailMat,
          );
          trail.position.y = 0.95;
          trail.rotation.x = Math.PI;
          grp.add(trail);
          scene.add(grp);
          var markerR = 0.45 + def.r * 1.15;
          var marker = new THREE.Group();
          var ring = new THREE.Mesh(
            new THREE.RingGeometry(markerR * 0.86, markerR, 36),
            new THREE.MeshBasicMaterial({
              color: 0xff2a2a,
              transparent: true,
              opacity: 0.95,
              side: THREE.DoubleSide,
              depthWrite: false,
            }),
          );
          marker.add(ring);
          var fill = new THREE.Mesh(
            new THREE.CircleGeometry(markerR * 0.86, 36),
            new THREE.MeshBasicMaterial({
              color: 0xff2a2a,
              transparent: true,
              opacity: 0.5,
              depthWrite: false,
            }),
          );
          fill.scale.setScalar(0.02);
          marker.add(fill);
          var dot = new THREE.Mesh(
            new THREE.CircleGeometry(0.07, 12),
            new THREE.MeshBasicMaterial({
              color: 0xff2a2a,
              transparent: true,
              opacity: 0.95,
              depthWrite: false,
            }),
          );
          marker.add(dot);
          marker.quaternion.copy(FLAT);
          scene.add(marker);
          var targeted = Math.random() < 0.35;
          var u, v;
          if (opt.pos) {
            u = opt.pos.u;
            v = opt.pos.v;
          } else if (opt.giant) {
            // 巨大隕石は日本の近くを狙う
            u = japanUV.u + (Math.random() - 0.5) * 3.2;
            v = japanUV.v + (Math.random() - 0.5) * 3.2;
          } else if (targeted) {
            u = japanUV.u + (Math.random() - 0.5) * 2.4;
            v = japanUV.v + (Math.random() - 0.5) * 2.4;
          } else {
            u = (Math.random() - 0.5) * 21.6;
            v = (Math.random() - 0.5) * 12.4;
          }
          var h0 = 9 + Math.random() * 1.5;
          meteors.push({
            grp: grp,
            rock: rock,
            marker: marker,
            fill: fill,
            ring: ring,
            u: u,
            v: v,
            h: h0,
            h0: h0,
            du: opt.giant ? 0 : (Math.random() - 0.5) * 0.5,
            dv: opt.giant ? 0 : (Math.random() - 0.5) * 0.3,
            speed: def.speed * ramp,
            r: def.r,
            giant: !!opt.giant,
            noHome: !!opt.noHome,
            type: type,
            spin: (Math.random() - 0.5) * 4,
            markerR: markerR,
          });
        }
        function removeMeteor(m) {
          scene.remove(m.grp);
          scene.remove(m.marker);
          meteors.splice(meteors.indexOf(m), 1);
        }
        function spawnInterval() {
          var floor = game.time >= 100 ? 0.2 : 0.3;
          return Math.max(floor, 1.05 - game.time * 0.016);
        }

        /* ================= 流星群（パターンつき） ================= */
        var SHOWER_KINDS = ["spiralOut", "spiralIn", "focus", "hline", "vline", "diag"];
        function startShower() {
          var kinds = SHOWER_KINDS.slice();
          if (game.time >= 300) kinds.push("giantRain"); // 300秒以降は巨大隕石の流星群も
          var kind = kinds[Math.floor(Math.random() * kinds.length)];
          game.showerUntil = game.time + (kind === "giantRain" ? 10 : 7);
          game.showerT = game.time + 30 + Math.random() * 60; // 次回は1分±30秒後
          game.showerPattern = {
            kind: kind,
            cx: (Math.random() - 0.5) * 10,
            cy: (Math.random() - 0.5) * 5,
            n: 0,
            slope: (Math.random() < 0.5 ? -1 : 1) * (0.4 + Math.random() * 0.4),
            dir: Math.random() < 0.5 ? -1 : 1,
            dual: (kind === "hline" || kind === "vline" || kind === "diag") && Math.random() < 0.4,
            start: game.time,
          };
          showBannerOnce(kind === "giantRain" ? "giantRain" : "shower", kind === "giantRain" ? "☄️ 巨大隕石の流星群！" : "☄️ 流星群接近！");
        }
        function showerPos() {
          var p = game.showerPattern;
          if (!p) return { u: 0, v: 0 };
          var s = Math.min(1, Math.max(0, (game.time - p.start) / 7));
          p.n += 1;
          var u = 0, v = 0, a, r;
          var second = p.dual && p.n % 2 === 0; // 2本同時のときの2本目
          if (p.kind === "spiralOut") {
            a = p.n * 0.85; r = 0.3 + s * 7.0;
            u = p.cx + Math.cos(a) * r; v = p.cy + Math.sin(a) * r * 0.72;
          } else if (p.kind === "spiralIn") {
            a = -p.n * 0.85; r = Math.max(0.3, 7.4 - s * 7.0);
            u = p.cx + Math.cos(a) * r; v = p.cy + Math.sin(a) * r * 0.72;
          } else if (p.kind === "focus") {
            u = p.cx + (Math.random() - 0.5) * 1.6;
            v = p.cy + (Math.random() - 0.5) * 1.6;
          } else if (p.kind === "hline") {
            var dirH = second ? -p.dir : p.dir;
            u = (dirH > 0 ? -9.5 + s * 19 : 9.5 - s * 19) + (Math.random() - 0.5) * 0.8;
            v = p.cy + (second ? 2.4 : 0) + (Math.random() - 0.5) * 0.5;
          } else if (p.kind === "vline") {
            var dirV = second ? -p.dir : p.dir;
            u = p.cx + (second ? 3.2 : 0) + (Math.random() - 0.5) * 0.5;
            v = (dirV > 0 ? -5.5 + s * 11.5 : 5.5 - s * 11.5) + (Math.random() - 0.5) * 0.8;
          } else {
            // diag：斜めの一列が進んでいく（逆向き・2本同時も）
            var dirD = p.dir;
            u = (dirD > 0 ? -9 + s * 18 : 9 - s * 18) + (Math.random() - 0.5) * 1.2;
            v = p.cy + (u - p.cx) * p.slope + (second ? 2.6 : 0) + (Math.random() - 0.5) * 0.8;
          }
          return {
            u: THREE.MathUtils.clamp(u, -10.6, 10.6),
            v: THREE.MathUtils.clamp(v, -5.9, 6.3),
          };
        }

        /* ================= ボーナスアイテム（隕石の着弾で出現） ================= */
        var items = [];
        function itemRate() {
          // 初期5%、60秒ごとに0.4%ずつ減少、最小0.2%
          return Math.max(0.002, 0.05 - Math.floor(game.time / 60) * 0.004);
        }
        var ITEM_DEFS = {
          bomb: { emoji: "💣", color: 0x3a3f4a },
          heart: { emoji: "❤️", color: 0xff5b7f },
          shield: { emoji: "🛡️", color: 0x4fc3f7 },
        };
        function makeLabelSprite(emoji) {
          try {
            var cv = document.createElement("canvas");
            cv.width = 128; cv.height = 128;
            var ctx = cv.getContext("2d");
            ctx.font = "92px serif";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(emoji, 64, 70);
            var sp = new THREE.Sprite(
              new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false }),
            );
            sp.scale.setScalar(0.95);
            return sp;
          } catch (e) {
            return null;
          }
        }
        function spawnItem(u, v, forceKind) {
          var kind = forceKind || "bomb"; // アイテムはボムのみ
          var def = ITEM_DEFS[kind];
          var grp = new THREE.Group();
          var orb = new THREE.Mesh(
            new THREE.SphereGeometry(0.3, 18, 14),
            new THREE.MeshStandardMaterial({ color: def.color, roughness: 0.35, emissive: def.color, emissiveIntensity: 0.35 }),
          );
          grp.add(orb);
          var label = makeLabelSprite(def.emoji);
          if (label) { label.position.y = 0.78; grp.add(label); }
          grp.position.set(u, 0.5, -v);
          scene.add(grp);
          items.push({ grp: grp, orb: orb, kind: kind, u: u, v: v, t: 0 });
          addRipple(u, v, 0xffffff, 1.6, 0.7);
          return kind;
        }
        function removeItem(it) {
          scene.remove(it.grp);
          items.splice(items.indexOf(it), 1);
        }
        function applyItem(kind, u, v) {
          if (kind === "bomb") {
            seBomb();
            var n = 0;
            meteors.slice().forEach(function (m) {
              burst(m.u, m.v, 0.4, 0xffa63d, 8, 1.8);
              removeMeteor(m);
              n += 1;
            });
            drifters.slice().forEach(function (d) {
              scene.remove(d.grp);
              drifters.splice(drifters.indexOf(d), 1);
              n += 1;
            });
            game.dodged += n;
            game.shake = Math.max(game.shake, 0.5);
            showPopupOnce("item-bomb", "💣 ボム！隕石を全部消した！");
          } else if (kind === "heart") {
            game.hp = Math.min(3, game.hp + 1);
            drawHP();
            showPopupOnce("item-heart", "❤️ ハート回復！");
          } else if (kind === "shield") {
            game.invincible = Math.max(game.invincible, 5);
            game.floatT = 5;
            showPopupOnce("item-shield", "🛡️ 5秒間ムテキ＆浮上！");
          }
          burst(u, v, 0.4, 0xffffff, 12, 1.8);
        }

        /* ================= 宇宙を漂う隕石（30秒以降・最大2個・いろんな角度と大きさ） ================= */
        var drifters = [];
        function spawnDrifter(angleDeg) {
          if (drifters.length >= 2) return false;
          var r = 0.6 + Math.random() * 1.0; // 大きさランダム
          var grp = new THREE.Group();
          var rock = new THREE.Mesh(
            rockGeo,
            new THREE.MeshStandardMaterial({
              color: 0x7d7268,
              roughness: 1,
              flatShading: true,
            }),
          );
          rock.scale.setScalar(r);
          rock.rotation.set(
            Math.random() * 3,
            Math.random() * 3,
            Math.random() * 3,
          );
          grp.add(rock);
          // 入ってくる辺をランダムに選び、角度にもばらつきを持たせる
          var edge = Math.floor(Math.random() * 4); // 0西 1東 2北(奥) 3南(手前)
          var speed = 1.0 + Math.random() * 1.1;
          var ang;
          if (angleDeg !== undefined) ang = angleDeg;
          else if (edge === 0)
            ang = (Math.random() - 0.5) * 70; // 東向き±35°
          else if (edge === 1)
            ang = 180 + (Math.random() - 0.5) * 70; // 西向き
          else if (edge === 2)
            ang = -90 + (Math.random() - 0.5) * 70; // 南向き（手前へ）
          else ang = 90 + (Math.random() - 0.5) * 70; // 北向き（奥へ）
          var rad = (ang * Math.PI) / 180;
          var vx = Math.cos(rad) * speed,
            vv = Math.sin(rad) * speed; // vv: v(北)方向の速度
          var px, pv;
          if (edge === 0) {
            px = -16;
            pv = (Math.random() - 0.5) * 11;
          } else if (edge === 1) {
            px = 16;
            pv = (Math.random() - 0.5) * 11;
          } else if (edge === 2) {
            px = (Math.random() - 0.5) * 20;
            pv = 8.5;
          } else {
            px = (Math.random() - 0.5) * 20;
            pv = -8.5;
          }
          if (angleDeg !== undefined) {
            px = -Math.cos(rad) * 15;
            pv = -Math.sin(rad) * 9;
          }
          grp.position.set(px, 1.6 + Math.random() * 2.4, -pv);
          scene.add(grp);
          drifters.push({
            grp: grp,
            rock: rock,
            vx: vx,
            vv: vv,
            r: r,
            spin: (Math.random() - 0.5) * 0.9,
            bobPhase: Math.random() * 6,
          });
          return true;
        }

        /* ================= 障害物との衝突 ================= */
        function collideObstacles() {
          if (game.bumpCooldown > 0) return false;
          var lsh = landShift();
          var circles = japanCirclesWorld();
          for (var i = 0; i < OBSTACLES.length; i++) {
            var o = OBSTACLES[i];
            var ou = o.u + (o.dir || 0) * lsh;
            for (var j = 0; j < circles.length; j++) {
              var c = circles[j];
              var du = c.u - ou,
                dv = c.v - o.v;
              var rr = o.r + c.r * 0.9;
              var d2 = du * du + dv * dv;
              if (d2 < rr * rr && d2 > 0.0001) {
                var d = Math.sqrt(d2);
                var nx = du / d,
                  ny = dv / d;
                var penetration = rr - d;
                japanUV.u += nx * penetration;
                japanUV.v += ny * penetration;
                var dot = japanVel.u * nx + japanVel.v * ny;
                if (dot < 0) {
                  japanVel.u -= 1.7 * dot * nx;
                  japanVel.v -= 1.7 * dot * ny;
                }
                japanVel.u += nx * 1.2;
                japanVel.v += ny * 1.2;
                var tangential = nx * japanVel.v - ny * japanVel.u;
                spin.vel +=
                  (tangential >= 0 ? 1 : -1) * (2.2 + Math.random() * 1.8);
                tilt.vx += (Math.random() * 0.6 + 0.7) * 6 * (ny >= 0 ? 1 : -1);
                tilt.vy += (Math.random() * 0.6 + 0.7) * 6 * (nx >= 0 ? -1 : 1);
                addRipple(
                  o.u + nx * o.r * 0.7,
                  o.v + ny * o.r * 0.7,
                  0xffffff,
                  1.5,
                  0.6,
                );
                burst(
                  o.u + nx * o.r * 0.7,
                  o.v + ny * o.r * 0.7,
                  0.25,
                  0xffffff,
                  8,
                  1.4,
                );
                game.shake = Math.max(game.shake, 0.18);
                game.bumpCooldown = 0.25;
                if (hop.t < 0) hop.t = 0; // 乗り上げたらピョンピョン開始
                return true;
              }
            }
          }
          return false;
        }

        /* ================= 入力：ドラッグ／スワイプ ================= */
        var raycaster = new THREE.Raycaster();
        var dragging = false;
        var grabOffset = { u: 0, v: 0 };
        var keys = {};
        function pointerToUV(e) {
          var rect = renderer.domElement.getBoundingClientRect();
          var nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
          var ny = -((e.clientY - rect.top) / rect.height) * 2 + 1;
          raycaster.setFromCamera({ x: nx, y: ny }, camera);
          var hits = raycaster.intersectObject(ocean);
          if (hits.length) return { u: hits[0].point.x, v: -hits[0].point.z };
          var plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
          var pt = new THREE.Vector3();
          if (raycaster.ray.intersectPlane(plane, pt))
            return { u: pt.x, v: -pt.z };
          return null;
        }
        renderer.domElement.addEventListener("pointerdown", function (e) {
          if (game.state !== "playing") return;
          var uv = pointerToUV(e);
          if (!uv) return;
          dragging = true;
          grabOffset.u = japanTarget.u - uv.u;
          grabOffset.v = japanTarget.v - uv.v;
          renderer.domElement.setPointerCapture(e.pointerId);
        });
        renderer.domElement.addEventListener("pointermove", function (e) {
          if (!dragging || game.state !== "playing") return;
          var uv = pointerToUV(e);
          if (!uv) return;
          japanTarget.u = uv.u + grabOffset.u;
          japanTarget.v = uv.v + grabOffset.v;
          clampTarget();
        });
        function endDrag() {
          dragging = false;
        }
        renderer.domElement.addEventListener("pointerup", endDrag);
        renderer.domElement.addEventListener("pointercancel", endDrag);
        window.addEventListener("keydown", function (e) {
          keys[e.key.toLowerCase()] = true;
          if ((e.key === "r" || e.key === "R") && game.state === "gameover")
            startGame();
          if (
            (e.key === " " || e.code === "Space" || e.key === "Enter") &&
            game.state === "playing"
          ) {
            if (e.preventDefault) e.preventDefault();
            togglePause();
          }
        });
        var lastWheelToggle = 0;
        window.addEventListener(
          "wheel",
          function (e) {
            if (game.state !== "playing") return;
            if (e.preventDefault) e.preventDefault();
            var now = Date.now();
            if (now - lastWheelToggle < 350) return; // ホイールの連続発火を抑える
            lastWheelToggle = now;
            togglePause();
          },
          { passive: false },
        );
        window.addEventListener("keyup", function (e) {
          keys[e.key.toLowerCase()] = false;
        });

        /* ================= HUD・画面遷移 ================= */
        var scoreEl = document.getElementById("score");
        var timeEl = document.getElementById("time");
        var hpEl = document.getElementById("hp");
        var flashEl = document.getElementById("flash");
        var comboEl = document.getElementById("combo");
        var comboNumEl = document.getElementById("combo-num");
        var comboGaugeFillEl = document.getElementById("combo-gauge-fill");
        var popupEl = document.getElementById("popup");
        function comboMult() {
          return 1 + Math.min(Math.max(game.combo - 1, 0), 16) * 0.25;
        }
        function showPopup(text) {
          msgStats.popup += 1;
          popupEl.textContent = text;
          popupEl.classList.remove("show");
          void popupEl.offsetWidth;
          popupEl.classList.add("show");
        }
        var pauseEl = document.getElementById("paused");
        function togglePause() {
          if (game.state !== "playing") return;
          game.paused = !game.paused;
          pauseEl.style.display = game.paused ? "flex" : "none";
          duckBGM(game.paused);
        }
        var bannerEl = document.getElementById("banner");
        var msgStats = { banner: 0, popup: 0 };
        var seenMsg = {}; // イベント・アイテムのメッセージは初回だけ（リスタートしても引き継ぐ）
        function showBanner(text) {
          msgStats.banner += 1;
          bannerEl.textContent = text;
          bannerEl.classList.remove("show");
          void bannerEl.offsetWidth;
          bannerEl.classList.add("show");
        }
        function showBannerOnce(key, text) {
          if (seenMsg[key]) return;
          seenMsg[key] = true;
          showBanner(text);
        }
        function showPopupOnce(key, text) {
          if (seenMsg[key]) return;
          seenMsg[key] = true;
          showPopup(text);
        }
        function updateComboHUD() {
          if (game.combo >= 1 && game.comboTimer > 0) {
            comboEl.style.display = "block";
            comboNumEl.textContent = "×" + game.combo;
            // コンボ数が増えるほど数字が大きくなる
            comboNumEl.style.fontSize = Math.min(26 + (game.combo - 1) * 6, 68) + "px";
            comboGaugeFillEl.style.width = Math.max(0, (game.comboTimer / 4) * 100) + "%";
          } else {
            comboEl.style.display = "none";
          }
        }
        function drawHP() {
          var s = "";
          for (var i = 0; i < 3; i++)
            s += i < game.hp ? "♥" : '<span class="off">♥</span>';
          hpEl.innerHTML = s;
        }
        /* ================= 音（効果音とBGM） ================= */
        // 効果音は「隕石の着弾」と「ボム」だけ。BGMは、刻むベースのスリルと
        // 間（ま）のあるメロディの緩さを合わせた合成ループ。
        var actx = null,
          masterGain = null,
          bgmGain = null,
          seGain = null;
        var soundOn = true;
        var volumeSE = 0.8,
          volumeBGM = 0.7;
        try {
          soundOn = localStorage.getItem("japan2000-sound") !== "off";
          var oldVol = parseFloat(localStorage.getItem("japan2000-volume"));
          var savedSE = parseFloat(localStorage.getItem("japan2000-volume-se"));
          var savedBGM = parseFloat(localStorage.getItem("japan2000-volume-bgm"));
          if (!isNaN(oldVol)) {
            volumeSE = Math.min(1, Math.max(0, oldVol));
            volumeBGM = volumeSE;
          }
          if (!isNaN(savedSE)) volumeSE = Math.min(1, Math.max(0, savedSE));
          if (!isNaN(savedBGM)) volumeBGM = Math.min(1, Math.max(0, savedBGM));
        } catch (e) {}
        var bgmDucked = false;
        function bgmBaseGain() {
          return 0.6 * volumeBGM;
        }
        function applyVolume() {
          if (masterGain) masterGain.gain.value = soundOn ? 0.9 : 0;
          if (seGain) seGain.gain.value = volumeSE;
          if (bgmGain)
            bgmGain.gain.value = bgmBaseGain() * (bgmDucked ? 0.28 : 1);
        }
        var seCount = 0,
          lastImpactAt = 0,
          _noiseBuf = null;
        var bgmOn = false,
          bgmTimer = null,
          bgmStep = 0,
          bgmNextTime = 0;
        function ensureAudio() {
          if (actx) {
            if (actx.state === "suspended") actx.resume();
            return;
          }
          var AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return;
          actx = new AC();
          masterGain = actx.createGain();
          masterGain.gain.value = soundOn ? 0.9 : 0;
          masterGain.connect(actx.destination);
          bgmGain = actx.createGain();
          bgmGain.gain.value = bgmBaseGain();
          bgmGain.connect(masterGain);
          seGain = actx.createGain();
          seGain.gain.value = volumeSE;
          seGain.connect(masterGain);
        }
        function noiseBuffer() {
          if (_noiseBuf) return _noiseBuf;
          var len = actx.sampleRate;
          _noiseBuf = actx.createBuffer(1, len, actx.sampleRate);
          var d = _noiseBuf.getChannelData(0);
          for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
          return _noiseBuf;
        }
        function seImpact(r, giant) {
          seCount++;
          if (!actx || !soundOn) return;
          var now = actx.currentTime;
          if (now - lastImpactAt < 0.04) return; // 同時多発でうるさくならないよう間引く
          lastImpactAt = now;
          var size = giant ? 1 : Math.min(1, (r || 0.28) / 0.46);
          // ドンッという低い衝撃（大きい隕石ほど低く大きく）
          var osc = actx.createOscillator(),
            g = actx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(125 - size * 55, now);
          osc.frequency.exponentialRampToValueAtTime(34, now + 0.25 + size * 0.2);
          g.gain.setValueAtTime(0.1 + size * 0.34, now);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.3 + size * 0.35);
          osc.connect(g);
          g.connect(seGain);
          osc.start(now);
          osc.stop(now + 0.75);
          // ザッという破片のノイズ
          var src = actx.createBufferSource();
          src.buffer = noiseBuffer();
          var f = actx.createBiquadFilter();
          f.type = "lowpass";
          f.frequency.value = 450 + size * 950;
          var ng = actx.createGain();
          ng.gain.setValueAtTime(0.04 + size * 0.15, now);
          ng.gain.exponentialRampToValueAtTime(0.001, now + 0.16 + size * 0.25);
          src.connect(f);
          f.connect(ng);
          ng.connect(seGain);
          src.start(now);
          src.stop(now + 0.6);
        }
        function seBomb() {
          seCount++;
          if (!actx || !soundOn) return;
          var now = actx.currentTime;
          // 大きな爆発：広がるノイズ＋サブのうなり
          var src = actx.createBufferSource();
          src.buffer = noiseBuffer();
          src.loop = true;
          var f = actx.createBiquadFilter();
          f.type = "lowpass";
          f.frequency.setValueAtTime(3200, now);
          f.frequency.exponentialRampToValueAtTime(90, now + 0.85);
          var ng = actx.createGain();
          ng.gain.setValueAtTime(0.5, now);
          ng.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
          src.connect(f);
          f.connect(ng);
          ng.connect(seGain);
          src.start(now);
          src.stop(now + 1.0);
          var osc = actx.createOscillator(),
            g = actx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(95, now);
          osc.frequency.exponentialRampToValueAtTime(28, now + 0.8);
          g.gain.setValueAtTime(0.5, now);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
          osc.connect(g);
          g.connect(seGain);
          osc.start(now);
          osc.stop(now + 1.0);
        }
        function seBubble(intensity) {
          // ボコッという泡の音（沈むとき用）。intensity 0..1 で大きさと低さが変わる
          seCount++;
          if (!actx || !soundOn) return;
          var now = actx.currentTime;
          var base = 340 - intensity * 150 + Math.random() * 120;
          var osc = actx.createOscillator(),
            g = actx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(base, now);
          osc.frequency.exponentialRampToValueAtTime(base * 0.35, now + 0.14);
          var vol = 0.03 + intensity * 0.1;
          g.gain.setValueAtTime(0.0001, now);
          g.gain.exponentialRampToValueAtTime(vol, now + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
          osc.connect(g);
          g.connect(seGain);
          osc.start(now);
          osc.stop(now + 0.22);
        }
        // --- BGM（116BPM、48小節＝約99秒のメロディでループ） ---
        var BGM_BPM = 116;
        var BGM_CHORD_DEF = {
          Am: { root: 45, pad: [57, 60, 64] },
          F: { root: 41, pad: [53, 57, 60] },
          C: { root: 48, pad: [55, 60, 64] },
          E: { root: 40, pad: [52, 56, 59] }, // 緊張感
          Dm: { root: 38, pad: [50, 53, 57] },
          G: { root: 43, pad: [55, 59, 62] },
        };
        var BGM_PROG = [
          "Am", "F", "C", "E", "Am", "F", "C", "E",
          "Am", "F", "C", "E", "Am", "F", "C", "E",
          "Dm", "G", "C", "Am", "Dm", "E", "Am", "E",
          "Am", "F", "C", "E", "Am", "F", "C", "E",
          "F", "G", "Am", "Am", "F", "G", "E", "E",
          "Am", "F", "C", "E", "Am", "F", "C", "E",
        ];
        var BGM_BASS = [0, 0, 12, 0, 0, 10, 12, 0]; // 8分音符の刻み（スリル）
        // メロディ：小節ごとに [16分ステップ, MIDIノート]。間を空けて緩く。
        var BGM_MEL_BARS = [
          [[0, 76], [6, 72], [10, 69]],
          [[0, 69], [6, 72], [10, 77], [14, 76]],
          [[0, 76], [6, 74], [10, 72]],
          [[0, 71], [6, 68], [10, 71], [14, 76]],
          [[0, 81], [6, 79], [10, 76]],
          [[0, 77], [6, 76], [10, 72]],
          [[0, 74], [6, 76], [10, 79]],
          [[0, 76], [6, 74], [10, 71], [14, 68]],
          [[0, 76], [3, 79], [8, 81], [12, 79]],
          [[0, 77], [6, 81], [10, 77]],
          [[0, 79], [6, 76], [10, 74]],
          [[0, 71], [6, 76], [12, 74]],
          [[0, 72], [6, 76], [10, 69]],
          [[0, 69], [6, 72], [10, 77]],
          [[0, 76], [6, 79], [10, 76], [14, 74]],
          [[0, 71], [8, 68], [12, 71]],
          [[0, 74], [6, 77], [10, 81]],
          [[0, 79], [6, 74], [10, 71]],
          [[0, 72], [6, 76], [10, 79]],
          [[0, 81], [6, 79], [10, 76]],
          [[0, 77], [6, 74], [10, 69]],
          [[0, 68], [6, 71], [10, 76]],
          [[0, 76], [6, 72], [10, 69]],
          [[0, 71], [6, 74], [10, 68]],
          [[0, 76], [6, 72], [10, 69]],
          [[0, 69], [6, 72], [10, 77], [14, 76]],
          [[0, 76], [6, 74], [10, 72]],
          [[0, 74], [6, 71], [10, 68]],
          [[0, 69], [6, 72], [10, 76]],
          [[0, 77], [6, 76], [10, 72], [14, 69]],
          [[0, 72], [6, 74], [10, 76]],
          [[0, 71], [6, 68], [12, 76]],
          [[0, 77], [6, 81], [10, 77]],
          [[0, 79], [6, 74], [10, 79]],
          [[0, 81], [6, 76], [10, 72]],
          [[0, 69], [6, 76], [10, 81]],
          [[0, 72], [6, 77], [10, 81]],
          [[0, 79], [6, 76], [10, 74]],
          [[0, 71], [6, 76], [10, 74]],
          [[0, 68], [6, 71], [12, 76]],
          [[0, 76], [6, 72], [10, 69]],
          [[0, 69], [6, 72], [10, 77], [14, 76]],
          [[0, 76], [6, 74], [10, 72]],
          [[0, 71], [6, 68], [10, 71], [14, 76]],
          [[0, 81], [6, 79], [10, 76]],
          [[0, 77], [6, 72], [10, 69]],
          [[0, 76], [6, 74], [10, 72]],
          [[0, 71], [6, 68], [10, 69]],
        ];
        var BGM_BARS = BGM_PROG.length;
        var BGM_LOOP_SEC = BGM_BARS * 16 * (60 / BGM_BPM / 4);
        function midiHz(m) {
          return 440 * Math.pow(2, (m - 69) / 12);
        }
        function bgmNote(midi, at, dur, vol, type, dest) {
          var o = actx.createOscillator(),
            g = actx.createGain();
          o.type = type || "triangle";
          o.frequency.value = midiHz(midi);
          g.gain.setValueAtTime(0.0001, at);
          g.gain.exponentialRampToValueAtTime(vol, at + 0.012);
          g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
          o.connect(g);
          g.connect(dest || bgmGain);
          o.start(at);
          o.stop(at + dur + 0.05);
        }
        function bgmTick(at, vol, freq) {
          var src = actx.createBufferSource();
          src.buffer = noiseBuffer();
          var f = actx.createBiquadFilter();
          f.type = "highpass";
          f.frequency.value = freq || 6500;
          var g = actx.createGain();
          g.gain.setValueAtTime(vol, at);
          g.gain.exponentialRampToValueAtTime(0.0001, at + 0.045);
          src.connect(f);
          f.connect(g);
          g.connect(bgmGain);
          src.start(at);
          src.stop(at + 0.08);
        }
        function scheduleBGM() {
          var stepDur = 60 / BGM_BPM / 4; // 16分音符
          while (bgmNextTime < actx.currentTime + 0.28) {
            var step = bgmStep % (BGM_BARS * 16);
            var bar = Math.floor(step / 16);
            var chord = BGM_CHORD_DEF[BGM_PROG[bar]];
            // 緩さ：裏拍を少し遅らせるスウィング
            var at = bgmNextTime + (step % 2 === 1 ? stepDur * 0.14 : 0);
            if (step % 16 === 0) {
              // 小節頭のパッド
              chord.pad.forEach(function (m) {
                bgmNote(m, at, stepDur * 16, 0.035, "sine");
              });
            }
            if (step % 2 === 0) {
              // 刻むベース（スリル）
              var off = BGM_BASS[(step / 2) % 8];
              bgmNote(chord.root + off, at, stepDur * 1.9, 0.15, "triangle");
            }
            if (step % 16 === 0 || step % 16 === 8) {
              // キック
              var o = actx.createOscillator(),
                g = actx.createGain();
              o.type = "sine";
              o.frequency.setValueAtTime(120, at);
              o.frequency.exponentialRampToValueAtTime(45, at + 0.12);
              g.gain.setValueAtTime(0.16, at);
              g.gain.exponentialRampToValueAtTime(0.0001, at + 0.16);
              o.connect(g);
              g.connect(bgmGain);
              o.start(at);
              o.stop(at + 0.2);
            }
            if (step % 4 === 2) bgmTick(at, 0.028); // ハット
            var melBar = BGM_MEL_BARS[bar] || [];
            for (var mi = 0; mi < melBar.length; mi++) {
              if (melBar[mi][0] === step % 16)
                bgmNote(melBar[mi][1], at, 0.55, 0.11, "triangle");
            }
            bgmStep++;
            bgmNextTime += stepDur;
          }
        }
        function startBGM() {
          if (!actx || bgmOn) return;
          bgmOn = true;
          bgmStep = 0;
          bgmNextTime = actx.currentTime + 0.06;
          scheduleBGM();
          bgmTimer = setInterval(scheduleBGM, 90);
        }
        function stopBGM() {
          bgmOn = false;
          if (bgmTimer) clearInterval(bgmTimer);
          bgmTimer = null;
        }
        function duckBGM(duck) {
          bgmDucked = duck;
          if (!actx || !bgmGain) return;
          bgmGain.gain.cancelScheduledValues(actx.currentTime);
          bgmGain.gain.linearRampToValueAtTime(
            bgmBaseGain() * (duck ? 0.28 : 1),
            actx.currentTime + 0.25,
          );
        }
        var soundBtn = document.getElementById("sound-btn");
        function drawSoundBtn() {
          if (soundBtn) soundBtn.textContent = soundOn ? "🔊" : "🔇";
        }
        if (soundBtn) {
          soundBtn.addEventListener("click", function () {
            soundOn = !soundOn;
            try {
              localStorage.setItem("japan2000-sound", soundOn ? "on" : "off");
            } catch (e) {}
            ensureAudio();
            applyVolume();
            drawSoundBtn();
          });
          drawSoundBtn();
        }
        // タイトル画面と一時停止中のボリュームバー（BGM／効果音を別々に、連動・保存つき）
        function wireVolSliders(ids, get, set, storageKey, preview) {
          var sliders = ids.map(function (id) {
            return document.getElementById(id);
          });
          sliders.forEach(function (slider) {
            if (!slider) return;
            slider.value = Math.round(get() * 100);
            slider.addEventListener("input", function () {
              set(Math.min(1, Math.max(0, slider.value / 100)));
              sliders.forEach(function (s) {
                if (s && s !== slider) s.value = slider.value;
              });
              try {
                localStorage.setItem(storageKey, String(get()));
              } catch (e) {}
              ensureAudio();
              applyVolume();
            });
            slider.addEventListener("change", function () {
              ensureAudio();
              if (soundOn && get() > 0) preview();
            });
          });
        }
        wireVolSliders(
          ["vol-bgm-title", "vol-bgm-pause"],
          function () { return volumeBGM; },
          function (v) { volumeBGM = v; },
          "japan2000-volume-bgm",
          function () {
            if (actx) bgmNote(76, actx.currentTime, 0.55, 0.11, "triangle");
          },
        );
        wireVolSliders(
          ["vol-se-title", "vol-se-pause"],
          function () { return volumeSE; },
          function (v) { volumeSE = v; },
          "japan2000-volume-se",
          function () { seImpact(0.28, false); },
        );

        function startGame() {
          meteors.slice().forEach(removeMeteor);
          drifters.forEach(function (d) {
            scene.remove(d.grp);
          });
          drifters.length = 0;
          particles.forEach(function (p) {
            scene.remove(p.mesh);
          });
          particles = [];
          ripples.forEach(function (r) {
            scene.remove(r.grp);
          });
          ripples.length = 0;
          spots.forEach(function (s) {
            scene.remove(s.grp);
          });
          spots.length = 0;
          game.state = "playing";
          game.score = 0;
          game.dodged = 0;
          game.hp = 3;
          game.time = 0;
          game.spawnTimer = 0.4;
          game.invincible = 0;
          game.shake = 0;
          game.bumpCooldown = 0;
          game.nextDrift = 34;
          game.bonus = 0;
          game.combo = 0;
          game.comboTimer = 0;
          game.nearMiss = 0;
          game.showerT = 40;
          game.showerUntil = 0;
          game.showerPattern = null;
          game.giantT = 70;
          game.floatT = 0;
          game.quakeShown = false;
          game.paused = false;
          pauseEl.style.display = "none";
          items.forEach(function (it) { scene.remove(it.grp); });
          items.length = 0;
          game.lost = [];
          game.overT = 0;
          game.sinkY = 0;
          game.escapeY = 0;
          sinkAnims.length = 0;
          Object.keys(blockGroups).forEach(function (n) {
            blockGroups[n].visible = true;
            blockGroups[n].position.z = 0;
          });
          comboEl.style.display = "none";
          japanUV.u = HOME.u;
          japanUV.v = HOME.v;
          japanVel.u = 0;
          japanVel.v = 0;
          japanTarget.u = HOME.u;
          japanTarget.v = HOME.v;
          spin.angle = 0;
          spin.vel = 0;
          tilt.x = 0;
          tilt.y = 0;
          tilt.vx = 0;
          tilt.vy = 0;
          document.getElementById("title").style.display = "none";
          document.getElementById("gameover").style.display = "none";
          document.getElementById("clear").style.display = "none";
          drawHP();
          showBanner("⚠️ 日本を動かせ！");
          ensureAudio();
          startBGM();
        }
        function gameOver() {
          // まず日本をアップで映しながら沈んでいく演出（BGMは止めて、沈む音だけに）
          game.state = "sinking";
          game.overT = 0;
          game.sinkY = 0;
          stopBGM();
        }
        function backToTitle() {
          stopBGM();
          meteors.slice().forEach(removeMeteor);
          drifters.forEach(function (d) {
            scene.remove(d.grp);
          });
          drifters.length = 0;
          items.forEach(function (it) { scene.remove(it.grp); });
          items.length = 0;
          ripples.forEach(function (r) {
            scene.remove(r.grp);
          });
          ripples.length = 0;
          spots.forEach(function (s) {
            scene.remove(s.grp);
          });
          spots.length = 0;
          game.state = "title";
          game.paused = false;
          pauseEl.style.display = "none";
          game.hp = 3;
          game.lost = [];
          game.overT = 0;
          game.sinkY = 0;
          game.escapeY = 0;
          game.combo = 0;
          game.comboTimer = 0;
          sinkAnims.length = 0;
          Object.keys(blockGroups).forEach(function (n) {
            blockGroups[n].visible = true;
            blockGroups[n].position.z = 0;
          });
          comboEl.style.display = "none";
          japanUV.u = HOME.u;
          japanUV.v = HOME.v;
          japanVel.u = 0;
          japanVel.v = 0;
          japanTarget.u = HOME.u;
          japanTarget.v = HOME.v;
          spin.angle = 0;
          spin.vel = 0;
          tilt.x = 0;
          tilt.y = 0;
          tilt.vx = 0;
          tilt.vy = 0;
          drawHP();
          document.getElementById("gameover").style.display = "none";
          document.getElementById("clear").style.display = "none";
          document.getElementById("title").style.display = "flex";
        }
        function startEscape() {
          // 2000秒生き残ったら、日本が宇宙へ飛び出して助かる
          game.state = "escape";
          game.overT = 0;
          game.escapeY = 0;
          showBanner("🚀 日本が宇宙へ！");
        }
        function showClear() {
          game.state = "clear";
          stopBGM();
          document.getElementById("clear-score").textContent =
            "スコア " + game.score;
          document.getElementById("clear-detail").innerHTML =
            "よけた隕石：" +
            game.dodged +
            "個　／　スレスレ：" +
            game.nearMiss +
            "回<br>2000秒生き残って、日本は宇宙へ脱出した！";
          document.getElementById("clear").style.display = "flex";
        }
        function showGameOver() {
          game.state = "gameover";
          stopBGM();
          document.getElementById("final-score").textContent =
            "スコア " + game.score;
          document.getElementById("final-detail").innerHTML =
            "よけた隕石：" +
            game.dodged +
            "個　／　スレスレ：" +
            game.nearMiss +
            "回<br>持ちこたえた時間：" +
            game.time.toFixed(1) +
            "秒<br>もう一度ドラッグで日本を守ろう！";
          document.getElementById("gameover").style.display = "flex";
        }
        document
          .getElementById("start-btn")
          .addEventListener("click", startGame);
        document
          .getElementById("retry-btn")
          .addEventListener("click", startGame);
        document
          .getElementById("clear-btn")
          .addEventListener("click", startGame);
        document
          .getElementById("title-btn-over")
          .addEventListener("click", backToTitle);
        document
          .getElementById("title-btn-clear")
          .addEventListener("click", backToTitle);

        /* ================= 昼夜の色適用 ================= */
        var COL_DAY = {
          ocean: new THREE.Color(0xffffff),
          cont: new THREE.Color(0x1d8a3e),
          japan: new THREE.Color(0x58b84c),
          sand: new THREE.Color(0xf2e3ae),
        };
        var COL_NIGHT = {
          ocean: new THREE.Color(0x46688c),
          cont: new THREE.Color(0x0e4a24),
          japan: new THREE.Color(0x27512a),
          sand: new THREE.Color(0x8a7d5c),
        };
        var skyRedrawTimer = 0;
        var SHOWER_OCEAN = new THREE.Color(0x51459c);
        var SHOWER_BG = new THREE.Color(0x6a4a9e);
        var showerTint = 0; // 流星群の紫みの強さ（0→1へゆっくり）
        var dispF = -1; // 実際に表示している明るさ（目標へゆっくり寄せて、色がパッと変わらないようにする）
        function applyDayNight(dt) {
          DN.t = (DN.t + dt / DN.period) % 1;
          skyRedrawTimer -= dt;
          var st = null;
          if (skyRedrawTimer <= 0) {
            skyRedrawTimer = 0.25;
            st = drawSky();
          } else st = skyState(DN.t);
          if (dispF < 0) dispF = st.f;
          dispF += (st.f - dispF) * Math.min(1, dt * 2.0);
          var f = dispF;
          oceanMat.color.copy(COL_NIGHT.ocean).lerp(COL_DAY.ocean, f);
          CONTINENT_MAT.color.copy(COL_NIGHT.cont).lerp(COL_DAY.cont, f);
          SAND_MAT.color.copy(COL_NIGHT.sand).lerp(COL_DAY.sand, f);
          japanMats.forEach(function (m) {
            if (m.color) m.color.copy(COL_NIGHT.japan).lerp(COL_DAY.japan, f);
          });
          ambient.intensity = 0.5 + 0.55 * f;
          sunLight.intensity = 0.12 + 0.43 * f;
          skyClouds.forEach(function (c) {
            c.mesh.material.opacity = 0.15 + 0.7 * f;
          });
          scene.background.copy(st.hor).lerp(st.top, 0.4);
          return st;
        }

        /* ================= メインループ ================= */
        var clock = new THREE.Clock();
        var _qSpin = new THREE.Quaternion(),
          _qTilt = new THREE.Quaternion(),
          _e = new THREE.Euler();
        function animate() {
          requestAnimationFrame(animate);
          var dt = Math.min(clock.getDelta(), 0.05);
          var t = clock.elapsedTime;
          if (game.paused) {
            renderer.render(scene, camera);
            return;
          }
          timeAll += dt;

          // 終了演出：沈没（ゲームオーバー前）と脱出（クリア前）
          if (game.state === "sinking") {
            // カメラがアップになるまでは沈まず波紋だけ。その0.5秒後から3.5秒かけて沈む
            game.overT += dt;
            var SINK_DELAY = 1.5,
              SINK_DUR = 3.5;
            sinkSplashTimer -= dt;
            // ボコボコと沈む音（波紋の間はまばらに、沈み始めると密に大きく）
            sinkBubbleTimer -= dt;
            if (sinkBubbleTimer <= 0) {
              var sinkPhase =
                game.overT < SINK_DELAY
                  ? 0.15
                  : Math.min(1, (game.overT - SINK_DELAY) / SINK_DUR);
              sinkBubbleTimer =
                game.overT < SINK_DELAY
                  ? 0.3 + Math.random() * 0.3
                  : 0.07 + Math.random() * 0.16;
              seBubble(sinkPhase);
              if (sinkPhase > 0.5 && Math.random() < 0.5)
                seBubble(sinkPhase * 0.7);
            }
            if (game.overT < SINK_DELAY) {
              game.sinkY = 0;
              if (sinkSplashTimer <= 0) {
                sinkSplashTimer = 0.35;
                addRipple(
                  japanUV.u + (Math.random() - 0.5) * 1.2,
                  japanUV.v + (Math.random() - 0.5) * 1.2,
                  0xffffff,
                  1.8,
                  0.9,
                );
              }
            } else {
              var sinkProg = Math.min(1, (game.overT - SINK_DELAY) / SINK_DUR);
              game.sinkY = -1.7 * sinkProg;
              if (sinkSplashTimer <= 0) {
                sinkSplashTimer = 0.16;
                var sox = (Math.random() - 0.5) * 1.5,
                  sov = (Math.random() - 0.5) * 1.5;
                burst(japanUV.u + sox, japanUV.v + sov, 0.25, 0xffffff, 7, 2.0);
                burst(japanUV.u + sox, japanUV.v + sov, 0.25, 0xbfe8ff, 5, 1.5);
                if (Math.random() < 0.4)
                  addRipple(japanUV.u + sox, japanUV.v + sov, 0xffffff, 1.6, 0.8);
              }
            }
            if (game.overT >= SINK_DELAY + SINK_DUR + 0.3) showGameOver();
          }
          if (game.state === "escape") {
            game.overT += dt;
            game.escapeY = game.overT * 0.8 + game.overT * game.overT * 1.5;
            if (Math.random() < 0.5)
              burst(japanUV.u, japanUV.v, 0.4, 0x9beaff, 3, 1.2);
            if (game.overT >= 3.2) showClear();
          }
          // 島が沈んでいくアニメーション（ゆっくり：約1.8秒）
          for (var sa = sinkAnims.length - 1; sa >= 0; sa--) {
            var san = sinkAnims[sa];
            san.t += dt;
            var bgx = blockGroups[san.name];
            if (bgx) {
              bgx.position.z = -0.85 * Math.min(1, san.t / 1.8);
              if (san.t >= 1.8) bgx.visible = false;
            }
            if (san.t >= 1.85) sinkAnims.splice(sa, 1);
          }

          var skyNow = applyDayNight(dt);
          // 流星群のあいだは海と空が紫がかって見える（色はゆっくり寄せてパッと変えない）
          showerTint +=
            ((game.time < game.showerUntil ? 1 : 0) - showerTint) *
            Math.min(1, dt * 1.8);
          if (showerTint > 0.01) {
            oceanMat.color.lerp(SHOWER_OCEAN, 0.35 * showerTint);
            scene.background.lerp(SHOWER_BG, 0.4 * showerTint);
          }
          // 地殻変動：大陸の見た目を中央へ寄せる
          var lshNow = landShift();
          landGroups.forEach(function (lg) {
            lg.grp.position.x = lg.cx < 0 ? lshNow : -lshNow;
          });
          if (rockGrp) rockGrp.position.x = -1.8 + lshNow;
          skyClouds.forEach(function (c) {
            c.mesh.position.x += c.speed * dt;
            if (c.mesh.position.x > 38) c.mesh.position.x = -38;
          });

          if (game.state === "playing") {
            game.time += dt;
            if (game.time >= 2000) startEscape(); // 2000秒で脱出・クリア
            game.score = game.dodged * 10 + game.bonus + Math.floor(game.time);
            if (game.comboTimer > 0) {
              game.comboTimer -= dt;
              if (game.comboTimer <= 0) game.combo = 0;
            }
            if (game.floatT > 0) game.floatT -= dt;
            updateComboHUD();
            if (game.invincible > 0) game.invincible -= dt;
            if (game.bumpCooldown > 0) game.bumpCooldown -= dt;

            var kv = 7 * dt;
            if (keys["arrowleft"] || keys["a"]) japanTarget.u -= kv;
            if (keys["arrowright"] || keys["d"]) japanTarget.u += kv;
            if (keys["arrowup"] || keys["w"]) japanTarget.v += kv;
            if (keys["arrowdown"] || keys["s"]) japanTarget.v -= kv;
            clampTarget();

            // 後半の変化：流星群イベント（初回40秒〜、以降は1分±30秒ごと）
            var showerOn = game.time < game.showerUntil;
            if (game.time >= game.showerT && !showerOn) {
              startShower();
              showerOn = true;
            }
            // 500秒〜：地殻変動の開始を一度だけ知らせる
            if (game.time >= 500 && !game.quakeShown) {
              game.quakeShown = true;
              showBannerOnce("quake", "🌋 地殻変動！大陸が迫ってくる！");
            }
            // 後半の変化：巨大隕石（初回70秒〜、以降は1分±30秒ごと）
            if (game.time >= game.giantT) {
              spawnMeteor({ giant: true });
              game.giantT = game.time + 30 + Math.random() * 60;
              showBannerOnce("giant", "⚠️ 巨大隕石接近！");
            }

            if (game.time >= 2) {
              // 最初の2秒は隕石なし
              game.spawnTimer -= dt;
              if (game.spawnTimer <= 0) {
                var giantRain = showerOn && game.showerPattern && game.showerPattern.kind === "giantRain";
                if (giantRain) {
                  // 巨大隕石がランダムな位置に約30個（追尾なし）
                  spawnMeteor({ giant: true, noHome: true, pos: { u: (Math.random() - 0.5) * 21.6, v: (Math.random() - 0.5) * 12.4 } });
                  game.spawnTimer = 0.3 + Math.random() * 0.12;
                } else {
                  spawnMeteor(showerOn ? { pos: showerPos() } : null);
                  var extraChance =
                    game.time > 90 ? 0.45 : game.time > 45 ? 0.25 : 0;
                  if (showerOn) extraChance += 0.3;
                  if (Math.random() < extraChance) spawnMeteor(showerOn ? { pos: showerPos() } : null);
                  var iv = spawnInterval() * (0.7 + Math.random() * 0.6);
                  if (showerOn) iv *= 0.45;
                  game.spawnTimer = iv;
                }
              }
            }
            if (game.time >= 30 && game.time >= game.nextDrift) {
              spawnDrifter();
              game.nextDrift = game.time + 7 + Math.random() * 6;
            }
            scoreEl.textContent = game.score;
            timeEl.textContent = game.time.toFixed(1);
          }

          /* --- 日本の滑走物理 --- */
          var SPRING = 30,
            DAMP = 6.5;
          japanVel.u +=
            ((japanTarget.u - japanUV.u) * SPRING - japanVel.u * DAMP) * dt;
          japanVel.v +=
            ((japanTarget.v - japanUV.v) * SPRING - japanVel.v * DAMP) * dt;
          japanUV.u += japanVel.u * dt;
          japanUV.v += japanVel.v * dt;
          if (japanUV.u < BOUNDS.uMin) {
            japanUV.u = BOUNDS.uMin;
            japanVel.u = Math.abs(japanVel.u) * 0.45;
          }
          if (japanUV.u > BOUNDS.uMax) {
            japanUV.u = BOUNDS.uMax;
            japanVel.u = -Math.abs(japanVel.u) * 0.45;
          }
          if (japanUV.v < BOUNDS.vMin) {
            japanUV.v = BOUNDS.vMin;
            japanVel.v = Math.abs(japanVel.v) * 0.45;
          }
          if (japanUV.v > BOUNDS.vMax) {
            japanUV.v = BOUNDS.vMax;
            japanVel.v = -Math.abs(japanVel.v) * 0.45;
          }

          if (game.state === "playing") collideObstacles();

          spin.angle += spin.vel * dt;
          spin.vel *= Math.exp(-2.2 * dt);
          if (Math.abs(spin.vel) < 0.01) spin.vel = 0;
          var TK = 55,
            TC = 7;
          tilt.vx += (-tilt.x * TK - tilt.vx * TC) * dt;
          tilt.vy += (-tilt.y * TK - tilt.vy * TC) * dt;
          tilt.x += tilt.vx * dt;
          tilt.y += tilt.vy * dt;

          var speed = Math.hypot(japanVel.u, japanVel.v);
          var hopY = 0;
          if (hop.t >= 0) {
            hop.t += dt;
            if (hop.t >= 1.05) hop.t = -1;
            else
              hopY =
                Math.abs(Math.sin(hop.t * Math.PI * 3)) *
                0.38 *
                (1 - hop.t / 1.05);
          }
          japanLift += ((game.floatT > 0 ? 0.55 : 0) - japanLift) * Math.min(1, dt * 3.5);
          var bob = 0.1 + Math.sin(t * 2.2 + japanUV.u * 0.8) * 0.025 + hopY + japanLift + game.sinkY + game.escapeY;
          japan.position.set(japanUV.u, bob, -japanUV.v);
          // 無敵＆浮上中は日本が光る（切れそうになると点滅）
          var shieldOn = game.floatT > 0;
          var shieldBlink = shieldOn && game.floatT < 1.5 && Math.sin(t * 16) < 0;
          shieldHalo.visible = shieldOn && !shieldBlink;
          if (shieldHalo.visible) {
            shieldHalo.position.set(japanUV.u, bob + 0.22, -japanUV.v);
            var hs = 1 + Math.sin(t * 5) * 0.05;
            shieldHalo.scale.set(hs, hs * 0.62, hs);
          }
          japanMats.forEach(function (mm) {
            if (mm.emissive) {
              mm.emissive.setHex(shieldOn && !shieldBlink ? 0x2fb9d8 : 0x000000);
              mm.emissiveIntensity = shieldOn ? 0.5 : 0;
            }
          });
          if (shieldOn && timeAll >= nextSparkle) {
            burst(japanUV.u, japanUV.v, 0.75, 0x9beaff, 3, 0.9);
            nextSparkle = timeAll + 0.14;
          }
          _qSpin.setFromAxisAngle(new THREE.Vector3(0, 0, 1), spin.angle);
          var bankX =
            THREE.MathUtils.clamp(japanVel.v * 0.028, -0.3, 0.3) +
            Math.sin(t * 1.7) * 0.015 +
            tilt.x * 0.12;
          var bankY =
            THREE.MathUtils.clamp(-japanVel.u * 0.028, -0.3, 0.3) +
            Math.cos(t * 1.3) * 0.015 +
            tilt.y * 0.12;
          _qTilt.setFromEuler(
            _e.set(
              THREE.MathUtils.clamp(bankX, -0.85, 0.85),
              THREE.MathUtils.clamp(bankY, -0.85, 0.85),
              0,
            ),
          );
          japan.quaternion.copy(FLAT).multiply(_qSpin).multiply(_qTilt);
          var blink =
            game.invincible > 0 ? (Math.sin(t * 30) > 0 ? 0.35 : 1) : 1;
          japanMats.forEach(function (m) {
            m.transparent = blink < 1;
            m.opacity = blink;
          });

          if (game.state === "playing" && speed > 3) {
            game.rippleTimer -= dt;
            if (game.rippleTimer <= 0) {
              game.rippleTimer = 0.13;
              addRipple(
                japanUV.u - (japanVel.u / speed) * 0.55,
                japanUV.v - (japanVel.v / speed) * 0.55,
                0xffffff,
                0.55,
                0.7,
              );
            }
          }

          /* --- 隕石の更新 --- */
          for (var i = meteors.length - 1; i >= 0; i--) {
            var m = meteors[i];
            m.h -= m.speed * dt;
            // 巨大隕石は最後まで日本をゆっくり追尾する（流星群の巨大隕石は追尾しない）
            if (m.giant && !m.noHome) {
              var tx = japanUV.u - m.u, ty = japanUV.v - m.v;
              var td = Math.hypot(tx, ty);
              if (td > 0.05) {
                var tr = Math.min(1.15 * dt, td);
                m.u += (tx / td) * tr;
                m.v += (ty / td) * tr;
              }
            }
            m.u += m.du * dt;
            m.v += m.dv * dt;
            m.rock.rotation.x += m.spin * dt;
            m.rock.rotation.y += m.spin * 0.7 * dt;
            m.grp.position.set(m.u, m.h, -m.v);
            var progress = THREE.MathUtils.clamp(1 - m.h / m.h0, 0, 1);
            m.marker.position.set(m.u, 0.04, -m.v);
            m.fill.scale.setScalar(Math.max(progress, 0.02));
            m.fill.material.opacity = 0.25 + progress * 0.45;
            var pulse = 1 + Math.sin(t * 6) * 0.04 + progress * 0.1;
            m.ring.scale.setScalar(pulse);

            if (
              m.h <= 0.4 &&
              game.state === "playing" &&
              game.invincible <= 0
            ) {
              var hitDone = false;
              var circles = japanCirclesWorld();
              for (var j = 0; j < circles.length; j++) {
                var c = circles[j];
                var du = m.u - c.u,
                  dv = m.v - c.v;
                if (du * du + dv * dv < Math.pow(m.r + c.r * 0.88, 2)) {
                  seImpact(m.r, m.giant);
                  burst(m.u, m.v, 0.35, 0xff5030, 16, 2.4);
                  burst(m.u, m.v, 0.35, 0xffc23d, 10, 1.7);
                  addRipple(m.u, m.v, 0xff7b2e, 1.6, 0.7);
                  removeMeteor(m);
                  game.hp -= m.giant ? 2 : 1;
                  game.combo = 0;
                  game.comboTimer = 0;
                  drawHP();
                  game.invincible = 1.2;
                  game.shake = m.giant ? 0.85 : 0.45;
                  game.flashT = 0.5;
                  if (game.hp <= 0) gameOver();
                  else loseIsland(); // ライフを1つ失うたびに島が1つ沈む
                  hitDone = true;
                  break;
                }
              }
              if (hitDone) continue;
            }
            if (m.h <= 0) {
              seImpact(m.r, m.giant);
              var landName = isLand(m.u, m.v);
              if (landName) {
                // 大陸に着弾：その場所が茶色くなる（沈まない）
                scorchSpot(m.u, m.v, m.markerR * 0.95);
                burst(m.u, m.v, 0.3, 0xff7b2e, 10, 1.6);
                burst(m.u, m.v, 0.3, 0x554433, 8, 1.2);
              } else {
                burst(m.u, m.v, 0.15, 0xffa63d, 7, 1.2);
                burst(m.u, m.v, 0.15, 0xffffff, 9, 1.4);
                addRipple(m.u, m.v, 0xffffff, 1.8, 0.8);
                addRipple(m.u, m.v, 0xff7b2e, 1.0, 0.6);
              }
              if (game.state === "playing") {
                game.dodged += 1;
                if (m.giant) {
                  game.bonus += 50;
                  showPopup("巨大隕石を回避！ +50");
                  addRipple(m.u, m.v, 0xff7b2e, 3.2, 0.9);
                }
                // ニアミス判定：日本のすぐそばに落ちたらコンボ＆ボーナス
                var nearGap = 1e9;
                var ncs = japanCirclesWorld();
                for (var nj = 0; nj < ncs.length; nj++) {
                  var nd = Math.hypot(m.u - ncs[nj].u, m.v - ncs[nj].v) - ncs[nj].r - m.r;
                  if (nd < nearGap) nearGap = nd;
                }
                if (nearGap < 1.0) {
                  game.combo += 1;
                  game.comboTimer = 4;
                  game.nearMiss += 1;
                  var pts = Math.round(30 * comboMult());
                  game.bonus += pts;
                  addRipple(m.u, m.v, 0xffd23d, 2.3, 0.7);
                  burst(m.u, m.v, 0.3, 0xffd23d, 10, 1.8);
                  showPopup("スレスレポイント！ +" + pts);
                  updateComboHUD();
                }
                // 時間で減っていく確率でボーナスアイテムが出る
                if (Math.random() < itemRate() && items.length < 2) spawnItem(m.u, m.v);
              }
              removeMeteor(m);
              continue;
            }
          }

          /* --- 焦げ跡：着弾直後の熱の輪だけが消えていく（跡はずっと残る） --- */
          for (var pi = spots.length - 1; pi >= 0; pi--) {
            var pa = spots[pi];
            if (pa.t < 0.6) {
              pa.t += dt;
              pa.glow.material.opacity = 0.9 * Math.max(0, 1 - pa.t / 0.6);
            }
          }

          /* --- 漂う隕石 --- */
          for (var di = drifters.length - 1; di >= 0; di--) {
            var d = drifters[di];
            d.grp.position.x += d.vx * dt;
            d.grp.position.z -= d.vv * dt;
            d.grp.position.y += Math.sin(t * 0.9 + d.bobPhase) * 0.15 * dt;
            d.rock.rotation.x += d.spin * dt;
            d.rock.rotation.y += d.spin * 0.8 * dt;
            if (
              Math.abs(d.grp.position.x) > 19 ||
              Math.abs(d.grp.position.z) > 13
            ) {
              scene.remove(d.grp);
              drifters.splice(di, 1);
            }
          }

          /* --- ボーナスアイテム --- */
          for (var ii = items.length - 1; ii >= 0; ii--) {
            var it = items[ii];
            it.t += dt;
            it.grp.position.y = 0.5 + Math.sin(t * 2.6 + it.u) * 0.09;
            it.orb.rotation.y += dt * 2.2;
            // 消える直前は点滅する
            it.grp.visible = it.t < 7 || Math.sin(t * 14) > -0.2;
            if (it.t > 9) { removeItem(it); continue; }
            if (game.state === "playing") {
              var ics = japanCirclesWorld();
              for (var ij = 0; ij < ics.length; ij++) {
                if (Math.hypot(it.u - ics[ij].u, it.v - ics[ij].v) < ics[ij].r + 0.62) {
                  applyItem(it.kind, it.u, it.v);
                  removeItem(it);
                  break;
                }
              }
            }
          }

          /* --- 波紋とパーティクル --- */
          for (var ri = ripples.length - 1; ri >= 0; ri--) {
            var rp = ripples[ri];
            rp.t += dt;
            var pr = rp.t / rp.life;
            var sc = 0.25 + pr * rp.maxR;
            rp.grp.scale.set(sc, sc, sc);
            // 波打った輪が回りながら広がり、少し縦横にうねる
            rp.mesh.rotation.z += dt * rp.rotSpeed;
            rp.mesh2.rotation.z -= dt * rp.rotSpeed * 0.8;
            rp.grp.scale.y = sc * (1 + Math.sin(rp.t * 14) * 0.05);
            rp.mats[0].opacity = 0.75 * (1 - pr);
            rp.mats[1].opacity = 0.5 * (1 - pr);
            if (pr >= 1) {
              scene.remove(rp.grp);
              ripples.splice(ri, 1);
            }
          }
          for (var k = particles.length - 1; k >= 0; k--) {
            var pt = particles[k];
            pt.t += dt;
            pt.vel.y -= 3.4 * dt;
            pt.mesh.position.addScaledVector(pt.vel, dt);
            pt.mesh.material.opacity = Math.max(0, 1 - pt.t / pt.life);
            if (pt.t >= pt.life) {
              scene.remove(pt.mesh);
              particles.splice(k, 1);
            }
          }

          /* --- カメラ：タイトル画面は日本列島のアップ、ゲーム中は全体 --- */
          if (game.state === "title" || game.state === "sinking") {
            camGoalPos.set(
              japanUV.u + Math.sin(timeAll * 0.35) * 0.5,
              3.1,
              -japanUV.v + 4.0,
            );
            camGoalLook.set(japanUV.u, 0.1, -japanUV.v - 1.4);
          } else {
            camGoalPos.copy(camBase);
            camGoalLook.set(0, 0, -0.8);
          }
          var ck = 1 - Math.exp(-dt * 2.4);
          camera.position.lerp(camGoalPos, ck);
          camLookCur.lerp(camGoalLook, ck);
          if (game.shake > 0) {
            game.shake -= dt;
            camera.position.x += (Math.random() - 0.5) * game.shake * 0.6;
            camera.position.y += (Math.random() - 0.5) * game.shake * 0.3;
          }
          camera.lookAt(camLookCur);
          if (game.flashT > 0) {
            game.flashT -= dt;
            flashEl.style.opacity = Math.max(0, game.flashT * 1.4);
          } else flashEl.style.opacity = 0;

          renderer.render(scene, camera);
        }
        // タイトル画面は最初から日本列島のアップで開く
        camera.position.set(HOME.u + 0.3, 3.1, -HOME.v + 4.0);
        camLookCur.set(HOME.u, 0.1, -HOME.v - 1.4);
        camera.lookAt(camLookCur);
        animate();
        drawHP();

        window.addEventListener("resize", function () {
          renderer.setSize(innerWidth, innerHeight);
          fitCamera();
        });

        // ヘッドレステスト用フック
        window.__game = {
          game: game,
          japan: japan,
          camera: camera,
          ocean: ocean,
          sky: sky,
          japanUV: japanUV,
          japanVel: japanVel,
          japanTarget: japanTarget,
          spin: spin,
          tilt: tilt,
          hop: hop,
          meteors: meteors,
          drifters: drifters,
          spots: spots,
          ripples: ripples,
          spawn: spawnMeteor,
          spawnDrifter: spawnDrifter,
          items: items,
          spawnItem: spawnItem,
          itemRate: itemRate,
          shieldHalo: shieldHalo,
          landShift: landShift,
          lateSpeedMult: lateSpeedMult,
          msgStats: msgStats,
          seenMsg: seenMsg,
          togglePause: togglePause,
          blockGroups: blockGroups,
          loseIsland: loseIsland,
          startShower: startShower,
          showerPos: showerPos,
          spawnInterval: spawnInterval,
          start: startGame,
          scorchSpot: scorchSpot,
          isLand: isLand,
          addRipple: addRipple,
          METEOR_TYPES: METEOR_TYPES,
          JAPAN_SCALE: JAPAN_SCALE,
          BLOCKS: BLOCKS,
          HIT_CIRCLES: HIT_CIRCLES,
          OBSTACLES: OBSTACLES,
          japanCirclesWorld: japanCirclesWorld,
          collideObstacles: collideObstacles,
          DN: DN,
          skyState: skyState,
          dispF: function () { return dispF; },
          showerTint: function () { return showerTint; },
          audioState: function () {
            return {
              ctx: !!actx, bgmOn: bgmOn, soundOn: soundOn, seCount: seCount,
              volumeSE: volumeSE, volumeBGM: volumeBGM,
              bgmBars: BGM_BARS, bgmLoopSec: BGM_LOOP_SEC,
            };
          },
          HOME: HOME,
          BOUNDS: BOUNDS,
        };
      })();
