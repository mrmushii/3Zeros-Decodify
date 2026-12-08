import { describe, expect, it, vi } from 'vitest';
import { memoryStore, MossyDirector, type MossyDeps } from '@/ai/mossy';
import { EventBus } from '@/core/EventBus';
import type { GameEvents } from '@/types';

function setup(requestLine: MossyDeps['requestLine'] = async () => null) {
  const bus = new EventBus<GameEvents>();
  let t = 0;
  const store = memoryStore();
  const director = new MossyDirector({
    bus,
    now: () => t,
    store,
    requestLine,
    levelName: () => 'Test Level',
    parTimeMs: () => undefined,
  });
  director.start();
  const lines: Array<{ text: string; source: string }> = [];
  bus.on('mossy:line', (l) => lines.push(l));
  const enter = (levelId = '1-1', total = 3) =>
    bus.emit('level:started', {
      levelId,
      name: 'x',
      lives: 3,
      coins: 0,
      score: 0,
      crystalsTotal: total,
    });
  const die = (cause: GameEvents['player:died']['cause'] = 'spike') =>
    bus.emit('player:died', { levelId: '1-1', cause, x: 0, y: 0 });
  return { bus, director, lines, store, enter, die, tick: (ms: number) => (t += ms) };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('MossyDirector', () => {
  it('speaks an authored line immediately, with no AI at all', () => {
    const { lines, enter, die, tick } = setup();
    enter();
    tick(1000);
    die();
    tick(1000);
    die();
    const roast = lines.at(-1);
    expect(roast?.source).toBe('offline');
    expect(roast?.text.length).toBeGreaterThan(0);
  });

  it('counts deaths across a simulated scene restart and roasts without pity hearts', () => {
    const { lines, enter, die, tick } = setup();
    enter();
    tick(1000);
    die();
    enter(); // scene.restart
    tick(1000);
    die();
    expect(lines.length).toBe(2); // enter + 2nd death roast
    expect(lines.some((l) => /pity|heart/i.test(l.text))).toBe(false);
  });

  it('never appends pity or heart text across repeated deaths', () => {
    const { lines, enter, die, tick } = setup();
    enter();
    for (let i = 0; i < 4; i++) {
      tick(1000);
      die();
    }
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.every((l) => !/pity|heart/i.test(l.text))).toBe(true);
  });

  it('caches a clean AI line and uses it next time', async () => {
    const request = vi.fn(async () => ['Another spike, another snack for it.']);
    const { lines, enter, die, tick } = setup(request);
    enter();
    tick(1000);
    die();
    tick(1000);
    die(); // heat 2, first time: authored, requests a refill
    await flush();
    expect(lines.at(-1)?.source).toBe('offline');
    tick(1000);
    die(); // heat 3 -> authored only
    tick(20_000);
    enter('1-2');
    tick(1000);
    die();
    tick(1000);
    die();
    tick(1000);
    die(); // heat 3 again in a new level
    expect(request).toHaveBeenCalled();
  });

  it('uses the cached AI line for the same trigger and heat', async () => {
    const request = vi.fn(async () => ['You and the ground, a tragedy in jumps.']);
    const { lines, enter, die, tick } = setup(request);
    enter();
    tick(1000);
    die('spike');
    tick(1000);
    die('fall'); // heat 1 roast -> refill pool death_repeat:1:1-1
    await flush();
    tick(1000);
    die('enemy'); // heat 1 again in the same level -> pooled AI line
    expect(lines.at(-1)?.source).toBe('ai');
    expect(lines.at(-1)?.text).toBe('You and the ground, a tragedy in jumps.');
  });

  it('rejects a bad AI line and keeps authored', async () => {
    const { lines, enter, die, tick } = setup(async () => ['you died 3 times idiot']);
    enter();
    tick(1000);
    die('spike');
    tick(1000);
    die('fall');
    await flush();
    tick(1000);
    die('enemy');
    expect(lines.at(-1)?.source).toBe('offline');
  });

  it('flips offline after two failed replies and stops asking', async () => {
    const request = vi.fn(async () => null);
    const { director, enter, die, tick } = setup(request);
    enter();
    for (let i = 0; i < 6; i++) {
      tick(1000);
      die('fall');
      await flush();
    }
    expect(director.online).toBe(false);
    const calls = request.mock.calls.length;
    tick(1000);
    die('fall');
    await flush();
    expect(request.mock.calls.length).toBe(calls);
  });

  it('never throws when the request rejects', async () => {
    const { director, enter, die, tick } = setup(async () => {
      throw new Error('network down');
    });
    enter();
    tick(1000);
    die();
    tick(1000);
    die();
    await flush();
    expect(director.current?.source).toBe('offline');
  });

  it('never shows the same AI line twice and tells the model what it already said', async () => {
    let n = 0;
    const words = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot', 'Golf', 'Hotel', 'India', 'Juliet'];
    const prompts: string[] = [];
    const request = vi.fn(async (prompt: string) => {
      prompts.push(prompt);
      return [0, 1, 2].map(() => `${words[n++ % words.length]} is how you fell again.`);
    });
    const { lines, enter, die, tick } = setup(request);
    enter();
    const causes = ['spike', 'fall', 'enemy', 'bomb', 'boss'] as const;
    for (let i = 0; i < 7; i++) {
      tick(1000);
      die(causes[i % causes.length]);
      await flush();
    }
    const ai = lines.filter((l) => l.source === 'ai').map((l) => l.text);
    expect(ai.length).toBeGreaterThan(2);
    expect(new Set(ai).size).toBe(ai.length);
    expect(prompts.at(-1)).toContain('Test Level');
    expect(prompts.at(-1)).toContain(lines.at(-2)!.text);
  });

  it('a new run resets Mossy', () => {
    const { bus, director, enter, die, tick } = setup();
    enter();
    tick(1000);
    die();
    bus.emit('run:started', { levelId: '1-1' });
    expect(director.progress.deaths).toBe(0);
    expect(director.current).toBeNull();
  });
});
