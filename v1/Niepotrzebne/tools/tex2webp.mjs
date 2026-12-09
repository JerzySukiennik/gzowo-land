// Gzowo Land: converts raw PBR jpgs to webp (diffuse q82, data maps q88), fabrics at 512 px
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';
const [raw, out] = process.argv.slice(2);
const small = new Set(['velour_velvet','wool_boucle','rough_linen','cotton_jersey','denim_fabric','ribbed_corduroy','fabric_pattern_05','floral_jacquard','gingham_check','knitted_fleece','waffle_pique_cotton','poly_wool_herringbone','terry_cloth','leather_white','brown_leather']);
sharp.concurrency(1);
for (const id of fs.readdirSync(raw)) {
  const src = path.join(raw, id);
  if (!fs.existsSync(path.join(src, '.done'))) continue;
  const dst = path.join(out, id);
  fs.mkdirSync(dst, { recursive: true });
  const size = small.has(id) ? 512 : 1024;
  for (const m of ['diff', 'nor', 'arm']) {
    const o = path.join(dst, m + '.webp');
    if (fs.existsSync(o)) continue;
    await sharp(path.join(src, m + '.jpg')).resize(size, size).webp({ quality: m === 'diff' ? 82 : 88 }).toFile(o);
  }
  console.log('ok', id);
}
