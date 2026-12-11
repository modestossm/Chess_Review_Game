const PLAYER_AVATAR_STORAGE_KEY = 'chess-review-player-avatar';
const PLAYER_PROFILE_STORAGE_KEY = 'chess-review-player-profile';
const AVATAR_SIZE_PX = 160;

export interface PlayerProfile {
  displayName: string;
  bio: string;
  country: string;
  favoriteOpening: string;
}

export const DEFAULT_PLAYER_PROFILE: PlayerProfile = {
  displayName: '',
  bio: '',
  country: '',
  favoriteOpening: '',
};

export function loadPlayerProfile(): PlayerProfile {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_PLAYER_PROFILE };
  }
  try {
    const raw = window.localStorage.getItem(PLAYER_PROFILE_STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_PLAYER_PROFILE };
    }
    const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
    return {
      displayName: typeof parsed.displayName === 'string' ? parsed.displayName.slice(0, 60) : '',
      bio: typeof parsed.bio === 'string' ? parsed.bio.slice(0, 160) : '',
      country: typeof parsed.country === 'string' ? parsed.country.slice(0, 40) : '',
      favoriteOpening:
        typeof parsed.favoriteOpening === 'string' ? parsed.favoriteOpening.slice(0, 80) : '',
    };
  } catch {
    return { ...DEFAULT_PLAYER_PROFILE };
  }
}

export function savePlayerProfile(profile: PlayerProfile): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    const sanitized: PlayerProfile = {
      displayName: profile.displayName.trim().slice(0, 60),
      bio: profile.bio.trim().slice(0, 160),
      country: profile.country.trim().slice(0, 40),
      favoriteOpening: profile.favoriteOpening.trim().slice(0, 80),
    };
    window.localStorage.setItem(PLAYER_PROFILE_STORAGE_KEY, JSON.stringify(sanitized));
  } catch {
    // Ignore storage quota or private browsing errors cleanly
  }
}

export const DEFAULT_BOT_AVATAR_URL = '/avatars/bot-default.png';

/**
 * Per-Elo bot portrait registry.
 * Future iterations will populate distinct robot portraits across rating tiers
 * (goofy/friendly bots at low Elo up to menacing grandmaster bots at high Elo).
 */
export const BOT_AVATAR_BY_ELO: Partial<Record<number, string>> = {};

/**
 * Returns the portrait URL for a bot of the given Elo, falling back to the generic robot avatar.
 */
export function getBotAvatarUrl(elo?: number): string {
  if (elo !== undefined) {
    const specific = BOT_AVATAR_BY_ELO[elo];
    if (specific) {
      return specific;
    }
  }
  return DEFAULT_BOT_AVATAR_URL;
}

export function loadPlayerAvatar(): string | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(PLAYER_AVATAR_STORAGE_KEY);
    return raw && raw.startsWith('data:image/') ? raw : null;
  } catch {
    return null;
  }
}

export function savePlayerAvatar(dataUrl: string | null): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    if (!dataUrl) {
      window.localStorage.removeItem(PLAYER_AVATAR_STORAGE_KEY);
    } else {
      window.localStorage.setItem(PLAYER_AVATAR_STORAGE_KEY, dataUrl);
    }
  } catch {
    // Ignore storage quota or private browsing errors cleanly
  }
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read image file'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('FileReader error'));
    reader.readAsDataURL(file);
  });
}

/**
 * Reads an uploaded image file and center-crops/scales it to a compact square data URL.
 */
export async function encodeAvatarImageFile(file: File): Promise<string> {
  const rawDataUrl = await readFileAsDataUrl(file);
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return rawDataUrl;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const side = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
        if (!side) {
          resolve(rawDataUrl);
          return;
        }
        const sx = Math.max(0, Math.floor(((img.naturalWidth || img.width) - side) / 2));
        const sy = Math.max(0, Math.floor(((img.naturalHeight || img.height) - side) / 2));
        const canvas = document.createElement('canvas');
        canvas.width = AVATAR_SIZE_PX;
        canvas.height = AVATAR_SIZE_PX;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }
        ctx.drawImage(img, sx, sy, side, side, 0, 0, AVATAR_SIZE_PX, AVATAR_SIZE_PX);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(rawDataUrl);
      }
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}
