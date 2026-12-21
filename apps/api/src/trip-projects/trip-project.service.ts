import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { LOGGER_CONTEXT } from '../logger.constants.js';
import type { ITripProjectInput } from './trip-project.dto.js';
import { TripProjectRepository } from './trip-project.repository.js';

function assertPeriod(start: string | null, end: string | null): void {
  if (end !== null && (start === null || end < start)) {
    throw new BadRequestException('The planned end date requires a start date and must be on or after it.');
  }
}

@Injectable()
export class TripProjectService {
  private readonly logger = new Logger(LOGGER_CONTEXT.TRIP_PROJECT_SERVICE);

  constructor(private readonly projects: TripProjectRepository) {}

  list(userId: string) {
    return this.projects.list(userId);
  }

  async detail(userId: string, projectId: string) {
    const [project] = await this.projects.list(userId, projectId);
    if (!project) throw new NotFoundException('Trip project not found.');
    return project;
  }

  async create(userId: string, input: ITripProjectInput) {
    assertPeriod(input.plannedStartDate, input.plannedEndDate);
    const project = await this.projects.create(userId, input);
    if (project === 'invalid-countries') throw new BadRequestException('Unknown country selection.');
    this.logger.log('Trip project created.');
    return project;
  }

  async update(userId: string, projectId: string, input: Partial<ITripProjectInput>) {
    const project = await this.projects.update(userId, projectId, input.countryIds, (existing) => {
      const plannedStartDate = input.plannedStartDate === undefined ? existing.plannedStartDate : input.plannedStartDate;
      const plannedEndDate = input.plannedEndDate === undefined ? existing.plannedEndDate : input.plannedEndDate;
      assertPeriod(plannedStartDate, plannedEndDate);
      return {
        title: input.title ?? existing.title,
        destinationLabel: input.destinationLabel === undefined ? existing.destinationLabel : input.destinationLabel,
        plannedStartDate,
        plannedEndDate,
      };
    });
    if (project === 'invalid-countries') throw new BadRequestException('Unknown country selection.');
    if (!project) throw new NotFoundException('Trip project not found.');
    this.logger.log('Trip project updated.');
    return project;
  }

  async delete(userId: string, projectId: string): Promise<void> {
    if (!(await this.projects.delete(userId, projectId))) throw new NotFoundException('Trip project not found.');
    this.logger.log('Trip project deleted.');
  }
}
