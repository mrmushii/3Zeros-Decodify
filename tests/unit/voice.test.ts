import { describe, expect, it, vi } from 'vitest';
import { MossyVoice, pickVapiClass, type VapiLike, type VoiceDeps } from '@/ai/voice';
import { EventBus } from '@/core/EventBus';
import type { GameEvents } from '@/types';

function fakeVapi(opts: { failStart?: boolean } = {}) {
  const handlers = new Map<string, () => void>();
  const vapi = {
    start: vi.fn(async () => {
      if (opts.failStart) throw new Error('mic denied');
      return {};
    }),
    stop: vi.fn(async () => {}),
    say: vi.fn(),
    setMuted: vi.fn(),
    on: vi.fn((event: string, handler: () => void) => void handlers.set(event, handler)),
  } satisfies VapiLike;
  return { vapi, handlers };
}

function setup(overrides: Partial<VoiceDeps> = {}, stored = '0') {
  const bus = new EventBus<GameEvents>();
  const store = new Map<string, string>([['decodify.voice.v1', stored]]);
  const synth = vi.fn();
  const { vapi, handlers } = fakeVapi();
  const voice = new MossyVoice({
    bus,
    loadVapi: async () => vapi,
    assistantId: 'assistant-id',
    tts: null,
    synth,
    isMuted: () => false,
    storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v) },
    ...overrides,
  });
  voice.start(null);
  return { bus, voice, vapi, handlers, synth, store };
}

describe('MossyVoice', () => {
  it('is silent until the player turns it on (no mic prompt by default)', () => {
    const { bus, vapi, synth } = setup();
    bus.emit('mossy:line', { text: 'hello', source: 'offline' });
    expect(vapi.say).not.toHaveBeenCalled();
    expect(synth).not.toHaveBeenCalled();
    expect(vapi.start).not.toHaveBeenCalled();
  });

  it('V starts a muted call and then speaks Mossy lines through Vapi', async () => {
    const { bus, voice, vapi, store } = setup();
    await voice.toggle();
    expect(voice.state).toBe('on');
    expect(vapi.start).toHaveBeenCalledWith('assistant-id', expect.any(Object));
    expect(vapi.setMuted).toHaveBeenCalledWith(true);
    expect(store.get('decodify.voice.v1')).toBe('vapi');
    bus.emit('mossy:line', { text: 'Spikes again?', source: 'ai' });
    expect(vapi.say).toHaveBeenCalledWith('Spikes again?', false, false);
  });

  it('falls back to browser speech when the Vapi call fails', async () => {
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

  it('with no voice configured, V stays off and nothing throws', async () => {
    const b = setup({ loadVapi: null, synth: null });
    await b.voice.toggle();
    expect(() => b.bus.emit('mossy:line', { text: 'hi', source: 'offline' })).not.toThrow();
    expect(b.voice.state).toBe('off');
  });

  it('respects the mute key', async () => {
    const { bus, voice, vapi } = setup({ isMuted: () => true });
    await voice.toggle();
    bus.emit('mossy:line', { text: 'quiet', source: 'offline' });
    expect(vapi.say).not.toHaveBeenCalled();
  });

  it('turning it off stops the call', async () => {
    const { voice, vapi } = setup();
    await voice.toggle();
    await voice.toggle(); // the player turns voice off: call stopped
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

describe('MossyVoice modes', () => {
  it('V cycles off -> Groq -> Vapi -> off, and Groq speaks each line', async () => {
    const tts = vi.fn(async () => true);
    const { bus, voice, vapi, store } = setup({ tts });
    await voice.toggle();
    expect(voice.mode).toBe('groq');
    expect(store.get('decodify.voice.v1')).toBe('groq');
    bus.emit('mossy:line', { text: 'Bonk.', source: 'ai' });
    expect(tts).toHaveBeenCalledWith('Bonk.');
    expect(vapi.start).not.toHaveBeenCalled();
    await voice.toggle();
    expect(voice.mode).toBe('vapi');
    expect(vapi.start).toHaveBeenCalled();
    await voice.toggle();
    expect(voice.mode).toBe('off');
    expect(vapi.stop).toHaveBeenCalled();
  });

  it('falls back to browser speech when Groq fails', async () => {
    const { bus, voice, synth } = setup({ tts: async () => false });
    await voice.toggle();
    bus.emit('mossy:line', { text: 'Bonk.', source: 'ai' });
    await new Promise((r) => setTimeout(r, 0));
    expect(synth).toHaveBeenCalledWith('Bonk.');
  });

  it('opens Vapi with a long silence timeout and reopens a dropped call', async () => {
    const { voice, vapi, handlers } = setup();
    await voice.toggle();
    expect(vapi.start).toHaveBeenCalledWith('assistant-id', expect.objectContaining({ silenceTimeoutSeconds: 3600 }));
    handlers.get('call-end')?.();
    await new Promise((r) => setTimeout(r, 0));
    expect(vapi.start).toHaveBeenCalledTimes(2);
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
