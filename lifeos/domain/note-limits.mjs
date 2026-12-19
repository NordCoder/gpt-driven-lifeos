export const MAX_NOTE_BODY_BYTES = 1024 * 1024;
export const MAX_NOTE_BODY_CHARACTERS = MAX_NOTE_BODY_BYTES;
export const MAX_NOTE_DATA_BYTES = 16384;
export const NOTE_CHUNK_BYTES = 8192;
export const NOTE_WEB_CHUNK_BYTES = 256 * 1024;
export const NOTE_INLINE_BYTES = 8192;
export const NOTE_JSON_BYTES = 32768;
export const NOTE_EDIT_TTL_SECONDS = 3600;
export const NOTE_EDIT_SLOTS = 4;
export const NOTE_EDIT_CHUNKS = 512;

// MCP duplicates each result as structuredContent and escaped JSON text.
// Keep room for the JSON-RPC envelope, including an escaped 128-character ID.
export function fitsNoteEnvelope(output) {
  const json = JSON.stringify(output);
  const encoder = new TextEncoder();
  return (
    encoder.encode(json).length + encoder.encode(JSON.stringify(json)).length <=
    NOTE_JSON_BYTES - 1536
  );
}
