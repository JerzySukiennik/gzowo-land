// Gzowo Land tool: greyscale "neutral" diffuse maps so fabrics can be tinted to any colour
import sharp from 'sharp';
const root = process.argv[2];
const ids = process.argv.slice(3);
for (const id of ids) {
  const src = `${root}/${id}/diff.webp`;
  const { data, info } = await sharp(src).greyscale().raw().toBuffer({ resolveWithObject: true });
  let sum = 0;
  for (const v of data) sum += v;
  const mean = sum / data.length;
  const k = 214 / mean;
  const out = Buffer.alloc(data.length);
  for (let i = 0; i < data.length; i++) out[i] = Math.max(0, Math.min(255, 214 + (data[i] - mean) * Math.min(1.6, k)));
  await sharp(out, { raw: { width: info.width, height: info.height, channels: 1 } }).webp({ quality: 88 }).toFile(`${root}/${id}/neut.webp`);
  console.log(id, info.width, Math.round(mean));
}
