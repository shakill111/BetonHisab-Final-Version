import QRCode from 'qrcode';

export type SettlementCardFieldKey =
  | 'name'
  | 'factory'
  | 'workerId'
  | 'role'
  | 'joinDate'
  | 'separationDate'
  | 'gender'
  | 'bloodGroup'
  | 'lifetimePresent'
  | 'lifetimeOtHours'
  | 'lifetimeNights'
  | 'lifetimeOtPay'
  | 'netSettlement'
  | 'breakdown';

export type HiddenSettlementFields = Partial<Record<SettlementCardFieldKey, boolean>>;

/**
 * Masks any field toggled hidden by the user with clean "---" placeholder
 * so label remains visible while sensitive value is concealed on screen & in 4K exports.
 */
export function maskCardValue(value: string, isHidden?: boolean): string {
  if (isHidden) return '---';
  return value;
}

/**
 * Resolves the canonical BetonHisab web/PWA URL encoded inside the shareable card QR code.
 */
export function resolveSettlementShareAppUrl(origin?: string): string {
  const cleanOrigin = (origin ?? '').trim().replace(/\/+$/, '');
  if (!cleanOrigin) return 'https://betonhisab.app/?source=settlement-card';
  return `${cleanOrigin}/?source=settlement-card`;
}

/**
 * Builds a real ISO-18004 QR matrix SVG path synchronously using QRCode.create
 * so html2canvas 4K PNG export renders razor-sharp vector QR modules without async image decoding delays.
 */
export function buildSettlementQrSvgData(url: string): {
  size: number;
  pathData: string;
  matrix: boolean[][];
} {
  const qr = QRCode.create(url, { errorCorrectionLevel: 'M' });
  const size = qr.modules.size;
  const segments: string[] = [];
  const matrix: boolean[][] = [];

  for (let row = 0; row < size; row++) {
    const rowCells: boolean[] = [];
    for (let col = 0; col < size; col++) {
      const dark = Boolean(qr.modules.get(row, col));
      rowCells.push(dark);
      if (dark) {
        segments.push(`M${col} ${row}h1v1h-1z`);
      }
    }
    matrix.push(rowCells);
  }

  return {
    size,
    pathData: segments.join(''),
    matrix,
  };
}

/**
 * Generates a high-resolution scannable QR code PNG data URL for the BetonHisab app link.
 */
export async function generateSettlementQrDataUrl(url: string): Promise<string> {
  return QRCode.toDataURL(url, {
    width: 512,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#090D0A',
      light: '#FFFFFF',
    },
  });
}

/**
 * Captures the inline-styled 1080px export poster node at 2x scale (2160px UHD 4K portrait width)
 * using html2canvas with safe CSS isolation (stripping oklch/Tailwind stylesheets in onclone).
 */
export async function renderSettlementCardTo4kPng(
  node: HTMLElement,
  qrData?: { size: number; matrix: boolean[][] }
): Promise<{ blob: Blob; dataUrl: string; width: number; height: number }> {
  if (typeof document !== 'undefined' && 'fonts' in document) {
    await document.fonts.ready;
  }

  const { default: html2canvas } = await import('html2canvas');
  const exportWidth = 1080;
  const exportScale = 2; // 1080 * 2 = 2160px UHD 4K width
  const clonedSlotHolder: { rect: { x: number; y: number; w: number; h: number } | null } = {
    rect: null,
  };

  const canvas = await html2canvas(node, {
    scale: exportScale,
    width: exportWidth,
    windowWidth: exportWidth + 40,
    windowHeight: Math.max(node.scrollHeight + 40, 1400),
    scrollX: 0,
    scrollY: 0,
    backgroundColor: '#090D0A',
    useCORS: true,
    allowTaint: false,
    logging: false,
    onclone: (clonedDoc) => {
      clonedDoc.querySelectorAll('style, link[rel="stylesheet"]').forEach((el) => el.remove());
      const safeStyle = clonedDoc.createElement('style');
      safeStyle.textContent =
        '*, *::before, *::after { box-sizing: border-box; } body { margin: 0; background: #090D0A; color: #FFFFFF; font-family: "Hind Siliguri", Arial, sans-serif; -webkit-text-size-adjust: 100%; }';
      clonedDoc.head.appendChild(safeStyle);

      const clonedCard = clonedDoc.getElementById('settlement-4k-export-sheet');
      if (clonedCard) {
        clonedCard.style.position = 'static';
        clonedCard.style.left = '0px';
        clonedCard.style.width = `${exportWidth}px`;
        clonedCard.style.maxWidth = `${exportWidth}px`;
        clonedCard.style.margin = '0';

        const clonedSlot = clonedDoc.getElementById('settlement-4k-qr-slot');
        if (clonedSlot) {
          const cardRect = clonedCard.getBoundingClientRect();
          const slotRect = clonedSlot.getBoundingClientRect();
          if (slotRect.width > 0 && slotRect.height > 0) {
            clonedSlotHolder.rect = {
              x: slotRect.left - cardRect.left,
              y: slotRect.top - cardRect.top,
              w: slotRect.width,
              h: slotRect.height,
            };
          }
        }
      }
    },
  });

  // Paint crisp integer-aligned QR modules directly onto the 4K canvas inside #settlement-4k-qr-slot
  if (qrData && qrData.size > 0) {
    let targetOffset = clonedSlotHolder.rect;
    if (!targetOffset) {
      const qrSlot = node.querySelector('#settlement-4k-qr-slot');
      if (qrSlot) {
        const nodeRect = node.getBoundingClientRect();
        const slotRect = qrSlot.getBoundingClientRect();
        if (slotRect.width > 0 && slotRect.height > 0) {
          targetOffset = {
            x: slotRect.left - nodeRect.left,
            y: slotRect.top - nodeRect.top,
            w: slotRect.width,
            h: slotRect.height,
          };
        }
      }
    }

    const ctx = canvas.getContext('2d');
    if (ctx && targetOffset) {
      ctx.save();
      // html2canvas leaves its internal scale transform active on ctx; reset to physical 1:1 canvas pixels
      ctx.setTransform(1, 0, 0, 1, 0, 0);

      const slotX = Math.round(targetOffset.x * exportScale);
      const slotY = Math.round(targetOffset.y * exportScale);
      const slotW = Math.round(targetOffset.w * exportScale);
      const slotH = Math.round(targetOffset.h * exportScale);

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(slotX, slotY, slotW, slotH);

      const cellSize = Math.floor(Math.min(slotW, slotH) / qrData.size);
      const gridSpan = cellSize * qrData.size;
      const originX = slotX + Math.floor((slotW - gridSpan) / 2);
      const originY = slotY + Math.floor((slotH - gridSpan) / 2);

      ctx.fillStyle = '#090D0A';
      for (let r = 0; r < qrData.size; r++) {
        const row = qrData.matrix[r];
        for (let c = 0; c < qrData.size; c++) {
          if (row?.[c]) {
            ctx.fillRect(originX + c * cellSize, originY + r * cellSize, cellSize, cellSize);
          }
        }
      }

      ctx.restore();
    }
  }

  const dataUrl = canvas.toDataURL('image/png', 1.0);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('PNG export failed'));
      },
      'image/png',
      1.0
    );
  });

  return {
    blob,
    dataUrl,
    width: canvas.width,
    height: canvas.height,
  };
}

export function triggerPngBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
