import type { FeatureCollection, Point } from 'geojson';

export type Coord = [number, number];
export type Access = 'allowed' | 'admitted' | 'denied' | 'unknown';
export type Road = {id: string; way: string; a: string; b: string; length: number; name: string;
  access: Access; ab: boolean; ba: boolean};
export type Network = {nodes: Record<string, Coord>; edges: Road[]};
export type Villa = {id: string; category: 'A' | 'B' | 'C' | 'D'; road: string; approach: string | null;
  reason: string; geometry: string; provider: string};
export type RoadPosition = {edge: string; fraction: number};
export type Arrival = RoadPosition & {id: string; status: 'provisional' | 'verified' | 'approximate' | 'road-level'; source: string;
  label?: string; endpointLabel?: string;
  geometryOffsetM?: number; numbering?: {status: 'inferred'; printedLabel: string; evidence: string}};
export type Place = {id:string; kind:'amenity'|'access-point'; name:string; aliases?:string[];
  road:string; mapFeatureLabel:string; arrival:Arrival};
export type Destination = Villa | Place;
export type Sign = {id: string; coordinates: Coord; road?: string; junction?: string;
  destinations: string[]; direction?: string; photo?: string; verified: boolean};
export type Manifest = {schemaVersion: number; id: string; name: string; locality: string; bounds: [Coord,Coord];
  entranceNode: string; exitNode: string; villas: Villa[]; physicalEntrances: number; routingProfile: string;
  provenance: {osmSnapshotSha256: string; footprintExperiment: string; fieldVerifiedEntrances: number};
  signage: Sign[]; villaLocationMarkers?: boolean; places?:Place[]};
export type VillaLocation = {id: string; category: Villa['category']; kind: 'estimated-location';
  confidence: 'approximate'; source: string};
export type Community = { info: Manifest; network: Network; arrivals: Record<string, Arrival>;
  geography: FeatureCollection; footprints: FeatureCollection; plots: FeatureCollection; locations: FeatureCollection<Point,VillaLocation> };

export function searchVillas(villas: Villa[], query: string, limit = 8) {
  const id = query.trim().toUpperCase().replace(/^VILLA[\s-]*/,'').replace(/[\s-]/g,'');
  const results = id ? villas.filter(v => v.id.startsWith(id)) : villas;
  return [...results].sort((a,b) => Number(b.id === id)-Number(a.id === id) ||
    a.id.localeCompare(b.id, 'en', {numeric:true})).slice(0,limit);
}

export const destinationName = (destination:Destination) =>
  'category' in destination ? `Villa ${destination.id}` : destination.name;

export function searchDestinations(info:Manifest, query:string, limit=8):Destination[] {
  const term=query.trim().toLowerCase().replace(/[\s-]+/g,'');
  const places=term ? (info.places ?? []).filter(place =>
    [place.name,...(place.aliases ?? [])].some(value=>value.toLowerCase().replace(/[\s-]+/g,'').startsWith(term))) : [];
  return [...places,...searchVillas(info.villas,query)].slice(0,limit);
}

export function resolveCommunitySlug(pathname: string, base: string) {
  const path = pathname.replace(/\/$/, '');
  const prefix = base.replace(/\/$/, '');
  if (path === prefix) return null;
  if (!path.startsWith(prefix + '/')) return '';
  const slug = path.slice(prefix.length + 1);
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ? slug : '';
}

export async function loadCommunity(slug: string, base: string, signal?: AbortSignal): Promise<Community> {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw Error('Invalid community URL.');
  async function file<T>(name: string): Promise<T> {
    const response = await fetch(`${base}communities/${slug}/${name}`, {signal});
    if (!response.ok) throw Error('Community data could not be loaded.');
    return response.json();
  }
  const manifest=file<Manifest>('community.json');
  const estimatedLocations=manifest.then(info=>info.villaLocationMarkers
    ? file<FeatureCollection<Point,VillaLocation>>('villa-locations.geojson')
    : {type:'FeatureCollection' as const,features:[]});
  const [info, network, geography, footprints, plots, provisional, verified, locations] = await Promise.all([
    manifest, file<Network>('network.json'), file<FeatureCollection>('map.geojson'),
    file<FeatureCollection>('footprints.geojson'), file<FeatureCollection>('plots.geojson'),
    file<FeatureCollection<Point,Arrival>>('approaches.geojson'),
    file<FeatureCollection<Point,Arrival>>('verified-arrivals.geojson'), estimatedLocations,
  ]);
  if (info.schemaVersion !== 1 || info.id !== slug) throw Error('Unsupported community data.');
  return {info, network, geography, footprints, plots, locations,
    arrivals: Object.fromEntries([...provisional.features,...verified.features].map(f => [f.properties.id,f.properties]))};
}
