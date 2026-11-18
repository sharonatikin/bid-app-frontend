// Neighbourhoods the marketplace serves. Edit this list for your city.
// Ads carry only a locality (never an exact address), which keeps hyperlocal distances approximate on purpose.
export type Locality = { id: string; name: string; lat: number; lng: number };

export const LOCALITIES: Locality[] = [
  { id: 'koramangala', name: 'Koramangala', lat: 12.9352, lng: 77.6245 },
  { id: 'indiranagar', name: 'Indiranagar', lat: 12.9719, lng: 77.6412 },
  { id: 'hsr', name: 'HSR Layout', lat: 12.9116, lng: 77.6474 },
  { id: 'jayanagar', name: 'Jayanagar', lat: 12.9308, lng: 77.5838 },
  { id: 'jpnagar', name: 'JP Nagar', lat: 12.9063, lng: 77.5857 },
  { id: 'whitefield', name: 'Whitefield', lat: 12.9698, lng: 77.75 },
];

export const localityById = (id: string | null | undefined) => LOCALITIES.find((l) => l.id === id) ?? null;

export function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number) {
  const r = (d: number) => (d * Math.PI) / 180;
  const a =
    Math.sin(r(lat2 - lat1) / 2) ** 2 +
    Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(r(lng2 - lng1) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}
