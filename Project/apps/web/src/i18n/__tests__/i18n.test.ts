import { describe, expect, it } from 'vitest';
import { en } from '../en';
import { ptBR } from '../pt-BR';

function collectKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const full = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      keys.push(...collectKeys(v as Record<string, unknown>, full));
    } else {
      keys.push(full);
    }
  }
  return keys.sort();
}

describe('i18n dictionaries', () => {
  it('keeps identical translation key sets across pt-BR and en', () => {
    const ptKeys = collectKeys(ptBR as unknown as Record<string, unknown>);
    const enKeys = collectKeys(en as unknown as Record<string, unknown>);
    expect(enKeys).toEqual(ptKeys);
  });
});
