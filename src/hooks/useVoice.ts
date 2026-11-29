import { useCallback, useEffect, useRef, useState } from "react";
import { normalizeTurkishTranscript } from "@/lib/turkish";
import {
  type Settings,
  type SpeechRecognitionLike,
  detectWakeCommand,
  normalizeSpeech,
  tokenOverlap,
  stripForSpeech,
  type SpectrumBands,
} from "@/lib/mog";

interface UseVoiceOptions {
  settings: Settings;
  onTranscript: (text: string) => void;
  onWake?: () => void;
}

export interface VoiceController {
  supported: boolean;
  listening: boolean;
  interim: string;
  speaking: boolean;
  sessionActive: boolean;
  voiceError: string;
  voices: SpeechSynthesisVoice[];
  levelRef: React.MutableRefObject<number>;
  bandsRef: React.MutableRefObject<SpectrumBands>;
  thresholdRef: React.MutableRefObject<number>;
  noiseFloorRef: React.MutableRefObject<number>;
  startListening: () => Promise<void>;
  stopListening: () => void;
  toggleListening: () => void;
  speak: (text: string) => void;
  enqueueSpeech: (text: string) => void;
  stopSpeaking: () => void;
  endSession: () => void;
  preferredVoiceName: string;
  engineLabel: string;
}

function getRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === "undefined") return null;
  return window.SpeechRecognition ?? window.webkitSpeechRecognition ?? null;
}

const MALE_HINTS = ["tolga", "ahmet", "emre", "male", "erkek", "daniel", "guy", "alex", "onur", "adam"];
const FEMALE_HINTS = ["female", "yelda", "filiz", "emel", "samantha", "google türkçe"];

export function pickVoice(voices: SpeechSynthesisVoice[], settings: Settings): SpeechSynthesisVoice | null {
  if (!voices.length) return null;
  if (settings.ttsVoiceURI) {
    const stored = voices.find((v) => v.voiceURI === settings.ttsVoiceURI);
    if (stored) return stored;
  }
  const lang = settings.language.toLowerCase();
  const matches = voices.filter((v) => v.lang.toLowerCase().startsWith(lang.slice(0, 2)));
  const pool = matches.length ? matches : voices;
  const male = pool.find((v) => MALE_HINTS.some((hint) => v.name.toLowerCase().includes(hint)));
  if (male) return male;
  const natural = pool.find((v) => /natural|neural|online/i.test(v.name));
  if (natural) return natural;
  const neutral = pool.find((v) => !FEMALE_HINTS.some((hint) => v.name.toLowerCase().includes(hint)));
  return neutral ?? pool[0];
}

export function voiceQualityLabel(voice: SpeechSynthesisVoice): string {
  if (/natural|neural/i.test(voice.name)) return "neural";
  if (MALE_HINTS.some((hint) => voice.name.toLowerCase().includes(hint))) return "erkek";
  if (/google|microsoft/i.test(voice.name)) return "sistem";
  return "yerel";
}

function applyRecognitionPhrases(
  recognition: SpeechRecognitionLike & {
    phrases?: unknown[];
  },
  wakeWord: string
) {
  // Chrome 138+ supports contextual biasing. Older engines simply ignore it.
  try {
    const PhraseCtor = (
      window as unknown as {
        SpeechRecognitionPhrase?: new (text: string, boost?: number) => unknown;
      }
    ).SpeechRecognitionPhrase;
    if (!PhraseCtor) return;
    const phrases = [
      wakeWord,
      "MOG",
      "spotify",
      "discord",
      "steam",
      "valorant",
      "vs code",
      "chrome",
      "dosya aç",
      "klasör aç",
      "araştır",
      "sesi yükselt",
      "sesi azalt",
    ].map((text) => new PhraseCtor(text, text === wakeWord || text === "MOG" ? 9 : 4.5));
    recognition.phrases = phrases;
  } catch {
    /* unsupported engine */
  }
}

export function useVoice({ settings, onTranscript, onWake }: UseVoiceOptions): VoiceController {
  const supported = Boolean(getRecognitionCtor()) && typeof window !== "undefined" && "speechSynthesis" in window;
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [speaking, setSpeaking] = useState(false);
  const [sessionActive, setSessionActive] = useState(false);
  const [voiceError, setVoiceError] = useState("");
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const onTranscriptRef = useRef(onTranscript);
  onTranscriptRef.current = onTranscript;
  const onWakeRef = useRef(onWake);
  onWakeRef.current = onWake;

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const listeningRef = useRef(false);
  const sessionRef = useRef(false);
  const speakingRef = useRef(false);
  const lastSpokenRef = useRef("");
  const sessionTimerRef = useRef<number | null>(null);
  const restartTimerRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const levelRef = useRef(0);
  const bandsRef = useRef<SpectrumBands>({
    low: 0,
    mid: 0,
    high: 0,
    spectrum: new Array(24).fill(0),
    level: 0,
    pulse: 0,
    source: "none",
  });
  const thresholdRef = useRef(0.035);
  const noiseFloorRef = useRef(0);
  const lastVoiceAtRef = useRef(0);
  const calibrationStartRef = useRef(0);
  const calibrationSamplesRef = useRef<number[]>([]);
  const manualStopRef = useRef(false);
  // Interim-result auto-send: the final transcript can arrive seconds later.
  // When the interim text stays stable, the command is dispatched immediately
  // and the later final result is ignored to avoid a duplicate message.
  const interimRef = useRef("");
  const interimTimerRef = useRef<number | null>(null);
  const lastAutoSentRef = useRef("");

  const speechQueueRef = useRef<string[]>([]);
  const speechGenerationRef = useRef(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const ttsCtxRef = useRef<AudioContext | null>(null);
  const ttsRafRef = useRef<number | null>(null);
  const processingRef = useRef(false);
  // Neural synthesis is the slow part of speech. The next sentence is
  // synthesized while the current one plays, so answers sound continuous.
  const synthCacheRef = useRef<Map<string, Promise<string | null>>>(new Map());

  const resetBands = useCallback((): void => {
    bandsRef.current = {
      low: 0,
      mid: 0,
      high: 0,
      spectrum: new Array(24).fill(0),
      level: 0,
      pulse: 0,
      source: "none",
    };
    levelRef.current = 0;
  }, []);

  const applySpectrum = useCallback((freq: Uint8Array, source: "mic" | "tts") => {
    const bins = 24;
    const spectrum: number[] = [];
    const minBin = 1;
    const maxBin = Math.min(freq.length - 1, 220);
    for (let i = 0; i < bins; i += 1) {
      // Log spacing gives speech lows/mids more visual resolution than ultrasonic highs.
      const from = Math.floor(minBin * Math.pow(maxBin / minBin, i / bins));
      const to = Math.max(from + 1, Math.floor(minBin * Math.pow(maxBin / minBin, (i + 1) / bins)));
      let sum = 0;
      let count = 0;
      for (let bin = from; bin < to && bin < freq.length; bin += 1) {
        sum += freq[bin];
        count += 1;
      }
      spectrum.push(count ? sum / count / 255 : 0);
    }
    const avg = (a: number, b: number) => {
      let sum = 0;
      let count = 0;
      for (let i = a; i < b && i < freq.length; i += 1) {
        sum += freq[i];
        count += 1;
      }
      return count ? sum / count / 255 : 0;
    };
    const low = Math.min(1, avg(1, 12) * 1.5);
    const mid = Math.min(1, avg(12, 52) * 2.1);
    const high = Math.min(1, avg(52, 180) * 2.8);
    const current = bandsRef.current;
    const blend = 0.55;
    bandsRef.current = {
      low: current.low * (1 - blend) + low * blend,
      mid: current.mid * (1 - blend) + mid * blend,
      high: current.high * (1 - blend) + high * blend,
      spectrum: current.spectrum.map((value, index) => value * (1 - blend) + (spectrum[index] ?? 0) * blend),
      level: Math.max(levelRef.current, low, mid, high),
      pulse: current.pulse,
      source,
    };
  }, []);

  const preferredVoice = pickVoice(voices, settings);
  const engineLabel =
    settings.ttsEngine === "elevenlabs"
      ? "ElevenLabs"
      : settings.ttsEngine === "edge"
        ? "Edge Neural"
        : preferredVoice?.name ?? "Sistem sesi";

  const clearSessionTimer = useCallback(() => {
    if (sessionTimerRef.current) {
      window.clearTimeout(sessionTimerRef.current);
      sessionTimerRef.current = null;
    }
  }, []);

  const armSession = useCallback(
    (active: boolean) => {
      clearSessionTimer();
      sessionRef.current = active;
      setSessionActive(active);
      if (active && settingsRef.current.continuousMode) {
        // A long quiet window keeps the conversation open without a repeat wake word.
        sessionTimerRef.current = window.setTimeout(() => {
          sessionRef.current = false;
          setSessionActive(false);
        }, 300_000);
      }
    },
    [clearSessionTimer]
  );

  const endSession = useCallback(() => {
    clearSessionTimer();
    sessionRef.current = false;
    setSessionActive(false);
  }, [clearSessionTimer]);

  const playWakeChime = useCallback(() => {
    try {
      const Ctx =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const now = ctx.currentTime;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.055, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
      gain.connect(ctx.destination);
      const first = ctx.createOscillator();
      first.type = "sine";
      first.frequency.setValueAtTime(740, now);
      first.frequency.exponentialRampToValueAtTime(1120, now + 0.16);
      first.connect(gain);
      first.start(now);
      first.stop(now + 0.2);
      window.setTimeout(() => void ctx.close().catch(() => undefined), 500);
    } catch {
      /* audio feedback is optional */
    }
  }, []);

  const stopSpeaking = useCallback(() => {
    speechGenerationRef.current += 1;
    speechQueueRef.current = [];
    synthCacheRef.current.clear();
    processingRef.current = false;
    lastSpokenRef.current = "";
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    if (audioRef.current) {
      try {
        audioRef.current.pause();
        audioRef.current.src = "";
      } catch {
        /* noop */
      }
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    if (ttsRafRef.current) {
      cancelAnimationFrame(ttsRafRef.current);
      ttsRafRef.current = null;
    }
    if (ttsCtxRef.current) {
      void ttsCtxRef.current.close().catch(() => undefined);
      ttsCtxRef.current = null;
    }
    resetBands();
    speakingRef.current = false;
    setSpeaking(false);
  }, [resetBands]);

  const playSystemUtterance = useCallback(
    (clean: string, generation: number) =>
      new Promise<void>((resolve) => {
        if (!("speechSynthesis" in window)) {
          resolve();
          return;
        }
        const utterance = new SpeechSynthesisUtterance(clean);
        const selected = pickVoice(window.speechSynthesis.getVoices(), settingsRef.current);
        if (selected) {
          utterance.voice = selected;
          utterance.lang = selected.lang;
        } else {
          utterance.lang = settingsRef.current.language;
        }
        utterance.rate = settingsRef.current.ttsRate;
        utterance.pitch = settingsRef.current.ttsPitch;
        utterance.volume = 1;
        const speechStart = () => {
          if (generation !== speechGenerationRef.current) return;
          bandsRef.current = { ...bandsRef.current, source: "tts", level: Math.max(0.22, bandsRef.current.level) };
        };
        const onBoundary = (event: SpeechSynthesisEvent) => {
          if (generation !== speechGenerationRef.current) return;
          // Real word timing from the speech engine drives the shell pulse.
          bandsRef.current = {
            ...bandsRef.current,
            source: "tts",
            pulse: 1,
            level: 0.3 + Math.min(0.45, (event.charLength || 5) / 24),
            low: 0.28,
            mid: 0.22,
            high: 0.12,
          };
        };
        utterance.onstart = speechStart;
        utterance.onboundary = onBoundary;
        utterance.onend = () => {
          if (generation === speechGenerationRef.current) resetBands();
          resolve();
        };
        utterance.onerror = (event) => {
          if (event.error !== "interrupted" && event.error !== "canceled" && generation === speechGenerationRef.current) {
            setVoiceError(
              event.error === "not-allowed"
                ? "Tarayıcı seslendirmeyi engelledi. Bir yanıtın ses simgesine dokunup izin ver."
                : "Seçili sistem sesi oynatılamadı. Ayarlar'dan farklı bir ses veya Edge Neural seç."
            );
          }
          if (generation === speechGenerationRef.current) resetBands();
          resolve();
        };
        try {
          window.speechSynthesis.speak(utterance);
        } catch {
          resolve();
        }
      }),
    [resetBands]
  );

  const playAudioUrl = useCallback(
    (url: string, generation: number, revoke = false) =>
      new Promise<void>((resolve) => {
        const audio = new Audio(url);
        audioRef.current = audio;
        let localCtx: AudioContext | null = null;
        let raf = 0;
        const cleanupAudio = () => {
          if (raf) cancelAnimationFrame(raf);
          raf = 0;
          if (ttsRafRef.current === raf) ttsRafRef.current = null;
          if (ttsCtxRef.current === localCtx) ttsCtxRef.current = null;
          localCtx?.close().catch(() => undefined);
          localCtx = null;
          if (generation === speechGenerationRef.current) resetBands();
          if (revoke) URL.revokeObjectURL(url);
        };
        const attachAnalyser = () => {
          try {
            const Ctx =
              window.AudioContext ??
              (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
            if (!Ctx) return;
            const ctx = new Ctx();
            localCtx = ctx;
            ttsCtxRef.current = ctx;
            const source = ctx.createMediaElementSource(audio);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 1024;
            analyser.smoothingTimeConstant = 0.72;
            source.connect(analyser);
            analyser.connect(ctx.destination);
            const freq = new Uint8Array(analyser.frequencyBinCount);
            const time = new Float32Array(analyser.fftSize);
            void ctx.resume().catch(() => undefined);
            const tick = () => {
              if (generation !== speechGenerationRef.current) return;
              analyser.getByteFrequencyData(freq);
              analyser.getFloatTimeDomainData(time);
              let sum = 0;
              for (let i = 0; i < time.length; i += 1) sum += time[i] * time[i];
              levelRef.current = Math.min(1, Math.sqrt(sum / time.length) * 6.2);
              applySpectrum(freq, "tts");
              bandsRef.current = { ...bandsRef.current, level: Math.max(levelRef.current, 0.18), source: "tts" };
              raf = requestAnimationFrame(tick);
              ttsRafRef.current = raf;
            };
            tick();
          } catch {
            /* playback still works without analysis */
          }
        };
        audio.onplay = attachAnalyser;
        audio.onended = () => {
          cleanupAudio();
          resolve();
        };
        audio.onerror = () => {
          cleanupAudio();
          resolve();
        };
        void audio
          .play()
          .then(() => undefined)
          .catch(() => {
            if (generation === speechGenerationRef.current) {
              setVoiceError("Tarayıcı otomatik ses oynatmayı engelledi. Bir yanıta tıklayarak sesi başlat.");
            }
            cleanupAudio();
            resolve();
          });
      }),
    [applySpectrum, resetBands]
  );

  const synthesizeElevenLabs = useCallback(async (clean: string): Promise<string | null> => {
    const current = settingsRef.current;
    if (!current.elevenApiKey) {
      setVoiceError("ElevenLabs API anahtarı girilmemiş. Sistem sesine geçildi.");
      return null;
    }
    const voiceId = current.elevenVoiceId.trim() || "pNInz6obpgDQGcFmaJgB";
    try {
      const response = await fetch(
        `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?optimize_streaming_latency=3&output_format=mp3_44100_128`,
        {
          method: "POST",
          headers: {
            "xi-api-key": current.elevenApiKey.trim(),
            "Content-Type": "application/json",
            Accept: "audio/mpeg",
          },
          body: JSON.stringify({
            text: clean,
            model_id: "eleven_multilingual_v2",
            voice_settings: {
              stability: 0.48,
              similarity_boost: 0.78,
              style: 0.12,
              use_speaker_boost: true,
            },
          }),
        }
      );
      if (!response.ok) {
        const detail = await response.text().catch(() => "");
        setVoiceError(
          response.status === 401
            ? "ElevenLabs anahtarı reddedildi. Sistem sesine geçildi."
            : `ElevenLabs ${response.status} döndürdü. Sistem sesine geçildi. ${detail.slice(0, 90)}`
        );
        return null;
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      audioUrlRef.current = url;
      return url;
    } catch {
      setVoiceError("ElevenLabs'e ulaşılamadı. Sistem sesine geçildi.");
      return null;
    }
  }, []);

  const synthesizeEdge = useCallback(async (clean: string): Promise<string | null> => {
    const bridge = window.mogAPI;
    if (!bridge?.synthesizeSpeech) {
      setVoiceError("Edge Neural, MOG masaüstü uygulamasında kullanılabilir. Sistem sesine geçildi.");
      return null;
    }
    try {
      const result = await bridge.synthesizeSpeech(clean, settingsRef.current.edgeVoice, {
        rate: settingsRef.current.ttsRate,
        pitch: settingsRef.current.ttsPitch,
      });
      if (!result.ok || !result.audio) {
        setVoiceError(result.message ?? "Edge Neural sentezi başarısız. Sistem sesine geçildi.");
        return null;
      }
      return result.audio;
    } catch {
      setVoiceError("Edge Neural köprüsü yanıt vermedi. Sistem sesine geçildi.");
      return null;
    }
  }, []);

  const processQueue = useCallback(async () => {
    if (processingRef.current) return;
    processingRef.current = true;
    const generation = speechGenerationRef.current;
    const cache = synthCacheRef.current;
    const cacheKey = (clean: string) =>
      `${settingsRef.current.ttsEngine}|${settingsRef.current.edgeVoice}|${settingsRef.current.elevenVoiceId}|${clean}`;
    const synthesize = (clean: string): Promise<string | null> => {
      const engine = settingsRef.current.ttsEngine;
      if (engine === "system") return Promise.resolve(null);
      const key = cacheKey(clean);
      const existing = cache.get(key);
      if (existing) return existing;
      const task = engine === "elevenlabs" ? synthesizeElevenLabs(clean) : synthesizeEdge(clean);
      cache.set(key, task);
      task.then(
        () => undefined,
        () => undefined
      );
      // Bound memory: stale pre-synthesized sentences are dropped.
      if (cache.size > 8) {
        const oldest = cache.keys().next().value;
        if (oldest) cache.delete(oldest);
      }
      return task;
    };
    while (speechQueueRef.current.length && generation === speechGenerationRef.current) {
      const next = speechQueueRef.current.shift();
      if (!next) continue;
      const clean = stripForSpeech(next, settingsRef.current.language);
      if (!clean) continue;
      const engine = settingsRef.current.ttsEngine;
      // Warm the next sentence while this one is spoken.
      const following = speechQueueRef.current[0];
      if (following) {
        const nextClean = stripForSpeech(following, settingsRef.current.language);
        if (nextClean) void synthesize(nextClean);
      }
      speakingRef.current = true;
      setSpeaking(true);
      if (engine !== "system") {
        const url = await synthesize(clean);
        cache.delete(cacheKey(clean));
        if (generation !== speechGenerationRef.current) break;
        if (url) {
          await playAudioUrl(url, generation, engine === "elevenlabs");
          continue;
        }
        if (generation !== speechGenerationRef.current) break;
        await playSystemUtterance(clean, generation);
      } else {
        await playSystemUtterance(clean, generation);
      }
    }
    if (generation === speechGenerationRef.current) {
      speakingRef.current = false;
      setSpeaking(false);
    }
    processingRef.current = false;
  }, [playAudioUrl, playSystemUtterance, synthesizeEdge, synthesizeElevenLabs]);

  const enqueueSpeech = useCallback(
    (text: string) => {
      if (!settingsRef.current.ttsEnabled) return;
      const clean = text.trim();
      if (!clean) return;
      speechQueueRef.current.push(clean);
      lastSpokenRef.current = `${lastSpokenRef.current} ${clean}`.slice(-2400);
      void processQueue();
    },
    [processQueue]
  );

  const speak = useCallback(
    (text: string) => {
      if (!settingsRef.current.ttsEnabled) {
        setVoiceError("Seslendirme kapalı. Sağ üstteki hoparlör düğmesinden açabilirsin.");
        return;
      }
      stopSpeaking();
      speechQueueRef.current.push(text);
      lastSpokenRef.current = stripForSpeech(text, settingsRef.current.language).slice(0, 2400);
      void processQueue();
    },
    [processQueue, stopSpeaking]
  );

  const stopMicCapture = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    levelRef.current = 0;
    if (!speakingRef.current) resetBands();
  }, [resetBands]);

  const stopListening = useCallback(() => {
    manualStopRef.current = true;
    listeningRef.current = false;
    if (restartTimerRef.current) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    if (interimTimerRef.current) {
      window.clearTimeout(interimTimerRef.current);
      interimTimerRef.current = null;
    }
    interimRef.current = "";
    lastAutoSentRef.current = "";
    try {
      recognitionRef.current?.abort();
    } catch {
      /* noop */
    }
    stopMicCapture();
    stopSpeaking();
    endSession();
    setListening(false);
    setInterim("");
  }, [endSession, stopMicCapture, stopSpeaking]);

  const startMicCapture = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) return false;
    try {
      const current = settingsRef.current;
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: current.echoCancellation,
          noiseSuppression: current.noiseSuppression,
          autoGainControl: true,
          channelCount: 1,
        },
      });
      streamRef.current = stream;
      noiseFloorRef.current = 0;
      calibrationStartRef.current = performance.now();
      calibrationSamplesRef.current = [];
      const Ctx =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return true;
      const audioCtx = new Ctx();
      audioCtxRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.75;
      source.connect(analyser);
      const buffer = new Float32Array(analyser.fftSize);
      const freq = new Uint8Array(analyser.frequencyBinCount);
      const sensitivity = Math.min(100, Math.max(0, current.micSensitivity)) / 100;
      // More sensitivity lowers the speech gate; the ambient floor raises it.
      const baseThreshold = 0.014 + (1 - sensitivity) * 0.075;
      thresholdRef.current = baseThreshold;
      const tick = () => {
        analyser.getFloatTimeDomainData(buffer);
        analyser.getByteFrequencyData(freq);
        let sum = 0;
        for (let i = 0; i < buffer.length; i += 1) sum += buffer[i] * buffer[i];
        const rms = Math.sqrt(sum / buffer.length);
        const elapsed = performance.now() - calibrationStartRef.current;
        if (elapsed < 700) {
          calibrationSamplesRef.current.push(rms);
          const samples = calibrationSamplesRef.current;
          const noise = samples.reduce((total, value) => total + value, 0) / Math.max(1, samples.length);
          noiseFloorRef.current = noise;
          thresholdRef.current = Math.max(baseThreshold, noise * 1.9 + 0.008);
        } else if (calibrationSamplesRef.current.length) {
          calibrationSamplesRef.current = [];
        }
        if (rms > thresholdRef.current) lastVoiceAtRef.current = Date.now();
        const scaled = Math.min(1, rms * 6.2);
        levelRef.current = levelRef.current * 0.7 + scaled * 0.3;
        if (!speakingRef.current) applySpectrum(freq, "mic");
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
      return true;
    } catch {
      setVoiceError("Mikrofona erişilemedi. Tarayıcı adres çubuğundan mikrofon iznini ver ve tekrar dene.");
      return false;
    }
  }, [applySpectrum]);

  const emitTranscript = useCallback(
    (raw: string) => {
      const text = raw.trim().replace(/\s+/g, " ");
      if (!text) return;
      // The same utterance already dispatched from the interim result.
      if (lastAutoSentRef.current && tokenOverlap(text, lastAutoSentRef.current) > 0.7) {
        lastAutoSentRef.current = "";
        setInterim("");
        return;
      }
      const current = settingsRef.current;
      const lower = normalizeSpeech(text);
      const wake = detectWakeCommand(text, current.wakeWord);

      // A stale/noise-only capture never reached the calibrated speech gate.
      const heardVoice = Date.now() - lastVoiceAtRef.current < 9000;
      if (!heardVoice && !wake.matched && text.split(/\s+/).length < 3) {
        setInterim("");
        return;
      }

      if (speakingRef.current) {
        const overlap = tokenOverlap(text, lastSpokenRef.current);
        const explicitStop = /^(mog|hey mog|mok|dur|sus|kes|stop|yeter)\b/i.test(lower);
        const wordCount = text.split(/\s+/).length;
        if (overlap > 0.62) return; // own speech echo
        if (explicitStop) {
          stopSpeaking();
          armSession(true);
          if (/^(mog\s+)?(dur|sus|kes|stop|yeter|sessiz)$/i.test(lower)) return;
        } else if (overlap < 0.42 && wordCount >= 2) {
          stopSpeaking(); // natural barge-in
        } else {
          return;
        }
      }

      if (wake.matched) {
        armSession(true);
        onWakeRef.current?.();
        if (wake.command.length > 0) {
          setInterim("");
          onTranscriptRef.current(normalizeTurkishTranscript(wake.command));
          if (!current.continuousMode) armSession(false);
        } else {
          setVoiceError("");
        }
        return;
      }

      if (current.wakeRequired && !sessionRef.current) {
        setInterim("");
        return;
      }

      armSession(true);
      setInterim("");
      // Turkish recognition sometimes turns "aç" into "aş"; recover open commands.
      const repaired = normalizeTurkishTranscript(text);
      onTranscriptRef.current(repaired);
      if (!current.continuousMode) armSession(false);
    },
    [armSession, stopSpeaking]
  );

  const ensureRecognition = useCallback(() => {
    if (recognitionRef.current) return recognitionRef.current;
    const Ctor = getRecognitionCtor();
    if (!Ctor) return null;
    const recognition = new Ctor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.lang = settingsRef.current.language;
    applyRecognitionPhrases(recognition, settingsRef.current.wakeWord);

    recognition.onresult = (event) => {
      let finalText = "";
      let interimText = "";
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const transcript = result[0]?.transcript ?? "";
        if (result.isFinal) finalText += ` ${transcript}`;
        else interimText += ` ${transcript}`;
      }
      const partial = interimText.trim();
      interimRef.current = partial;
      if (!speakingRef.current) {
        setInterim(partial.slice(-180));
        // Wake on the partial phrase so the session opens before the final result.
        if (
          partial &&
          !sessionRef.current &&
          settingsRef.current.wakeRequired &&
          detectWakeCommand(partial, settingsRef.current.wakeWord).matched
        ) {
          armSession(true);
          playWakeChime();
          onWakeRef.current?.();
        }
        // Dispatch a stable partial immediately instead of waiting for the
        // final result: the assistant starts answering noticeably sooner.
        if (interimTimerRef.current) window.clearTimeout(interimTimerRef.current);
        if (partial && settingsRef.current.autoSend) {
          interimTimerRef.current = window.setTimeout(() => {
            interimTimerRef.current = null;
            const stable = interimRef.current.trim();
            if (!stable || speakingRef.current) return;
            const current = settingsRef.current;
            const wake = detectWakeCommand(stable, current.wakeWord);
            let command = stable;
            if (wake.matched) {
              if (!wake.command) return;
              command = wake.command;
              armSession(true);
            } else if (current.wakeRequired && !sessionRef.current) {
              return;
            }
            if (command.split(/\s+/).length < 2 && command.length < 6) return;
            const heardRecently = Date.now() - lastVoiceAtRef.current < 3000;
            if (!heardRecently && !wake.matched) return;
            lastAutoSentRef.current = stable;
            interimRef.current = "";
            setInterim("");
            armSession(true);
            onTranscriptRef.current(normalizeTurkishTranscript(command));
            if (!current.continuousMode) armSession(false);
          }, 850);
        }
      }
      if (finalText.trim()) {
        if (interimTimerRef.current) {
          window.clearTimeout(interimTimerRef.current);
          interimTimerRef.current = null;
        }
        emitTranscript(finalText);
        setInterim("");
      }
    };

    recognition.onerror = (event) => {
      const code = event.error;
      if (code === "no-speech" || code === "aborted") return;
      if (code === "not-allowed" || code === "service-not-allowed") {
        setVoiceError("Mikrofon izni verilmedi. Tarayıcı ayarlarından bu siteye mikrofon erişimi tanı.");
        listeningRef.current = false;
        manualStopRef.current = true;
        setListening(false);
        stopMicCapture();
        return;
      }
      if (code === "audio-capture") {
        setVoiceError("Ses giriş cihazı bulunamadı. Bir mikrofon bağlayıp tekrar dene.");
        return;
      }
      if (code === "language-not-supported") {
        setVoiceError("Seçili dil bu tarayıcının konuşma tanıma motorunda desteklenmiyor.");
        return;
      }
      if (code === "network") {
        setVoiceError("Konuşma tanıma servisine ulaşılamadı. İnternet bağlantısını kontrol et.");
        return;
      }
      // Contextual phrase biasing is optional; unsupported engines must not
      // surface a scary error or stop the session.
      if (code === "phrases-not-supported") return;
      setVoiceError(`Konuşma tanıma hatası: ${code}`);
    };

    recognition.onend = () => {
      if (!listeningRef.current || manualStopRef.current) {
        setListening(false);
        return;
      }
      if (restartTimerRef.current) window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = window.setTimeout(() => {
        if (!listeningRef.current) return;
        try {
          recognition.lang = settingsRef.current.language;
          applyRecognitionPhrases(recognition, settingsRef.current.wakeWord);
          recognition.start();
        } catch {
          /* previous session still closing */
        }
      }, 300);
    };

    recognitionRef.current = recognition;
    return recognition;
  }, [emitTranscript, stopMicCapture, armSession, playWakeChime]);

  const startListening = useCallback(async () => {
    setVoiceError("");
    if (!settingsRef.current.micEnabled) {
      setVoiceError("Mikrofon Ayarlar'dan kapatılmış. Önce mikrofon erişimini aç.");
      return;
    }
    if (!getRecognitionCtor()) {
      setVoiceError("Bu tarayıcı konuşma tanımayı desteklemiyor. Chrome veya Edge'in güncel sürümünü kullan.");
      return;
    }
    if (listeningRef.current) return;
    manualStopRef.current = false;
    const recognition = ensureRecognition();
    if (!recognition) return;
    const captured = await startMicCapture();
    if (!captured && !settingsRef.current.micEnabled) return;
    try {
      recognition.lang = settingsRef.current.language;
      applyRecognitionPhrases(recognition, settingsRef.current.wakeWord);
      recognition.start();
      listeningRef.current = true;
      setListening(true);
    } catch {
      setVoiceError("Mikrofon başlatılamadı. Sayfayı yenileyip tekrar dene.");
      stopMicCapture();
    }
  }, [ensureRecognition, startMicCapture, stopMicCapture]);

  const toggleListening = useCallback(() => {
    if (listeningRef.current) stopListening();
    else void startListening();
  }, [startListening, stopListening]);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const load = () => setVoices(window.speechSynthesis.getVoices());
    load();
    window.speechSynthesis.addEventListener("voiceschanged", load);
    return () => window.speechSynthesis.removeEventListener("voiceschanged", load);
  }, []);

  useEffect(() => {
    if (recognitionRef.current) recognitionRef.current.lang = settings.language;
  }, [settings.language]);

  useEffect(() => {
    return () => {
      listeningRef.current = false;
      manualStopRef.current = true;
      try {
        recognitionRef.current?.abort();
      } catch {
        /* noop */
      }
      streamRef.current?.getTracks().forEach((track) => track.stop());
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (audioCtxRef.current) void audioCtxRef.current.close().catch(() => undefined);
      if (sessionTimerRef.current) window.clearTimeout(sessionTimerRef.current);
      if (restartTimerRef.current) window.clearTimeout(restartTimerRef.current);
      if (interimTimerRef.current) window.clearTimeout(interimTimerRef.current);
      synthCacheRef.current.clear();
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
      if (audioRef.current) audioRef.current.pause();
      if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
      if (ttsRafRef.current) cancelAnimationFrame(ttsRafRef.current);
      if (ttsCtxRef.current) void ttsCtxRef.current.close().catch(() => undefined);
    };
  }, []);

  return {
    supported,
    listening,
    interim,
    speaking,
    sessionActive,
    voiceError,
    voices,
    levelRef,
    bandsRef,
    thresholdRef,
    noiseFloorRef,
    startListening,
    stopListening,
    toggleListening,
    speak,
    enqueueSpeech,
    stopSpeaking,
    endSession,
    preferredVoiceName: preferredVoice?.name ?? "",
    engineLabel,
  };
}
