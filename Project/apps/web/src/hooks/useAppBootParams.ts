import { useEffect } from 'react';
import {
  completeOpenAiOAuthCallback,
  completeOpenRouterPkceCallback,
  fetchAiCapabilities,
  hasPendingOpenAiOAuthPkce,
  hasPendingOpenRouterPkce,
} from '../services/aiCoach';
import { apiClient, type ApiSharedReviewResponse } from '../services/apiClient';

export interface AppBootParamsHandlers {
  onVerifyEmail: (token: string) => void;
  onResetPassword: (token: string) => void;
  onJoinRoom: (roomCode: string) => void;
  onSharedReviewLoaded: (shared: ApiSharedReviewResponse) => void;
  onSharedReviewError: () => void;
}

export function useAppBootParams(handlers: AppBootParamsHandlers): void {
  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const params = new URLSearchParams(window.location.search);

    const stripParams = (...names: string[]) => {
      for (const name of names) {
        params.delete(name);
      }
      const cleanSearch = params.toString();
      const nextUrl = `${window.location.pathname}${cleanSearch ? `?${cleanSearch}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
    };

    const code = params.get('code');
    const oauthState = params.get('state');
    if (code && oauthState && hasPendingOpenAiOAuthPkce()) {
      void fetchAiCapabilities()
        .then((caps) => completeOpenAiOAuthCallback(code, oauthState, caps.openaiOAuth))
        .catch(() => undefined)
        .finally(() => stripParams('code', 'state'));
    } else if (code && hasPendingOpenRouterPkce()) {
      void completeOpenRouterPkceCallback(code)
        .catch(() => undefined)
        .finally(() => stripParams('code'));
    }

    const verifyToken = params.get('verifyEmail');
    if (verifyToken) {
      stripParams('verifyEmail');
      handlers.onVerifyEmail(verifyToken);
    }

    const resetToken = params.get('resetPassword');
    if (resetToken) {
      stripParams('resetPassword');
      handlers.onResetPassword(resetToken);
    }

    const shareId = params.get('share');
    if (shareId) {
      void apiClient
        .getSharedReview(shareId)
        .then((shared) => handlers.onSharedReviewLoaded(shared))
        .catch(() => handlers.onSharedReviewError());
    }

    const roomCode = params.get('room');
    if (roomCode) {
      stripParams('room');
      handlers.onJoinRoom(roomCode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
