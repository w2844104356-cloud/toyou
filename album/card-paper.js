const paperStyles = [
  { light: '#f5ede1', shade: '#dfcdb9', ink: '#554053', symbol: '✦', frame: 'postcard' },
  { light: '#f1e9f7', shade: '#cdb9df', ink: '#503d67', symbol: '☾', frame: 'arch' },
  { light: '#f8e7e3', shade: '#ddbdc8', ink: '#674052', symbol: '✿', frame: 'stamp' },
  { light: '#e8eff6', shade: '#b6cadd', ink: '#354760', symbol: '✧', frame: 'fold' },
  { light: '#f7e7ce', shade: '#dfb79b', ink: '#684a41', symbol: '☼', frame: 'scallop' },
  { light: '#766185', shade: '#3a294d', ink: '#eed9b9', symbol: '✶', frame: 'orbit' }
];

export function usePaper(element, paper) {
  element.style.setProperty('--card-background', `linear-gradient(150deg, ${paper.light}, ${paper.shade})`);
  element.style.setProperty('--card-ink', paper.ink);
}

function paintFrame(ctx, width, height, frame) {
  ctx.beginPath();
  switch (frame) {
    case 'arch':
      ctx.moveTo(62, height - 31);
      ctx.lineTo(62, 184);
      ctx.bezierCurveTo(62, -16, width - 62, -16, width - 62, 184);
      ctx.lineTo(width - 62, height - 31);
      ctx.closePath();
      break;
    case 'stamp':
      ctx.setLineDash([5, 9]);
      ctx.rect(25, 23, width - 50, height - 46);
      break;
    case 'fold':
      ctx.rect(23, 24, width - 46, height - 48);
      ctx.moveTo(59, 24);
      ctx.lineTo(59, height - 24);
      break;
    case 'scallop':
      for (let i = 0; i <= 88; i++) {
        const angle = i * Math.PI / 44;
        const bend = 1 + Math.cos(angle * 12) * .034;
        const x = width / 2 + Math.cos(angle) * (width / 2 - 34) * bend;
        const y = height / 2 + Math.sin(angle) * (height / 2 - 28) * bend;
        if (i) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.closePath();
      break;
    case 'orbit':
      ctx.ellipse(width / 2, height * .55, 206, 106, -.38, 0, Math.PI * 2);
      ctx.ellipse(width / 2, height * .55, 200, 106, .38, 0, Math.PI * 2);
      break;
    default:
      ctx.rect(23, 24, width - 46, height - 48);
      ctx.rect(31, 33, width - 62, height - 66);
  }
  ctx.stroke();
  ctx.setLineDash([]);
}

import { covers } from './cover-index.js';

async function loadThumbnail(card) {
  const filename = covers.get(JSON.stringify([card.title, card.paper, card.width, card.height]));
  if (filename) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2800);
    try {
      const response = await fetch(new URL('./covers/' + filename, import.meta.url), { signal: controller.signal });
      if (response.ok && response.headers.get('Content-Type')?.includes('image/webp')) return await response.blob();
    } catch {
      // A stalled or missing optional cover can be generated from the original words.
    } finally {
      clearTimeout(timeout);
    }
  }
  return thumbnail(card);
}

function thumbnail(card) {
  const canvas = document.createElement('canvas');
  const { width, height } = card;
  const resolution = 2;
  canvas.width = width * resolution;
  canvas.height = height * resolution;
  const { light, shade, ink, frame, symbol } = card.paper;
  const ctx = canvas.getContext('2d');
  ctx.scale(resolution, resolution);
  const center = width / 2;
  const gradient = ctx.createLinearGradient(15, 12, width, height);
  gradient.addColorStop(0, light);
  gradient.addColorStop(1, shade);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = ink;
  ctx.globalAlpha = .37;
  ctx.lineWidth = 2;
  paintFrame(ctx, width, height, frame);

  ctx.fillStyle = ink;
  ctx.globalAlpha = .24;
  for (const [x, y, r] of [[.20, .28, 2], [.32, .17, 2.5], [.67, .25, 3.5], [.76, .27, 1.5], [.27, .54, 1.75], [.72, .49, 2]]) {
    ctx.beginPath();
    ctx.arc(x * width, y * height, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '104px Georgia, serif';
  ctx.fillText(symbol, center, 147);
  ctx.font = '700 39px "Songti SC", SimSun, serif';
  ctx.fillText(card.title, center, 260, width - 120);
  ctx.globalAlpha = .69;
  ctx.font = '29px "Songti SC", SimSun, serif';
  ctx.fillText('生日快乐', center, 320);
  ctx.globalAlpha = 1;
  return new Promise((resolve, reject) => canvas.toBlob(blob => {
    if (blob) resolve(blob);
    else reject(new Error('Unable to render a birthday card texture'));
  }, 'image/png'));
}

export function makeBirthdayCards(entries) {
  return entries.map(([title, text], index) => {
    let image;
    const card = {
      id: `wish:${index}`,
      title, text,
      width: 504, height: 420, ratio: 1.2,
      paper: paperStyles[index % paperStyles.length],
      getThumbnail() { return image ??= loadThumbnail(card); }
    };
    return card;
  });
}
