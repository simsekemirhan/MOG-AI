import { useEffect, useRef, type MutableRefObject } from "react";
import type { SpectrumBands } from "@/lib/mog";

interface DigitalFaceProps {
  levelRef: MutableRefObject<number>;
  bandsRef: MutableRefObject<SpectrumBands>;
  listening: boolean;
  speaking: boolean;
  thinking: boolean;
  sessionActive: boolean;
  reduced?: boolean;
}

/* MOG çekirdeğinin fütüristik yüzü.
 * Ağız ve ışık halkaları gerçek mikrofon/TTS spektrumuna bağlıdır; konuşma
 * sırasında dudak hareketi, kelime darbeleri ve ses seviyesi birebir yansır. */
export function DigitalFace({
  levelRef,
  bandsRef,
  listening,
  speaking,
  thinking,
  sessionActive,
  reduced = false,
}: DigitalFaceProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef({ listening, speaking, thinking, sessionActive });
  stateRef.current = { listening, speaking, thinking, sessionActive };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion = reduced || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let frame = 0;
    let anim = 0;
    let blinkTimer = 2.2 + Math.random() * 2.4;
    let blink = 0;
    let last = 0;
    const smooth = { mouth: 0.05, energy: 0.1, mode: 0, tilt: 0, look: 0 };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    const draw = (time: number) => {
      if (reduced && time - last < 32) {
        frame = requestAnimationFrame(draw);
        return;
      }
      const dt = last ? Math.min(0.05, (time - last) / 1000) : 0.016;
      last = time;
      anim += reducedMotion ? 0.004 : 0.016;

      const state = stateRef.current;
      const bands = bandsRef.current;
      const level = Math.max(0, Math.min(1.2, levelRef.current, bands.level));
      const targetMode = state.speaking ? 3 : state.thinking ? 2 : state.listening ? 1 : 0;
      smooth.mode += (targetMode - smooth.mode) * 0.08;
      smooth.energy += ((state.speaking ? 0.55 + level * 0.9 : state.listening ? 0.2 + level : state.thinking ? 0.3 : 0.08) - smooth.energy) * 0.12;

      // Ağız açıklığı: gerçek ses enerjisi + konuşma darbeleri.
      const speechEnergy = bands.mid * 0.95 + bands.low * 0.45 + level * 0.55;
      const targetMouth = state.speaking
        ? 0.16 + Math.min(0.84, speechEnergy) + bands.pulse * 0.18
        : state.listening
          ? 0.05 + Math.min(0.3, level * 0.5)
          : state.thinking
            ? 0.07 + Math.sin(anim * 4.2) * 0.045
            : 0.035 + Math.sin(anim * 0.9) * 0.014;
      smooth.mouth += (Math.max(0.02, Math.min(1, targetMouth)) - smooth.mouth) * (state.speaking ? 0.42 : 0.22);
      smooth.tilt += (((state.listening ? -1 : 0) + (state.thinking ? 0.6 : 0)) - smooth.tilt) * 0.05;
      smooth.look += ((state.listening ? Math.sin(anim * 0.7) * 0.5 : 0) - smooth.look) * 0.05;

      blinkTimer -= dt;
      if (blinkTimer <= 0) {
        blink = 1;
        blinkTimer = 2.4 + Math.random() * 3;
      }
      blink = Math.max(0, blink - dt * 5.5);

      const w = width;
      const h = height;
      const cx = w / 2;
      const cy = h / 2;
      const radius = Math.min(w, h) * 0.42;
      const energy = Math.min(1.2, smooth.energy);
      const mode = smooth.mode;
      const isSpeaking = mode > 2.4;
      const isListening = mode > 0.5 && mode <= 1.6;
      const accent = isSpeaking ? [255, 74, 96] : isListening ? [255, 122, 143] : [198, 38, 62];

      ctx.clearRect(0, 0, w, h);

      const glow = ctx.createRadialGradient(cx, cy, radius * 0.1, cx, cy, radius * 1.5);
      glow.addColorStop(0, `rgba(${accent[0]}, ${accent[1]}, ${accent[2]}, ${0.13 + energy * 0.16})`);
      glow.addColorStop(0.55, `rgba(${accent[0]}, ${accent[1]}, ${accent[2]}, ${0.05 + energy * 0.06})`);
      glow.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(smooth.tilt * 0.02);

      // Outer HUD arcs
      ctx.lineWidth = 1;
      for (let ring = 0; ring < 3; ring += 1) {
        const ringRadius = radius * (1.02 + ring * 0.1);
        const spin = anim * (0.12 + ring * 0.05) * (ring % 2 === 0 ? 1 : -1);
        const span = Math.PI * (0.42 + energy * 0.14);
        ctx.strokeStyle = `rgba(${accent[0]}, ${accent[1]}, ${accent[2]}, ${0.2 - ring * 0.045 + energy * 0.05})`;
        ctx.beginPath();
        ctx.arc(0, 0, ringRadius, spin, spin + span);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, ringRadius, spin + Math.PI, spin + Math.PI + span * 0.7);
        ctx.stroke();
      }

      // Tick marks reacting to the voice spectrum
      const ticks = reduced ? 32 : 56;
      for (let i = 0; i < ticks; i += 1) {
        const bin = bands.spectrum[i % Math.max(1, bands.spectrum.length)] || 0;
        const angle = (i / ticks) * Math.PI * 2 + anim * 0.08;
        const inner = radius * 1.008;
        const outer = inner + 2 + bin * 9 + (isSpeaking ? 1.5 : 0);
        ctx.strokeStyle = `rgba(${accent[0]}, ${accent[1]}, ${accent[2]}, ${0.16 + bin * 0.5})`;
        ctx.beginPath();
        ctx.moveTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
        ctx.lineTo(Math.cos(angle) * outer, Math.sin(angle) * outer);
        ctx.stroke();
      }

      // Face plate
      const plate = ctx.createRadialGradient(-radius * 0.15, -radius * 0.2, radius * 0.05, 0, 0, radius * 0.92);
      plate.addColorStop(0, "rgba(22, 8, 12, 0.94)");
      plate.addColorStop(0.72, "rgba(8, 4, 6, 0.96)");
      plate.addColorStop(1, "rgba(3, 1, 2, 0.98)");
      ctx.fillStyle = plate;
      ctx.beginPath();
      ctx.ellipse(0, 0, radius * 0.86, radius * 0.98, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `rgba(${accent[0]}, ${accent[1]}, ${accent[2]}, ${0.35 + energy * 0.3})`;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Forehead light bar
      const barWidth = radius * (0.62 + energy * 0.04);
      const barGradient = ctx.createLinearGradient(-barWidth / 2, 0, barWidth / 2, 0);
      barGradient.addColorStop(0, "rgba(255,49,73,0)");
      barGradient.addColorStop(0.5, `rgba(${accent[0]}, ${accent[1]}, ${accent[2]}, ${0.5 + energy * 0.3})`);
      barGradient.addColorStop(1, "rgba(255,49,73,0)");
      ctx.fillStyle = barGradient;
      ctx.fillRect(-barWidth / 2, -radius * 0.62, barWidth, 1.6);

      // Eyes
      const eyeY = -radius * 0.16;
      const eyeX = radius * 0.33;
      const eyeW = radius * 0.27;
      const eyeH = radius * (0.052 + (1 - blink) * 0.018);
      const eyeGlow = 0.55 + energy * 0.45;
      for (const side of [-1, 1]) {
        const ex = side * eyeX + smooth.look * (side === 1 ? 2.5 : 1.5);
        ctx.save();
        ctx.shadowColor = `rgba(${accent[0]}, ${accent[1]}, ${accent[2]}, 0.85)`;
        ctx.shadowBlur = 12 + energy * 14;
        ctx.fillStyle = `rgba(${accent[0]}, ${accent[1]}, ${accent[2]}, ${blink > 0.9 ? 0.25 : eyeGlow})`;
        ctx.beginPath();
        ctx.ellipse(ex, eyeY, eyeW, Math.max(0.6, eyeH), 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        if (blink < 0.92) {
          ctx.fillStyle = `rgba(255, 226, 230, ${0.5 + energy * 0.4})`;
          ctx.beginPath();
          ctx.ellipse(ex, eyeY, eyeW * 0.44, Math.max(0.5, eyeH * 0.4), 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Mouth: gerçek sesle açılıp kapanan holografik dalga
      const mouthY = radius * 0.3;
      const mouthWidth = radius * (0.66 + smooth.mouth * 0.1);
      const mouthHeight = 2 + smooth.mouth * radius * 0.24;
      const mouthGradient = ctx.createLinearGradient(-mouthWidth / 2, 0, mouthWidth / 2, 0);
      mouthGradient.addColorStop(0, "rgba(255,49,73,0.15)");
      mouthGradient.addColorStop(0.5, `rgba(${accent[0]}, ${accent[1]}, ${accent[2]}, 0.85)`);
      mouthGradient.addColorStop(1, "rgba(255,49,73,0.15)");
      ctx.save();
      ctx.shadowColor = "rgba(255,49,73,0.75)";
      ctx.shadowBlur = 10 + smooth.mouth * 22;
      ctx.fillStyle = mouthGradient;
      ctx.beginPath();
      ctx.ellipse(0, mouthY, mouthWidth / 2, Math.max(1.2, mouthHeight / 2), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      if (smooth.mouth > 0.12) {
        ctx.fillStyle = `rgba(16, 2, 6, ${0.5 + smooth.mouth * 0.35})`;
        ctx.beginPath();
        ctx.ellipse(0, mouthY, mouthWidth * 0.42, Math.max(1, (mouthHeight / 2) * 0.66), 0, 0, Math.PI * 2);
        ctx.fill();

        const bars = 18;
        for (let i = 0; i < bars; i += 1) {
          const bin = bands.spectrum[Math.floor((i / bars) * bands.spectrum.length)] || 0;
          const amplitude = Math.max(0.12, bin * 0.9 + level * 0.35);
          const bx = -mouthWidth * 0.34 + (i / (bars - 1)) * mouthWidth * 0.68;
          const bh = Math.max(1.2, mouthHeight * 0.55 * amplitude);
          ctx.strokeStyle = `rgba(255, ${140 + amplitude * 80}, ${150 + amplitude * 70}, ${0.45 + amplitude * 0.45})`;
          ctx.lineWidth = Math.max(1, mouthWidth / 90);
          ctx.beginPath();
          ctx.moveTo(bx, mouthY - bh / 2);
          ctx.lineTo(bx, mouthY + bh / 2);
          ctx.stroke();
        }
      }

      // Chin / jaw accent
      ctx.strokeStyle = `rgba(${accent[0]}, ${accent[1]}, ${accent[2]}, ${0.18 + energy * 0.2})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, radius * 0.02, radius * 0.78, Math.PI * 0.2, Math.PI * 0.8);
      ctx.stroke();

      // Orbiting particles
      if (!reduced) {
        const particles = 18;
        for (let i = 0; i < particles; i += 1) {
          const angle = (i / particles) * Math.PI * 2 + anim * (isSpeaking ? 0.9 : 0.35);
          const spread = radius * (1.25 + (i % 3) * 0.06 + Math.sin(anim * 2 + i) * 0.03);
          const px = Math.cos(angle) * spread;
          const py = Math.sin(angle) * spread * 0.9;
          const alpha = 0.2 + (bands.spectrum[i % bands.spectrum.length] || 0) * 0.7;
          ctx.fillStyle = `rgba(255, 120, 140, ${alpha})`;
          ctx.beginPath();
          ctx.arc(px, py, 1 + (i % 2), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();

      const caption = isSpeaking
        ? "SESLİ YANIT"
        : isListening
          ? "DİNLİYOR"
          : state.thinking
            ? "DÜŞÜNÜYOR"
            : state.sessionActive
              ? "OTURUM AÇIK"
              : "BEKLEMEDE";
      ctx.font = `600 ${Math.max(7, radius * 0.075)}px "JetBrains Mono", ui-monospace, monospace`;
      ctx.textAlign = "center";
      ctx.fillStyle = `rgba(255, 190, 198, ${0.42 + energy * 0.25})`;
      ctx.fillText(caption, cx, h - Math.max(6, h * 0.035));

      frame = requestAnimationFrame(draw);
    };

    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [bandsRef, levelRef, reduced]);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute inset-0 h-full w-full"
      aria-hidden="true"
    />
  );
}

