#!/usr/bin/env node
// Generates update-center.json for the Buildboard Jenkins plugin.
// Usage: node tools/update-center.mjs <version> <hpi-file> <download-url> > update-center.json
import { createHash, createSign, X509Certificate } from 'node:crypto';
import { readFileSync } from 'node:fs';

const [version, hpiFile, downloadUrl] = process.argv.slice(2);
if (!version || !hpiFile || !downloadUrl) {
  console.error('Usage: update-center.mjs <version> <hpi-file> <download-url>');
  process.exit(1);
}
const sha256 = createHash('sha256').update(readFileSync(hpiFile)).digest('base64');
const data = {
  connectionCheckUrl: 'https://www.google.com/',
  core: { buildDate: '', name: 'core', sha1: '', sha256: '', size: 0, url: '', version: '2.580.1' },
  id: 'buildboard',
  plugins: {
    buildboard: {
      buildDate: new Date().toISOString().slice(0, 10),
      dependencies: [],
      developers: [{ name: 'mojo2012' }],
      excerpt: 'Alternative Jenkins UI: recent builds, favorites, branch overview and configuration.',
      gav: `io.jenkins.plugins:buildboard:${version}`,
      labels: ['ui'],
      name: 'buildboard',
      previousTimestamp: '',
      previousVersion: '',
      releaseTimestamp: new Date().toISOString(),
      requiredCore: '2.580.1',
      scm: 'https://github.com/mojo2012/buildboard',
      sha1: '',
      sha256,
      size: readFileSync(hpiFile).length,
      title: 'Buildboard',
      url: downloadUrl,
      version,
      wiki: 'https://github.com/mojo2012/buildboard',
    },
  },
  updateCenterVersion: '1',
};
function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}
const key = process.env.UPDATE_CENTER_KEY;
const certPem = process.env.UPDATE_CENTER_CERT;
if (key && certPem) {
  const body = canonical(data);
  const digest = (alg) => createHash(alg).update(body).digest();
  const sign = (alg) => createSign(alg).update(body).sign(key);
  const record = (prefix) => ({
    [`${prefix}digest`]: digest('sha1').toString('base64'),
    [`${prefix}digest512`]: digest('sha512').toString('hex'),
    [`${prefix}signature`]: sign('RSA-SHA1').toString('base64'),
    [`${prefix}signature512`]: sign('RSA-SHA512').toString('hex'),
  });
  data.signature = { ...record(''), ...record('correct_'),
    certificates: [new X509Certificate(certPem).raw.toString('base64')] };
} else {
  console.error('WARNING: UPDATE_CENTER_KEY/CERT not set, update site will be unsigned');
}
console.log(`updateCenter.post(${JSON.stringify(data)});`);
