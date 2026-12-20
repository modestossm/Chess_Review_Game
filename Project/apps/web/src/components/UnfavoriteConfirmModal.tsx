import { useI18n } from '../i18n/I18nContext';
import type { StoredGame } from '../services/storage';
import { Button, Modal } from './ui';

interface UnfavoriteConfirmModalProps {
  game: StoredGame | null;
  onCancel: () => void;
  onConfirm: () => void;
}

export function UnfavoriteConfirmModal({
  game,
  onCancel,
  onConfirm,
}: UnfavoriteConfirmModalProps) {
  const { t } = useI18n();

  return (
    <Modal
      open={Boolean(game)}
      onClose={onCancel}
      title={t.history.confirmUnfavoriteTitle}
      size="sm"
      testId="unfavorite-confirm-modal"
      closeLabel={t.history.confirmUnfavoriteCancel}
    >
      <div className="space-y-4">
        <p className="text-sm text-stone-600 dark:text-stone-400">
          {t.history.confirmUnfavoriteBody}
        </p>
        {game && (
          <p className="text-xs font-medium text-stone-800 dark:text-stone-200 rounded-md bg-surface-subtle border border-line-subtle px-3 py-2 truncate">
            {game.whiteName} vs {game.blackName} ({game.gameOver.result})
          </p>
        )}
        <div className="flex items-center justify-end gap-2">
          <Button
            variant="secondary"
            data-testid="unfavorite-cancel-btn"
            onClick={onCancel}
          >
            {t.history.confirmUnfavoriteCancel}
          </Button>
          <Button
            variant="danger"
            data-testid="unfavorite-confirm-btn"
            onClick={onConfirm}
          >
            {t.history.confirmUnfavoriteConfirm}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
