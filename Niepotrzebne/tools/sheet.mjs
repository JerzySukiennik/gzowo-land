// Gzowo Land: contact sheet of thumbnails for visual check
import sharp from 'sharp';
import fs from 'fs';
const [dir, out, filter] = process.argv.slice(2);
let files = fs.readdirSync(dir).filter(f => f.endsWith('.webp')).sort();
if (filter) files = files.filter(f => filter.split(',').some(k => f.startsWith(k)));
const N = 12, C = 110;
const rows = Math.ceil(files.length / N);
const comps = await Promise.all(files.map(async (f, i) => ({ input: await sharp(`${dir}/${f}`).resize(C - 10, C - 10, { fit: 'inside', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer(), left: (i % N) * C + 5, top: Math.floor(i / N) * C + 5 })));
await sharp({ create: { width: N * C, height: rows * C, channels: 4, background: '#efe8dc' } }).composite(comps).jpeg({ quality: 80 }).toFile(out);
console.log(files.length, files.map((f,i)=>i+':'+f.slice(0,-5)).join(' '));
