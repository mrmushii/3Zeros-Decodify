import { describe, expect, it, vi } from 'vitest';
import {
  isNonFatalVapiError,
  MossyVoice,
  pickVapiClass,
  type VapiLike,
  type VoiceDeps,
} from '@/ai/voice';
import { EventBus } from '@/core/EventBus';
import type { GameEvents } from '@/types';

function fakeVapi(opts: { failStart?: boolean; returnNull?: boolean } = {}) {
  const handlers = new Map<string, (...args: unknown[]) => void>();
  const vapi = {
    start: vi.fn(async () => {
      if (opts.failStart) throw new Error('mic denied');
      if (opts.returnNull) return null;
      return { id: 'call-1' };
    }),
    stop: vi.fn(async () => {}),
    say: vi.fn(),
    setMuted: vi.fn(),
    setVolume: vi.fn(),
    on: vi.fn((event: string, handler: (...args: unknown[]) => void) => {
      handlers.set(event, handler);
    }),
  } satisfies VapiLike;
  return { vapi, handlers };
}

function setup(overrides: Partial<VoiceDeps> = {}, stored = '0') {
  const bus = new EventBus<GameEvents>();
  const store = new Map<string, string>([['decodify.voice.v1', stored]]);
  const synth = vi.fn();
  const cancelSynth = vi.fn();
  const { vapi, handlers } = fakeVapi();
  let time = 10_000;
  const voice = new MossyVoice({
    bus,
    loadVapi: async () => vapi,
    assistantId: 'assistant-id',
    synth,
    cancelSynth,
    isMuted: () => false,
    storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v) },
    now: () => time,
    ...overrides,
  });
  voice.start(null);
  return {
    bus,
    voice,
    vapi,
    handlers,
    synth,
    cancelSynth,
    store,
    advance: (ms: number) => (time += ms),
  };
}

describe('MossyVoice', () => {
  it('is silent until the player turns it on (no mic prompt by default)', () => {
    const { bus, vapi, synth } = setup();
    bus.emit('mossy:line', { text: 'hello', source: 'offline' });
    expect(vapi.say).not.toHaveBeenCalled();
    expect(synth).not.toHaveBeenCalled();
    expect(vapi.start).not.toHaveBeenCalled();
  });

  it('V starts a muted call with preflight disabled and speaks Mossy lines through Vapi', async () => {
    const { bus, voice, vapi, store } = setup();
    await voice.toggle();
    expect(voice.state).toBe('on');
    expect(vapi.start).toHaveBeenCalledWith(
      'assistant-id',
      expect.objectContaining({ firstMessageMode: 'assistant-waits-for-user' }),
      undefined,
      undefined,
      undefined,
      { microphonePreflightEnabled: false, clientSideNoiseCancellationEnabled: false },
    );
    expect(vapi.setMuted).toHaveBeenCalledWith(true);
    expect(store.get('decodify.voice.v1')).toBe('1');
    // Immediately confirms activation so turning voice ON is never silent.
    expect(vapi.say).toHaveBeenCalledWith('Mossy voice online.', false, false);
    bus.emit('mossy:line', { text: 'Spikes again?', source: 'ai' });
    expect(vapi.say).toHaveBeenCalledWith('Spikes again?', false, false);
  });

  it('replays a recent Mossy line on toggle ON instead of generic greeting', async () => {
    const { bus, voice, vapi } = setup();
    bus.emit('mossy:line', { text: 'Welcome to the jungle.', source: 'offline' });
    await voice.toggle();
    expect(vapi.say).toHaveBeenCalledWith('Welcome to the jungle.', false, false);
  });

  it('waits for Vapi call-start readiness before calling vapi.say()', async () => {
    const { vapi, handlers } = fakeVapi();
    const { voice } = setup({ loadVapi: async () => vapi, readyWaitMs: 500 });
    const togglePromise = voice.toggle();
    // Flush microtasks so vapi.start() resolves and readiness wait is armed.
    await new Promise((r) => setTimeout(r, 15));
    expect(vapi.say).not.toHaveBeenCalled();
    expect(voice.state).toBe('connecting');
    handlers.get('call-start')?.();
    await togglePromise;
    expect(voice.state).toBe('on');
    expect(vapi.say).toHaveBeenCalledWith('Mossy voice online.', false, false);
  });

  it('queues lines emitted while connecting and flushes them once connected', async () => {
    const { vapi, handlers } = fakeVapi();
    const { bus, voice } = setup({ loadVapi: async () => vapi, readyWaitMs: 500 });
    const togglePromise = voice.toggle();
    await new Promise((r) => setTimeout(r, 15));
    bus.emit('mossy:line', { text: 'Queued while connecting!', source: 'offline' });
    expect(vapi.say).not.toHaveBeenCalled();
    handlers.get('call-start')?.();
    await togglePromise;
    expect(vapi.say).toHaveBeenCalledWith('Queued while connecting!', false, false);
  });

  it('handles falsy vapi.start() return and falls back to browser speech', async () => {
    const { vapi } = fakeVapi({ returnNull: true });
    const { bus, voice, synth } = setup({ loadVapi: async () => vapi });
    await voice.toggle();
    expect(voice.state).toBe('failed');
    expect(vapi.setMuted).not.toHaveBeenCalled();
    // Activation line falls back to browser speech automatically.
    expect(synth).toHaveBeenCalledWith('Mossy voice online.');
    bus.emit('mossy:line', { text: 'still talking', source: 'offline' });
    expect(synth).toHaveBeenCalledWith('still talking');
  });

  it('ignores non-fatal Vapi audio-observer/processor errors without dropping the call', async () => {
    const { vapi, handlers } = fakeVapi();
    const { voice } = setup({ loadVapi: async () => vapi });
    await voice.toggle();
    handlers.get('error')?.({ type: 'audio-observer-setup-error' });
    handlers.get('error')?.({ type: 'audio-processor-recovery-error' });
    expect(voice.state).toBe('on');
    expect(isNonFatalVapiError({ type: 'audio-start-failed' })).toBe(false);
    handlers.get('error')?.({ type: 'audio-start-failed', message: 'autoplay blocked' });
    expect(voice.state).toBe('failed');
  });

  it('falls back to browser speech when the Vapi call throws', async () => {
    const { vapi } = fakeVapi({ failStart: true });
    const { bus, voice, synth } = setup({ loadVapi: async () => vapi });
    await voice.toggle();
    expect(voice.state).toBe('failed');
    bus.emit('mossy:line', { text: 'still talking', source: 'offline' });
    expect(synth).toHaveBeenCalledWith('still talking');
  });

  it('survives a hung Vapi start (timeout) without blocking the game', async () => {
    const hung: VapiLike = { ...fakeVapi().vapi, start: () => new Promise(() => {}) };
    const { voice } = setup({ loadVapi: async () => hung, startTimeoutMs: 20 });
    await voice.toggle();
    expect(voice.state).toBe('failed');
  });

  it('cancels and stops a late-resolving Vapi call if toggled off mid-connect', async () => {
    let resolveStart!: (v: { id: string } | null) => void;
    const { vapi } = fakeVapi();
    vapi.start = vi.fn(() => new Promise<{ id: string } | null>((r) => (resolveStart = r)));
    const { voice } = setup({ loadVapi: async () => vapi });

    const connectPromise = voice.toggle();
    await new Promise((r) => setTimeout(r, 10));
    expect(voice.state).toBe('connecting');
    await voice.toggle(); // turn off before start resolves
    expect(voice.state).toBe('off');

    resolveStart({ id: 'late-call' });
    await connectPromise;
    expect(voice.state).toBe('off');
    expect(vapi.stop).toHaveBeenCalled();
  });

  it('with no Vapi keys it uses browser speech, and with nothing it stays silent', async () => {
    const a = setup({ loadVapi: null });
    await a.voice.toggle();
    a.bus.emit('mossy:line', { text: 'hi', source: 'offline' });
    expect(a.synth).toHaveBeenCalledWith('hi');

    const b = setup({ loadVapi: null, synth: null });
    await b.voice.toggle();
    expect(() => b.bus.emit('mossy:line', { text: 'hi', source: 'offline' })).not.toThrow();
    expect(b.voice.state).toBe('off');
  });

  it('respects mute predicate and EventBus audio:muted (syncing Vapi volume & toast)', async () => {
    const { bus, voice, vapi, cancelSynth } = setup();
    const toasts: string[] = [];
    bus.on('toast', ({ text }) => toasts.push(text));

    bus.emit('audio:muted', { muted: true });
    await voice.toggle();
    expect(vapi.setVolume).toHaveBeenCalledWith(0);
    expect(vapi.say).not.toHaveBeenCalled();
    expect(toasts.some((t) => t.includes('muted'))).toBe(true);

    bus.emit('mossy:line', { text: 'quiet', source: 'offline' });
    expect(vapi.say).not.toHaveBeenCalled();

    bus.emit('audio:muted', { muted: false });
    expect(vapi.setVolume).toHaveBeenCalledWith(1);
    bus.emit('mossy:line', { text: 'loud again', source: 'offline' });
    expect(vapi.say).toHaveBeenCalledWith('loud again', false, false);

    bus.emit('audio:muted', { muted: true });
    expect(cancelSynth).toHaveBeenCalled();
  });

  it('auto-reconnects with backoff when a line arrives after call-end', async () => {
    const { bus, voice, vapi, handlers, advance } = setup();
    await voice.toggle();
    expect(vapi.start).toHaveBeenCalledTimes(1);

    handlers.get('call-end')?.();
    expect(voice.state).toBe('off');

    bus.emit('mossy:line', { text: 'Back online!', source: 'offline' });
    await new Promise((r) => setTimeout(r, 15));
    expect(vapi.start).toHaveBeenCalledTimes(2);
    expect(vapi.say).toHaveBeenCalledWith('Back online!', false, false);

    // Turning off stops the call cleanly
    advance(6000);
    await voice.toggle();
    expect(vapi.stop).toHaveBeenCalled();
    expect(voice.state).toBe('off');
    expect(voice.available).toBe(true);
  });

  it('announces its state for the HUD', async () => {
    const { bus, voice } = setup();
    const seen: string[] = [];
    bus.on('voice:status', ({ state }) => seen.push(state));
    await voice.toggle();
    expect(seen).toEqual(['connecting', 'on', 'on']);
  });
});

describe('pickVapiClass', () => {
  class Fake {}
  it('finds the class however the bundler wraps the CommonJS export', () => {
    expect(pickVapiClass({ default: Fake })).toBe(Fake);
    expect(pickVapiClass({ default: { default: Fake } })).toBe(Fake);
    expect(pickVapiClass({ Vapi: Fake })).toBe(Fake);
    expect(pickVapiClass(Fake)).toBe(Fake);
  });
  it('throws a clear error when there is no class', () => {
    expect(() => pickVapiClass({ default: {} })).toThrow('Vapi SDK export not found');
  });
});
