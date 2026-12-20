import { useEffect, useRef, useState } from 'react';
import type { BotVisualSpec } from '../botCatalog';
import { BotStageController } from './botStageScene';

interface BotThreeStageProps {
  spec: BotVisualSpec;
  className?: string;
}

export function BotThreeStage({ spec, className = '' }: BotThreeStageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const controllerRef = useRef<BotStageController | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    try {
      const rect = container.getBoundingClientRect();
      const ctrl = new BotStageController(canvas, rect.width || 340, rect.height || 280);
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
      className={`relative w-full overflow-hidden rounded-xl border border-line-subtle bg-[#131211] select-none ${className}`}
      style={{
        background: `radial-gradient(circle at 50% 45%, ${spec.glowHex}22, ${spec.palette.bgHexBottom} 76%)`,
      }}
      onPointerMove={(e) => {
        if (webglFailed || !controllerRef.current) return;
        const rect = e.currentTarget.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
          const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
          controllerRef.current.setPointerHover(nx, ny);
        }
      }}
      onPointerLeave={() => {
        controllerRef.current?.resetPointerHover();
      }}
    >
      {webglFailed ? (
        <img
          src={spec.avatarUrl}
          alt={spec.code}
          className="w-full h-full object-cover"
        />
      ) : (
        <canvas
          ref={canvasRef}
          data-testid="bot-three-canvas"
          className="block w-full h-full"
        />
      )}
    </div>
  );
}
