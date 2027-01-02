import { useMemo } from 'react';
import qrcode from 'qrcode-generator';

/** An address for the camera of a phone. */
export function QrCode({ url, label, cell = 5 }: { url: string; label: string; cell?: number }) {
  const image = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    return qr.createDataURL(cell, cell * 4);
  }, [url, cell]);
  return <img src={image} alt={label} />;
}
