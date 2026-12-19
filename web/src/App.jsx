import React, { useEffect, useRef, useState } from "react";
import Matter from "matter-js";
import { Glass, Input, Button } from "glisse";
import {
  ArrowDown, ArrowRight, ArrowUp, ArrowLeft,
  ArrowDownToLine, Palette, Download, Type
} from "lucide-react";

// 文字が落ちるポスター工房
// 言葉を入れると巨大な文字が物理演算で落ちて積み重なる。
// 掴んで投げる（速度の引き継ぎ）、空きをタップで弾く、重力の向きと配色を
// 切り替え、気に入った瞬間をPNGで保存する。操作部品だけ Glisse のガラス。

const FONT = '"Hiragino Kaku Gothic ProN", "Hiragino Sans", "Noto Sans JP", "Yu Gothic", sans-serif';

// 単色パレットのみ。文字色と背景は大きな文字でも十分なコントラストを確保。
const PALETTES = [
  { name: "紙と朱", bg: "#f4efe4", ink: "#1d1a16", accent: "#c73e1d", sub: "#6f675a" },
  { name: "墨と紙", bg: "#171512", ink: "#f2ead8", accent: "#e8b13a", sub: "#a99f8d" },
  { name: "深緑と生成り", bg: "#123528", ink: "#f0e8d2", accent: "#f0a35e", sub: "#9db8a6" },
  { name: "群青と白", bg: "#21398f", ink: "#f7f5ee", accent: "#ffd23f", sub: "#b9c4e8" }
];

const GRAVITIES = [
  { x: 0, y: 1, label: "下", Icon: ArrowDown },
  { x: 1, y: 0, label: "右", Icon: ArrowRight },
  { x: 0, y: -1, label: "上", Icon: ArrowUp },
  { x: -1, y: 0, label: "左", Icon: ArrowLeft }
];

const MAX_CHARS = 12;

function rubberband(overshoot, dimension, constant = 0.55) {
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
}

export default function App() {
  const [word, setWord] = useState("重力");
  const [paletteIdx, setPaletteIdx] = useState(0);
  const [gravityIdx, setGravityIdx] = useState(0);
  const canvasRef = useRef(null);
  const barRef = useRef(null);
  const simRef = useRef(null);
  const palette = PALETTES[paletteIdx];
  const GravityIcon = GRAVITIES[gravityIdx].Icon;

  // 配色・重力の変更をシミュレーション側へ即時反映
  useEffect(() => {
    if (simRef.current) simRef.current.palette = palette;
  }, [palette]);
  useEffect(() => {
    const sim = simRef.current;
    if (!sim) return;
    const g = GRAVITIES[gravityIdx];
    sim.engine.gravity.x = g.x;
    sim.engine.gravity.y = g.y;
    for (const b of sim.letters) {
      Matter.Sleeping.set(b, false);
      // 積み上がって眠っている文字も新しい重力の向きへ動き出すよう初速を足す
      Matter.Body.setVelocity(b, {
        x: b.velocity.x + g.x * 4,
        y: b.velocity.y + g.y * 4
      });
    }
  }, [gravityIdx]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const engine = Matter.Engine.create({ enableSleeping: false });
    engine.gravity.y = reduced ? 0.55 : 1;

    const sim = {
      engine,
      palette: PALETTES[0],
      letters: [],       // Matter bodies, plugin.letter = {char, size, accent}
      walls: [],
      frame: { x: 12, y: 12, w: 100, h: 100 },
      ripples: [],
      timers: [],
      drag: null,
      word: "重力"
    };
    simRef.current = sim;

    let raf = 0;
    let last = performance.now();

    function measure() {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const barH = barRef.current ? barRef.current.offsetHeight : 118;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = w + "px";
      canvas.style.height = h + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const old = sim.frame;
      sim.frame = { x: 12, y: 12, w: w - 24, h: h - barH - 36 };
      sim.view = { w, h };
      buildWalls();
      // 画面回転・リサイズ時は相対位置を保って文字を移す
      if (old.w > 100 && (old.w !== sim.frame.w || old.h !== sim.frame.h)) {
        for (const b of sim.letters) {
          const nx = sim.frame.x + ((b.position.x - old.x) / old.w) * sim.frame.w;
          const ny = sim.frame.y + ((b.position.y - old.y) / old.h) * sim.frame.h;
          Matter.Body.setPosition(b, {
            x: Math.min(Math.max(nx, sim.frame.x + 20), sim.frame.x + sim.frame.w - 20),
            y: Math.min(Math.max(ny, sim.frame.y + 20), sim.frame.y + sim.frame.h - 20)
          });
          Matter.Sleeping.set(b, false);
        }
      }
    }

    function buildWalls() {
      for (const wall of sim.walls) Matter.Composite.remove(engine.world, wall);
      const f = sim.frame;
      const t = 120;
      const opts = { isStatic: true, friction: 0.3, restitution: 0.12 };
      sim.walls = [
        Matter.Bodies.rectangle(f.x + f.w / 2, f.y + f.h + t / 2, f.w + t * 2, t, opts), // 床
        Matter.Bodies.rectangle(f.x + f.w / 2, f.y - t / 2, f.w + t * 2, t, opts),       // 天井
        Matter.Bodies.rectangle(f.x - t / 2, f.y + f.h / 2, t, f.h + t * 2, opts),       // 左
        Matter.Bodies.rectangle(f.x + f.w + t / 2, f.y + f.h / 2, t, f.h + t * 2, opts)  // 右
      ];
      Matter.Composite.add(engine.world, sim.walls);
    }

    function letterSize(n) {
      const f = sim.frame;
      const byCount = (f.w * 0.96) / Math.sqrt(n);
      return Math.round(Math.max(52, Math.min(176, f.w * 0.44, f.h * 0.27, byCount)));
    }

    function drop(text) {
      const chars = [...text].slice(0, MAX_CHARS);
      if (!chars.length) return;
      sim.word = text;
      for (const id of sim.timers) clearTimeout(id);
      sim.timers = [];
      for (const b of sim.letters) Matter.Composite.remove(engine.world, b);
      sim.letters = [];
      sim.drag = null;

      const f = sim.frame;
      const size = letterSize(chars.length);
      const g = { x: engine.gravity.x, y: engine.gravity.y };
      // 落下開始は重力と反対側の辺から
      const slots = chars.map((_, i) => (i + 0.5) / chars.length);
      // 順番を少し崩して自然に積む
      const order = slots.map((s, i) => ({ s, i })).sort(() => Math.random() - 0.5);

      order.forEach(({ s, i }, k) => {
        const spawn = () => {
          const char = chars[i];
          ctx.font = `700 ${size}px ${FONT}`;
          const gw = Math.max(ctx.measureText(char).width, size * 0.34);
          const bw = Math.min(gw * 0.98, size * 1.04);
          const bh = size * 1.02;
          let x, y;
          if (g.y !== 0) {
            x = f.x + s * f.w + (Math.random() - 0.5) * size * 0.3;
            y = g.y > 0 ? f.y + bh / 2 + 56 : f.y + f.h - bh / 2 - 8;
          } else {
            y = f.y + 70 + s * (f.h - 90);
            x = g.x > 0 ? f.x + bw / 2 + 8 : f.x + f.w - bw / 2 - 8;
          }
          x = Math.min(Math.max(x, f.x + bw / 2 + 2), f.x + f.w - bw / 2 - 2);
          y = Math.min(Math.max(y, f.y + bh / 2 + 2), f.y + f.h - bh / 2 - 2);
          const body = Matter.Bodies.rectangle(x, y, bw, bh, {
            chamfer: { radius: Math.min(8, size * 0.06) },
            friction: 0.3,
            frictionStatic: 0.1,
            frictionAir: 0.008,
            restitution: 0.1,
            density: 0.0016,
            angle: reduced ? 0 : (Math.random() - 0.5) * 0.16
          });
          Matter.Body.setInertia(body, body.inertia * 2.5);
          body.plugin.letter = { char, size, accent: i === chars.length - 1 && chars.length > 1 };
          if (!reduced) {
            Matter.Body.setVelocity(body, {
              x: g.x * 1 + (Math.random() - 0.5) * 1.2,
              y: g.y * 1
            });
            Matter.Body.setAngularVelocity(body, (Math.random() - 0.5) * 0.018);
          }
          sim.letters.push(body);
          Matter.Composite.add(engine.world, body);
        };
        if (reduced) spawn();
        else sim.timers.push(setTimeout(spawn, k * 130));
      });
    }
    sim.drop = drop;

    function drawScene(c, scale, forExport) {
      const p = sim.palette;
      const f = sim.frame;
      const view = sim.view || { w: f.w + 24, h: f.h + 140 };
      c.save();
      c.scale(scale, scale);
      c.fillStyle = p.bg;
      c.fillRect(0, 0, view.w, forExport ? f.y + f.h + 12 : view.h);
      // 枠（ポスターの縁）
      c.strokeStyle = p.ink;
      c.lineWidth = 1.5;
      c.strokeRect(f.x, f.y, f.w, f.h);
      c.globalAlpha = 0.35;
      c.lineWidth = 1;
      c.strokeRect(f.x + 5, f.y + 5, f.w - 10, f.h - 10);
      c.globalAlpha = 1;
      if (forExport) {
        c.fillStyle = p.ink;
        c.font = `700 15px ${FONT}`;
        c.textAlign = "left";
        c.textBaseline = "alphabetic";
        c.fillText("文字が落ちるポスター工房", f.x + 16, f.y + 30);
        c.fillStyle = p.sub;
        c.font = `500 11px ${FONT}`;
        c.fillText(sim.word, f.x + 16, f.y + f.h - 14);
      }
      // 波紋（タップの弾き）
      const now = performance.now();
      sim.ripples = sim.ripples.filter((r) => now - r.t < 450);
      for (const r of sim.ripples) {
        const k = (now - r.t) / 450;
        c.globalAlpha = (1 - k) * 0.5;
        c.strokeStyle = p.accent;
        c.lineWidth = 2;
        c.beginPath();
        c.arc(r.x, r.y, 12 + k * 90, 0, Math.PI * 2);
        c.stroke();
      }
      c.globalAlpha = 1;
      // 文字
      c.textAlign = "center";
      c.textBaseline = "middle";
      for (const b of sim.letters) {
        const L = b.plugin.letter;
        c.save();
        c.translate(b.position.x, b.position.y);
        c.rotate(b.angle);
        c.font = `700 ${L.size}px ${FONT}`;
        c.fillStyle = L.accent ? p.accent : p.ink;
        c.fillText(L.char, 0, L.size * 0.03);
        c.restore();
      }
      c.restore();
    }
    sim.drawScene = drawScene;

    function frame(now) {
      const dt = Math.min(now - last, 33);
      last = now;
      Matter.Engine.update(engine, dt);
      drawScene(ctx, 1, false);
      raf = requestAnimationFrame(frame);
    }

    // ---- ポインタ操作 ----
    function pointerPos(e) {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }
    function clampRubber(p) {
      const f = sim.frame;
      let { x, y } = p;
      if (x < f.x) x = f.x - rubberband(f.x - x, f.w);
      if (x > f.x + f.w) x = f.x + f.w + rubberband(x - (f.x + f.w), f.w);
      if (y < f.y) y = f.y - rubberband(f.y - y, f.h);
      if (y > f.y + f.h) y = f.y + f.h + rubberband(y - (f.y + f.h), f.h);
      return { x, y };
    }

    let downInfo = null;
    function onDown(e) {
      const p = pointerPos(e);
      canvas.setPointerCapture(e.pointerId);
      const hit = Matter.Query.point(sim.letters, p)[0] ||
        sim.letters.find((b) => Math.hypot(b.position.x - p.x, b.position.y - p.y) < b.plugin.letter.size * 0.55);
      downInfo = { p, t: performance.now(), hit: !!hit };
      if (hit) {
        Matter.Sleeping.set(hit, false);
        const dx = p.x - hit.position.x;
        const dy = p.y - hit.position.y;
        const cos = Math.cos(-hit.angle);
        const sin = Math.sin(-hit.angle);
        const constraint = Matter.Constraint.create({
          pointA: p,
          bodyB: hit,
          pointB: { x: dx * cos - dy * sin, y: dx * sin + dy * cos },
          stiffness: 0.16,
          damping: 0.08,
          length: 0
        });
        Matter.Composite.add(engine.world, constraint);
        sim.drag = { body: hit, constraint, history: [{ ...p, t: performance.now() }] };
      }
    }
    function onMove(e) {
      if (!sim.drag) return;
      const p = clampRubber(pointerPos(e));
      sim.drag.constraint.pointA = p;
      Matter.Sleeping.set(sim.drag.body, false);
      const hist = sim.drag.history;
      hist.push({ ...p, t: performance.now() });
      while (hist.length > 2 && performance.now() - hist[0].t > 110) hist.shift();
    }
    function onUp(e) {
      const p = pointerPos(e);
      if (sim.drag) {
        const { body, constraint, history } = sim.drag;
        Matter.Composite.remove(engine.world, constraint);
        // 指の速度をそのまま引き継いで投げる
        const a = history[0];
        const b = history[history.length - 1];
        const dt = Math.max(b.t - a.t, 1) / 1000;
        let vx = ((b.x - a.x) / dt) / 60;
        let vy = ((b.y - a.y) / dt) / 60;
        const speed = Math.hypot(vx, vy);
        if (speed > 2.2) {
          const cap = Math.min(speed, 34) / speed;
          Matter.Body.setVelocity(body, { x: vx * cap, y: vy * cap });
          Matter.Body.setAngularVelocity(body,
            Math.max(-0.22, Math.min(0.22, body.angularVelocity + vx * 0.004)));
        }
        sim.drag = null;
      } else if (downInfo && !downInfo.hit &&
                 performance.now() - downInfo.t < 280 &&
                 Math.hypot(p.x - downInfo.p.x, p.y - downInfo.p.y) < 10) {
        // 空きタップ: 近くの文字を弾く
        sim.ripples.push({ x: p.x, y: p.y, t: performance.now() });
        for (const body of sim.letters) {
          const dx = body.position.x - p.x;
          const dy = body.position.y - p.y;
          const d = Math.hypot(dx, dy) || 1;
          if (d < 220) {
            Matter.Sleeping.set(body, false);
            const power = (1 - d / 220) * 13;
            Matter.Body.setVelocity(body, {
              x: body.velocity.x + (dx / d) * power,
              y: body.velocity.y + (dy / d) * power - 4.5
            });
            Matter.Body.setAngularVelocity(body,
              body.angularVelocity + (Math.random() - 0.5) * 0.16);
          }
        }
      }
      downInfo = null;
    }
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);

    measure();
    drop("重力");
    raf = requestAnimationFrame(frame);

    let resizeTimer = 0;
    const onResize = () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(measure, 60);
    };
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);

    // 検証用フック（件数と位置、PNG生成可否だけ）
    window.__fallingType = {
      count: () => sim.letters.length,
      positions: () => sim.letters.map((b) => ({
        char: b.plugin.letter.char,
        x: Math.round(b.position.x), y: Math.round(b.position.y),
        angle: Math.round(b.angle * 100) / 100
      })),
      frame: () => ({ ...sim.frame }),
      pngLength: () => sim.exportCanvas().toDataURL("image/png").length
    };

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      for (const id of sim.timers) clearTimeout(id);
      Matter.Engine.clear(engine);
    };
  }, []);

  function currentWord() {
    const text = [...word.trim()].slice(0, MAX_CHARS).join("");
    return text || "重力";
  }
  function handleDrop() {
    const text = currentWord();
    if (text !== word) setWord(text);
    if (simRef.current) simRef.current.drop(text);
  }
  function handleSave() {
    const sim = simRef.current;
    if (!sim) return;
    const out = sim.exportCanvas();
    out.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `falling-type-${sim.word}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    }, "image/png");
  }

  // PNG書き出し用キャンバス（画面と同じ構図、横1080px相当）
  useEffect(() => {
    const sim = simRef.current;
    if (!sim) return;
    sim.exportCanvas = () => {
      const f = sim.frame;
      const scale = 1080 / (f.w + 24);
      const out = document.createElement("canvas");
      out.width = Math.round((f.w + 24) * scale);
      out.height = Math.round((f.y + f.h + 12) * scale);
      sim.drawScene(out.getContext("2d"), scale, true);
      return out;
    };
  }, []);

  return (
    <div className="ftp-app" style={{
      "--ftp-bg": palette.bg, "--ftp-ink": palette.ink,
      "--ftp-accent": palette.accent, "--ftp-sub": palette.sub
    }}>
      <canvas ref={canvasRef} className="ftp-canvas" aria-label="落ちる文字のポスター" />
      <header className="ftp-head">
        <h1>文字が落ちるポスター工房</h1>
        <p>文字を掴んで投げる。空きをタップで弾く。</p>
      </header>

      <div className="ftp-bar-wrap">
        <Glass ref={barRef} className="ftp-bar" aria-label="操作">
          <div className="ftp-row">
            <div className="ftp-input">
              <Input
                size="lg"
                icon={<Type size={18} strokeWidth={1.8} aria-hidden="true" />}
                value={word}
                maxLength={MAX_CHARS}
                placeholder="言葉を入れる"
                aria-label="落とす言葉（12文字まで）"
                autoComplete="off"
                enterKeyHint="go"
                onValueChange={(v) => setWord([...v].slice(0, MAX_CHARS).join(""))}
                onKeyDown={(e) => {
                  // IME変換確定のEnterでは落とさない
                  if (e.key === "Enter" && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                    e.preventDefault();
                    handleDrop();
                  }
                }}
              />
            </div>
            <Button
              variant="filled" size="lg" tint={palette.accent}
              icon={<ArrowDownToLine size={18} strokeWidth={2} aria-hidden="true" />}
              onClick={handleDrop}
            >
              落とす
            </Button>
          </div>
          <div className="ftp-row ftp-row-sub">
            <Button
              size="lg"
              icon={<GravityIcon size={18} strokeWidth={2} aria-hidden="true" />}
              aria-label={`重力の向きを変える（現在${GRAVITIES[gravityIdx].label}）`}
              onClick={() => setGravityIdx((v) => (v + 1) % GRAVITIES.length)}
            >
              重力
            </Button>
            <Button
              size="lg"
              icon={<Palette size={18} strokeWidth={1.8} aria-hidden="true" />}
              aria-label={`配色を変える（現在${palette.name}）`}
              onClick={() => setPaletteIdx((v) => (v + 1) % PALETTES.length)}
            >
              配色
            </Button>
            <Button
              size="lg"
              icon={<Download size={18} strokeWidth={1.8} aria-hidden="true" />}
              aria-label="PNGで保存する"
              onClick={handleSave}
            >
              PNG保存
            </Button>
          </div>
        </Glass>
      </div>
    </div>
  );
}
