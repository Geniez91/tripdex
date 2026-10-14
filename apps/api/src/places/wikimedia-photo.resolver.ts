import type { IPlaceImage } from './types/place-discovery.js';

const WIKIDATA_API_URL = 'https://www.wikidata.org/w/api.php';
const COMMONS_API_URL = 'https://commons.wikimedia.org/w/api.php';
const WIKIMEDIA_BATCH_SIZE = 50;
const WIKIMEDIA_TIMEOUT_MS = 5_000;

interface IWikidataEntity {
  claims?: Record<string, Array<{ mainsnak?: { datavalue?: { value?: unknown } } }> >;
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
  query?: { pages?: Record<string, ICommonsPage> };
}

export class WikimediaPhotoResolver {
  async resolve(qids: string[]): Promise<Map<string, IPlaceImage>> {
    const uniqueQids = [...new Set(qids.filter((qid) => /^Q\d+$/i.test(qid)))];
    if (!uniqueQids.length) return new Map();
    try {
      const files = await this.resolveP18(uniqueQids);
      return await this.resolveCommons(files);
    } catch {
      return new Map();
    }
  }

  private async resolveP18(qids: string[]): Promise<Map<string, string>> {
    const files = new Map<string, string>();
    for (const batch of this.batches(qids)) {
      const response = await this.fetchJson<IWikidataResponse>(WIKIDATA_API_URL, {
        action: 'wbgetentities', ids: batch.join('|'), props: 'claims', format: 'json', origin: '*',
      });
      for (const qid of batch) {
        const value = response.entities?.[qid]?.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
        if (typeof value === 'string' && value.trim()) files.set(qid, value.trim());
      }
    }
    return files;
  }

  private async resolveCommons(files: Map<string, string>): Promise<Map<string, IPlaceImage>> {
    if (!files.size) return new Map();
    const imageInfoByFilename = new Map<string, ICommonsImageInfo>();
    for (const batch of this.batches([...files.values()])) {
      const response = await this.fetchJson<ICommonsResponse>(COMMONS_API_URL, {
        action: 'query', titles: batch.map((title) => `File:${title}`).join('|'),
        prop: 'imageinfo', iiprop: 'url|extmetadata', iiurlwidth: '320', format: 'json', origin: '*',
      });
      for (const [title, page] of Object.entries(response.query?.pages ?? {})) {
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
