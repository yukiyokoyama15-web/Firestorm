import { useEffect, useRef, useState } from 'react';
import { gameAudio } from '../game/audio';
import { GameScreen } from '../game/types';

interface ClickBurst {
  id: number;
  x: number;
  y: number;
}

interface ClickBurstOverlayProps {
  screen: GameScreen;
}

const SPARK_ANGLES = ['0deg', '45deg', '90deg', '135deg', '180deg', '225deg', '270deg', '315deg'];

export function ClickBurstOverlay({ screen }: ClickBurstOverlayProps) {
  const [bursts, setBursts] = useState<ClickBurst[]>([]);
  const nextIdRef = useRef(1);

  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      // Ignore secondary clicks
      if (e.button !== 0 && e.pointerType === 'mouse') return;

      const target = e.target as HTMLElement | null;
      const isInteractiveEl = Boolean(
        target?.closest('button, [role="button"], a, input, select, label')
      );

      // During active gameplay, show click burst & UI click only on HUD buttons/controls
      // so dragging the 3D camera/fire look-pad stays clean
      if (screen === 'playing' && !isInteractiveEl) {
        return;
      }

      gameAudio.playUiClick();

      const id = nextIdRef.current++;
      const burst: ClickBurst = { id, x: e.clientX, y: e.clientY };
      setBursts((prev) => [...prev.slice(-6), burst]);

      window.setTimeout(() => {
        setBursts((prev) => prev.filter((item) => item.id !== id));
      }, 460);
    };

    window.addEventListener('pointerdown', handlePointerDown, { passive: true, capture: true });
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown, { capture: true });
    };
  }, [screen]);

  return (
    <div className="pointer-events-none fixed inset-0 z-[95] overflow-hidden">
      {bursts.map((b) => (
        <div
          key={b.id}
          className="pointer-events-none absolute"
          style={{ left: b.x, top: b.y }}
        >
          {/* Bright core flash */}
          <div className="animate-ff-click-core absolute left-0 top-0 h-3.5 w-3.5 rounded-full bg-amber-300/90 blur-[1px]" />

          {/* Expanding tactical amber ring */}
          <div className="animate-ff-click-ring absolute left-0 top-0 h-11 w-11 rounded-full border-2 border-amber-400 shadow-[0_0_14px_rgba(251,191,36,0.75)]" />

          {/* Free Fire rotating diamond reticle */}
          <div className="animate-ff-click-diamond absolute left-0 top-0 h-7 w-7 border-2 border-white/95 shadow-[0_0_10px_rgba(255,255,255,0.75)]" />

          {/* Radial tactical sparks */}
          {SPARK_ANGLES.map((angle, idx) => (
            <div
              key={angle}
              className={`animate-ff-click-spark absolute left-0 top-0 w-[2px] rounded-full ${
                idx % 2 === 0 ? 'h-3 bg-amber-300' : 'h-2 bg-white'
              }`}
              style={{ ['--spark-angle' as string]: angle }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}
