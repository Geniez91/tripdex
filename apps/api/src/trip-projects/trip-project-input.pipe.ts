import { BadRequestException, Injectable, type PipeTransform } from '@nestjs/common';
import type { ITripProjectInput } from './trip-project.dto.js';

const fields = ['title', 'destinationLabel', 'plannedStartDate', 'plannedEndDate', 'countryIds'];
const nul = '\u0000';

function civilDate(value: unknown): string | null {
  if (value === null) return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000-')) {
    throw new BadRequestException('Planned dates must use YYYY-MM-DD.');
  }
  const date = new Date(value + 'T00:00:00.000Z');
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new BadRequestException('Planned dates must be valid calendar dates.');
  }
  return value;
}

function parseInput(value: unknown): Partial<ITripProjectInput> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new BadRequestException('A JSON object is required.');
  }
  const input = value as Record<string, unknown>;
  if (Object.keys(input).some((key) => !fields.includes(key))) {
    throw new BadRequestException('Unknown field in trip project.');
  }

  const result: Partial<ITripProjectInput> = {};
  if ('title' in input) {
    if (typeof input.title === 'string' && input.title.includes(nul)) {
      throw new BadRequestException('Title must not contain a NUL character.');
    }
    if (typeof input.title !== 'string' || !input.title.trim() || input.title.trim().length > 160) {
      throw new BadRequestException('Title must contain between 1 and 160 characters.');
    }
    result.title = input.title.trim();
  }
  if ('destinationLabel' in input) {
    if (typeof input.destinationLabel === 'string' && input.destinationLabel.includes(nul)) {
      throw new BadRequestException('Destination label must not contain a NUL character.');
    }
    if (input.destinationLabel !== null &&
      (typeof input.destinationLabel !== 'string' || input.destinationLabel.trim().length > 160)) {
      throw new BadRequestException('Destination label must contain at most 160 characters.');
    }
    result.destinationLabel = input.destinationLabel?.trim() || null;
  }
  if ('plannedStartDate' in input) result.plannedStartDate = civilDate(input.plannedStartDate);
  if ('plannedEndDate' in input) result.plannedEndDate = civilDate(input.plannedEndDate);
  if ('countryIds' in input) {
    const ids = input.countryIds;
    if (!Array.isArray(ids) || ids.length > 249 || !ids.every(
      (id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 128 && !id.includes(nul),
    )) {
      throw new BadRequestException('Select up to 249 valid country IDs.');
    }
    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException('Each country can only be selected once.');
    }
    result.countryIds = ids;
  }
  return result;
}

@Injectable()
export class CreateTripProjectPipe implements PipeTransform<unknown, ITripProjectInput> {
  transform(value: unknown): ITripProjectInput {
    const input = parseInput(value);
    if (input.title === undefined) throw new BadRequestException('Title is required.');
    return {
      title: input.title,
      destinationLabel: input.destinationLabel ?? null,
      plannedStartDate: input.plannedStartDate ?? null,
      plannedEndDate: input.plannedEndDate ?? null,
      countryIds: input.countryIds ?? [],
    };
  }
}

@Injectable()
export class UpdateTripProjectPipe implements PipeTransform<unknown, Partial<ITripProjectInput>> {
  transform(value: unknown): Partial<ITripProjectInput> {
    return parseInput(value);
  }
}
