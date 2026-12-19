import { getCachedBotPortrait } from '../features/bots/botPortraitStore';
import {
  readJsonStorage,
  readStorage,
  removeStorage,
  writeJsonStorage,
  writeStorage,
} from './clientStorage';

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

export function normalizePlayerProfile(raw: Partial<PlayerProfile> | null | undefined): PlayerProfile {
  if (!raw) {
    return { ...DEFAULT_PLAYER_PROFILE };
  }
  return {
    displayName: typeof raw.displayName === 'string' ? raw.displayName.trim().slice(0, 60) : '',
    bio: typeof raw.bio === 'string' ? raw.bio.trim().slice(0, 160) : '',
    country: typeof raw.country === 'string' ? raw.country.trim().slice(0, 40) : '',
    favoriteOpening:
      typeof raw.favoriteOpening === 'string' ? raw.favoriteOpening.trim().slice(0, 80) : '',
  };
}

export function loadPlayerProfile(): PlayerProfile {
  return normalizePlayerProfile(readJsonStorage<Partial<PlayerProfile>>(PLAYER_PROFILE_STORAGE_KEY));
}

export function savePlayerProfile(profile: PlayerProfile): void {
  writeJsonStorage(PLAYER_PROFILE_STORAGE_KEY, normalizePlayerProfile(profile));
}

export const DEFAULT_BOT_AVATAR_URL = '/avatars/bot-default.png';

export const BOT_AVATAR_BY_ELO: Partial<Record<number, string>> = {};

export function getBotAvatarUrl(elo?: number): string {
  if (elo !== undefined) {
    const cached = getCachedBotPortrait(elo);
    if (cached) {
      return cached;
    }
    const specific = BOT_AVATAR_BY_ELO[elo];
    if (specific) {
      return specific;
    }
  }
  return DEFAULT_BOT_AVATAR_URL;
}

export function loadPlayerAvatar(): string | null {
  const raw = readStorage(PLAYER_AVATAR_STORAGE_KEY);
  return raw && raw.startsWith('data:image/') ? raw : null;
}

export function savePlayerAvatar(dataUrl: string | null): void {
  if (!dataUrl) {
    removeStorage(PLAYER_AVATAR_STORAGE_KEY);
  } else {
    writeStorage(PLAYER_AVATAR_STORAGE_KEY, dataUrl);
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
