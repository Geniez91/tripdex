import { Injectable } from '@nestjs/common';
import { hasTripStarted, utcToday } from '../trips/travel-date.js';
import { calculateProgression } from '../trips/progression/progression-calculations.js';
import type { IProgressionSnapshot } from '../trips/progression/progression-records.js';
import { calculateAchievements } from './achievement-calculations.js';
import {
  withCommunityStats,
} from './achievement-community-stats.js';
import { achievementDefinitions } from './achievement-definitions.js';
import type {
  IAchievementFacts,
  ICommunityAchievementCounts,
} from './achievement.types.js';
import type { IAchievementsResponseDto } from './dto/achievement-response.dto.js';
import { AchievementsRepository } from './achievements.repository.js';

function factsFrom(snapshot: IProgressionSnapshot, community: ICommunityAchievementCounts, today: string): IAchievementFacts {
  const progression = calculateProgression(snapshot, today);
  return {
    tripCount: new Set(snapshot.tripCountries.filter((row) => hasTripStarted(row.startDate, today)).map((row) => row.tripId)).size,
    visitedCountryCount: progression.summary.visitedCountries,
    exploredContinentCodes: new Set(
      progression.continents
        .filter((continent) => continent.visitedCountries > 0)
        .map((continent) => continent.continentCode),
    ),
    totalRevisits: progression.summary.totalRevisits,
    maxTripsInSameCountry: Math.max(
      progression.summary.visitedCountries > 0 ? 1 : 0,
      ...progression.revisits.map((revisit) => revisit.tripCount),
    ),
    totalTravelDays: progression.summary.totalTravelDays,
    communityVoteCount: community.voteCount,
    communityWinCount: community.winCount,
  };
}

@Injectable()
export class AchievementsService {
  constructor(private readonly achievements: AchievementsRepository) {}

  async observe(userId: string, today: string) {
    const [snapshot, community] = await Promise.all([
      this.achievements.snapshot(userId),
      this.achievements.communityCounts(userId),
    ]);
    const progress = calculateAchievements(achievementDefinitions, factsFrom(snapshot, community, today));
    await this.achievements.observeUnlocked(userId, progress.filter(item => item.unlocked).map(item => item.code));
    return progress;
  }

  async forUser(userId: string, today = utcToday()): Promise<IAchievementsResponseDto> {
    const [progress,stats] = await Promise.all([this.observe(userId,today),this.achievements.communityStats(today)]);
    return {
      achievements: withCommunityStats(
        progress,
        stats.holderCounts,
        stats.eligibleUserCount,
        stats.contestEligibleUserCount,
      ),
    };
  }
}
