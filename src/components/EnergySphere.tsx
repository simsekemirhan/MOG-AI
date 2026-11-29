import { useEffect, useRef, type MutableRefObject } from "react";
import type { SpectrumBands } from "@/lib/mog";

interface EnergySphereProps {
  levelRef: MutableRefObject<number>;
  bandsRef: MutableRefObject<SpectrumBands>;
  listening: boolean;
  speaking: boolean;
  thinking: boolean;
  sessionActive: boolean;
  reduced?: boolean;
}

interface Particle {
  x: number;
  y: number;
  z: number;
  seed: number;
}

function fibonacciSphere(count: number): Particle[] {
  const points: Particle[] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i += 1) {
    const y = 1 - (i / (count - 1)) * 2;
    const radius = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = golden * i;
    points.push({
      x: Math.cos(theta) * radius,
      y,
      z: Math.sin(theta) * radius,
      seed: (i * 37.17) % 1,
    });
  }
  return points;
}

function lerp(current: number, target: number, amount: number) {
  return current + (target - current) * amount;
}

export function EnergySphere({
  levelRef,
  bandsRef,
  listening,
  speaking,
  thinking,
  sessionActive,
  reduced = false,
}: EnergySphereProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef({ listening, speaking, thinking, sessionActive });
  stateRef.current = { listening, speaking, thinking, sessionActive };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const particles = fibonacciSphere(reduced ? 96 : 190);
    const reducedMotion = reduced || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let lastFrame = 0;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let frame = 0;
    let anim = 0;
    // Persisted each frame so idle → listening → thinking → speaking never snaps.
    const smooth = { energy: 0.04, low: 0, mid: 0, high: 0, pulse: 0, mode: 0, spin: 0.26, spectrum: new Array<number>(24).fill(0) };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    const draw = (time = 0) => {
      if (reduced && time - lastFrame < 32) {
        frame = requestAnimationFrame(draw);
        return;
      }
      lastFrame = time;
      anim += reducedMotion ? 0.0035 : 0.011;
      const state = stateRef.current;
      const bands = bandsRef.current;
      const targetMode = state.speaking ? 3 : state.thinking ? 2 : state.listening ? 1 : 0;
      smooth.mode = lerp(smooth.mode, targetMode, 0.055);
      smooth.low = lerp(smooth.low, bands.low, 0.2);
      smooth.mid = lerp(smooth.mid, bands.mid, 0.2);
      smooth.high = lerp(smooth.high, bands.high, 0.16);
      smooth.spectrum = smooth.spectrum.map((value, index) =>
        lerp(value, bands.spectrum[index] ?? 0, 0.24)
      );
      smooth.pulse = Math.max(smooth.pulse * 0.9, bands.pulse * 0.9);
      const isListening = smooth.mode > 0.4 && smooth.mode < 1.6;
      const isThinking = smooth.mode >= 1.6 && smooth.mode < 2.5;
      const isSpeaking = smooth.mode >= 2.5;
      const live = Math.max(0, Math.min(1.4, levelRef.current, bands.level));
      const measured = Math.max(smooth.low, smooth.mid, smooth.high);
      const targetEnergy = isSpeaking
        ? 0.52 + measured * 1.1 + smooth.pulse * 0.24
        : isListening
          ? 0.1 + live * 1.25
          : isThinking
            ? 0.22 + Math.sin(anim * 1.1) * 0.035
            : 0.035 + live * 0.15;
      smooth.energy = lerp(smooth.energy, Math.min(1.35, targetEnergy), isSpeaking ? 0.24 : 0.16);
      smooth.spin = lerp(smooth.spin, isThinking ? 0.5 : isSpeaking ? 0.36 : 0.26, 0.04);
      const energy = smooth.energy;
      const mode = smooth.mode;
      const w = width;
      const h = height;
      const cx = w / 2;
      const cy = h / 2;
      const baseRadius = Math.min(w, h) * 0.278;
      const pulse = 1 + energy * 0.12 + smooth.pulse * 0.035 + Math.sin(anim * 1.5) * 0.007;
      const radius = baseRadius * pulse;
      const active = isListening || isSpeaking || isThinking || state.sessionActive;

      ctx.clearRect(0, 0, w, h);

      const ambient = ctx.createRadialGradient(cx, cy, 0, cx, cy, baseRadius * 2.55);
      ambient.addColorStop(0, `rgba(255, 49, 73, ${0.14 + energy * 0.1})`);
      ambient.addColorStop(0.3, `rgba(186, 18, 43, ${0.07 + energy * 0.035})`);
      ambient.addColorStop(0.68, "rgba(92, 7, 23, 0.035)");
      ambient.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = ambient;
      ctx.fillRect(0, 0, w, h);

      ctx.save();
      ctx.translate(cx, cy);

      // outer orbital rings, faster while thinking
      for (let i = 0; i < 4; i += 1) {
        const tilt = 0.24 + i * 0.17;
        const orbitRadius = baseRadius * (1.18 + i * 0.15);
        ctx.save();
        ctx.rotate(anim * (i % 2 === 0 ? smooth.spin : -smooth.spin * 0.68) + i * 1.35);
        ctx.beginPath();
        ctx.ellipse(0, 0, orbitRadius, orbitRadius * tilt, 0, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255, ${62 + i * 8}, ${78 + i * 9}, ${0.075 + (active ? energy * 0.07 : 0)})`;
        ctx.lineWidth = i === 0 ? 1.2 : 0.8;
        ctx.stroke();
        if (i === 0) {
          const dotAngle = anim * 1.6;
          const dx = Math.cos(dotAngle) * orbitRadius;
          const dy = Math.sin(dotAngle) * orbitRadius * tilt;
          ctx.beginPath();
          ctx.arc(dx, dy, 2.3, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(255, 150, 158, 0.95)";
          ctx.shadowColor = "#ff3149";
          ctx.shadowBlur = 12;
          ctx.fill();
          ctx.shadowBlur = 0;
        }
        ctx.restore();
      }

      // thinking: segmented HUD arcs rotate opposite directions
      if (mode > 0.25) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, mode / 2);
        ctx.rotate(anim * 0.42);
        for (let i = 0; i < 3; i += 1) {
          ctx.beginPath();
          ctx.arc(0, 0, radius * (1.3 + i * 0.08), i * 2.1, i * 2.1 + 0.62);
          ctx.strokeStyle = `rgba(255, 91, 109, ${0.15 + energy * 0.2})`;
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }
        ctx.restore();
        ctx.save();
        ctx.rotate(-anim * 0.3);
        ctx.beginPath();
        ctx.arc(0, 0, radius * 1.16, 0.4, 2.2);
        ctx.strokeStyle = `rgba(255, 190, 194, ${0.08 + mode * 0.045})`;
        ctx.strokeStyle = `rgba(255, 190, 194, ${0.08 + energy * 0.08})`;
        ctx.lineWidth = 0.8;
        ctx.stroke();
        ctx.restore();
      }

      // real spectrum ring: microphone or decoded TTS audio
      const showWave = isListening || isSpeaking;
      if (showWave) {
        const bars = 56;
        const baseR = radius * 1.115;
        ctx.save();
        ctx.globalAlpha = Math.min(1, mode - 0.1);
        for (let i = 0; i < bars; i += 1) {
          const mirrored = i < bars / 2 ? i : bars - 1 - i;
          const sourceIndex = Math.floor((mirrored / (bars / 2)) * (smooth.spectrum.length - 1));
          const harmonic = Math.sin(anim * 2.1 + i * 0.7) * 0.5 + 0.5;
          const value =
            smooth.spectrum[sourceIndex] * 0.72 +
            (i % 3 === 0 ? smooth.mid : i % 3 === 1 ? smooth.low : smooth.high) * 0.4 +
            smooth.pulse * 0.18 * harmonic;
          const length = 2 + Math.min(1, value) * baseRadius * 0.3;
          const angle = (i / bars) * Math.PI * 2 - Math.PI / 2;
          const x1 = Math.cos(angle) * baseR;
          const y1 = Math.sin(angle) * baseR;
          const x2 = Math.cos(angle) * (baseR + length);
          const y2 = Math.sin(angle) * (baseR + length);
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.strokeStyle =
            i % 4 === 0
              ? `rgba(255, 210, 210, ${0.24 + Math.min(0.4, value)})`
              : `rgba(255, ${74 + (i % 5) * 10}, 92, ${0.16 + Math.min(0.38, value * 0.8)})`;
          ctx.lineWidth = i % 4 === 0 ? 1.4 : 0.9;
          ctx.stroke();
        }
        // mirrored waveform arc at the bottom, driven by the same bins
        ctx.beginPath();
        for (let i = 0; i <= 64; i += 1) {
          const p = i / 64;
          const angle = Math.PI * (0.1 + p * 0.8);
          const idx = Math.floor(p * (smooth.spectrum.length - 1));
          const amp = smooth.spectrum[idx] * radius * 0.18 + (smooth.pulse > 0.4 ? smooth.pulse * 1.2 : 0);
          const r = radius * 1.46 + amp;
          const x = Math.cos(angle) * r;
          const y = Math.sin(angle) * r;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = `rgba(255, 120, 134, ${0.1 + energy * 0.16})`;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }

      // inner wire shell
      ctx.save();
      for (let i = 0; i < 7; i += 1) {
        const lat = (i / 6) * Math.PI;
        ctx.beginPath();
        ctx.ellipse(0, Math.cos(lat) * radius, radius * Math.sin(lat), radius * 0.17, 0, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255, 110, 122, ${0.03 + energy * 0.035})`;
        ctx.lineWidth = 0.7;
        ctx.stroke();
      }
      for (let i = 0; i < 8; i += 1) {
        ctx.save();
        ctx.rotate((i / 8) * Math.PI + anim * 0.02);
        ctx.beginPath();
        ctx.ellipse(0, 0, radius * 0.28, radius, 0, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255, 90, 104, ${0.03 + energy * 0.025})`;
        ctx.lineWidth = 0.7;
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();

      // core: brighter and hotter while speaking, deep red while listening
      const core = ctx.createRadialGradient(-radius * 0.22, -radius * 0.28, radius * 0.02, 0, 0, radius);
      const whiteMix = isSpeaking ? 1 : isThinking ? 0.75 : 0.6;
      core.addColorStop(0, `rgba(255, 240, 236, ${0.7 + whiteMix * 0.25})`);
      core.addColorStop(0.06, `rgba(255, ${140 + Math.round(whiteMix * 30)}, 145, 0.84)`);
      core.addColorStop(0.2, `rgba(255, ${44 + Math.round(energy * 24)}, 68, 0.9)`);
      core.addColorStop(0.46, "rgba(172, 14, 39, 0.82)");
      core.addColorStop(0.7, "rgba(116, 8, 27, 0.64)");
      core.addColorStop(0.86, "rgba(58, 4, 14, 0.4)");
      core.addColorStop(1, "rgba(12, 2, 5, 0)");
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.fillStyle = core;
      ctx.fill();

      // inner flux follows low/mid energy
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < 5; i += 1) {
        const angle = anim * (0.5 + i * 0.11) + i * 1.7;
        const wave = Math.sin(anim * 2.2 + i * 1.8) * 0.16;
        const rr = radius * (0.32 + i * 0.055 + wave + energy * 0.05);
        const fx = Math.cos(angle) * radius * 0.22 + (i % 2 === 0 ? smooth.low : smooth.mid) * radius * 0.16;
        const fy = Math.sin(angle * 1.27) * radius * 0.2 + smooth.high * radius * 0.12;
        const flux = ctx.createRadialGradient(fx, fy, 0, fx, fy, rr);
        flux.addColorStop(0, `rgba(255, 150, 150, ${0.12 + energy * 0.08})`);
        flux.addColorStop(0.5, "rgba(255, 40, 66, 0.07)");
        flux.addColorStop(1, "rgba(255, 0, 40, 0)");
        ctx.fillStyle = flux;
        ctx.beginPath();
        ctx.arc(fx, fy, rr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // particle shell; high frequencies make the shell shimmer, mode speeds rotation
      const spin = anim * (0.24 + mode * 0.035);
      const cosY = Math.cos(spin);
      const sinY = Math.sin(spin);
      const tiltAngle = Math.cos(anim * 0.12) * 0.22;
      const cosT = Math.cos(tiltAngle);
      const sinT = Math.sin(tiltAngle);
      const shellRadius = radius * 1.015;
      const projected: Array<{ x: number; y: number; depth: number; seed: number }> = [];
      for (const p of particles) {
        const rx = p.x * cosY - p.z * sinY;
        const rz = p.x * sinY + p.z * cosY;
        const ry = p.y * cosT - rz * sinT;
        const rz2 = p.y * sinT + rz * cosT;
        const depth = (rz2 + 1) / 2;
        const jitter =
          1 +
          Math.sin(anim * 2.1 + p.seed * 24) * (0.01 + energy * 0.03) +
          smooth.high * Math.sin(anim * 5 + p.seed * 44) * 0.03;
        projected.push({
          x: rx * shellRadius * jitter,
          y: ry * shellRadius * jitter,
          depth,
          seed: p.seed,
        });
      }

      if (!reduced) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        for (let i = 0; i < projected.length; i += 2) {
          const a = projected[i];
          if (a.depth < 0.55) continue;
          for (let j = i + 2; j < projected.length; j += 2) {
            const b = projected[j];
            if (b.depth < 0.55) continue;
            const dist = Math.hypot(a.x - b.x, a.y - b.y);
            if (dist < radius * 0.24) {
              const alpha = (1 - dist / (radius * 0.24)) * 0.12 * (0.4 + energy);
              ctx.beginPath();
              ctx.moveTo(a.x, a.y);
              ctx.lineTo(b.x, b.y);
              ctx.strokeStyle = `rgba(255, 108, 122, ${alpha})`;
              ctx.lineWidth = 0.55;
              ctx.stroke();
            }
          }
        }
        ctx.restore();
      }

      for (const p of projected) {
        const size = (0.45 + p.depth * 1.45) * (1 + energy * 0.35);
        const alpha = 0.08 + p.depth * (0.4 + energy * 0.3);
        ctx.beginPath();
        ctx.arc(p.x, p.y, size, 0, Math.PI * 2);
        ctx.fillStyle =
          p.seed > 0.82
            ? `rgba(255, 206, 206, ${alpha})`
            : `rgba(255, ${80 + Math.round(p.seed * 80)}, ${95 + Math.round(p.seed * 40)}, ${alpha})`;
        ctx.fill();
      }

      // energy filaments react to measured spectrum
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < 14; i += 1) {
        const a = (i / 14) * Math.PI * 2 + anim * 0.16;
        const inner = radius * 0.55;
        const bin = smooth.spectrum[i % smooth.spectrum.length] ?? 0;
        const outer = radius * (0.88 + (Math.sin(anim * 2 + i) + 1) * 0.1 + energy * 0.22 + bin * 0.18);
        const a2 = a + 0.16;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner * 0.94);
        ctx.quadraticCurveTo(
          Math.cos(a2) * outer * 0.86,
          Math.sin(a2) * outer * 0.86,
          Math.cos(a2) * outer,
          Math.sin(a2) * outer * 0.96
        );
        ctx.strokeStyle =
          i % 3 === 0
            ? `rgba(255, 195, 195, ${0.1 + energy * 0.16 + bin * 0.15})`
            : `rgba(255, 47, 72, ${0.06 + energy * 0.13 + bin * 0.1})`;
        ctx.lineWidth = i % 3 === 0 ? 1.15 : 0.7;
        ctx.stroke();
      }
      ctx.restore();

      // scan beam
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(0, 0, radius * 1.15, radius * 0.28, -0.32, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 106, 120, ${0.08 + energy * 0.08})`;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();

      // rim glow shifts with mode
      ctx.beginPath();
      ctx.arc(0, 0, radius * 1.01, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, ${115 + Math.round(energy * 30)}, 133, ${0.16 + energy * 0.24})`;
      ctx.lineWidth = 1.1;
      ctx.stroke();

      if (active) {
        const wavePhase = (anim * (isThinking ? 0.26 : 0.42)) % 1;
        ctx.beginPath();
        ctx.arc(0, 0, radius * (1.22 + wavePhase * 0.85), 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255, 64, 84, ${(1 - wavePhase) * (0.1 + energy * 0.08)})`;
        ctx.lineWidth = 1;
        ctx.stroke();
        const phase2 = (wavePhase + 0.5) % 1;
        ctx.beginPath();
        ctx.arc(0, 0, radius * (1.22 + phase2 * 0.85), 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255, 64, 84, ${(1 - phase2) * 0.08})`;
        ctx.stroke();
      }

      // speaking: short bright pulse arcs from the core
      if (isSpeaking && !reduced) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        for (let i = 0; i < 6; i += 1) {
          const phase = (anim * 0.5 + i / 6) % 1;
          ctx.beginPath();
          ctx.arc(0, 0, radius * (1.02 + phase * 0.3), i * 1.05, i * 1.05 + 0.35);
          ctx.strokeStyle = `rgba(255, 210, 205, ${(1 - phase) * 0.16 * (0.4 + energy)})`;
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }
        ctx.restore();
      }

      ctx.restore();
      frame = requestAnimationFrame(draw);
    };

    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [bandsRef, levelRef, reduced]);

  const label = speaking
    ? "MOG konuşuyor · ses dalgaları canlı"
    : thinking
      ? "MOG düşünüyor"
      : listening
        ? sessionActive
          ? "MOG dinliyor · sohbet açık · canlı metin"
          : "MOG dinliyor · uyandırma bekleniyor"
        : "MOG çekirdeği bekleme modunda";

  const ticks = Array.from({ length: 72 });

  return (
    <div className="relative aspect-square w-full" role="img" aria-label={label}>
      <div className="absolute inset-[10%] rounded-full border border-white/[0.045]" />
      <div className="absolute inset-[2%] rounded-full border border-dashed border-mog-500/[0.08] animate-orbit" />
      <div className="pointer-events-none absolute inset-0">
        <svg viewBox="0 0 400 400" className="h-full w-full" aria-hidden="true">
          <defs>
            <linearGradient id="hudFade" x1="0" y1="0" x2="1" y2="1">
              <stop stopColor="#ff5e72" stopOpacity="0.7" />
              <stop offset="0.6" stopColor="#ff3149" stopOpacity="0.12" />
              <stop offset="1" stopColor="#ff3149" stopOpacity="0" />
            </linearGradient>
          </defs>
          {ticks.map((_, index) => (
            <line
              key={index}
              x1="200"
              y1="12"
              x2="200"
              y2={index % 6 === 0 ? "21" : "16"}
              transform={`rotate(${index * 5} 200 200)`}
              stroke={index % 6 === 0 ? "#ff6376" : "#8d8a94"}
              strokeWidth={index % 6 === 0 ? 1.1 : 0.6}
              opacity={index % 6 === 0 ? 0.4 : 0.17}
            />
          ))}
          <circle cx="200" cy="200" r="201" fill="none" stroke="#ff3149" strokeOpacity="0.09" strokeDasharray="1 7" />
          <g className="animate-orbit" style={{ transformOrigin: "200px 200px" }}>
            <circle cx="200" cy="200" r="187" fill="none" stroke="url(#hudFade)" strokeWidth="1.2" strokeDasharray="88 480" strokeLinecap="round" />
            <circle cx="200" cy="200" r="187" fill="none" stroke="#ff3149" strokeOpacity="0.06" strokeDasharray="2 14" />
          </g>
          <g opacity="0.5">
            <path d="M28 92V56H64" fill="none" stroke="#ff4a60" strokeOpacity="0.35" strokeWidth="1" />
            <path d="M372 308v36h-36" fill="none" stroke="#ff4a60" strokeOpacity="0.25" strokeWidth="1" />
            <path d="M28 308v36h36" fill="none" stroke="#8a8790" strokeOpacity="0.16" strokeWidth="1" />
            <path d="M372 92V56h-36" fill="none" stroke="#8a8790" strokeOpacity="0.16" strokeWidth="1" />
          </g>
          <circle cx="200" cy="200" r="188" fill="none" stroke="#ff3149" strokeOpacity="0.045" />
        </svg>
      </div>
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
      <div className="pointer-events-none absolute inset-x-[18%] top-[13%] h-px bg-gradient-to-r from-transparent via-white/15 to-transparent" />
      <div className="pointer-events-none absolute inset-x-[23%] bottom-[11%] h-px bg-gradient-to-r from-transparent via-mog-500/30 to-transparent" />
      <div className="pointer-events-none absolute inset-x-[34%] top-[7.5%] flex justify-between font-mono-ui text-[6px] uppercase tracking-[0.15em] text-mog-300/35">
        <span>core</span>
        <span className="animate-[tickGlow_3.4s_ease-in-out_infinite]">{speaking ? "speech" : thinking ? "think" : listening ? "listen" : "idle"}</span>
      </div>
    </div>
  );
}
