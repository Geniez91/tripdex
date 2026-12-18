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

    const resolver = new WikimediaPhotoResolver();
    const discovery = await resolver.resolveEnrichment(['Q48435']);
    const result = await resolver.resolve(['Q48435', 'Q48435']);
    expect(result.get('Q48435')).toEqual(discovery.get('Q48435')?.image);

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

  it.each(['wikidata', 'commons'])('preserves adjacent batches when the middle %s batch fails', async stage => {
    const ids = Array.from({length:101}, (_,i) => 'Q' + (i+1));
    fetchMock.mockImplementation(async input => {
      const params = new URL(String(input)).searchParams;
      if (params.has('ids')) {
        const batch = params.get('ids')!.split('|');
        if (stage === 'wikidata' && batch[0] === 'Q51') throw Error('offline');
        return Response.json({entities:Object.fromEntries(batch.map(id => [id, {
          claims:{P18:[{mainsnak:{datavalue:{value:id+'.jpg'}}}]}
        }]))});
      }
      const titles = params.get('titles')!.split('|');
      if (stage === 'commons' && titles[0] === 'File:Q51.jpg') return new Response(null,{status:503});
      return Response.json({query:{pages:Object.fromEntries(titles.map(title => [title, {
        title,imageinfo:[{thumburl:'/thumb/'+title,descriptionurl:'/credit/'+title,
          extmetadata:{Artist:{value:'Artist'},LicenseShortName:{value:'CC BY'}}}]
      }]))}});
    });
    const images = await new WikimediaPhotoResolver().resolve(ids);
    expect(images.size).toBe(51);
    expect(images.get('Q1')?.thumbnailUrl).toBe('/thumb/File:Q1.jpg');
    expect(images.has('Q51')).toBe(false);
    expect(images.get('Q101')?.thumbnailUrl).toBe('/thumb/File:Q101.jpg');
  });

  it('keeps the credited image and skips null and empty pages in a successful Commons response', async () => {
    const ids = ['Q1','Q2','Q3'];
    fetchMock.mockResolvedValueOnce(Response.json({
      entities: Object.fromEntries(ids.map(id => [id, {
        claims: { P18: [{ mainsnak: { datavalue: { value: id + '.jpg' } } }] },
      }])),
    })).mockResolvedValueOnce(Response.json({
      query: { pages: {
        'File:Q1.jpg': null,
        '42': { title: 'File:Q2.jpg', imageinfo: [{
          thumburl: '/thumb', descriptionurl: '/credit',
          extmetadata: { Artist: { value: 'Author' }, LicenseShortName: { value: 'CC BY' } },
        }] },
        '43': { title: 'File:Q3.jpg', imageinfo: [] },
      } },
    }));
    const resolver = new WikimediaPhotoResolver();
    const images = await resolver.resolve(ids);
    expect(images).toEqual(new Map([['Q2', {
      thumbnailUrl: '/thumb', attributionUrl: '/credit', attributionText: 'Author - CC BY',
    }]]));
    expect(await resolver.resolve(['Q2'])).toEqual(images);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('degrades to no images when Wikimedia fails', async () => {
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    await expect(new WikimediaPhotoResolver().resolve(['Q48435'])).resolves.toEqual(new Map());
  });
});
