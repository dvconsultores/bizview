/** Record one push-to-talk command (feature 069).
 *
 * Ogg Opus through `MediaRecorder` when the engine can produce it (Firefox/Safari); otherwise the
 * Web Audio graph captures Float32 PCM and a worker downsamples it to 16 kHz mono 16-bit WAV,
 * which the provider also accepts. Chromium's WebM/Opus is deliberately not used: the provider
 * accepts Ogg Opus or WAV only (research R1/R8).
 */

import { requestMicrophone, stopStream } from "./microphone";

export interface Recording {
  blob: Blob;
  durationMs: number;
  kind: "ogg" | "wav";
}

export type AutoStopReason = "timeout" | "silence" | "no_speech";

const OGG = "audio/ogg;codecs=opus";
const MAX_MS = 20_000;
const SILENCE_MS = 2_000;
const NO_SPEECH_MS = 8_000;
const LEVEL_FLOOR = 0.01;
const NOISE_MULTIPLIER = 2;
const METER_INTERVAL_MS = 100;

export class RecorderUnavailable extends Error {}

export class VoiceRecorder {
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private context: AudioContext | null = null;
  private processor: ScriptProcessorNode | null = null;
  private analyser: AnalyserNode | null = null;
  private sink: GainNode | null = null;
  private meterSink: GainNode | null = null;
  private chunks: Float32Array[] = [];
  private sampleRate = 48_000;
  private startedAt = 0;
  private timer: number | undefined;
  private meterTimer: number | undefined;
  private lastSound = 0;
  private speechSeen = false;
  private noiseFloor = LEVEL_FLOOR;
  private stopping = false;
  private stopResolve: ((value: Recording | null) => void) | null = null;
  private stopped = false;

  onLevel: ((level: number) => void) | null = null;
  onAutoStop: ((reason: AutoStopReason) => void) | null = null;

  get active(): boolean {
    return this.stream !== null && !this.stopping;
  }

  get elapsedMs(): number {
    return this.startedAt ? Date.now() - this.startedAt : 0;
  }

  async start(stream?: MediaStream | Promise<MediaStream>): Promise<void> {
    if (this.stream) return;
    this.stopping = false;
    this.stopped = false;
    this.chunks = [];
    // The caller may have asked for the stream synchronously in the user gesture; waiting for it
    // here is fine because the permission prompt is already open (Safari/Firefox requirement).
    this.stream = await (stream ?? requestMicrophone());
    this.startedAt = Date.now();
    this.lastSound = Date.now();
    this.speechSeen = false;
    this.noiseFloor = LEVEL_FLOOR;
    if (this.canRecordOgg()) {
      await this.startOgg();
    } else {
      await this.startWav();
    }
    this.timer = window.setTimeout(() => {
      if (this.active) this.onAutoStop?.("timeout");
    }, MAX_MS);
  }

  private canRecordOgg(): boolean {
    return typeof MediaRecorder !== "undefined"
      && typeof MediaRecorder.isTypeSupported === "function"
      && MediaRecorder.isTypeSupported(OGG);
  }

  private async startOgg(): Promise<void> {
    if (!this.stream) throw new RecorderUnavailable("stream");
    this.recorder = new MediaRecorder(this.stream, { mimeType: OGG, audioBitsPerSecond: 32_000 });
    this.pending = [];
    this.recorder.ondataavailable = (event) => {
      if (event.data.size > 0) this.pending?.push(event.data);
    };
    this.recorder.onstop = () => {
      const blob = new Blob(this.pending ?? [], { type: OGG });
      this.finish({ blob, durationMs: this.elapsedMs, kind: "ogg" });
    };
    this.setupAnalyser(this.stream);
    await this.resumeContext();
    this.startMeter();
    this.recorder.start();
  }

  private pending: Blob[] | null = null;

  private async startWav(): Promise<void> {
    if (!this.stream) throw new RecorderUnavailable("stream");
    const Ctor = window.AudioContext
      ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) throw new RecorderUnavailable("audio_context");
    this.context = new Ctor();
    this.sampleRate = this.context.sampleRate;
    const source = this.context.createMediaStreamSource(this.stream);
    this.setupAnalyser(this.stream);
    this.processor = this.context.createScriptProcessor(4096, 1, 1);
    this.processor.onaudioprocess = (event) => {
      if (this.stopping || !this.processor) return;
      this.chunks.push(new Float32Array(event.inputBuffer.getChannelData(0)));
    };
    this.sink = this.context.createGain();
    this.sink.gain.value = 0;
    source.connect(this.processor);
    this.processor.connect(this.sink);
    this.sink.connect(this.context.destination);
    await this.resumeContext();
    this.startMeter();
  }

  private setupAnalyser(stream: MediaStream): void {
    const Ctor = window.AudioContext
      ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!this.context && Ctor) this.context = new Ctor();
    if (!this.context) return;
    const source = this.context.createMediaStreamSource(stream);
    this.analyser = this.context.createAnalyser();
    this.analyser.fftSize = 1024;
    // A silent sink keeps the analyser graph running on Safari, where an analyser with no output
    // can stay suspended and report zeros (which would auto-stop while the reader is speaking).
    if (!this.meterSink) {
      this.meterSink = this.context.createGain();
      this.meterSink.gain.value = 0;
      this.meterSink.connect(this.context.destination);
    }
    source.connect(this.analyser);
    this.analyser.connect(this.meterSink);
  }

  private async resumeContext(): Promise<void> {
    if (this.context?.state !== "suspended") return;
    try {
      await this.context.resume();
    } catch {
      // Safari may keep it suspended when the permission prompt consumed the gesture; recording
      // still works and the user can stop manually.
    }
  }

  private startMeter(): void {
    const analyser = this.analyser;
    let data: Float32Array | null = null;
    this.meterTimer = window.setInterval(() => {
      if (!this.active) return;
      let level = 0;
      if (analyser) {
        if (!data) data = new Float32Array(analyser.fftSize);
        analyser.getFloatTimeDomainData(data as Float32Array<ArrayBuffer>);
        let sum = 0;
        for (const sample of data) sum += sample * sample;
        level = Math.sqrt(sum / data.length);
      }
      this.onLevel?.(Math.min(1, level * 6));
      // Follow the room's noise floor instead of a single hard threshold: phone microphones can
      // sit above 0.012 RMS in a quiet office, while a quiet room can be much lower.
      if (level < this.noiseFloor) this.noiseFloor = level;
      const threshold = Math.max(LEVEL_FLOOR, this.noiseFloor * NOISE_MULTIPLIER);
      const now = Date.now();
      if (level > threshold) {
        this.speechSeen = true;
        this.lastSound = now;
      } else if (this.speechSeen && now - this.lastSound >= SILENCE_MS) {
        // The reader stopped talking: send without waiting for a manual stop.
        this.onAutoStop?.("silence");
      } else if (!this.speechSeen && now - this.startedAt >= NO_SPEECH_MS) {
        this.onAutoStop?.("no_speech");
      }
    }, METER_INTERVAL_MS);
  }

  async stop(): Promise<Recording | null> {
    if (!this.stream || this.stopping) return null;
    this.stopping = true;
    this.clearTimers();
    if (this.recorder && this.recorder.state !== "inactive") {
      return new Promise<Recording | null>((resolve) => {
        this.stopResolve = resolve;
        this.recorder?.stop();
      });
    }
    if (this.processor) {
      this.processor.onaudioprocess = null;
      this.processor.disconnect();
      this.processor = null;
    }
    const chunks = this.chunks;
    this.chunks = [];
    const sampleRate = this.sampleRate;
    this.teardown();
    if (chunks.length === 0) return null;
    const blob = await encodeWav(chunks, sampleRate);
    if (!blob) return null;
    return { blob, durationMs: this.elapsedMs, kind: "wav" };
  }

  cancel(): void {
    this.stopping = true;
    this.clearTimers();
    if (this.recorder && this.recorder.state !== "inactive") {
      try {
        this.recorder.stop();
      } catch {
        /* already stopped */
      }
    }
    if (this.processor) {
      this.processor.onaudioprocess = null;
      this.processor.disconnect();
      this.processor = null;
    }
    this.chunks = [];
    this.teardown();
    this.finish(null);
  }

  private finish(recording: Recording | null): void {
    if (this.stopped) return;
    this.stopped = true;
    const resolve = this.stopResolve;
    this.stopResolve = null;
    this.teardown();
    resolve?.(recording);
  }

  private teardown(): void {
    this.clearTimers();
    try {
      stopStream(this.recorder?.stream);
    } catch {
      /* already gone */
    }
    this.recorder = null;
    this.pending = null;
    stopStream(this.stream);
    this.stream = null;
    try {
      this.meterSink?.disconnect();
    } catch {
      /* already gone */
    }
    this.meterSink = null;
    if (this.context) {
      void this.context.close().catch(() => undefined);
      this.context = null;
    }
    this.analyser = null;
    this.sink = null;
  }

  private clearTimers(): void {
    if (this.timer) window.clearTimeout(this.timer);
    if (this.meterTimer) window.clearInterval(this.meterTimer);
    this.timer = undefined;
    this.meterTimer = undefined;
  }
}

/** The WAV path's encoder lives in a worker so the main thread keeps the level meter smooth. */
export async function encodeWav(chunks: Float32Array[], sampleRate: number): Promise<Blob | null> {
  if (typeof Worker === "undefined") return null;
  try {
    const worker = new Worker(new URL("./wav.worker.ts", import.meta.url), { type: "module" });
    const buffer = await new Promise<ArrayBuffer | null>((resolve) => {
      let settled = false;
      const finish = (value: ArrayBuffer | null) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        worker.terminate();
        resolve(value);
      };
      const timer = window.setTimeout(() => finish(null), 8_000);
      worker.onmessage = (event: MessageEvent<ArrayBuffer>) => finish(event.data);
      worker.onerror = () => finish(null);
      worker.postMessage({ chunks, sampleRate });
    });
    return buffer ? new Blob([buffer], { type: "audio/wav" }) : null;
  } catch {
    return null;
  }
}
