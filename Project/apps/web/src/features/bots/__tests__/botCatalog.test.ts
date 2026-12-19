import { describe, expect, it } from 'vitest';
import { BOT_PROFILES } from '@chess/engine-adapter';
import { getBotAvatarUrl } from '../../../services/playerAvatar';
import {
  BOT_CATALOG,
  getBotVisualByElo,
  getBotVisualById,
  matchesBotFilter,
} from '../botCatalog';
import { setCachedBotPortrait } from '../botPortraitStore';

describe('botCatalog & botPortraitStore', () => {
  it('covers every BOT_PROFILES entry 1:1 with strictly increasing threatLevel', () => {
    expect(BOT_CATALOG).toHaveLength(BOT_PROFILES.length);
    for (let i = 0; i < BOT_PROFILES.length; i += 1) {
      const profile = BOT_PROFILES[i]!;
      const visual = BOT_CATALOG[i]!;
      expect(visual.id).toBe(profile.id);
      expect(visual.elo).toBe(profile.elo);
      expect(visual.tierKey).toBe(profile.tierKey);
      if (i > 0) {
        expect(visual.threatLevel).toBeGreaterThan(BOT_CATALOG[i - 1]!.threatLevel);
      }
    }
  });

  it('marks 2400 and 2800 as bosses and 2800 as final boss', () => {
    const bosses = BOT_CATALOG.filter((b) => matchesBotFilter(b, 'boss'));
    expect(bosses.map((b) => b.elo)).toEqual([2400, 2800]);
    expect(getBotVisualById('bot-2400').isBoss).toBe(true);
    expect(getBotVisualById('bot-2400').isFinalBoss).toBe(false);
    expect(getBotVisualById('bot-2800').isFinalBoss).toBe(true);
    expect(getBotVisualByElo(1200)?.archetype).toBe('steampunk');
  });

  it('propagates rendered 3D portrait snapshots through getBotAvatarUrl', () => {
    const sampleUrl = 'data:image/webp;base64,AAAA';
    setCachedBotPortrait(2800, sampleUrl);
    expect(getBotAvatarUrl(2800)).toBe(sampleUrl);
  });
});
