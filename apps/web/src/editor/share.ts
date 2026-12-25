/**
 * Share links: variant data in the URL. Compressed with the browser's built-in deflate when
 * it helps (`c1.`), otherwise plain base64 of the JSON (`j1.`). Base64 uses the URL-safe
 * alphabet, so the payload needs no percent-encoding.
 */
const COMPRESSED = 'c1.';
const PLAIN = 'j1.';

function toBase64Url(bytes: Uint8Array): string {
  let text = '';
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array {
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function supportsCompression(): boolean {
  return typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';
}

async function through(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const piped = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(piped).arrayBuffer());
}

/** The URL payload for variant data. */
export async function encodeShare(def: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(def));
  const plain = PLAIN + toBase64Url(bytes);
  if (!supportsCompression()) return plain;
  const packed = await through(bytes, new CompressionStream('deflate-raw'));
  // Compression that does not help is not worth the prefix.
  return packed.length < bytes.length ? COMPRESSED + toBase64Url(packed) : plain;
}

/** The variant data in a URL payload. Throws for anything that is not one. */
export async function decodeShare(payload: string): Promise<unknown> {
  const compressed = payload.startsWith(COMPRESSED);
  if (!compressed && !payload.startsWith(PLAIN)) throw new Error('This link does not contain a variant.');
  let bytes = fromBase64Url(payload.slice(3));
  if (compressed) {
    if (!supportsCompression()) throw new Error('This browser cannot open compressed share links.');
    bytes = await through(bytes, new DecompressionStream('deflate-raw'));
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}

/** A full share URL for a payload. */
export function shareUrl(payload: string): string {
  return `${window.location.origin}${window.location.pathname}#/v/${payload}`;
}
