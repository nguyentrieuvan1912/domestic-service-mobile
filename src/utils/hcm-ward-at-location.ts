type Point = [longitude: number, latitude: number];
type Ring = Point[];
type Polygon = Ring[];
type WardBoundary = {
  bbox: [west: number, south: number, east: number, north: number];
  properties: { name: string };
  geometry: { type: 'Polygon'; coordinates: Polygon } | { type: 'MultiPolygon'; coordinates: Polygon[] };
};

const METERS_PER_DEGREE = 111_195;

function containsPoint(ring: Ring, [longitude, latitude]: Point) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x1, y1] = ring[j];
    const [x2, y2] = ring[i];
    if ((y1 > latitude) !== (y2 > latitude) && longitude < x1 + (x2 - x1) * (latitude - y1) / (y2 - y1)) {
      inside = !inside;
    }
  }
  return inside;
}

function crossesAccuracyRadius(ring: Ring, [longitude, latitude]: Point, radius: number) {
  const metersPerLongitude = METERS_PER_DEGREE * Math.cos(latitude * Math.PI / 180);
  for (let i = 1; i < ring.length; i++) {
    const [x1, y1] = ring[i - 1];
    const [x2, y2] = ring[i];
    const x = (x1 - longitude) * metersPerLongitude;
    const y = (y1 - latitude) * METERS_PER_DEGREE;
    const dx = (x2 - x1) * metersPerLongitude;
    const dy = (y2 - y1) * METERS_PER_DEGREE;
    const lengthSquared = dx * dx + dy * dy;
    const fraction = lengthSquared ? Math.max(0, Math.min(1, -(x * dx + y * dy) / lengthSquared)) : 0;
    if (Math.hypot(x + fraction * dx, y + fraction * dy) <= radius) return true;
  }
  return false;
}

export function hcmWardAtLocation(latitude: number, longitude: number, accuracy: number) {
  // tinhthanhpho.com, wards-79 (CC BY 4.0). Each feature has a bounding box added for lookup.
  // https://www.tinhthanhpho.com/data/wards-79.geojson
  const { features }: { features: WardBoundary[] } = require('../data/hcm-ward-boundaries.json');
  const point: Point = [longitude, latitude];
  let ward = '';
  for (const { bbox: [west, south, east, north], geometry, properties } of features) {
    if (longitude < west || longitude > east || latitude < south || latitude > north) continue;
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    for (const polygon of polygons) {
      const [outer, ...holes] = polygon;
      if (!containsPoint(outer, point) || holes.some(ring => containsPoint(ring, point))) continue;
      // Keep the choice manual if the GPS accuracy radius reaches an edge or polygons overlap.
      if (ward || polygon.some(ring => crossesAccuracyRadius(ring, point, Math.max(accuracy, 5)))) return '';
      ward = properties.name;
    }
  }
  return ward;
}
