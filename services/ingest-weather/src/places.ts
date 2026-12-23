/**
 * Where the weather is read: the largest cities and enough others to cover
 * every corner of the UK. Adding a place here is all it takes to show it.
 */
export interface Place {
  id: string;
  name: string;
  lon: number;
  lat: number;
}

export const PLACES: Place[] = [
  { id: "london", name: "London", lon: -0.13, lat: 51.51 },
  { id: "birmingham", name: "Birmingham", lon: -1.9, lat: 52.48 },
  { id: "manchester", name: "Manchester", lon: -2.24, lat: 53.48 },
  { id: "leeds", name: "Leeds", lon: -1.55, lat: 53.8 },
  { id: "liverpool", name: "Liverpool", lon: -2.98, lat: 53.41 },
  { id: "newcastle", name: "Newcastle", lon: -1.61, lat: 54.98 },
  { id: "bristol", name: "Bristol", lon: -2.59, lat: 51.45 },
  { id: "southampton", name: "Southampton", lon: -1.4, lat: 50.91 },
  { id: "plymouth", name: "Plymouth", lon: -4.14, lat: 50.38 },
  { id: "norwich", name: "Norwich", lon: 1.3, lat: 52.63 },
  { id: "cardiff", name: "Cardiff", lon: -3.18, lat: 51.48 },
  { id: "belfast", name: "Belfast", lon: -5.93, lat: 54.6 },
  { id: "edinburgh", name: "Edinburgh", lon: -3.19, lat: 55.95 },
  { id: "glasgow", name: "Glasgow", lon: -4.25, lat: 55.86 },
  { id: "aberdeen", name: "Aberdeen", lon: -2.1, lat: 57.15 },
  { id: "inverness", name: "Inverness", lon: -4.22, lat: 57.48 },
];
