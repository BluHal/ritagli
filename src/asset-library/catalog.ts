export type AssetType = 'sticker' | 'background' | 'frame';

export interface MediaSlot {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  shape: 'rectangle' | 'rounded' | 'ellipse' | 'path';
  radius?: number;
  path?: string;
}

export interface CatalogAsset {
  id: string;
  name: string;
  type: AssetType;
  collections: string[];
  tags: string[];
  colors: string[];
  file: string;
  thumbnail: string;
  format: string;
  width: number;
  height: number;
  hasTransparency: boolean;
  hidden?: boolean;
  mediaSlots?: MediaSlot[];
  seamless?: boolean;
}

export interface Catalog {
  collections: { id: string; name: string }[];
  assets: CatalogAsset[];
}

export let catalog: Catalog = { collections: [], assets: [] };
let byId = new Map<string, CatalogAsset>();
let urls: Record<string, () => Promise<string>> = {};
const images = new Map<string, HTMLImageElement>();
const loading = new Map<string, Promise<void>>();

export function installCatalog(value: Catalog, files: Record<string, () => Promise<string>>) {
  catalog = value;
  byId = new Map(value.assets.map(asset => [asset.id, asset]));
  urls = files;
  images.clear();
  loading.clear();
}

export const findAsset = (id: string) => byId.get(id);
export const assetImage = (id: string) => images.get(id);
export const assetFileUrl = (file: string) => urls[`./pilot/${file}`]?.();

export function loadAsset(id: string): Promise<void> {
  if (images.has(id)) return Promise.resolve();
  const pending = loading.get(id);
  if (pending) return pending;
  const asset = findAsset(id);
  const source = asset && assetFileUrl(asset.file);
  if (!source) return Promise.resolve();
  const task = source.then(async url => {
    const image = new Image();
    image.src = url;
    await image.decode();
    images.set(id, image);
  }).finally(() => loading.delete(id));
  loading.set(id, task);
  return task;
}
