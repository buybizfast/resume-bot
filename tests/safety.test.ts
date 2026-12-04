import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { clientIp } from '@/lib/limits';
import { isPublicAddress } from '@/lib/safe-fetch';
import { cleanExportHtml } from '@/lib/sanitize';
import { NextRequest } from 'next/server';

const src = path.resolve(__dirname, '../src');
const files = (readdirSync(src, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f));
const read = (f: string) => readFileSync(path.join(src, f), 'utf8');

it('browser files never import server code or read secret settings', () => {
  for (const f of files.filter((f) => /^['"]use client['"]/.test(read(f).trimStart()))) {
    const text = read(f);
    expect(text, f).not.toMatch(/from '@\/lib\/(?:ai|limits|stripe|auth-helpers|firebase\/admin|honest-writing|paid-action|safe-fetch|sanitize)'/);
    for (const m of text.matchAll(/process\.env\.(\w+)/g)) expect(m[1], f).toMatch(/^(NEXT_PUBLIC_|NODE_ENV)/);
  }
});

it('every API route has a check that fits what it does', () => {
  for (const f of files.filter((f) => /^app\/api\/.*route\.ts$/.test(f))) {
    const guard = f.includes('/admin/') ? /requireAdmin\(request\)/g
      : f.includes('/webhook/') ? /constructEvent\(/g
      : /verifyAuth\(|withCredit\(|consume\(|consumeLocal\(/g;
    const handlers = read(f).match(/export async function (?:GET|POST|PUT|PATCH|DELETE)/g) ?? [];
    expect(read(f).match(guard)?.length ?? 0, f).toBeGreaterThanOrEqual(handlers.length);
  }
});

it('knows private addresses', () => {
  for (const ip of ['10.1.1.1', '127.0.0.1', '169.254.169.254', '192.168.1.1', '172.20.0.1', '::1', 'fd00::1', 'fe80::1', '::ffff:10.0.0.1', '2002:0a00::1', '0.0.0.0']) {
    expect(isPublicAddress(ip), ip).toBe(false);
  }
  for (const ip of ['8.8.8.8', '2607:f8b0::1']) expect(isPublicAddress(ip), ip).toBe(true);
});

it('counts one home on IPv6 as one visitor', () => {
  const ip = (v: string) => clientIp(new NextRequest('http://x.test', { headers: { 'x-real-ip': v } }));
  expect(ip('2607:f8b0:1:2::5')).toBe(ip('2607:f8b0:1:2:9999::1'));
  expect(ip('2607:f8b0:1:2::5')).not.toBe(ip('2607:f8b0:1:3::5'));
});

it('export keeps formatting and drops images and scripts', () => {
  const out = cleanExportHtml('<p style="color:#ff0000;background:url(http://10.0.0.1)">Hi</p><img src="http://10.0.0.1/"><script>x</script>');
  expect(out).toContain('color:#ff0000');
  expect(out).not.toMatch(/10\.0\.0\.1|script|img/);
});
