// Renders a shareable workout-recap graphic to a PNG blob via the Canvas 2D
// API. No image library dependency — the layout is simple enough to draw
// directly, and this only ever runs on share/download, not on page load.
//
// 1080 × 1350 (4:5, the tallest feed post Instagram keeps uncropped). The
// app's blue canvas with one white card: the headline number, a bar per set,
// a stats row, then the accessories.

export interface ShareImageAccessory {
  name: string;
  setsCompleted: number;
  reps: string;
}

export interface ShareImageSet {
  weight: number;
  reps: number;
  kind: 'top' | 'backoff';
}

export interface ShareImageStat {
  label: string;
  value: string;
}

export interface ShareImageParams {
  liftName: string;
  waveLabel?: string;
  /** "5/3/1", "Juggernaut": shown after the wave label. */
  programName?: string;
  /** Shown top right, e.g. "Dec 2, 2026". */
  dateLabel?: string;
  heroLabel: string;
  heroValue: number;
  /** After the unit: "× 5". */
  heroSuffix?: string;
  unit: string;
  tonnage: number;
  /** The main sets in order, drawn as bars. */
  sets?: ShareImageSet[];
  /** Up to three; defaults to tonnage alone. */
  stats?: ShareImageStat[];
  accessories: ShareImageAccessory[];
}

const WIDTH = 1080;
const HEIGHT = 1350;
const MARGIN = 72;
const PAD = 56;
const FONT = '"Segoe UI", system-ui, -apple-system, BlinkMacSystemFont, sans-serif';

const BLUE_600 = '#2563eb';
const BLUE_800 = '#1e40af';
const BLUE_200 = '#bfdbfe';
const GRAY_900 = '#111827';
const GRAY_500 = '#6b7280';
const GRAY_400 = '#9ca3af';
const GRAY_100 = '#f3f4f6';

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/** Sets the largest font size, down to `min`, at which the text fits. */
function fitFont(ctx: CanvasRenderingContext2D, text: string, weight: number, size: number, min: number, maxWidth: number) {
  let s = size;
  ctx.font = `${weight} ${s}px ${FONT}`;
  while (s > min && ctx.measureText(text).width > maxWidth) {
    s -= 2;
    ctx.font = `${weight} ${s}px ${FONT}`;
  }
}

/** Cuts text with an ellipsis to fit the width at the current font. */
function clip(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxWidth) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

function setSpacing(ctx: CanvasRenderingContext2D, px: number) {
  // Not in every canvas implementation; harmless where it's missing.
  (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${px}px`;
}

export function drawShareImage(ctx: CanvasRenderingContext2D, params: ShareImageParams) {
  const { liftName, waveLabel, programName, dateLabel, heroLabel, heroValue, heroSuffix, unit, tonnage, sets = [], accessories } = params;
  const stats = (params.stats ?? [{ label: 'Tonnage', value: `${tonnage.toLocaleString()} ${unit}` }]).slice(0, 3);
  ctx.textBaseline = 'alphabetic';

  // Blue canvas, darkening toward the bottom.
  const bg = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  bg.addColorStop(0, BLUE_600);
  bg.addColorStop(1, BLUE_800);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Wordmark and date
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 30px ${FONT}`;
  setSpacing(ctx, 6);
  ctx.fillText('IRONFORM', MARGIN, 112);
  setSpacing(ctx, 0);
  if (dateLabel) {
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = `500 30px ${FONT}`;
    ctx.fillText(dateLabel, WIDTH - MARGIN - ctx.measureText(dateLabel).width, 112);
  }

  // Lift, then wave and program
  ctx.fillStyle = '#ffffff';
  fitFont(ctx, liftName, 900, 88, 56, WIDTH - MARGIN * 2);
  ctx.fillText(liftName, MARGIN, 222);
  const subtitle = [waveLabel, programName].filter(Boolean).join(' · ');
  if (subtitle) {
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.font = `500 36px ${FONT}`;
    ctx.fillText(clip(ctx, subtitle, WIDTH - MARGIN * 2), MARGIN, 278);
  }

  // The card's height follows its content, up to the bottom margin.
  const cardX = MARGIN;
  const cardY = 330;
  const cardW = WIDTH - MARGIN * 2;
  const cardMaxBottom = HEIGHT - 100;
  const innerX = cardX + PAD;
  const innerW = cardW - PAD * 2;

  const heroH = 250;
  const barsH = sets.length ? 190 : 0;
  const statsH = 150;
  const accHeaderH = 70;
  const accLineH = 52;
  const fixed = PAD + heroH + barsH + statsH;
  const accRoom = accessories.length ? Math.max(0, Math.floor((cardMaxBottom - cardY - fixed - accHeaderH - PAD) / accLineH)) : 0;
  const accLines = Math.min(accessories.length, accRoom);
  const cardH = fixed + (accLines ? accHeaderH + accLines * accLineH : 0) + PAD;

  ctx.save();
  ctx.shadowColor = 'rgba(15,23,42,0.25)';
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 16;
  ctx.fillStyle = '#ffffff';
  roundRectPath(ctx, cardX, cardY, cardW, cardH, 40);
  ctx.fill();
  ctx.restore();

  let y = cardY + PAD;

  // Hero: label, then the number with its unit
  ctx.fillStyle = GRAY_500;
  ctx.font = `700 28px ${FONT}`;
  setSpacing(ctx, 3);
  ctx.fillText(heroLabel.toUpperCase(), innerX, y + 30);
  setSpacing(ctx, 0);
  const heroText = heroValue.toLocaleString();
  const tail = ` ${unit}${heroSuffix ? ` ${heroSuffix}` : ''}`;
  ctx.font = `600 64px ${FONT}`;
  const tailW = ctx.measureText(tail).width;
  fitFont(ctx, heroText, 900, 190, 110, innerW - tailW);
  ctx.fillStyle = GRAY_900;
  ctx.fillText(heroText, innerX - 4, y + 210);
  const heroW = ctx.measureText(heroText).width;
  ctx.font = `600 64px ${FONT}`;
  ctx.fillStyle = GRAY_400;
  ctx.fillText(tail, innerX + heroW, y + 210);
  y += heroH;

  // One bar per main set, height in proportion to the weight; the top set
  // is the dark one.
  if (sets.length) {
    const gap = 12;
    const n = Math.min(sets.length, 14);
    const shown = sets.slice(0, n);
    const barW = Math.min(88, (innerW - gap * (n - 1)) / n);
    const maxW = Math.max(...shown.map(s => s.weight), 1);
    const area = 96;
    const base = y + area;
    shown.forEach((s, i) => {
      const h = Math.max(12, area * (s.weight / maxW));
      const x = innerX + i * (barW + gap);
      ctx.fillStyle = s.kind === 'top' ? BLUE_600 : BLUE_200;
      roundRectPath(ctx, x, base - h, barW, h, Math.min(12, barW / 3));
      ctx.fill();
      ctx.fillStyle = GRAY_500;
      ctx.font = `600 ${barW < 60 ? 22 : 26}px ${FONT}`;
      const label = `×${s.reps}`;
      ctx.fillText(label, x + (barW - ctx.measureText(label).width) / 2, base + 38);
    });
    const top = shown.find(s => s.kind === 'top');
    const back = shown.find(s => s.kind === 'backoff');
    const caption = [top && `${top.weight} ${unit} top set`, back && `${back.weight} ${unit} back-offs`].filter(Boolean).join(', then ');
    ctx.fillStyle = GRAY_400;
    ctx.font = `500 26px ${FONT}`;
    ctx.fillText(clip(ctx, caption, innerW), innerX, base + 82);
    y += barsH;
  }

  // Stats row, split by thin rules
  ctx.fillStyle = GRAY_100;
  ctx.fillRect(innerX, y, innerW, 2);
  const colW = innerW / stats.length;
  stats.forEach((s, i) => {
    const x = innerX + i * colW + (i ? 28 : 0);
    if (i) ctx.fillRect(innerX + i * colW, y + 30, 2, statsH - 60);
    ctx.fillStyle = GRAY_500;
    ctx.font = `600 26px ${FONT}`;
    ctx.fillText(clip(ctx, s.label, colW - 40), x, y + 70);
    ctx.fillStyle = GRAY_900;
    fitFont(ctx, s.value, 800, 48, 30, colW - 40);
    ctx.fillText(s.value, x, y + 116);
    ctx.fillStyle = GRAY_100;
  });
  y += statsH;

  // Accessories, with a "+N more" line when they don't all fit
  if (accLines) {
    ctx.fillStyle = GRAY_100;
    ctx.fillRect(innerX, y, innerW, 2);
    ctx.fillStyle = GRAY_500;
    ctx.font = `700 26px ${FONT}`;
    setSpacing(ctx, 3);
    ctx.fillText('ACCESSORIES', innerX, y + 52);
    setSpacing(ctx, 0);
    y += accHeaderH;
    const overflow = accessories.length > accLines;
    const named = overflow ? accLines - 1 : accLines;
    accessories.slice(0, named).forEach((a, i) => {
      const lineY = y + 40 + i * accLineH;
      const detail = `${a.setsCompleted} × ${a.reps}`;
      ctx.font = `600 32px ${FONT}`;
      const detailW = ctx.measureText(detail).width;
      ctx.fillStyle = GRAY_400;
      ctx.fillText(detail, innerX + innerW - detailW, lineY);
      ctx.fillStyle = GRAY_900;
      ctx.font = `500 32px ${FONT}`;
      ctx.fillText(clip(ctx, a.name, innerW - detailW - 32), innerX, lineY);
    });
    if (overflow) {
      ctx.fillStyle = GRAY_400;
      ctx.font = `500 30px ${FONT}`;
      ctx.fillText(`+ ${accessories.length - named} more`, innerX, y + 40 + named * accLineH);
    }
  }

  // Footer
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.font = `500 26px ${FONT}`;
  const footer = 'Logged with Ironform';
  ctx.fillText(footer, MARGIN, HEIGHT - 56);
}

export async function buildShareImageBlob(params: ShareImageParams): Promise<Blob | null> {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  drawShareImage(ctx, params);

  return new Promise(resolve => {
    canvas.toBlob(blob => resolve(blob), 'image/png');
  });
}
