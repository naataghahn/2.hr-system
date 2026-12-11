/**
 * Shared utility helpers for 2.hr-system (Cloudflare Pages + D1)
 */

export function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    }
  });
}

export async function encryptToSHA(plainText, targetLength = 64) {
  const algo = targetLength === 40 ? 'SHA-1' : 'SHA-256';
  const data = new TextEncoder().encode(String(plainText || ''));
  const hashBuffer = await crypto.subtle.digest(algo, data);
  return Array.from(new Uint8Array(hashBuffer))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

export function convertDriveUrlToDirectBackend(url) {
  if (!url) return '';
  const str = String(url);
  if (str.includes('drive.google.com') || str.includes('docs.google.com')) {
    const match = str.match(/(?:id=|\/d\/)([a-zA-Z0-9_-]{25,45})/);
    if (match && match[1]) {
      return `https://drive.google.com/thumbnail?id=${match[1]}&sz=w1000`;
    }
  }
  return str;
}

export function getBangkokNow() {
  const now = new Date();
  const utc = now.getTime() + now.getTimezoneOffset() * 60000;
  return new Date(utc + 7 * 3600000);
}

export function formatBangkokDDMMYYYY(d = getBangkokNow()) {
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function formatBangkokYYYYMMDD(d = getBangkokNow()) {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function formatBangkokTime(d = getBangkokNow()) {
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mi}:${ss}`;
}

export function formatBangkokDateTime(d = getBangkokNow()) {
  return `${formatBangkokDDMMYYYY(d)} ${formatBangkokTime(d)}`;
}

export function normalizeDateToISO(val) {
  if (!val) return '';
  if (val instanceof Date) {
    let y = val.getFullYear();
    if (y > 2500) y -= 543;
    return `${y}-${String(val.getMonth() + 1).padStart(2, '0')}-${String(val.getDate()).padStart(2, '0')}`;
  }
  const s = String(val).trim().split(' ')[0];
  if (s.includes('-')) {
    const p = s.split('-');
    if (p.length >= 3 && p[0].length === 4) {
      let y = parseInt(p[0], 10);
      if (y > 2500) y -= 543;
      return `${y}-${p[1].padStart(2, '0')}-${p[2].padStart(2, '0')}`;
    }
  }
  if (s.includes('/')) {
    const p = s.split('/');
    if (p.length === 3) {
      let y = parseInt(p[2], 10);
      if (y > 2500) y -= 543;
      return `${y}-${p[1].padStart(2, '0')}-${p[0].padStart(2, '0')}`;
    }
  }
  return s;
}

export function normalizeDateToThaiDDMMYYYY(val) {
  const iso = normalizeDateToISO(val);
  if (!iso || !iso.includes('-')) return String(val || '');
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}
