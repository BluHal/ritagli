import { installCatalog } from './catalog';
import type { Catalog } from './catalog';

export async function loadPilotCatalog() {
  if (import.meta.env.MODE !== 'asset-pilot') return;
  const manifests = import.meta.glob<Catalog>('./pilot/manifest.json', { import: 'default' });
  const load = manifests['./pilot/manifest.json'];
  if (!load) return;
  const files = import.meta.glob<string>('./pilot/{artwork,thumbnails}/**/*', { query: '?url', import: 'default' });
  installCatalog(await load(), files);
}
