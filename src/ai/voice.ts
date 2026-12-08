import { bus as globalBus, type EventBus } from '@/core/EventBus';
import type { GameEvents } from '@/types';

/**
 * Mossy's voice. Text is always on screen; voice is an extra, and OFF by
 * default because starting a Vapi call asks the browser for the microphone.
 *
 *   V  toggles it (remembered). Turning it on starts a Vapi call with the mic
 *      muted, then every Mossy line is spoken with `vapi.say()`.
 *
 * Fallback order: Vapi, then the browser's speechSynthesis, then silence.
 * Nothing here can throw into the game: every failure just turns Vapi off.
 *
 * Keys: only the PUBLIC key and the assistant id are read (`VITE_` variables
 * are public by design). The Vapi private key must never be used in `src/`.
 */

export type VoiceState = 'off' | 'connecting' | 'on' | 'failed';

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
  private vapi: VapiLike | null = null;
  private wanted = false;

  constructor(private readonly deps: VoiceDeps) {
    this.wanted = deps.storage?.getItem(PREF_KEY) === '1';
  }

  get available(): boolean {
    return this.deps.loadVapi !== null || this.deps.synth !== null;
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
      else if (this.wanted && this.state === 'off') void this.connect();
    });
    target?.addEventListener('beforeunload', () => void this.stopCall());
  }

  async toggle(): Promise<void> {
    this.wanted = !this.wanted;
    this.deps.storage?.setItem(PREF_KEY, this.wanted ? '1' : '0');
    if (this.wanted) await this.connect();
    else await this.stopCall();
    this.announce();
  }

  speak(text: string): void {
    if (!this.wanted || this.deps.isMuted()) return;
    try {
      if (this.state === 'on' && this.vapi) this.vapi.say(text, false, false);
      else if (this.state === 'failed' || this.deps.loadVapi === null) this.deps.synth?.(text);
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
        if (this.is('on')) this.setState('off');
      });
      vapi.on('error', (error) => this.fail(error));
      await withTimeout(
        (async () => {
          await vapi.start(assistantId, { firstMessageMode: 'assistant-waits-for-user' });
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
    this.deps.bus.emit('voice:status', { state: this.state, wanted: this.wanted });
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
  synth: browserSynth(),
  isMuted: () => false, // wired to the M key by the audio package
  storage: typeof localStorage === 'undefined' ? null : localStorage,
});

export function startVoice(): void {
  voice.start();
}
