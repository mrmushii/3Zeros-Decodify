import { isMuted } from '@/audio/mute';
import { bus as globalBus, type EventBus } from '@/core/EventBus';
import type { GameEvents } from '@/types';

/**
 * Mossy's voice. Text is always on screen; voice is an extra, OFF by default.
 *
 *   V  cycles the voice (remembered): off -> Groq -> Vapi -> off.
 *      Groq: one text-to-speech request per line through our `/llm` proxy
 *            (neural voice, no microphone, about a second to first sound).
 *      Vapi: a call with the mic muted; every line is spoken with `vapi.say()`.
 *            The call is opened with a long silence timeout so it does not
 *            hang up between Mossy's lines, and reopened if it drops.
 *   A mode that is not configured is skipped.
 *
 * If the chosen voice fails, the browser's speechSynthesis is the fallback.
 * Nothing here can throw into the game.
 *
 * Keys: only the PUBLIC key and the assistant id are read (`VITE_` variables
 * are public by design). The Vapi private key must never be used in `src/`.
 */

export type VoiceState = 'off' | 'connecting' | 'on' | 'failed';
export type VoiceMode = 'off' | 'groq' | 'vapi';

/** The slice of the Vapi web SDK we use, so tests can fake it. */
export interface VapiLike {
  start(assistantId: string, overrides?: Record<string, unknown>): Promise<unknown>;
  stop(): Promise<void> | void;
  say(message: string, endCallAfterSpoken?: boolean, interruptionsEnabled?: boolean): void;
  setMuted(mute: boolean): void;
  on(event: 'call-start' | 'call-end' | 'error', handler: (...args: unknown[]) => void): unknown;
}

export interface VoiceDeps {
  bus: EventBus<GameEvents>;
  /** `null` when no Vapi keys are configured. */
  loadVapi: (() => Promise<VapiLike>) | null;
  assistantId: string;
  /** Groq text-to-speech: resolves false on any failure. `null` when not available. */
  tts: ((text: string) => Promise<boolean>) | null;
  /** Browser TTS, or `null` when unavailable. */
  synth: ((text: string) => void) | null;
  /** Is the game muted (M)? Browser TTS must respect it. */
  isMuted: () => boolean;
  storage: Pick<Storage, 'getItem' | 'setItem'> | null;
  startTimeoutMs?: number;
}

const PREF_KEY = 'decodify.voice.v1';

export class MossyVoice {
  state: VoiceState = 'off';
  /** Why Vapi last failed (shown in the console, handy when debugging keys). */
  lastError = '';
  mode: VoiceMode = 'off';
  private vapi: VapiLike | null = null;

  constructor(private readonly deps: VoiceDeps) {
    const saved = deps.storage?.getItem(PREF_KEY);
    const mode: VoiceMode = saved === 'groq' ? 'groq' : saved === 'vapi' || saved === '1' ? 'vapi' : 'off';
    this.mode = this.usable(mode) ? mode : 'off';
    if (this.mode === 'groq') this.state = 'on';
  }

  private get wanted(): boolean {
    return this.mode !== 'off';
  }

  private usable(mode: VoiceMode): boolean {
    if (mode === 'groq') return this.deps.tts !== null;
    if (mode === 'vapi') return this.deps.loadVapi !== null && this.deps.assistantId !== '';
    return true;
  }

  get available(): boolean {
    return this.deps.tts !== null || this.deps.loadVapi !== null || this.deps.synth !== null;
  }

  /** Subscribe to Mossy and wait for the first key press (browsers need a gesture). */
  start(
    target: Pick<Window, 'addEventListener'> | null = typeof window === 'undefined' ? null : window,
  ): void {
    this.deps.bus.on('mossy:line', ({ text }) => this.speak(text));
    target?.addEventListener('keydown', (event) => {
      const e = event as KeyboardEvent;
      if (e.repeat) return;
      if (e.code === 'KeyV') void this.toggle();
      else if (this.mode === 'vapi' && this.state === 'off') void this.connect();
    });
    target?.addEventListener('beforeunload', () => void this.stopCall());
  }

  /** V: next configured mode in off -> groq -> vapi -> off. */
  async toggle(): Promise<void> {
    const order: VoiceMode[] = ['off', 'groq', 'vapi'];
    let next = this.mode;
    do next = order[(order.indexOf(next) + 1) % order.length]!;
    while (!this.usable(next));

    if (this.mode === 'vapi') await this.stopCall();
    this.mode = next;
    this.deps.storage?.setItem(PREF_KEY, next === 'off' ? '0' : next);
    if (next === 'vapi') {
      this.state = 'off'; // leaving Groq's 'on' so connect() starts a call
      await this.connect();
    }
    else this.setState(next === 'groq' ? 'on' : 'off');
    this.announce();
  }

  speak(text: string): void {
    if (!this.wanted || this.deps.isMuted()) return;
    try {
      if (this.state === 'failed' || (this.mode === 'vapi' && this.deps.loadVapi === null)) {
        this.deps.synth?.(text);
      } else if (this.mode === 'groq' && this.deps.tts) {
        void this.deps.tts(text).then((ok) => {
          if (ok || this.mode !== 'groq') return;
          this.lastError = 'Groq speech failed (has the org accepted the Orpheus model terms?)';
          console.warn(`[voice] ${this.lastError}; using browser speech for this line`);
          this.deps.synth?.(text);
        });
      } else if (this.state === 'on' && this.vapi) {
        this.vapi.say(text, false, false);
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
      return;
    }
    this.setState('connecting');
    try {
      const vapi = await loadVapi();
      this.vapi = vapi;
      vapi.on('call-end', () => {
        if (!this.is('on')) return;
        this.vapi = null;
        this.setState('off');
        // Dropped while the player still wants Vapi: reopen at once instead of waiting for a key.
        if (this.mode === 'vapi') void this.connect();
      });
      vapi.on('error', (error) => this.fail(error));
      await withTimeout(
        (async () => {
          // Mossy talks rarely: without a long silence timeout Vapi hangs up between lines.
          await vapi.start(assistantId, {
            firstMessageMode: 'assistant-waits-for-user',
            silenceTimeoutSeconds: 3600,
            maxDurationSeconds: 3600,
          });
          vapi.setMuted(true); // we only want to talk AT the player, never listen
        })(),
        this.deps.startTimeoutMs ?? 10_000,
      );
      if (this.is('connecting')) this.setState('on');
    } catch (error) {
      this.fail(error);
    }
  }

  private async stopCall(): Promise<void> {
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
    this.lastError = describe(error);
    console.warn(`[voice] Vapi unavailable, using browser speech: ${this.lastError}`);
    const vapi = this.vapi;
    this.vapi = null;
    try {
      void vapi?.stop();
    } catch {
      /* ignore */
    }
    this.setState('failed');
  }

  private setState(state: VoiceState): void {
    this.state = state;
    this.announce();
  }

  private announce(): void {
    this.deps.bus.emit('voice:status', { state: this.state, wanted: this.wanted, mode: this.mode });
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

/** Groq neural TTS through the `/llm` proxy (the key stays on the server). One sound at a time. */
function groqSpeech(isMuted: () => boolean): ((text: string) => Promise<boolean>) | null {
  if (typeof window === 'undefined' || typeof AudioContext === 'undefined') return null;
  let ctx: AudioContext | null = null;
  let playing: AudioBufferSourceNode | null = null;
  const base = (env('VITE_AI_BASE_URL') || '/llm/v1').replace(/\/+$/, '');
  return async (text) => {
    try {
      const response = await fetch(`${base}/audio/speech`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input: text.slice(0, 200), voice: 'troy' }),
      });
      if (!response.ok) return false;
      ctx ??= new AudioContext();
      if (ctx.state === 'suspended') await ctx.resume();
      const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
      if (isMuted()) return true;
      playing?.stop();
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start();
      playing = source;
      return true;
    } catch {
      return false;
    }
  };
}

type VapiClass = new (publicKey: string) => VapiLike;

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
        return new Vapi(publicKey);
      }
    : null,
  assistantId: env('VITE_VAPI_ASSISTANT_ID'),
  tts: groqSpeech(isMuted),
  synth: browserSynth(),
  isMuted,
  storage: typeof localStorage === 'undefined' ? null : localStorage,
});

export function startVoice(): void {
  voice.start();
}
