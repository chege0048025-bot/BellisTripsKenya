import type { AuthUser, OrderRecord } from '../types/bellis';

type PdfFontKey = 'F1' | 'F2' | 'F3';

interface PdfTextStyle {
  font?: PdfFontKey;
  size?: number;
  color?: [number, number, number];
}

const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;
const MARGIN_X = 42;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;
const BOTTOM_LIMIT = 56;

const STATUS_LABELS: Record<string, string> = {
  ORDER_RECEIVED: 'Order Received',
  AWAITING_CONFIRMATION: 'Awaiting Confirmation',
  CONFIRMED: 'Confirmed',
  PREPARING: 'Preparing',
  READY_FOR_PICKUP: 'Ready for Pickup',
  OUT_FOR_DELIVERY: 'On the Way',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

export function sanitizePdfAscii(input: unknown): string {
  const str = String(input ?? '')
    .replace(/\r?\n|\t/g, ' ')
    .replace(/[→➔➜]/g, '->')
    .replace(/[←]/g, '<-')
    .replace(/[★☆]/g, '*')
    .replace(/[·•]/g, '|')
    .replace(/[—–]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return str;
}

function escapePdfLiteral(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function estimateTextWidth(text: string, font: PdfFontKey, size: number): number {
  if (font === 'F3') {
    return text.length * size * 0.6;
  }
  const factor = font === 'F2' ? 0.54 : 0.5;
  let width = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if ('ilIj.,:;|! '.includes(ch)) width += size * 0.28;
    else if ('mwMW@%'.includes(ch)) width += size * 0.78;
    else if (ch >= 'A' && ch <= 'Z') width += size * 0.64;
    else width += size * factor;
  }
  return width;
}

function wrapLines(text: string, maxWidth: number, font: PdfFontKey, size: number): string[] {
  const safe = sanitizePdfAscii(text);
  if (!safe) return [''];
  const words = safe.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (estimateTextWidth(candidate, font, size) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (estimateTextWidth(word, font, size) <= maxWidth) {
        current = word;
      } else {
        // Hard-split exceptionally long single token (e.g. URL/reference)
        let chunk = '';
        for (const ch of word) {
          if (estimateTextWidth(chunk + ch, font, size) > maxWidth && chunk) {
            lines.push(chunk);
            chunk = ch;
          } else {
            chunk += ch;
          }
        }
        current = chunk;
      }
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [''];
}

function formatPdfDate(iso: unknown): string {
  if (typeof iso !== 'string' || !iso.trim()) return 'N/A';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return sanitizePdfAscii(iso);
  return sanitizePdfAscii(
    dt.toLocaleString('en-KE', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
  );
}

function formatKsh(amount: unknown): string {
  const n = Number(amount);
  const safe = Number.isFinite(n) ? Math.round(n) : 0;
  return `KSh ${safe.toLocaleString('en-US')}`;
}

class PdfCanvasBuilder {
  private pages: string[][] = [[]];
  public y = PAGE_HEIGHT - 40;

  private get ops(): string[] {
    return this.pages[this.pages.length - 1];
  }

  public addPage(): void {
    this.pages.push([]);
    this.y = PAGE_HEIGHT - 48;
  }

  public ensureSpace(neededHeight: number): void {
    if (this.y - neededHeight < BOTTOM_LIMIT) {
      this.addPage();
    }
  }

  public fillRect(x: number, yBottom: number, w: number, h: number, rgb: [number, number, number]): void {
    this.ops.push(`${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} rg`);
    this.ops.push(`${x.toFixed(2)} ${yBottom.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
  }

  public strokeRect(
    x: number,
    yBottom: number,
    w: number,
    h: number,
    rgb: [number, number, number],
    lineWidth = 0.75
  ): void {
    this.ops.push(`${lineWidth.toFixed(2)} w`);
    this.ops.push(`${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} RG`);
    this.ops.push(`${x.toFixed(2)} ${yBottom.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re S`);
  }

  public drawLine(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    rgb: [number, number, number],
    lineWidth = 0.75
  ): void {
    this.ops.push(`${lineWidth.toFixed(2)} w`);
    this.ops.push(`${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} RG`);
    this.ops.push(`${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`);
  }

  public text(x: number, baselineY: number, rawText: string, style: PdfTextStyle = {}): void {
    const font = style.font ?? 'F1';
    const size = style.size ?? 10;
    const color = style.color ?? [0.12, 0.11, 0.1];
    const safe = escapePdfLiteral(sanitizePdfAscii(rawText));
    this.ops.push('BT');
    this.ops.push(`/${font} ${size.toFixed(1)} Tf`);
    this.ops.push(`${color[0].toFixed(3)} ${color[1].toFixed(3)} ${color[2].toFixed(3)} rg`);
    this.ops.push(`1 0 0 1 ${x.toFixed(2)} ${baselineY.toFixed(2)} Tm`);
    this.ops.push(`(${safe}) Tj`);
    this.ops.push('ET');
  }

  public textRight(rightX: number, baselineY: number, rawText: string, style: PdfTextStyle = {}): void {
    const font = style.font ?? 'F1';
    const size = style.size ?? 10;
    const safe = sanitizePdfAscii(rawText);
    const width = estimateTextWidth(safe, font, size);
    this.text(Math.max(MARGIN_X, rightX - width), baselineY, safe, style);
  }

  public buildPdfBytes(): Uint8Array {
    const encoder = new TextEncoder();
    const objects: string[] = [];

    const totalPages = this.pages.length;
    const pageObjIds: number[] = [];
    const contentObjIds: number[] = [];
    // Object IDs: 1 Catalog, 2 Pages, 3 Helvetica, 4 Helvetica-Bold, 5 Courier
    let nextId = 6;
    for (let i = 0; i < totalPages; i += 1) {
      pageObjIds.push(nextId);
      contentObjIds.push(nextId + 1);
      nextId += 2;
    }

    objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
    objects.push(
      `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${totalPages} >>\nendobj\n`
    );
    objects.push(
      '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n'
    );
    objects.push(
      '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n'
    );
    objects.push(
      '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>\nendobj\n'
    );

    for (let i = 0; i < totalPages; i += 1) {
      const streamBody = `${this.pages[i].join('\n')}\n`;
      const streamBytes = encoder.encode(streamBody).length;
      const pId = pageObjIds[i];
      const cId = contentObjIds[i];
      objects.push(
        `${pId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${cId} 0 R >>\nendobj\n`
      );
      objects.push(
        `${cId} 0 obj\n<< /Length ${streamBytes} >>\nstream\n${streamBody}endstream\nendobj\n`
      );
    }

    const parts: string[] = ['%PDF-1.4\n'];
    let byteCursor = encoder.encode(parts[0]).length;
    const offsets: number[] = [0];

    for (const objStr of objects) {
      offsets.push(byteCursor);
      parts.push(objStr);
      byteCursor += encoder.encode(objStr).length;
    }

    const xrefStart = byteCursor;
    const totalObjects = objects.length + 1;
    let xref = `xref\n0 ${totalObjects}\n0000000000 65535 f \n`;
    for (let i = 1; i < offsets.length; i += 1) {
      xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }
    const trailer = `trailer\n<< /Size ${totalObjects} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
    parts.push(xref, trailer);

    return encoder.encode(parts.join(''));
  }
}

export function buildOrderReceiptPdfBytes(order: OrderRecord, user: AuthUser | null): Uint8Array {
  const pdf = new PdfCanvasBuilder();

  // Header Banner
  const headerBottom = PAGE_HEIGHT - 118;
  pdf.fillRect(0, headerBottom, PAGE_WIDTH, 118, [0.075, 0.068, 0.06]);
  pdf.fillRect(0, headerBottom, PAGE_WIDTH, 4, [0.96, 0.62, 0.04]);

  pdf.text(MARGIN_X, PAGE_HEIGHT - 46, 'BELLISTRIPS', {
    font: 'F2',
    size: 21,
    color: [0.96, 0.62, 0.04],
  });
  pdf.text(MARGIN_X, PAGE_HEIGHT - 64, 'Egerton University Campus Meals & Errands Delivery', {
    font: 'F1',
    size: 9.5,
    color: [0.85, 0.83, 0.8],
  });
  pdf.text(MARGIN_X, PAGE_HEIGHT - 80, 'Support: 0748 088 655 | Njoro Campus & Surrounding Hostels', {
    font: 'F1',
    size: 8.5,
    color: [0.65, 0.62, 0.58],
  });

  pdf.textRight(PAGE_WIDTH - MARGIN_X, PAGE_HEIGHT - 46, 'OFFICIAL RECEIPT', {
    font: 'F2',
    size: 13,
    color: [1, 1, 1],
  });
  pdf.textRight(PAGE_WIDTH - MARGIN_X, PAGE_HEIGHT - 64, `Receipt # RCP-${order.order_number}`, {
    font: 'F3',
    size: 9.5,
    color: [0.96, 0.72, 0.25],
  });
  pdf.textRight(PAGE_WIDTH - MARGIN_X, PAGE_HEIGHT - 80, `Issued: ${formatPdfDate(new Date().toISOString())}`, {
    font: 'F1',
    size: 8.5,
    color: [0.75, 0.72, 0.68],
  });

  pdf.y = headerBottom - 24;

  // Summary Strip Box
  const orderTypeLabel =
    order.order_type === 'food'
      ? 'Campus Food Delivery'
      : order.order_type === 'errand'
        ? 'Campus Errand Dispatch'
        : 'Campus Shop Pickup';
  const statusLabel = STATUS_LABELS[order.status] ?? order.status;
  const paymentLabel = `${order.payment_method === 'MPESA' ? 'M-Pesa' : 'Cash on Delivery'} (${order.payment_status})`;

  pdf.fillRect(MARGIN_X, pdf.y - 46, CONTENT_WIDTH, 48, [0.97, 0.96, 0.94]);
  pdf.strokeRect(MARGIN_X, pdf.y - 46, CONTENT_WIDTH, 48, [0.87, 0.85, 0.81], 0.8);

  pdf.text(MARGIN_X + 12, pdf.y - 16, 'ORDER NUMBER', { font: 'F2', size: 7.5, color: [0.48, 0.45, 0.42] });
  pdf.text(MARGIN_X + 12, pdf.y - 32, order.order_number, { font: 'F3', size: 10.5, color: [0.08, 0.08, 0.08] });

  pdf.text(MARGIN_X + 150, pdf.y - 16, 'SERVICE TYPE', { font: 'F2', size: 7.5, color: [0.48, 0.45, 0.42] });
  pdf.text(MARGIN_X + 150, pdf.y - 32, orderTypeLabel, { font: 'F1', size: 9.5, color: [0.12, 0.12, 0.12] });

  pdf.text(MARGIN_X + 300, pdf.y - 16, 'ORDER STATUS', { font: 'F2', size: 7.5, color: [0.48, 0.45, 0.42] });
  pdf.text(MARGIN_X + 300, pdf.y - 32, statusLabel, {
    font: 'F2',
    size: 9.5,
    color: order.status === 'DELIVERED' ? [0.06, 0.48, 0.28] : [0.7, 0.35, 0.05],
  });

  pdf.textRight(PAGE_WIDTH - MARGIN_X - 12, pdf.y - 16, 'PAYMENT', {
    font: 'F2',
    size: 7.5,
    color: [0.48, 0.45, 0.42],
  });
  pdf.textRight(PAGE_WIDTH - MARGIN_X - 12, pdf.y - 32, paymentLabel, {
    font: 'F1',
    size: 9,
    color: [0.12, 0.12, 0.12],
  });

  pdf.y -= 66;

  // Customer & Delivery Info Two Columns
  const colWidth = (CONTENT_WIDTH - 16) / 2;
  const rightColX = MARGIN_X + colWidth + 16;

  const customerName = order.customer_name || user?.name || 'BellisTrips Customer';
  const customerEmail = order.customer_email || user?.email || '';
  const deliveryLines = wrapLines(order.delivery_location || 'Egerton Campus', colWidth - 20, 'F1', 9.5);
  const riderText = order.assigned_rider
    ? `${order.assigned_rider.preferred_name} (${order.assigned_rider.rider_code}) | ${order.assigned_rider.transport_mode}`
    : 'BellisTrips Campus Dispatch';
  const riderLines = wrapLines(riderText, colWidth - 20, 'F1', 9);

  const infoBoxHeight = Math.max(82, 46 + Math.max(deliveryLines.length, riderLines.length) * 13);
  pdf.strokeRect(MARGIN_X, pdf.y - infoBoxHeight, colWidth, infoBoxHeight, [0.87, 0.85, 0.81], 0.75);
  pdf.strokeRect(rightColX, pdf.y - infoBoxHeight, colWidth, infoBoxHeight, [0.87, 0.85, 0.81], 0.75);

  pdf.text(MARGIN_X + 10, pdf.y - 16, 'BILLED TO', { font: 'F2', size: 8, color: [0.55, 0.42, 0.08] });
  pdf.text(MARGIN_X + 10, pdf.y - 32, customerName, { font: 'F2', size: 10, color: [0.1, 0.1, 0.1] });
  pdf.text(MARGIN_X + 10, pdf.y - 47, `Phone: ${order.contact_phone || user?.phone || 'N/A'}`, {
    font: 'F1',
    size: 9,
    color: [0.28, 0.26, 0.24],
  });
  if (customerEmail) {
    pdf.text(MARGIN_X + 10, pdf.y - 61, customerEmail, { font: 'F1', size: 8.5, color: [0.4, 0.38, 0.36] });
  }
  pdf.text(MARGIN_X + 10, pdf.y - 75, `Placed: ${formatPdfDate(order.created_at)}`, {
    font: 'F1',
    size: 8,
    color: [0.45, 0.43, 0.4],
  });

  pdf.text(rightColX + 10, pdf.y - 16, 'DELIVERY DETAILS', {
    font: 'F2',
    size: 8,
    color: [0.55, 0.42, 0.08],
  });
  let dy = pdf.y - 32;
  for (const line of deliveryLines) {
    pdf.text(rightColX + 10, dy, line, { font: 'F2', size: 9.5, color: [0.1, 0.1, 0.1] });
    dy -= 13;
  }
  dy -= 2;
  pdf.text(rightColX + 10, dy, 'Courier:', { font: 'F2', size: 8, color: [0.45, 0.43, 0.4] });
  dy -= 12;
  for (const line of riderLines) {
    pdf.text(rightColX + 10, dy, line, { font: 'F1', size: 8.5, color: [0.25, 0.23, 0.21] });
    dy -= 12;
  }

  pdf.y -= infoBoxHeight + 20;

  // Itemized Section Header
  const drawTableHeader = () => {
    pdf.ensureSpace(44);
    pdf.fillRect(MARGIN_X, pdf.y - 22, CONTENT_WIDTH, 22, [0.12, 0.11, 0.1]);
    if (order.order_type === 'food') {
      pdf.text(MARGIN_X + 10, pdf.y - 15, 'QTY', { font: 'F2', size: 8, color: [0.96, 0.62, 0.04] });
      pdf.text(MARGIN_X + 48, pdf.y - 15, 'ITEM & KITCHEN', { font: 'F2', size: 8, color: [1, 1, 1] });
      pdf.textRight(MARGIN_X + 415, pdf.y - 15, 'UNIT', { font: 'F2', size: 8, color: [1, 1, 1] });
      pdf.textRight(PAGE_WIDTH - MARGIN_X - 10, pdf.y - 15, 'AMOUNT', { font: 'F2', size: 8, color: [1, 1, 1] });
    } else {
      pdf.text(MARGIN_X + 10, pdf.y - 15, 'ERRAND / PICKUP SERVICE DETAILS', {
        font: 'F2',
        size: 8,
        color: [0.96, 0.62, 0.04],
      });
      pdf.textRight(PAGE_WIDTH - MARGIN_X - 10, pdf.y - 15, 'AMOUNT', {
        font: 'F2',
        size: 8,
        color: [1, 1, 1],
      });
    }
    pdf.y -= 24;
  };

  drawTableHeader();

  if (order.order_type === 'food' && Array.isArray(order.items) && order.items.length > 0) {
    order.items.forEach((item, index) => {
      const addonsText =
        Array.isArray(item.addonLabels) && item.addonLabels.length > 0
          ? ` | Add-ons: ${item.addonLabels.join(', ')}`
          : '';
      const metaLine = `${item.kitchenName || 'Campus Kitchen'} | Size: ${item.sizeLabel || 'Regular'}${addonsText}`;
      const titleLines = wrapLines(item.mealName || 'Meal Item', 275, 'F2', 9.5);
      const metaLines = wrapLines(metaLine, 275, 'F1', 8);
      const rowHeight = Math.max(28, 12 + titleLines.length * 12 + metaLines.length * 10 + 6);

      if (pdf.y - rowHeight < BOTTOM_LIMIT) {
        pdf.addPage();
        drawTableHeader();
      }

      if (index % 2 === 1) {
        pdf.fillRect(MARGIN_X, pdf.y - rowHeight, CONTENT_WIDTH, rowHeight, [0.975, 0.97, 0.955]);
      }
      pdf.drawLine(MARGIN_X, pdf.y - rowHeight, PAGE_WIDTH - MARGIN_X, pdf.y - rowHeight, [0.9, 0.88, 0.85], 0.5);

      pdf.text(MARGIN_X + 12, pdf.y - 15, `${item.quantity}x`, {
        font: 'F2',
        size: 9.5,
        color: [0.1, 0.1, 0.1],
      });

      let ty = pdf.y - 15;
      for (const line of titleLines) {
        pdf.text(MARGIN_X + 48, ty, line, { font: 'F2', size: 9.5, color: [0.1, 0.1, 0.1] });
        ty -= 12;
      }
      for (const line of metaLines) {
        pdf.text(MARGIN_X + 48, ty, line, { font: 'F1', size: 8, color: [0.42, 0.4, 0.38] });
        ty -= 10;
      }

      pdf.textRight(MARGIN_X + 415, pdf.y - 15, formatKsh(item.unitPrice), {
        font: 'F1',
        size: 9,
        color: [0.35, 0.33, 0.31],
      });
      pdf.textRight(PAGE_WIDTH - MARGIN_X - 10, pdf.y - 15, formatKsh(item.lineTotal), {
        font: 'F2',
        size: 9.5,
        color: [0.1, 0.1, 0.1],
      });

      pdf.y -= rowHeight;
    });
  } else {
    const ed = order.errand_details;
    const rows: Array<{ label: string; value: string; amount?: string }> = [
      {
        label: 'Pickup Point',
        value: `${ed?.pickupLocation || 'Campus Gate'}${ed?.pickupZone ? ` (${ed.pickupZone})` : ''}`,
      },
      {
        label: 'Item / Errand Brief',
        value: ed?.itemDescription || 'Campus errand & parcel dispatch',
        amount: order.subtotal > 0 ? formatKsh(order.subtotal) : undefined,
      },
      {
        label: 'Delivery Rule & Window',
        value: `${ed?.feeRule || 'Standard Campus Tariff'} | Window: ${ed?.scheduledTime || 'ASAP'}${
          ed?.instructions ? ` | Note: ${ed.instructions}` : ''
        }`,
        amount: formatKsh(order.delivery_fee),
      },
    ];

    rows.forEach((row, index) => {
      const valueLines = wrapLines(row.value, 360, 'F1', 9);
      const rowHeight = Math.max(26, 18 + valueLines.length * 12);
      if (pdf.y - rowHeight < BOTTOM_LIMIT) {
        pdf.addPage();
        drawTableHeader();
      }
      if (index % 2 === 1) {
        pdf.fillRect(MARGIN_X, pdf.y - rowHeight, CONTENT_WIDTH, rowHeight, [0.975, 0.97, 0.955]);
      }
      pdf.drawLine(MARGIN_X, pdf.y - rowHeight, PAGE_WIDTH - MARGIN_X, pdf.y - rowHeight, [0.9, 0.88, 0.85], 0.5);

      pdf.text(MARGIN_X + 10, pdf.y - 14, row.label.toUpperCase(), {
        font: 'F2',
        size: 7.5,
        color: [0.55, 0.42, 0.08],
      });
      let vy = pdf.y - 26;
      for (const line of valueLines) {
        pdf.text(MARGIN_X + 10, vy, line, { font: 'F1', size: 9, color: [0.15, 0.14, 0.13] });
        vy -= 12;
      }
      if (row.amount) {
        pdf.textRight(PAGE_WIDTH - MARGIN_X - 10, pdf.y - 18, row.amount, {
          font: 'F2',
          size: 9.5,
          color: [0.1, 0.1, 0.1],
        });
      }
      pdf.y -= rowHeight;
    });
  }

  pdf.y -= 14;

  // Financial Summary Box (Right-aligned)
  const summaryWidth = 235;
  const summaryX = PAGE_WIDTH - MARGIN_X - summaryWidth;
  const hasDiscount = Number(order.discount_amount) > 0;
  const summaryHeight = hasDiscount ? 96 : 78;
  pdf.ensureSpace(summaryHeight + 20);

  pdf.fillRect(summaryX, pdf.y - summaryHeight, summaryWidth, summaryHeight, [0.98, 0.97, 0.95]);
  pdf.strokeRect(summaryX, pdf.y - summaryHeight, summaryWidth, summaryHeight, [0.85, 0.82, 0.77], 0.8);

  let sy = pdf.y - 18;
  pdf.text(summaryX + 12, sy, 'Subtotal / Goods Est.', { font: 'F1', size: 9, color: [0.35, 0.33, 0.31] });
  pdf.textRight(PAGE_WIDTH - MARGIN_X - 12, sy, formatKsh(order.subtotal), {
    font: 'F1',
    size: 9,
    color: [0.12, 0.12, 0.12],
  });
  sy -= 17;

  pdf.text(summaryX + 12, sy, 'Delivery Fee', { font: 'F1', size: 9, color: [0.35, 0.33, 0.31] });
  pdf.textRight(PAGE_WIDTH - MARGIN_X - 12, sy, formatKsh(order.delivery_fee), {
    font: 'F1',
    size: 9,
    color: [0.12, 0.12, 0.12],
  });
  sy -= 17;

  if (hasDiscount) {
    pdf.text(
      summaryX + 12,
      sy,
      `Promo (${order.promo_code ? sanitizePdfAscii(order.promo_code) : 'DISCOUNT'})`,
      { font: 'F1', size: 9, color: [0.06, 0.48, 0.28] }
    );
    pdf.textRight(PAGE_WIDTH - MARGIN_X - 12, sy, `-${formatKsh(order.discount_amount)}`, {
      font: 'F2',
      size: 9,
      color: [0.06, 0.48, 0.28],
    });
    sy -= 17;
  }

  pdf.fillRect(summaryX, pdf.y - summaryHeight, summaryWidth, 26, [0.09, 0.08, 0.07]);
  const totalBaseline = pdf.y - summaryHeight + 9;
  pdf.text(summaryX + 12, totalBaseline, 'TOTAL AMOUNT', {
    font: 'F2',
    size: 9.5,
    color: [1, 1, 1],
  });
  pdf.textRight(PAGE_WIDTH - MARGIN_X - 12, totalBaseline, formatKsh(order.total_amount), {
    font: 'F2',
    size: 11,
    color: [0.96, 0.62, 0.04],
  });

  pdf.y -= summaryHeight + 20;

  // Timeline History
  if (Array.isArray(order.status_history) && order.status_history.length > 0) {
    pdf.ensureSpace(44);
    pdf.text(MARGIN_X, pdf.y, 'DELIVERY & STATUS TIMELINE', {
      font: 'F2',
      size: 8.5,
      color: [0.55, 0.42, 0.08],
    });
    pdf.y -= 10;
    pdf.drawLine(MARGIN_X, pdf.y, PAGE_WIDTH - MARGIN_X, pdf.y, [0.85, 0.83, 0.79], 0.75);
    pdf.y -= 14;

    for (const entry of order.status_history) {
      const label = STATUS_LABELS[entry.status] ?? entry.status;
      const lineText = entry.note ? `${label} - ${entry.note}` : label;
      const wrapped = wrapLines(lineText, CONTENT_WIDTH - 135, 'F1', 8.5);
      const needed = wrapped.length * 11 + 5;
      pdf.ensureSpace(needed);
      pdf.textRight(PAGE_WIDTH - MARGIN_X, pdf.y, formatPdfDate(entry.timestamp), {
        font: 'F3',
        size: 7.5,
        color: [0.45, 0.43, 0.4],
      });
      for (const wLine of wrapped) {
        pdf.text(MARGIN_X + 6, pdf.y, wLine, { font: 'F1', size: 8.5, color: [0.22, 0.2, 0.19] });
        pdf.y -= 11;
      }
      pdf.y -= 3;
    }
  }

  // Verified Payment Channels & Official Footer
  pdf.ensureSpace(64);
  const footerTop = Math.max(BOTTOM_LIMIT + 44, pdf.y - 8);
  pdf.fillRect(MARGIN_X, footerTop - 44, CONTENT_WIDTH, 44, [0.97, 0.95, 0.9]);
  pdf.strokeRect(MARGIN_X, footerTop - 44, CONTENT_WIDTH, 44, [0.89, 0.72, 0.35], 0.75);

  pdf.text(MARGIN_X + 10, footerTop - 15, 'VERIFIED BELLISTRIPS PAYMENT CHANNELS', {
    font: 'F2',
    size: 8,
    color: [0.65, 0.38, 0.04],
  });
  pdf.text(
    MARGIN_X + 10,
    footerTop - 28,
    'EQUITY BANK Account: 290404  |  Lipa na M-Pesa Paybill: 247247, Account No: 290404',
    { font: 'F2', size: 8.5, color: [0.12, 0.11, 0.1] }
  );
  pdf.text(
    MARGIN_X + 10,
    footerTop - 39,
    'Thank you for choosing BellisTrips! For receipt verification or support, call 0748 088 655.',
    { font: 'F1', size: 7.5, color: [0.4, 0.38, 0.35] }
  );

  return pdf.buildPdfBytes();
}

export function downloadOrderReceiptPdf(order: OrderRecord, user: AuthUser | null): string {
  const bytes = buildOrderReceiptPdfBytes(order, user);
  const safeOrderNum = sanitizePdfAscii(order.order_number || order.id || 'ORDER').replace(
    /[^A-Za-z0-9_-]/g,
    '-'
  );
  const filename = `BellisTrips-Receipt-${safeOrderNum}.pdf`;
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  window.setTimeout(() => {
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, 1500);

  return filename;
}
