import { bus as globalBus, type EventBus } from '@/core/EventBus';
import type { GameEvents } from '@/types';

/**
 * Mossy's voice. Text is always on screen; voice is an extra, opt-in via V or
 * clicking the HUD voice pill.
 *
 * Turning voice on starts a silent-input Vapi call (a synthetic silent Web
 * Audio track avoids microphone permission prompts and never fails on missing
 * mics), waits for Vapi's `call-start` readiness event, and speaks every Mossy
 * line via `vapi.say()`.
 *
 * Fallback order: Vapi -> browser `speechSynthesis` -> silence.
 * Phaser-free so unit tests run directly in Node; mute sync flows via EventBus.
 */

export type VoiceState = 'off' | 'connecting' | 'on' | 'failed';

export interface VapiStartOptions {
  microphonePreflightEnabled?: boolean;
  clientSideNoiseCancellationEnabled?: boolean;
}

/** The slice of the Vapi web SDK we use, so tests can fake it. */
export interface VapiLike {
  start(
    assistantId: string,
    overrides?: Record<string, unknown>,
    squad?: unknown,
    workflow?: unknown,
    workflowOverrides?: unknown,
    options?: VapiStartOptions,
  ): Promise<unknown>;
  stop(): Promise<void> | void;
  say(message: string, endCallAfterSpoken?: boolean, interruptionsEnabled?: boolean): void;
  setMuted(mute: boolean): void;
  setVolume?(volume: number): void;
  on(event: 'call-start' | 'call-end' | 'error', handler: (...args: unknown[]) => void): unknown;
}

export interface VoiceDeps {
  bus: EventBus<GameEvents>;
  /** `null` when no Vapi keys are configured. */
  loadVapi: (() => Promise<VapiLike>) | null;
  assistantId: string;
  /** Browser TTS, or `null` when unavailable. */
  synth: ((text: string) => void) | null;
  /** Cancel in-flight browser TTS when muted. */
  cancelSynth?: () => void;
  /** Legacy/test mute predicate (combined with EventBus `audio:muted`). */
  isMuted: () => boolean;
  storage: Pick<Storage, 'getItem' | 'setItem'> | null;
  startTimeoutMs?: number;
  /** Max time to wait after `vapi.start()` for Vapi's `call-start` ready signal. */
  readyWaitMs?: number;
  now?: () => number;
}

const PREF_KEY = 'decodify.voice.v1';
const RECENT_LINE_MS = 6_000;
const MAX_AUTO_RETRIES = 2;
const RETRY_BACKOFF_MS = [5_000, 15_000] as const;
const NON_FATAL_ERROR_RE = /^(?:audio-processing-|audio-processor-|audio-observer-)/;

export class MossyVoice {
  state: VoiceState = 'off';
  /** Why Vapi last failed (shown in the console, handy when debugging keys). */
  lastError = '';
  private vapi: VapiLike | null = null;
  private wanted = false;
  private audioMuted = false;
  private pendingLine: string | null = null;
  private lastLine: { text: string; at: number } | null = null;
  private connectEpoch = 0;
  private cancelReady: (() => void) | null = null;
  private autoRetries = 0;
  private nextReconnectAt = 0;
  private hydratedConnectDone = false;

  constructor(private readonly deps: VoiceDeps) {
    this.wanted = deps.storage?.getItem(PREF_KEY) === '1';
  }

  get available(): boolean {
    return this.deps.loadVapi !== null || this.deps.synth !== null;
  }

  private now(): number {
    return this.deps.now ? this.deps.now() : Date.now();
  }

  private isAudioMuted(): boolean {
    return this.audioMuted || this.deps.isMuted();
  }

  private get isSpeakingActive(): boolean {
    return this.wanted && (this.state === 'on' || (this.state === 'failed' && this.deps.synth !== null));
  }

  /** Subscribe to Mossy and wait for the first key press (browsers need a gesture). */
  start(
    target: Pick<Window, 'addEventListener'> | null = typeof window === 'undefined' ? null : window,
  ): void {
    this.deps.bus.on('mossy:line', ({ text }) => {
      this.lastLine = { text, at: this.now() };
      this.speak(text);
    });
    this.deps.bus.on('audio:muted', ({ muted }) => this.setAudioMuted(muted));
    target?.addEventListener('keydown', (event) => {
      const e = event as KeyboardEvent;
      if (e.repeat) return;
      if (e.code === 'KeyV') {
        void this.toggle();
      } else if (this.wanted && this.state === 'off' && !this.hydratedConnectDone) {
        this.hydratedConnectDone = true;
        void this.connect();
      }
    });
    target?.addEventListener('beforeunload', () => void this.stopCall());
  }

  setAudioMuted(muted: boolean): void {
    this.audioMuted = muted;
    this.vapi?.setVolume?.(muted ? 0 : 1);
    if (muted) this.deps.cancelSynth?.();
  }

  async toggle(): Promise<void> {
    this.wanted = !this.wanted;
    this.hydratedConnectDone = true;
    this.deps.storage?.setItem(PREF_KEY, this.wanted ? '1' : '0');

    if (this.wanted) {
      this.autoRetries = 0;
      this.nextReconnectAt = 0;
      if (this.isAudioMuted()) {
        this.deps.bus.emit('toast', { text: 'Sound is muted — press M to hear Mossy.' });
      } else if (!this.pendingLine) {
        const recent = this.lastLine && this.now() - this.lastLine.at < RECENT_LINE_MS;
        this.pendingLine = recent && this.lastLine ? this.lastLine.text : 'Mossy voice online.';
      }
      await this.connect();
    } else {
      await this.stopCall();
    }
    this.announce();
  }

  speak(text: string): void {
    if (!this.wanted || this.isAudioMuted()) return;
    try {
      if (this.state === 'on' && this.vapi) {
        this.vapi.say(text, false, false);
      } else if (this.state === 'connecting') {
        this.pendingLine = text;
      } else if (this.state === 'failed' || this.deps.loadVapi === null) {
        this.deps.synth?.(text);
      } else if (this.state === 'off') {
        this.pendingLine = text;
        this.tryAutoReconnect();
      }
    } catch (error) {
      this.fail(error);
    }
  }

  private tryAutoReconnect(): void {
    if (this.autoRetries >= MAX_AUTO_RETRIES) return;
    const now = this.now();
    if (now < this.nextReconnectAt) return;
    const delay = RETRY_BACKOFF_MS[Math.min(this.autoRetries, RETRY_BACKOFF_MS.length - 1)];
    this.autoRetries += 1;
    this.nextReconnectAt = now + delay;
    void this.connect();
  }

  private flushPending(): void {
    const line = this.pendingLine;
    this.pendingLine = null;
    if (!line || !this.wanted || this.isAudioMuted()) return;
    try {
      if (this.state === 'on' && this.vapi) {
        this.vapi.say(line, false, false);
      } else if (this.state === 'failed' || this.deps.loadVapi === null) {
        this.deps.synth?.(line);
      }
    } catch (error) {
      this.fail(error);
    }
  }

  private async connect(): Promise<void> {
    if (this.state === 'connecting' || this.state === 'on') return;
    const { loadVapi, assistantId } = this.deps;
    if (!loadVapi || !assistantId) {
      this.setState(this.deps.synth ? 'failed' : 'off');
      this.flushPending();
      return;
    }

    const epoch = ++this.connectEpoch;
    this.setState('connecting');

    let vapi: VapiLike | null = null;
    try {
      vapi = await loadVapi();
      if (epoch !== this.connectEpoch || !this.wanted) {
        safeStop(vapi);
        return;
      }

      this.vapi = vapi;

      let callStarted = false;
      let resolveReady: (() => void) | null = null;
      const readyPromise = new Promise<void>((resolve) => {
        resolveReady = resolve;
      });
      const markReady = (): void => {
        if (callStarted) return;
        callStarted = true;
        resolveReady?.();
      };

      vapi.on('call-start', () => {
        if (this.vapi === vapi) markReady();
      });
      vapi.on('call-end', () => {
        if (this.vapi !== vapi) return;
        this.vapi = null;
        markReady();
        if (this.is('on') || this.is('connecting')) this.setState('off');
      });
      vapi.on('error', (error) => {
        if (this.vapi !== vapi) return;
        if (isNonFatalVapiError(error)) return;
        markReady();
        this.fail(error);
      });

      vapi.setVolume?.(this.isAudioMuted() ? 0 : 1);

      const started = await withTimeout(
        vapi.start(
          assistantId,
          { firstMessageMode: 'assistant-waits-for-user', maxDurationSeconds: 1800 },
          undefined,
          undefined,
          undefined,
          { microphonePreflightEnabled: false, clientSideNoiseCancellationEnabled: false },
        ),
        this.deps.startTimeoutMs ?? 10_000,
      );

      if (epoch !== this.connectEpoch || !this.wanted) {
        safeStop(vapi);
        return;
      }

      if (!started) {
        if (this.is('connecting')) this.fail(new Error('Vapi call failed to start'));
        return;
      }

      vapi.setMuted(true); // outbound speech only

      const readyWaitMs = this.deps.readyWaitMs ?? 0;
      if (!callStarted && readyWaitMs > 0) {
        await this.waitForReady(readyPromise, readyWaitMs);
      }

      if (epoch !== this.connectEpoch || !this.wanted) {
        safeStop(vapi);
        return;
      }

      if (this.is('connecting') && this.vapi === vapi) {
        this.autoRetries = 0;
        this.setState('on');
        this.flushPending();
      }
    } catch (error) {
      if (epoch !== this.connectEpoch || !this.wanted) {
        safeStop(vapi);
        return;
      }
      if (this.is('connecting')) this.fail(error);
    }
  }

  private waitForReady(readyPromise: Promise<void>, ms: number): Promise<void> {
    return new Promise<void>((resolve) => {
      const done = (): void => {
        clearTimeout(timer);
        if (this.cancelReady === done) this.cancelReady = null;
        resolve();
      };
      const timer = setTimeout(done, ms);
      this.cancelReady = done;
      void readyPromise.then(done);
    });
  }

  private async stopCall(): Promise<void> {
    this.connectEpoch += 1;
    this.cancelReady?.();
    this.cancelReady = null;
    this.pendingLine = null;
    this.deps.cancelSynth?.();
    const vapi = this.vapi;
    this.vapi = null;
    this.setState('off');
    try {
      await vapi?.stop();
    } catch {
      /* already stopped */
    }
  }

  /** State check behind a method so TypeScript does not keep a stale narrowing across awaits. */
  private is(state: VoiceState): boolean {
    return this.state === state;
  }

  private fail(error?: unknown): void {
    if (this.is('failed') && !this.vapi) return;
    this.lastError = describe(error);
    console.warn(`[voice] Vapi unavailable, using browser speech: ${this.lastError}`);
    this.cancelReady?.();
    this.cancelReady = null;
    const vapi = this.vapi;
    this.vapi = null;
    safeStop(vapi);
    this.setState(this.deps.synth ? 'failed' : 'off');
    this.flushPending();
  }

  private setState(state: VoiceState): void {
    this.state = state;
    this.announce();
  }

  private announce(): void {
    this.deps.bus.emit('voice:status', {
      state: this.state,
      wanted: this.wanted,
      speaking: this.isSpeakingActive,
    });
  }
}

export function isNonFatalVapiError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const type = (error as { type?: unknown }).type;
  return typeof type === 'string' && NON_FATAL_ERROR_RE.test(type);
}

function safeStop(vapi: VapiLike | null): void {
  if (!vapi) return;
  try {
    void Promise.resolve(vapi.stop()).catch(() => {});
  } catch {
    /* ignore */
  }
}

function describe(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  try {
    return JSON.stringify(error)?.slice(0, 300) ?? 'unknown error';
  } catch {
    return 'unknown error';
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('voice timeout')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

/* ---------------------------------------------------------- real wiring */

function browserSynth(): ((text: string) => void) | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  return (text) => {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.05;
    utterance.pitch = 1.25;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  };
}

function cancelBrowserSynth(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

/**
 * Create a silent synthetic MediaStreamTrack so Daily joins without calling
 * `getUserMedia()` (zero mic permission prompt, works on systems with no mic).
 */
function createSilentAudioTrack(): { track: MediaStreamTrack; cleanup: () => void } | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  try {
    const ctx = new AudioCtx();
    const dest = ctx.createMediaStreamDestination();
    const track = dest.stream.getAudioTracks()[0];
    if (!track) {
      void ctx.close().catch(() => {});
      return null;
    }
    return {
      track,
      cleanup: () => {
        track.stop();
        void ctx.close().catch(() => {});
      },
    };
  } catch {
    return null;
  }
}

type VapiClass = new (
  publicKey: string,
  apiBaseUrl?: string,
  dailyCallConfig?: Record<string, unknown>,
  dailyCallObject?: { audioSource?: MediaStreamTrack | string | boolean },
) => VapiLike;

/**
 * The SDK is a CommonJS package: depending on the bundler, the class is the
 * module's `default`, or `default.default`, or `Vapi`. Find whichever is real.
 */
export function pickVapiClass(mod: unknown): VapiClass {
  const candidates: unknown[] = [];
  let node: unknown = mod;
  for (let depth = 0; depth < 3 && node && typeof node === 'object'; depth++) {
    const record = node as Record<string, unknown>;
    candidates.push(record.Vapi, record.default);
    node = record.default;
  }
  candidates.push(mod);
  const found = candidates.find((c) => typeof c === 'function');
  if (!found) throw new Error('Vapi SDK export not found');
  return found as VapiClass;
}

function env(key: string): string {
  const value: unknown = import.meta.env?.[key];
  return typeof value === 'string' ? value : '';
}

const publicKey = env('VITE_VAPI_PUBLIC_KEY');

export const voice = new MossyVoice({
  bus: globalBus,
  loadVapi: publicKey
    ? async () => {
        const Vapi = pickVapiClass(await import('@vapi-ai/web'));
        const silent = createSilentAudioTrack();
        const instance = silent
          ? new Vapi(publicKey, undefined, undefined, { audioSource: silent.track })
          : new Vapi(publicKey);
        if (silent) {
          const origStop = instance.stop.bind(instance);
          instance.stop = async () => {
            try {
              await origStop();
            } finally {
              silent.cleanup();
            }
          };
        }
        return instance;
      }
    : null,
  assistantId: env('VITE_VAPI_ASSISTANT_ID'),
  synth: browserSynth(),
  cancelSynth: cancelBrowserSynth,
  isMuted: () => false, // live mute sync arrives over EventBus `audio:muted`
  storage: typeof localStorage === 'undefined' ? null : localStorage,
  readyWaitMs: 3_500,
});

export function startVoice(): void {
  voice.start();
}
