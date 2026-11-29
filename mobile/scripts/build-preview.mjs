#!/usr/bin/env node
/**
 * Build the browser preview of the app into ../app-preview (served at
 * emwiki.net/app-preview).
 *
 *   cd mobile && node scripts/build-preview.mjs
 *
 * Expo puts fonts and icons under assets/node_modules/, which the repo's
 * .gitignore drops, so they would be missing on the site. This moves them to
 * assets/nm/ and points the bundle there.
 */
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync, renameSync, rmSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const mobile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.resolve(mobile, '..', 'app-preview');
const appJson = path.join(mobile, 'app.json');
const original = readFileSync(appJson, 'utf8');

try {
    const config = JSON.parse(original);
    config.expo.experiments = { ...(config.expo.experiments || {}), baseUrl: '/app-preview' };
    writeFileSync(appJson, JSON.stringify(config, null, 2));
    rmSync(out, { recursive: true, force: true });
    execSync(`npx expo export --platform web --output-dir "${out}"`, { cwd: mobile, stdio: 'inherit' });
} finally {
    writeFileSync(appJson, original); // never leave the preview base URL in the app config
}

const from = path.join(out, 'assets', 'node_modules');
if (existsSync(from)) renameSync(from, path.join(out, 'assets', 'nm'));
const jsDir = path.join(out, '_expo', 'static', 'js', 'web');
for (const file of readdirSync(jsDir)) {
    const full = path.join(jsDir, file);
    writeFileSync(full, readFileSync(full, 'utf8').replaceAll('/app-preview/assets/node_modules/', '/app-preview/assets/nm/'));
}
console.log('Preview built in app-preview/. Commit that folder.');
