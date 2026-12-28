import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from '@jest/globals';
import { PersonalCollectionNamePipe, PersonalCollectionOffsetPipe, PersonalCollectionSearchPipe } from './personal-collection.dto.js';

describe('PersonalCollectionNamePipe', () => {
  it('trims a valid name', () => {
    const pipe = new PersonalCollectionNamePipe();

    const result = pipe.transform({ name: '  Parcs préférés  ' });

    expect(result).toEqual({ name: 'Parcs préférés' });
  });

  it.each([{ name: ' ' }, { name: 'x'.repeat(101) }, { name: 'Parcs', visited: true }, { name: null }])(
    'rejects malformed or out-of-scope input %j',
    input => {
      const pipe = new PersonalCollectionNamePipe();

      const action = () => pipe.transform(input);

      expect(action).toThrow(BadRequestException);
    },
  );
});

it('rejects fractional and overflowing offsets', () => {
  const pipe = new PersonalCollectionOffsetPipe();

  const inputs = ['-1', '1.5', '2147483648'];

  for (const input of inputs) expect(() => pipe.transform(input)).toThrow(BadRequestException);
});

it('requires a bounded catalogue search', () => {
  const pipe = new PersonalCollectionSearchPipe();

  const inputs = [' a ', 'x'.repeat(101), ['parc']];

  for (const input of inputs) expect(() => pipe.transform(input)).toThrow(BadRequestException);
});
