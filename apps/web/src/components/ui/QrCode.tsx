import { useMemo } from 'react';
import { qrShape } from '@/lib/qr';

interface QrCodeProps {
  /** The text inside the code, for example a private address. */
  value: string;
  /** What a screen reader says. The picture itself says nothing a person can read. */
  label: string;
  /** Width and height in pixels. */
  size?: number;
  className?: string;
}

/** A QR code as a small SVG picture. Black on white, with a quiet border, so a phone camera reads it on any background. */
export function QrCode({ value, label, size = 144, className }: QrCodeProps) {
  const shape = useMemo(() => qrShape(value), [value]);
  return (
    <svg
      role="img"
      aria-label={label}
      width={size}
      height={size}
      viewBox={`0 0 ${shape.size} ${shape.size}`}
      shapeRendering="crispEdges"
      className={className}
    >
      <rect width={shape.size} height={shape.size} fill="#fff" />
      <path d={shape.path} fill="#000" />
    </svg>
  );
}
