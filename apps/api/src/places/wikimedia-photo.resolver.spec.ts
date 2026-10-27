import { jest } from '@jest/globals';
import { WikimediaPhotoResolver } from './wikimedia-photo.resolver.js';

describe('WikimediaPhotoResolver', () => {
  const fetchMock = jest.spyOn(globalThis, 'fetch');

  beforeEach(() => fetchMock.mockReset());
  afterAll(() => fetchMock.mockRestore());

  it('resolves unique QIDs through P18 and batched Commons metadata without name search', async () => {
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({
        entities: { Q48435: { claims: { P18: [{ mainsnak: { datavalue: { value: 'Sagrada Família.jpg' } } }] } } },
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        query: { pages: { '123': { title: 'File:Sagrada Família.jpg', imageinfo: [{
          thumburl: 'https://upload.wikimedia.org/thumb.jpg',
          descriptionurl: 'https://commons.wikimedia.org/wiki/File:Sagrada_Família.jpg',
          extmetadata: { Artist: { value: 'Author' }, LicenseShortName: { value: 'CC BY-SA 4.0' } },
        }] } } },
      }), { status: 200 }));

    const result = await new WikimediaPhotoResolver().resolve(['Q48435', 'Q48435']);

    expect(result).toEqual(new Map([['Q48435', {
      thumbnailUrl: 'https://upload.wikimedia.org/thumb.jpg',
      attributionUrl: 'https://commons.wikimedia.org/wiki/File:Sagrada_Família.jpg',
      attributionText: 'Author - CC BY-SA 4.0',
    }]]));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const wikidataUrl = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(wikidataUrl.searchParams.get('action')).toBe('wbgetentities');
    expect(wikidataUrl.searchParams.get('ids')).toBe('Q48435');
    expect(wikidataUrl.searchParams.get('props')).toBe('claims|descriptions');
    expect(wikidataUrl.searchParams.get('titles')).toBeNull();
  });

  it('returns no image when P18 or Commons metadata is unavailable', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ entities: { Q1: { claims: {} } } }), { status: 200 }));
    await expect(new WikimediaPhotoResolver().resolve(['Q1'])).resolves.toEqual(new Map());

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({
      entities: { Q2: { claims: { P18: [{ mainsnak: { datavalue: { value: 'Missing.jpg' } } }] } } },
    }), { status: 200 }));
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ query: { pages: {} } }), { status: 200 }));
    await expect(new WikimediaPhotoResolver().resolve(['Q2'])).resolves.toEqual(new Map());
  });

  it.each([3, 10, 20])('resolves %i city QIDs with one Wikidata request and one Commons request', async (count) => {
    const qids = Array.from({ length: count }, (_, index) => `Q${index + 1}`);
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({
        entities: Object.fromEntries(qids.map((qid) => [qid, {
          claims: { P18: [{ mainsnak: { datavalue: { value: `${qid}.jpg` } } }] },
        }])),
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        query: { pages: Object.fromEntries(qids.map((qid) => [qid, {
          title: `File:${qid}.jpg`,
          imageinfo: [{
            thumburl: `https://upload.wikimedia.org/${qid}.jpg`,
            descriptionurl: `https://commons.wikimedia.org/wiki/File:${qid}.jpg`,
            extmetadata: { Artist: { value: 'Author' }, LicenseShortName: { value: 'CC BY-SA 4.0' } },
          }],
        }])) },
      }), { status: 200 }));

    const images = await new WikimediaPhotoResolver().resolve([...qids, qids[0]]);

    expect(images.size).toBe(count);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(new URL(String(fetchMock.mock.calls[0]?.[0])).searchParams.get('ids')).toBe(qids.join('|'));
    expect(new URL(String(fetchMock.mock.calls[1]?.[0])).searchParams.get('titles')).toBe(qids.map((qid) => `File:${qid}.jpg`).join('|'));
  });

  it('returns the preferred French Wikidata description without requiring an image', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({
      entities: { Q48435: { descriptions: { fr: { value: 'Basilique monumentale de Barcelone.' } } } },
    }), { status: 200 }));

    await expect(new WikimediaPhotoResolver().resolveEnrichment(['Q48435'])).resolves.toEqual(new Map([
      ['Q48435', { description: 'Basilique monumentale de Barcelone.' }],
    ]));
  });

  it('degrades to no images when Wikimedia fails', async () => {
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    await expect(new WikimediaPhotoResolver().resolve(['Q48435'])).resolves.toEqual(new Map());
  });
});
