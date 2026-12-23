import type { Clip, EditorDoc, PlacedClip } from "./model";

export interface Picture {
  image: CanvasImageSource;
  width: number;
  height: number;
}
type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const FONT = '"Red Hat Display Variable", ui-sans-serif, system-ui, sans-serif';

/** Text on a canvas only uses a web font once that font is loaded. */
export const loadEditorFonts = () => Promise.all([document.fonts.load(`700 40px ${FONT}`), document.fonts.load(`500 40px ${FONT}`)]).catch(() => undefined);

export const activeClips = (placed: PlacedClip[], time: number) => placed.filter((p) => time >= p.start && time < p.end);

/** Sound level of a clip at `time`, crossfading through transitions. */
export function clipGain(placed: PlacedClip[], index: number, time: number) {
  const { clip, start, end, overlap } = placed[index];
  const next = placed[index + 1];
  const rise = overlap ? Math.min((time - start) / overlap, 1) : 1;
  const fall = next?.overlap ? Math.min((end - time) / next.overlap, 1) : 1;
  return clip.volume * Math.max(Math.min(rise, fall), 0);
}

function drawPicture(ctx: Context, picture: Picture | undefined, w: number, h: number) {
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, w, h);
  if (!picture?.width || !picture.height) return;
  const scale = Math.min(w / picture.width, h / picture.height);
  const dw = picture.width * scale;
  const dh = picture.height * scale;
  ctx.drawImage(picture.image, (w - dw) / 2, (h - dh) / 2, dw, dh);
}

function wrap(ctx: Context, text: string, max: number) {
  return text.split("\n").flatMap((paragraph) => {
    const lines: string[] = [];
    let line = "";
    for (const word of paragraph.split(" ")) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > max) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    return [...lines, line];
  });
}

function drawText(ctx: Context, w: number, h: number, t: { text: string; x: number; y: number; size: number; color: string; bold: boolean; box: boolean }) {
  const px = t.size * Math.min(w, h);
  ctx.font = `${t.bold ? 700 : 500} ${px}px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const lines = wrap(ctx, t.text, w * 0.88);
  const lineHeight = px * 1.22;
  lines.forEach((line, i) => {
    if (!line.trim()) return;
    const x = t.x * w;
    const y = t.y * h + (i - (lines.length - 1) / 2) * lineHeight;
    if (t.box) {
      const bw = ctx.measureText(line).width + px * 0.7;
      ctx.fillStyle = "rgb(5 6 13 / 0.72)";
      ctx.beginPath();
      ctx.roundRect(x - bw / 2, y - lineHeight / 2, bw, lineHeight + 1, px * 0.18);
      ctx.fill();
    } else {
      ctx.shadowColor = "rgb(0 0 0 / 0.65)";
      ctx.shadowBlur = px * 0.22;
      ctx.shadowOffsetY = px * 0.04;
    }
    ctx.fillStyle = t.color;
    ctx.fillText(line, x, y + px * 0.04);
    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
  });
}

/** Draws one finished frame. The preview and the export both use this, so they match. */
export function drawFrame(ctx: Context, w: number, h: number, doc: EditorDoc, placed: PlacedClip[], time: number, pictureOf: (clip: Clip) => Picture | undefined) {
  ctx.globalAlpha = 1;
  const active = activeClips(placed, time);
  const current = active.at(-1);
  const previous = active.length > 1 ? active.at(-2) : undefined;
  if (!current) {
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, w, h);
  } else if (!previous) {
    drawPicture(ctx, pictureOf(current.clip), w, h);
  } else {
    const p = Math.min((time - current.start) / current.overlap, 1);
    const from = pictureOf(previous.clip);
    const to = pictureOf(current.clip);
    switch (current.clip.transition.type) {
      case "fade":
        drawPicture(ctx, p < 0.5 ? from : to, w, h);
        ctx.fillStyle = `rgb(0 0 0 / ${1 - Math.abs(p * 2 - 1)})`;
        ctx.fillRect(0, 0, w, h);
        break;
      case "slide":
        ctx.save();
        ctx.translate(-p * w, 0);
        drawPicture(ctx, from, w, h);
        ctx.translate(w, 0);
        drawPicture(ctx, to, w, h);
        ctx.restore();
        break;
      case "wipe":
        drawPicture(ctx, from, w, h);
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, p * w, h);
        ctx.clip();
        drawPicture(ctx, to, w, h);
        ctx.restore();
        break;
      default:
        drawPicture(ctx, from, w, h);
        ctx.globalAlpha = p;
        drawPicture(ctx, to, w, h);
        ctx.globalAlpha = 1;
    }
  }
  for (const t of doc.texts) if (time >= t.start && time < t.end) drawText(ctx, w, h, t);
  const caption = doc.captions.find((c) => time >= c.start && time < c.end);
  if (caption) drawText(ctx, w, h, { ...doc.captionStyle, text: caption.text, x: 0.5, bold: true });
}
