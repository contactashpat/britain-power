/**
 * Turns a British National Grid position (eastings and northings in metres,
 * as used in government datasets) into longitude and latitude on the WGS84
 * model that maps on the web use. Good to about five metres, which is far
 * finer than a dot on a map of the whole country.
 */
export function osgbToLonLat(easting: number, northing: number): { lon: number; lat: number } {
  const [latitude, longitude] = gridToAiry(easting, northing);
  const [x, y, z] = toCartesian(latitude, longitude, AIRY);
  // The national grid sits on an older model of the Earth's shape; this is the standard shift between the two.
  const scale = 1 - 20.4894e-6;
  const [rx, ry, rz] = [0.1502, 0.247, 0.8421].map((seconds) => (seconds / 3600) * (Math.PI / 180)) as [number, number, number];
  const moved: [number, number, number] = [
    446.448 + scale * x - rz * y + ry * z,
    -125.157 + rz * x + scale * y - rx * z,
    542.06 - ry * x + rx * y + scale * z,
  ];
  const [lat, lon] = fromCartesian(moved, WGS84);
  return { lon: degrees(lon), lat: degrees(lat) };
}

interface Ellipsoid {
  a: number;
  b: number;
}
const AIRY: Ellipsoid = { a: 6377563.396, b: 6356256.909 };
const WGS84: Ellipsoid = { a: 6378137, b: 6356752.314245 };

const degrees = (radians: number) => (radians * 180) / Math.PI;
const radians = (value: number) => (value * Math.PI) / 180;

/** The national grid's projection, run backwards: metres on the grid to an angle on the Airy ellipsoid. */
function gridToAiry(easting: number, northing: number): [number, number] {
  const { a, b } = AIRY;
  const f0 = 0.9996012717;
  const lat0 = radians(49);
  const lon0 = radians(-2);
  const [n0, e0] = [-100000, 400000];
  const e2 = 1 - (b * b) / (a * a);
  const n = (a - b) / (a + b);

  let lat = lat0;
  let m = 0;
  do {
    lat += (northing - n0 - m) / (a * f0);
    const [d, s] = [lat - lat0, lat + lat0];
    m =
      b *
      f0 *
      ((1 + n + (5 / 4) * n ** 2 + (5 / 4) * n ** 3) * d -
        (3 * n + 3 * n ** 2 + (21 / 8) * n ** 3) * Math.sin(d) * Math.cos(s) +
        ((15 / 8) * n ** 2 + (15 / 8) * n ** 3) * Math.sin(2 * d) * Math.cos(2 * s) -
        (35 / 24) * n ** 3 * Math.sin(3 * d) * Math.cos(3 * s));
  } while (Math.abs(northing - n0 - m) >= 0.00001);

  const sin = Math.sin(lat);
  const nu = (a * f0) / Math.sqrt(1 - e2 * sin * sin);
  const rho = (a * f0 * (1 - e2)) / (1 - e2 * sin * sin) ** 1.5;
  const eta2 = nu / rho - 1;
  const tan = Math.tan(lat);
  const sec = 1 / Math.cos(lat);
  const dE = easting - e0;

  const vii = tan / (2 * rho * nu);
  const viii = (tan / (24 * rho * nu ** 3)) * (5 + 3 * tan ** 2 + eta2 - 9 * tan ** 2 * eta2);
  const ix = (tan / (720 * rho * nu ** 5)) * (61 + 90 * tan ** 2 + 45 * tan ** 4);
  const x = sec / nu;
  const xi = (sec / (6 * nu ** 3)) * (nu / rho + 2 * tan ** 2);
  const xii = (sec / (120 * nu ** 5)) * (5 + 28 * tan ** 2 + 24 * tan ** 4);
  const xiia = (sec / (5040 * nu ** 7)) * (61 + 662 * tan ** 2 + 1320 * tan ** 4 + 720 * tan ** 6);

  return [
    lat - vii * dE ** 2 + viii * dE ** 4 - ix * dE ** 6,
    lon0 + x * dE - xi * dE ** 3 + xii * dE ** 5 - xiia * dE ** 7,
  ];
}

function toCartesian(lat: number, lon: number, { a, b }: Ellipsoid): [number, number, number] {
  const e2 = 1 - (b * b) / (a * a);
  const nu = a / Math.sqrt(1 - e2 * Math.sin(lat) ** 2);
  return [nu * Math.cos(lat) * Math.cos(lon), nu * Math.cos(lat) * Math.sin(lon), nu * (1 - e2) * Math.sin(lat)];
}

function fromCartesian([x, y, z]: [number, number, number], { a, b }: Ellipsoid): [number, number] {
  const e2 = 1 - (b * b) / (a * a);
  const p = Math.hypot(x, y);
  let lat = Math.atan2(z, p * (1 - e2));
  for (let i = 0; i < 10; i++) {
    const nu = a / Math.sqrt(1 - e2 * Math.sin(lat) ** 2);
    lat = Math.atan2(z + e2 * nu * Math.sin(lat), p);
  }
  return [lat, Math.atan2(y, x)];
}
