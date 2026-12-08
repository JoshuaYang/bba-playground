import { useEffect, useRef } from 'react';

const HEAD_COLS = 5;
const HEAD_CELL_SIZE = 256;

interface HeadPortraitProps {
  image?: HTMLImageElement;
  exprIndex: number;
  size?: number;
  className?: string;
}

export function HeadPortrait({ image, exprIndex, size = 180, className = '' }: HeadPortraitProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!image || !image.complete || image.naturalWidth === 0) return;

    const col = exprIndex % HEAD_COLS;
    const row = Math.floor(exprIndex / HEAD_COLS);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      image,
      col * HEAD_CELL_SIZE,
      row * HEAD_CELL_SIZE,
      HEAD_CELL_SIZE,
      HEAD_CELL_SIZE,
      0,
      0,
      canvas.width,
      canvas.height
    );
  }, [image, exprIndex, size]);

  return <canvas ref={canvasRef} width={size} height={size} className={className} />;
}
