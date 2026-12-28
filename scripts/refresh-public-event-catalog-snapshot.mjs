// Intentionally reads the PUBLIC endpoint (no credentials, no Supabase writes).
// Run after a successful deployment or before a new release. Refuse stale/partial
// input; the seed is an emergency copy, never the canonical catalogue.
import { writeFile, rename } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const endpoint = 'https://www.eventomotor.com/api/events';
const output = fileURLToPath(new URL('../data/public-event-catalog-snapshot.json', import.meta.url));
const response = await fetch(endpoint, { signal: AbortSignal.timeout(30_000), cache: 'no-store' });
if (!response.ok || response.headers.get('x-eventomotor-catalog-status') !== 'fresh') {
  throw new Error('Production public catalogue is not confirmed fresh; existing emergency copy preserved.');
}
const capturedAt = response.headers.get('x-eventomotor-catalog-captured-at');
const { events, updatedAt } = await response.json();
const age = Date.now() - Date.parse(capturedAt ?? '');
if (!Number.isFinite(age) || age < -60_000 || age > 120_000 || !Array.isArray(events) || !Number.isFinite(Date.parse(updatedAt))) {
  throw new Error('Invalid capture timestamp or catalogue.');
}
const fields = 'id slug title championship discipline start end venue city province region country level source sourceUrl officialUrl ticketUrl registrationUrl imageUrl image_url imageSourceUrl eventStatus shortDescription latitude longitude organizerName organizerUrl tags vehicleType vehicle_type featured visible dataQuality'.split(' ');
const projected = events.map(event => {
  if (!event || !event.id || !event.slug || !event.title || !event.start || event.visible !== true || String(event.eventStatus ?? '').trim().toLowerCase() === 'cancelled') throw new Error('Non-public, cancelled or malformed catalogue row.');
  return Object.fromEntries(fields.filter(key => key in event).map(key => [key, event[key]]));
});
// A surprisingly tiny inventory must not overwrite the safety copy.
if (projected.length < 1_000 || new Set(projected.map(e => e.id)).size !== projected.length || new Set(projected.map(e => e.slug)).size !== projected.length) {
  throw new Error('Incomplete or duplicate public catalogue; existing emergency copy preserved.');
}
const text = `{"capturedAt":${JSON.stringify(capturedAt)},"updatedAt":${JSON.stringify(updatedAt)},"events":[\n${projected.map(event => JSON.stringify(event)).join(',\n')}\n]}\n`;
await writeFile(`${output}.tmp`, text, { flag: 'wx' });
await rename(`${output}.tmp`, output);
console.log(`Public snapshot refreshed: ${projected.length} events, ${capturedAt}. No production writes.`);
