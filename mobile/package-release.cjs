// Run after downloading the production EAS APK. Output stays outside the repository.
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const crypto = require('node:crypto');
const QR = require('qrcode');
const pkg = require('./app.json').expo.android.package;
async function pack() {
  const [apk, origin, dir] = process.argv.slice(2);
  if (!apk || !/^https:\/\/[a-z0-9.-]+$/i.test(origin) || !dir)
    throw Error('Expected APK, HTTPS origin and a new directory');
  const cert = process.env.ANDROID_SIGNER_SHA256?.toLowerCase().replaceAll(':', '');
  if (!cert || !/^\w{64}$/.test(cert))
    throw Error('Set ANDROID_SIGNER_SHA256 from the trusted release certificate');
  const signature = execFileSync('apksigner', ['verify', '--print-certs', apk], { encoding: 'utf8' });
  if (
    signature.match(/certificate SHA-256 digest: ([a-f0-9]+)/i)?.[1].toLowerCase() !== cert ||
    signature.includes('Android Debug')
  )
    throw Error('Unexpected signing key');
  const meta = execFileSync('aapt', ['dump', 'badging', apk], { encoding: 'utf8' });
  const info = meta.match(/^package: name='([^']+)' versionCode='(\d+)' versionName='([^']+)'/);
  if (!info || info[1] !== pkg || meta.includes('application-debuggable'))
    throw Error('Incorrect application');
  const output = path.resolve(dir);
  fs.mkdirSync(output);
  fs.mkdirSync(path.join(output, 'downloads'));
  const file = 'downloads/slg-luxury-ladies-pg.apk';
  fs.copyFileSync(apk, path.join(output, file));
  const sha256 = crypto.createHash('sha256').update(fs.readFileSync(apk)).digest('hex');
  fs.writeFileSync(
    path.join(output, 'release.json'),
    JSON.stringify({ versionCode: Number(info[2]), version: info[3], sha256, file }),
  );
  fs.copyFileSync(path.join(__dirname, '../distribution/index.html'), path.join(output, 'index.html'));
  await QR.toFile(path.join(output, 'install.png'), origin + '/', { width: 600, margin: 4 });
}
pack().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
