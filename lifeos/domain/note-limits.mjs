// The full before/after history row must still fit MAX_PAGE_BYTES (112 KiB).
// Keep 48 KiB below the 64 KiB HTTP request limit, including metadata/JSON.
export const MAX_NOTE_DATA_BYTES = 48 * 1024;
export const MAX_NOTE_BODY_CHARACTERS = MAX_NOTE_DATA_BYTES;
