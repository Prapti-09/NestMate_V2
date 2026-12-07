export interface MumbaiLocality {
  slug: string;
  name: string;
  zone: string;
  pinCodes: string[];
  approxLat: number;
  approxLng: number;
}

/**
 * Explicit Mumbai and Mumbai Metropolitan Region (MMR) locality registry.
 * Coordinates are approximate locality centres used only when owner coordinates are omitted
 * or for demo locality-level visualisation.
 */
export const MUMBAI_LOCALITIES: MumbaiLocality[] = [
  { slug: 'andheri-west', name: 'Andheri West', zone: 'Western Suburbs', pinCodes: ['400053', '400058'], approxLat: 19.1364, approxLng: 72.8296 },
  { slug: 'andheri-east', name: 'Andheri East', zone: 'Western Suburbs', pinCodes: ['400069', '400093'], approxLat: 19.1136, approxLng: 72.8697 },
  { slug: 'bandra-west', name: 'Bandra West', zone: 'Western Suburbs', pinCodes: ['400050'], approxLat: 19.0596, approxLng: 72.8295 },
  { slug: 'bandra-east', name: 'Bandra East', zone: 'Western Suburbs', pinCodes: ['400051'], approxLat: 19.0607, approxLng: 72.8462 },
  { slug: 'vile-parle', name: 'Vile Parle', zone: 'Western Suburbs', pinCodes: ['400056', '400057'], approxLat: 19.099, approxLng: 72.8442 },
  { slug: 'santacruz', name: 'Santacruz', zone: 'Western Suburbs', pinCodes: ['400054', '400055'], approxLat: 19.0843, approxLng: 72.8414 },
  { slug: 'khar', name: 'Khar', zone: 'Western Suburbs', pinCodes: ['400052'], approxLat: 19.0706, approxLng: 72.8339 },
  { slug: 'goregaon', name: 'Goregaon', zone: 'Western Suburbs', pinCodes: ['400062', '400063'], approxLat: 19.1663, approxLng: 72.8526 },
  { slug: 'malad', name: 'Malad', zone: 'Western Suburbs', pinCodes: ['400064', '400097'], approxLat: 19.1874, approxLng: 72.8484 },
  { slug: 'kandivali', name: 'Kandivali', zone: 'Western Suburbs', pinCodes: ['400067', '400101'], approxLat: 19.2094, approxLng: 72.8526 },
  { slug: 'borivali', name: 'Borivali', zone: 'Western Suburbs', pinCodes: ['400066', '400091', '400092'], approxLat: 19.2307, approxLng: 72.8567 },
  { slug: 'powai', name: 'Powai', zone: 'Central Suburbs', pinCodes: ['400076'], approxLat: 19.1176, approxLng: 72.906 },
  { slug: 'ghatkopar', name: 'Ghatkopar', zone: 'Central Suburbs', pinCodes: ['400075', '400077', '400086'], approxLat: 19.086, approxLng: 72.908 },
  { slug: 'chembur', name: 'Chembur', zone: 'Harbour Suburbs', pinCodes: ['400071', '400074'], approxLat: 19.0522, approxLng: 72.9005 },
  { slug: 'mulund', name: 'Mulund', zone: 'Central Suburbs', pinCodes: ['400080', '400081'], approxLat: 19.1726, approxLng: 72.9565 },
  { slug: 'dadar', name: 'Dadar', zone: 'South-Central Mumbai', pinCodes: ['400014', '400028'], approxLat: 19.0178, approxLng: 72.8478 },
  { slug: 'matunga', name: 'Matunga', zone: 'South-Central Mumbai', pinCodes: ['400019'], approxLat: 19.0269, approxLng: 72.8553 },
  { slug: 'lower-parel', name: 'Lower Parel', zone: 'South Mumbai', pinCodes: ['400013'], approxLat: 18.9982, approxLng: 72.827 },
  { slug: 'worli', name: 'Worli', zone: 'South Mumbai', pinCodes: ['400018'], approxLat: 19.0166, approxLng: 72.8162 },
  { slug: 'churchgate', name: 'Churchgate', zone: 'South Mumbai', pinCodes: ['400020'], approxLat: 18.9322, approxLng: 72.8264 },
  { slug: 'marine-lines', name: 'Marine Lines', zone: 'South Mumbai', pinCodes: ['400002', '400020'], approxLat: 18.9447, approxLng: 72.8244 },
  { slug: 'thane-west', name: 'Thane West', zone: 'MMR - Thane', pinCodes: ['400601', '400602', '400607'], approxLat: 19.2183, approxLng: 72.9781 },
  { slug: 'vashi', name: 'Vashi', zone: 'MMR - Navi Mumbai', pinCodes: ['400703'], approxLat: 19.0771, approxLng: 72.9986 },
  { slug: 'nerul', name: 'Nerul', zone: 'MMR - Navi Mumbai', pinCodes: ['400706'], approxLat: 19.033, approxLng: 73.0297 },
  { slug: 'kharghar', name: 'Kharghar', zone: 'MMR - Navi Mumbai', pinCodes: ['410210'], approxLat: 19.0473, approxLng: 73.0699 },
];

export const MMR_BOUNDS = {
  minLat: 18.85,
  maxLat: 19.45,
  minLng: 72.75,
  maxLng: 73.25,
} as const;

export function isWithinMmrBounds(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= MMR_BOUNDS.minLat &&
    lat <= MMR_BOUNDS.maxLat &&
    lng >= MMR_BOUNDS.minLng &&
    lng <= MMR_BOUNDS.maxLng
  );
}

export function findLocalityByNameOrSlug(value: string): MumbaiLocality | undefined {
  const normalized = value.trim().toLowerCase();
  return MUMBAI_LOCALITIES.find(
    (loc) => loc.slug === normalized || loc.name.toLowerCase() === normalized,
  );
}
