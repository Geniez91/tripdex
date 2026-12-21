import { BadRequestException } from '@nestjs/common';
import { CreateTripProjectPipe, UpdateTripProjectPipe } from './trip-project-input.pipe.js';

describe.each([CreateTripProjectPipe, UpdateTripProjectPipe])('%p', (Pipe) => {
  it.each([
    ['title', 'Projet\u0000 privé'],
    ['destinationLabel', 'Japon\u0000'],
    ['countryIds', ['country\u0000-id']],
  ])('rejects a NUL character in %s', (field, value) => {
    // Arrange
    const pipe = new Pipe();
    const input = { title: 'Projet privé', [field]: value };

    // Act
    const transform = () => pipe.transform(input);

    // Assert
    expect(transform).toThrow(BadRequestException);
  });
});
