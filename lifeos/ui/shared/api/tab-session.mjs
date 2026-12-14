// Memory only. Reloading or opening another tab requires a new unlock.
let current = '';
/** @returns {Record<string, string>} */
export function tabHeaders(unlocking = false) {
  if (unlocking && !current) current = crypto.randomUUID();
  return current ? { 'X-LifeOS-Session': current } : {};
}
