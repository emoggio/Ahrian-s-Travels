// A PIN keeps other people using the same phone or laptop out of a map.
// It is not encryption: anyone with developer tools on this device can read the data.
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

export async function hashPin(pin: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${pin}`);
  return hex(await crypto.subtle.digest('SHA-256', data));
}

export function newSalt(): string {
  const b = new Uint8Array(12);
  crypto.getRandomValues(b);
  return hex(b.buffer);
}

export const isValidPin = (pin: string) => /^\d{4}$/.test(pin);
