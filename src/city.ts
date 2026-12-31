/** Where a city sits on the world map grid, and how to turn latitude and longitude into game metres. */
export interface CityAt { name: string; country: string; lat: number; lon: number; driveSide: "left" | "right" }
export interface City extends CityAt { x0: number; y0: number; tile: number; unit: number; radius: number; cx: number; cz: number }
export const RADIUS = 16000, UNIT = .25, Z = 14, N = 2 ** Z;
export const mx = (lon: number) => (lon + 180) / 360 * N;
export const my = (lat: number) => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * N;

/** World origin is the north-west corner of the map square that holds the city centre. x runs east, z runs south. */
export function makeCity(c: CityAt): City {
  const tile = 40075016.7 / N * Math.cos(c.lat * Math.PI / 180), x0 = Math.floor(mx(c.lon)), y0 = Math.floor(my(c.lat));
  return { ...c, x0, y0, tile, unit: UNIT, radius: RADIUS, cx: (mx(c.lon) - x0) * tile, cz: (my(c.lat) - y0) * tile };
}
export const toWorld = (c: City, lat: number, lon: number) => ({ x: (mx(lon) - c.x0) * c.tile, z: (my(lat) - c.y0) * c.tile });
export const ATTRIBUTION = "© OpenStreetMap contributors, Overture Maps Foundation";
