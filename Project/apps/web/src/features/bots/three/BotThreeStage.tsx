import { useEffect, useRef, useState } from 'react';
import { MoveHorizontal } from 'lucide-react';
import { useI18n } from '../../../i18n/I18nContext';
import type { BotVisualSpec } from '../botCatalog';
import { BotStageController } from './botStageScene';

interface BotThreeStageProps {
  spec: BotVisualSpec;
  fallbackPortraitUrl?: string;
  className?: string;
}

export function BotThreeStage({ spec, fallbackPortraitUrl, className = '' }: BotThreeStageProps) {
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const controllerRef = useRef<BotStageController | null>(null);
  const dragStateRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
  });
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    let ctrl: BotStageController | null = null;
    try {
      const rect = container.getBoundingClientRect();
      ctrl = new BotStageController(canvas, rect.width || 320, rect.height || 260);
      controllerRef.current = ctrl;
      ctrl.setBot(spec);
      setWebglFailed(false);
    } catch {
      setWebglFailed(true);
      return;
    }

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry || !controllerRef.current) return;
      controllerRef.current.resize(entry.contentRect.width, entry.contentRect.height);
    });
    resizeObserver.observe(container);

    const onVisibilityChange = () => {
      controllerRef.current?.setPaused(document.hidden);
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      resizeObserver.disconnect();
      controllerRef.current?.dispose();
      controllerRef.current = null;
    };
    // Mount WebGL renderer once while the modal is open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    controllerRef.current?.setBot(spec);
  }, [spec]);

  return (
    <div
      ref={containerRef}
      data-testid="bot-three-stage"
      className={`relative w-full overflow-hidden rounded-xl border border-line-subtle bg-[#151412] select-none ${className}`}
      style={{
        background: `radial-gradient(circle at 50% 45%, ${spec.glowHex}22, ${spec.palette.bgHexBottom} 74%)`,
      }}
      onPointerDown={(e) => {
        if (webglFailed) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        dragStateRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
      }}
      onPointerMove={(e) => {
        if (webglFailed || !controllerRef.current) return;
        if (dragStateRef.current.active) {
          const dx = e.clientX - dragStateRef.current.lastX;
          const dy = e.clientY - dragStateRef.current.lastY;
          dragStateRef.current.lastX = e.clientX;
          dragStateRef.current.lastY = e.clientY;
          controllerRef.current.rotateBy(dx, dy);
        } else {
          const rect = e.currentTarget.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
            const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
            controllerRef.current.setPointerHover(nx, ny);
          }
        }
      }}
      onPointerUp={(e) => {
        if (dragStateRef.current.active) {
          dragStateRef.current.active = false;
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
          controllerRef.current?.endDrag();
        }
      }}
      onPointerCancel={() => {
        dragStateRef.current.active = false;
        controllerRef.current?.endDrag();
      }}
    >
      {webglFailed ? (
        <div className="w-full h-full flex items-center justify-center p-4">
          {fallbackPortraitUrl ? (
            <img
              src={fallbackPortraitUrl}
              alt={spec.code}
              className="h-full max-h-[220px] aspect-square object-contain rounded-lg"
            />
          ) : (
            <span className="font-mono text-sm text-stone-400">{spec.code}</span>
          )}
        </div>
      ) : (
        <canvas
          ref={canvasRef}
          data-testid="bot-three-canvas"
          className="block w-full h-full touch-none cursor-grab active:cursor-grabbing"
        />
      )}

      {!webglFailed && (
        <div className="pointer-events-none absolute bottom-2 right-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/55 backdrop-blur-xs border border-white/10 text-[10px] font-medium text-stone-300">
          <MoveHorizontal className="w-3 h-3 opacity-80" />
          <span>{t.play.botSelector.dragHint}</span>
        </div>
      )}
    </div>
  );
}
