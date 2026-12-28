import { formats, format } from '../src/format.js';
import { pngDpi } from '../src/dpi.js';

const $ = (s) => document.querySelector(s);
const worker = new Worker(URL.createObjectURL(new Blob([$('#worker').textContent], { type: 'text/javascript' })));
const waiting = new Map();
let turn = 0;
worker.onmessage = ({ data }) => {
  waiting.get(data.id)?.(data);
  waiting.delete(data.id);
};
const ask = (message, move = []) =>
  new Promise((done) => {
    const id = ++turn;
    waiting.set(id, done);
    worker.postMessage({ ...message, id }, move);
  });

const stage = $('#stage');
const canvas = $('#shot');
const overlay = $('#boxes');
const NS = 'http://www.w3.org/2000/svg';
const state = { boxes: [], picked: null, result: null, format: 'css', scale: 0, autoScale: 1, open: 0 };

const say = (text) => {
  $('#status').textContent = text;
};

async function load(source, name) {
  const mine = ++state.open;
  say('Opening the picture…');
  let bitmap;
  let bytes;
  try {
    const blob = source instanceof Blob ? source : await (await fetch(source)).blob();
    bytes = new Uint8Array(await blob.arrayBuffer());
    bitmap = await createImageBitmap(blob, { colorSpaceConversion: 'none' });
  } catch {
    say('That file is not a picture I can open. Try a PNG, JPEG or WebP screenshot.');
    return;
  }
  if (bitmap.width * bitmap.height > 40e6) {
    say('That picture is over 40 megapixels. Crop it to the part you need and try again.');
    return;
  }
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0);
  const lossy = (bytes[0] === 0xff && bytes[1] === 0xd8) || (bytes[8] === 0x57 && bytes[9] === 0x45);
  const data = ctx.getImageData(0, 0, bitmap.width, bitmap.height).data;
  overlay.setAttribute('viewBox', `0 0 ${bitmap.width} ${bitmap.height}`);
  overlay.replaceChildren();
  state.boxes = [];
  state.picked = null;
  say('Looking for boxes…');
  const found = await ask({ type: 'open', width: bitmap.width, height: bitmap.height, buffer: data.buffer, dpi: pngDpi(bytes), lossy, scale: state.scale }, [data.buffer]);
  if (mine !== state.open) return;
  if (found.error) return say(found.error);
  state.boxes = found.boxes;
  state.autoScale = found.scale || 1;
  drawBoxes();
  stage.dataset.name = name || '';
  if (!found.boxes.length) say('No boxes found. Drag a rectangle around the one you want.');
  else say(`Found ${found.boxes.length} ${found.boxes.length === 1 ? 'box' : 'boxes'}. Click one, or drag a rectangle around it.`);
}

function drawBoxes() {
  overlay.replaceChildren(
    ...state.boxes.map((b) => {
      const r = document.createElementNS(NS, 'rect');
      for (const [k, v] of Object.entries({ x: b.x, y: b.y, width: b.w, height: b.h, rx: 2, tabindex: 0, role: 'button', 'aria-label': `Box, ${b.w} by ${b.h} pixels` })) r.setAttribute(k, v);
      r.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          pick(b);
        }
      });
      r.box = b;
      return r;
    }),
  );
}

async function pick(box) {
  state.picked = box;
  let rect = [...overlay.children].find((r) => r.box && r.box.x === box.x && r.box.y === box.y && r.box.w === box.w && r.box.h === box.h);
  overlay.querySelectorAll('.drawn').forEach((r) => r.remove());
  if (!rect) {
    rect = document.createElementNS(NS, 'rect');
    rect.setAttribute('class', 'drawn');
    for (const [k, v] of Object.entries({ x: box.x, y: box.y, width: box.w, height: box.h, rx: 2 })) rect.setAttribute(k, v);
    overlay.append(rect);
  }
  for (const r of overlay.children) r.classList.toggle('on', r === rect);
  say('Measuring…');
  $('#result').setAttribute('aria-busy', 'true');
  const got = await ask({ type: 'measure', box, scale: state.scale });
  if (state.picked !== box) return;
  $('#result').removeAttribute('aria-busy');
  if (got.error) return say(got.error);
  if (rect.classList.contains('drawn')) {
    const b = got.result.box;
    for (const [k, v] of Object.entries(b)) rect.setAttribute(k, v);
  }
  state.result = got.result;
  show(got);
}

function show({ result: r, crop, rebuilt }) {
  const has = r.layers.length > 0;
  const name = r.match ? `${r.match.system} ${r.match.name.split(' (')[0]}` : '';
  $('#verdict').textContent = !has ? 'No shadow on this one' : r.match ? `That’s ${name}` : `${r.layers.length === 1 ? 'One layer' : r.layers.length + ' layers'}, no known match`;
  const also = r.alsoMatches.map((m) => `${m.system} ${m.name.split(' (')[0]}`);
  const lines = [];
  if (also.length) lines.push(`The same as ${also.slice(0, 3).join(', ')}.`);
  if (has) lines.push(`${(r.fit.within1 * 100).toFixed(r.fit.within1 > 0.9995 ? 0 : 1)}% of the pixels around the box match to within 1 colour level out of 255.`);
  if (r.confidence === 'low') lines.push('Low confidence: something near the box or JPEG compression got in the way, so treat these numbers as a rough guess.');
  else if (r.confidence === 'medium') lines.push('Medium confidence: compare the two halves above before you use it.');
  if (r.unsure) lines.push(`The ${r.unsure} edge blends into the page, so I worked out where it is from the shadow.`);
  if (r.notes.includes('tint')) lines.push('A lighter colour at a higher opacity would paint the same pixels.');
  $('#detail').textContent = lines.join(' ');
  say(`Measured the ${r.size.width} by ${r.size.height} box.`);

  const w = crop.w;
  const h = crop.h;
  for (const id of ['#before', '#after']) {
    $(id).width = w;
    $(id).height = h;
  }
  $('#before').getContext('2d').drawImage(canvas, crop.x, crop.y, w, h, 0, 0, w, h);
  $('#after').getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(rebuilt), w, h), 0, 0);
  $('#compare').style.setProperty('--ratio', (w / h).toFixed(4));
  $('#compare').hidden = false;
  setScaleLabel(r.scale);
  writeCode();
}

function writeCode() {
  if (state.result) $('#code').textContent = format(state.result, state.format);
}

function setScaleLabel(s) {
  for (const i of document.querySelectorAll('[name=scale]')) i.checked = +i.value === s;
}

// Picking and drawing on the picture.
const toPicture = (e) => {
  const b = canvas.getBoundingClientRect();
  return { x: ((e.clientX - b.left) / b.width) * canvas.width, y: ((e.clientY - b.top) / b.height) * canvas.height };
};
let drag = null;
overlay.addEventListener('pointerdown', (e) => {
  if (e.button) return;
  drag = { from: toPicture(e), moved: false };
});
window.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const p = toPicture(e);
  const unit = canvas.width / canvas.getBoundingClientRect().width;
  if (!drag.moved && Math.hypot(p.x - drag.from.x, p.y - drag.from.y) < 8 * unit) return;
  if (e.pointerType === 'touch' && !drag.moved) {
    drag = null;
    return;
  }
  drag.moved = true;
  const cl = (v, m) => Math.min(m, Math.max(0, v));
  const x0 = cl(Math.min(p.x, drag.from.x), canvas.width);
  const y0 = cl(Math.min(p.y, drag.from.y), canvas.height);
  const x1 = cl(Math.max(p.x, drag.from.x), canvas.width);
  const y1 = cl(Math.max(p.y, drag.from.y), canvas.height);
  drag.box = { x: Math.round(x0), y: Math.round(y0), w: Math.round(x1 - x0), h: Math.round(y1 - y0) };
  let r = $('#rubber');
  if (!r) {
    r = document.createElementNS(NS, 'rect');
    r.id = 'rubber';
    overlay.append(r);
  }
  r.setAttribute('x', drag.box.x);
  r.setAttribute('y', drag.box.y);
  r.setAttribute('width', drag.box.w);
  r.setAttribute('height', drag.box.h);
});
window.addEventListener('pointerup', (e) => {
  if (!drag) return;
  const d = drag;
  drag = null;
  $('#rubber')?.remove();
  if (d.moved) {
    if (d.box.w >= 8 && d.box.h >= 8) pick(d.box);
    return;
  }
  const p = toPicture(e);
  const hit = state.boxes.filter((b) => p.x >= b.x && p.x < b.x + b.w && p.y >= b.y && p.y < b.y + b.h).sort((a, b) => a.w * a.h - b.w * b.h)[0];
  if (hit) pick(hit);
  else if (state.boxes.length || canvas.width > 1) say('No box there. Drag a rectangle around the one you want.');
});

// Getting a picture in.
const input = $('#file');
$('#choose').addEventListener('click', () => input.click());
input.addEventListener('change', () => {
  if (input.files[0]) load(input.files[0], input.files[0].name);
  input.value = '';
});
window.addEventListener('paste', (e) => {
  const item = [...e.clipboardData.items].find((i) => i.type.startsWith('image/'));
  if (item) load(item.getAsFile(), 'pasted picture');
  else say('There is no picture on the clipboard. Copy a screenshot first.');
});
let over = 0;
window.addEventListener('dragenter', (e) => {
  e.preventDefault();
  over++;
  stage.classList.add('drop');
});
window.addEventListener('dragleave', () => {
  if (--over <= 0) stage.classList.remove('drop');
});
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  over = 0;
  stage.classList.remove('drop');
  const f = e.dataTransfer.files[0];
  if (f) load(f, f.name);
});

// Result panel.
$('#formats').append(
  ...Object.entries(formats).map(([id, f]) => {
    const l = document.createElement('label');
    l.innerHTML = `<input type="radio" name="format" value="${id}"${id === 'css' ? ' checked' : ''}><span>${f.label}</span>`;
    return l;
  }),
);
$('#formats').addEventListener('change', (e) => {
  state.format = e.target.value;
  writeCode();
});
$('#scales').addEventListener('change', (e) => {
  state.scale = +e.target.value;
  if (state.picked) pick(state.picked);
});
let copied = 0;
$('#copy').addEventListener('click', async () => {
  const text = $('#code').textContent;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const range = document.createRange();
    range.selectNodeContents($('#code'));
    getSelection().removeAllRanges();
    getSelection().addRange(range);
    document.execCommand('copy');
  }
  $('#copy').textContent = 'Copied';
  clearTimeout(copied);
  copied = setTimeout(() => ($('#copy').textContent = 'Copy'), 1600);
});
$('#split').addEventListener('input', (e) => $('#compare').style.setProperty('--at', e.target.value + '%'));

// The wordmark is lit by your pointer.
const mark = $('#mark');
const throwLight = (dx, dy) => {
  const len = Math.hypot(dx, dy) || 1;
  const reach = Math.min(34, 12 + len / 28);
  const steps = [];
  for (let i = 0.5; i <= reach; i += 0.5) steps.push(`${((dx / len) * i).toFixed(2)}px ${((dy / len) * i).toFixed(2)}px 0 var(--shade)`);
  mark.style.textShadow = steps.join(',');
};
throwLight(1, 1.1);
window.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') return;
  const b = mark.getBoundingClientRect();
  if (b.bottom < 0) return;
  throwLight(b.left + b.width / 2 - e.clientX, b.top + b.height / 2 - e.clientY);
});

const sample = $('#sample');
sample.addEventListener('click', () => start());
async function start() {
  state.scale = 0;
  await load(sample.dataset.src, 'sample');
  const card = state.boxes.find((b) => b.h > 400 && b.w < 400) || state.boxes[0];
  if (card) pick(card);
}
start();
