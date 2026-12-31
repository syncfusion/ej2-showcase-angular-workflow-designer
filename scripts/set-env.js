// Writes src/app/services/build-config.ts from BACKEND_BASE_URL and AI_ASSIST_URL.
// Only http:// and https:// addresses are accepted; anything else fails the build.
const fs = require('fs');
const path = require('path');

function read(name) {
  const value = (process.env[name] || '').trim();
  if (!value) { return ''; }
  let url;
  try { url = new URL(value); } catch (e) { url = null; }
  if (!url || (url.protocol !== 'http:' && url.protocol !== 'https:')) {
    console.error('Invalid ' + name + ': it must be an http:// or https:// URL.');
    process.exit(1);
  }
  return value;
}

const target = path.join(__dirname, '..', 'src', 'app', 'services', 'build-config.ts');
const text = 'export const BUILD_BACKEND_BASE_URL: string = ' + JSON.stringify(read('BACKEND_BASE_URL')) + ';\n' +
  'export const BUILD_AI_ASSIST_URL: string = ' + JSON.stringify(read('AI_ASSIST_URL')) + ';\n';
fs.writeFileSync(target, text);
