import type { IPlaceEnrichment, IPlaceImage } from './types/place-discovery.js';

const WIKIDATA_API_URL = 'https://www.wikidata.org/w/api.php';
const COMMONS_API_URL = 'https://commons.wikimedia.org/w/api.php';
const WIKIMEDIA_BATCH_SIZE = 50;
const WIKIMEDIA_TIMEOUT_MS = 5_000;

interface IWikidataEntity {
  claims?: Record<string, Array<{ mainsnak?: { datavalue?: { value?: unknown } } }> >;
  descriptions?: Record<string, { value?: unknown }>;
}

interface IWikidataResponse {
  entities?: Record<string, IWikidataEntity>;
}

interface ICommonsImageInfo {
  thumburl?: unknown;
  descriptionurl?: unknown;
  extmetadata?: Record<string, { value?: unknown }>;
}

interface ICommonsPage {
  title?: unknown;
  imageinfo?: ICommonsImageInfo[];
}

interface ICommonsResponse {
  query?: { pages?: Record<string, ICommonsPage | null> };
}

export class WikimediaPhotoResolver {
  // Only public Wikimedia metadata, shared by all callers of this resolver.
  private readonly recent = new Map<string, { enrichment: IPlaceEnrichment; expires: number }>();

  async resolve(qids: string[]): Promise<Map<string, IPlaceImage>> {
    const enrichments = await this.resolveEnrichment(qids);
    return new Map(
      [...enrichments].flatMap(([qid, enrichment]) =>
        enrichment.image ? [[qid, enrichment.image] as const] : [],
      ),
    );
  }

  async resolveEnrichment(qids: string[]): Promise<Map<string, IPlaceEnrichment>> {
    const uniqueQids = [...new Set(qids.filter((qid) => /^Q\d+$/i.test(qid)))];
    const result = new Map<string, IPlaceEnrichment>();
    const missing: string[] = [];
    for (const qid of uniqueQids) {
      const cached = this.recent.get(qid);
      if (cached && cached.expires > Date.now()) result.set(qid, cached.enrichment);
      else missing.push(qid);
    }
    if (!missing.length) return result;
    const wikidata = await this.resolveWikidata(missing);
    const images = await this.resolveCommons(new Map(
      [...wikidata].flatMap(([qid, data]) => data.filename ? [[qid, data.filename] as const] : []),
    ));
    for (const [qid, data] of wikidata) {
      const image = images.get(qid);
      if (!image && !data.description) continue;
      const enrichment = { ...(image && { image }), ...(data.description && { description: data.description }) };
      result.set(qid, enrichment);
      if (image) {
        this.recent.delete(qid);
        this.recent.set(qid, { enrichment, expires: Date.now() + 3_600_000 });
        if (this.recent.size > 2000) this.recent.delete(this.recent.keys().next().value!);
      }
    }
    return result;
  }

  private async resolveWikidata(qids: string[]): Promise<Map<string, { filename?: string; description?: string }>> {
    const values = new Map<string, { filename?: string; description?: string }>();
    for (const batch of this.batches(qids)) {
      const response = await this.fetchJson<IWikidataResponse>(WIKIDATA_API_URL, {
        action: 'wbgetentities', ids: batch.join('|'), props: 'claims|descriptions', languages: 'fr|en', format: 'json', origin: '*',
      }).catch(() => null);
      if (!response) continue;
      for (const qid of batch) {
        const value = response.entities?.[qid]?.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
        const descriptions = response.entities?.[qid]?.descriptions;
        const description = [descriptions?.fr?.value, descriptions?.en?.value]
          .find((item): item is string => typeof item === 'string' && item.trim().length > 0);
        if ((typeof value === 'string' && value.trim()) || description) {
          values.set(qid, {
            ...(typeof value === 'string' && value.trim() ? { filename: value.trim() } : {}),
            ...(description ? { description: description.trim() } : {}),
          });
        }
      }
    }
    return values;
  }

  private async resolveCommons(files: Map<string, string>): Promise<Map<string, IPlaceImage>> {
    if (!files.size) return new Map();
    const imageInfoByFilename = new Map<string, ICommonsImageInfo>();
    for (const batch of this.batches([...new Set(files.values())])) {
      const response = await this.fetchJson<ICommonsResponse>(COMMONS_API_URL, {
        action: 'query', titles: batch.map((title) => `File:${title}`).join('|'),
        prop: 'imageinfo', iiprop: 'url|extmetadata', iiurlwidth: '320', format: 'json', origin: '*',
      }).catch(() => null);
      if (!response) continue;
      for (const [title, page] of Object.entries(response.query?.pages ?? {})) {
        if (page === null) continue;
        const pageTitle = typeof page.title === 'string' ? page.title : title;
        const filename = pageTitle.replace(/^File:/i, '');
        const info = page.imageinfo?.[0];
        if (info) imageInfoByFilename.set(filename, info);
      }
    }
    const result = new Map<string, IPlaceImage>();
    for (const [qid, filename] of files) {
      const info = imageInfoByFilename.get(filename);
      const artist = this.metadataText(info?.extmetadata?.Artist?.value);
      const license = this.metadataText(info?.extmetadata?.LicenseShortName?.value);
      if (
        typeof info?.thumburl !== 'string' ||
        typeof info.descriptionurl !== 'string' ||
        !artist ||
        !license
      ) continue;
      result.set(qid, {
        thumbnailUrl: info.thumburl,
        attributionUrl: info.descriptionurl,
        attributionText: `${artist} - ${license}`,
      });
    }
    return result;
  }

  private batches<T>(values: T[]): T[][] {
    const batches: T[][] = [];
    for (let index = 0; index < values.length; index += WIKIMEDIA_BATCH_SIZE) {
      batches.push(values.slice(index, index + WIKIMEDIA_BATCH_SIZE));
    }
    return batches;
  }

  private async fetchJson<T>(baseUrl: string, params: Record<string, string>): Promise<T> {
    const url = new URL(baseUrl);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    const response = await fetch(url, { signal: AbortSignal.timeout(WIKIMEDIA_TIMEOUT_MS) });
    if (!response.ok) throw new Error('Wikimedia request failed');
    return await response.json() as T;
  }

  private metadataText(value: unknown): string | null {
    if (typeof value !== 'string') return null;
    const text = value.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    return text || null;
  }
}
