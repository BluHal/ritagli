#!/usr/bin/env node

const providers = {
  ambientcg: {
    endpoint: 'https://ambientcg.com/api/v2/full_json',
    options: { limit: '20', type: 'Material,PlainTexture', include: 'displayData,tagData' },
    results: (data) => data.foundAssets.map((item) => ({
      id: item.assetId,
      name: item.displayName,
      tags: item.tags ?? [],
      sourceUrl: `https://ambientcg.com/view?id=${encodeURIComponent(item.assetId)}`,
    })),
  },
  met: {
    endpoint: 'https://collectionapi.metmuseum.org/public/collection/v1.1/search',
    options: { limit: '20', hasImages: 'true' },
    results: (data) => (data.objectIDs ?? []).map((id) => ({
      id,
      sourceUrl: `https://www.metmuseum.org/art/collection/search/${id}`,
      objectApiUrl: `https://collectionapi.metmuseum.org/public/collection/v1/objects/${id}`,
    })),
  },
};

const [source, ...terms] = process.argv.slice(2);
const query = terms.join(' ').trim();
if (!Object.hasOwn(providers, source) || !query) {
  console.error('Usage: node scripts/asset-discovery.mjs <ambientcg|met> <search terms>');
  process.exitCode = 2;
} else {
  const { endpoint, options, results } = providers[source];
  const url = new URL(endpoint);
  url.search = new URLSearchParams({ ...options, q: query }).toString();

  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(15000),
      headers: { accept: 'application/json', 'user-agent': 'RitagliAssetDiscovery/1.0' },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const candidates = results(await response.json());
    console.log(JSON.stringify({ source, query, reviewRequired: true, candidates }, null, 2));
  } catch (error) {
    console.error(`Search failed for ${source}: ${error.message}`);
    process.exitCode = 1;
  }
}
