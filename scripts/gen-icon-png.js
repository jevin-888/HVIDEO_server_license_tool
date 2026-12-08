const path = require('path');
const fs = require('fs');
const dir = path.join(__dirname, '..', 'src-tauri', 'icons');
if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
async function main() {
  const { Jimp } = await import('jimp');
  const img = new Jimp({ width: 32, height: 32, color: 0x3480ff });
  await img.writeAsync(path.join(dir, 'icon.png'));
  console.log('Written icon.png');
}
main().catch((e) => { console.error(e); process.exit(1); });
