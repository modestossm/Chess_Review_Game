import { describe, expect, it } from 'vitest';
import { getBotProfileById } from '@chess/engine-adapter';
import { adaptBotProfileForDevice, isConstrainedDevice } from '../engineService';

describe('engineService low-end device heuristics', () => {
  it('flags low-RAM, low-core mobile, and non-WASM environments as constrained', () => {
    expect(isConstrainedDevice({ deviceMemory: 2, hardwareConcurrency: 8, userAgent: 'Android' })).toBe(true);
    expect(
      isConstrainedDevice({
        deviceMemory: undefined,
        hardwareConcurrency: 4,
        userAgent: 'Mozilla/5.0 (Linux; Android 10; Mobile)',
        hasWebAssembly: true,
      }),
    ).toBe(true);
    expect(isConstrainedDevice({ hasWebAssembly: false, deviceMemory: 8 })).toBe(true);
    expect(
      isConstrainedDevice({
        deviceMemory: 8,
        hardwareConcurrency: 8,
        userAgent: 'Mozilla/5.0 (X11; Linux x86_64)',
        hasWebAssembly: true,
      }),
    ).toBe(false);
  });

  it('caps MultiPV and depth on constrained mobile devices and ASM fallback', () => {
    const bot100 = getBotProfileById('bot-100');
    const bot2800 = getBotProfileById('bot-2800');

    expect(adaptBotProfileForDevice(bot100, { constrained: false, backend: 'wasm' })).toEqual(bot100);

    const constrained100 = adaptBotProfileForDevice(bot100, { constrained: true, backend: 'wasm' });
    expect(constrained100.multiPv).toBe(6);

    const asm100 = adaptBotProfileForDevice(bot100, { constrained: true, backend: 'asm' });
    expect(asm100.multiPv).toBe(4);

    const constrained2800 = adaptBotProfileForDevice(bot2800, {
      constrained: true,
      backend: 'wasm',
    });
    expect(constrained2800.depth).toBe(12);

    const asm2800 = adaptBotProfileForDevice(bot2800, { constrained: true, backend: 'asm' });
    expect(asm2800.depth).toBe(10);
    expect(asm2800.movetimeMs).toBeLessThanOrEqual(850);
  });
});
