// Clearly FAKE demo campus coordinates centered around an arbitrary point.
// These are NOT real campus locations; they exist solely for deterministic spatial scoring.
const RAW_ZONES = [
  { id: "central-library-1f", label: "Central Library 1F", lat: 17.4000, lng: 78.4000 },
  { id: "central-library-2f", label: "Central Library 2F", lat: 17.4004, lng: 78.4003 },
  { id: "engineering-block-a", label: "Engineering Block A", lat: 17.4018, lng: 78.3982 },
  { id: "engineering-block-b", label: "Engineering Block B", lat: 17.4024, lng: 78.3976 },
  { id: "main-cafeteria", label: "Main Cafeteria", lat: 17.3988, lng: 78.4015 },
  { id: "sports-complex", label: "Sports Complex", lat: 17.3972, lng: 78.4030 },
  { id: "main-gate", label: "Main Gate", lat: 17.3940, lng: 78.3940 },
  { id: "hostel-block-c", label: "Hostel Block C", lat: 17.4040, lng: 78.4050 },
  { id: "lecture-hall-4", label: "Lecture Hall 4", lat: 17.4009, lng: 78.4022 },
  { id: "exam-hall", label: "Exam Hall", lat: 17.3982, lng: 78.3978 }
];

export const ZONES = Object.freeze(RAW_ZONES.map((zone) => Object.freeze({ ...zone })));

const ZONE_MAP = new Map(ZONES.map((zone) => [zone.id, zone]));

/**
 * Looks up a campus zone by ID, returning null if unknown.
 */
export function getZoneById(id) {
  if (typeof id !== "string") {
    return null;
  }
  return ZONE_MAP.get(id) ?? null;
}
