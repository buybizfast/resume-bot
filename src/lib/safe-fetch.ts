import 'server-only';
import { lookup as dnsLookup } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';

// Fetches a link a stranger typed in. Without these checks, someone could point it at
// addresses only our server can reach and read what is there.

const blocked = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) blocked.addSubnet(net, bits, 'ipv4');
// Only global unicast (2000::/3) is public in IPv6. These are the exceptions inside it.
for (const [net, bits] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]] as const) {
  blocked.addSubnet(net, bits, 'ipv6');
}

export function isPublicAddress(ip: string): boolean {
  const kind = isIP(ip);
  if (kind === 4) return !blocked.check(ip, 'ipv4');
  if (kind === 6) return /^[23][0-9a-f]{3}:/i.test(ip) && !blocked.check(ip, 'ipv6');
  return false;
}

export class UnsafeUrlError extends Error {}

export function checkUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new UnsafeUrlError('That link does not look right. It should start with https://');
  }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const okHost = isIP(host) ? isPublicAddress(host) : host.includes('.') && !/\.(?:local|internal|localhost|lan|home|corp)\.?$/i.test(host);
  if (!/^https?:$/.test(url.protocol) || url.port || url.username || url.password || !okHost) {
    throw new UnsafeUrlError('We can only open normal public web links.');
  }
  return url;
}

/** Checked at connection time, so a name cannot pass a check and then point elsewhere. */
const publicLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, '', 0);
    if (addresses.length === 0 || addresses.some((a) => !isPublicAddress(a.address))) {
      return callback(new UnsafeUrlError('We can only open normal public web links.'), '', 0);
    }
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
};

function getOnce(url: URL, headers: Record<string, string>, signal: AbortSignal, maxBytes: number) {
  return new Promise<{ status: number; location?: string; type: string; body: string }>((resolve, reject) => {
    const client = url.protocol === 'https:' ? https : http;
    const req = client.get(url, { headers, signal, lookup: publicLookup }, (res) => {
      const status = res.statusCode ?? 0;
      const type = res.headers['content-type'] ?? '';
      if (status >= 300 && status < 400 && res.headers.location) {
        res.destroy();
        return resolve({ status, location: res.headers.location, type, body: '' });
      }
      const chunks: Buffer[] = [];
      let size = 0;
      res.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > maxBytes) {
          res.destroy();
          return reject(new Error('Page is too large'));
        }
        chunks.push(chunk);
      });
      res.on('end', () => resolve({ status, type, body: Buffer.concat(chunks).toString('utf8') }));
      res.on('error', reject);
    });
    req.on('error', reject);
  });
}

/** GET a public text page. Every redirect is checked again. */
export async function fetchPublicPage(
  raw: string,
  { headers = {}, timeoutMs = 10_000, maxBytes = 2_000_000 }: { headers?: Record<string, string>; timeoutMs?: number; maxBytes?: number } = {}
): Promise<string> {
  const signal = AbortSignal.timeout(timeoutMs);
  let url = checkUrl(raw);
  for (let hop = 0; hop < 5; hop++) {
    const res = await getOnce(url, { ...headers, 'Accept-Encoding': 'identity' }, signal, maxBytes);
    if (res.location) {
      url = checkUrl(new URL(res.location, url).href);
      continue;
    }
    if (res.status < 200 || res.status >= 300) throw new Error(`Page answered ${res.status}`);
    if (res.type && !/text\/|html|xml/i.test(res.type)) throw new Error('Not a text page');
    return res.body;
  }
  throw new Error('Too many redirects');
}
