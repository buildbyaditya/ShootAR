import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface QrCodeCardProps {
  value: string;
  label?: string;
  size?: number;
}

export function QrCodeCard({
  value,
  label = 'Scan to join ShootAR room',
  size = 176,
}: QrCodeCardProps) {
  const [svgMarkup, setSvgMarkup] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void QRCode.toString(value, {
      type: 'svg',
      margin: 2,
      width: size,
      color: {
        dark: '#07111C',
        light: '#F8FBFF',
      },
    })
      .then((svg) => {
        if (active) setSvgMarkup(svg);
      })
      .catch(() => {
        if (active) setSvgMarkup(null);
      });
    return () => {
      active = false;
    };
  }, [value, size]);

  return (
    <div className="flex flex-col items-center rounded-2xl border border-sky-300/35 bg-white p-3 text-center shadow-md">
      {svgMarkup ? (
        <div
          style={{ width: size, height: size }}
          className="[&>svg]:h-full [&>svg]:w-full"
          aria-label={label}
          dangerouslySetInnerHTML={{ __html: svgMarkup }}
        />
      ) : (
        <div
          style={{ width: size, height: size }}
          className="flex items-center justify-center text-xs text-slate-500"
        >
          Generating QR...
        </div>
      )}
      <span className="mt-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-800">
        {label}
      </span>
    </div>
  );
}
