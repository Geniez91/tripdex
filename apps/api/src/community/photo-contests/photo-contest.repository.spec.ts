import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { jest } from '@jest/globals';
import { DatabaseService } from '../../prisma/database.service.js';
import { PhotoContestRepository } from './photo-contest.repository.js';

describe('PhotoContestRepository vote authorization', () => {
  async function setup(visible: boolean, blocked = false) {
    const statements: Array<{ text: string; values: unknown[] }> = [];
    const update = jest.fn<(input: { submissionId: string }) => Promise<void>>()
      .mockResolvedValue(undefined);
    const create = jest.fn<(input: { contestId: string; userId: string; submissionId: string }) => Promise<void>>()
      .mockResolvedValue(undefined);
    const findVote = jest.fn<() => Promise<{ id: string } | null>>()
      .mockResolvedValue({ id: 'old-vote' });
    const tx = {
      query: async function* (plan: { text: string; values: unknown[] }) {
        statements.push(plan);
        if (!plan.text.includes('FOR SHARE OF trip, author') || visible)
          yield { id: 'candidate' };
      },
      orm: { public: {
        PhotoContest: { where: () => ({ first: async () => ({ id: 'contest' }) }) },
        UserBlock: { where: () => ({ first: async () => blocked ? { blockerId: 'voter' } : null }) },
        PhotoContestVote: { where: () => ({ first: findVote, update }), create },
      } },
    };
    const module = await Test.createTestingModule({ providers: [
      PhotoContestRepository,
      { provide: DatabaseService, useValue: { client: {
        transaction: (operation: (context: typeof tx) => Promise<void>) => operation(tx),
        raw: { sql: (parts: TemplateStringsArray, ...values: unknown[]) => ({
          returnsRow: () => ({ build: () => ({ text: parts.join(' ? '), values }) }),
        }) },
      } } },
    ] }).compile();
    return { repository: module.get(PhotoContestRepository), module, statements, findVote, update, create };
  }

  it('locks and validates the candidate before replacing an existing vote', async () => {
    const h = await setup(true);
    try {
      await h.repository.withContest('contest', tx => tx.vote('voter', 'candidate', 'author'));
      const eligibility = h.statements[2];
      expect(h.statements[0]?.text).toContain('FOR UPDATE');
      expect(h.statements[1]?.text).toContain('pg_advisory_xact_lock');
      expect(eligibility?.text).toContain('FOR SHARE OF trip, author');
      expect(eligibility?.text).toContain('submission."contestId"');
      expect(eligibility?.text).toContain('author."profileVisibility"');
      expect(eligibility?.text).toContain('trip.visibility');
      expect(eligibility?.text).toContain('trip."startDate" <');
      expect(eligibility?.values.slice(0, 5)).toEqual(['candidate', 'contest', 'author', 'PUBLIC', 'public']);
      expect(h.update).toHaveBeenCalledWith({ submissionId: 'candidate' });
      expect(h.create).not.toHaveBeenCalled();
    } finally { await h.module.close(); }
  });

  it('rejects a revoked candidate without reading or changing the previous vote', async () => {
    const h = await setup(false);
    try {
      await expect(h.repository.withContest('contest', tx => tx.vote('voter', 'candidate', 'author')))
        .rejects.toBeInstanceOf(BadRequestException);
      expect(h.findVote).not.toHaveBeenCalled();
      expect(h.update).not.toHaveBeenCalled();
      expect(h.create).not.toHaveBeenCalled();
    } finally { await h.module.close(); }
  });

  it('rejects a blocked author before candidate locking and preserves the previous vote', async () => {
    const h = await setup(true, true);
    try {
      await expect(h.repository.withContest('contest', tx => tx.vote('voter', 'candidate', 'author')))
        .rejects.toBeInstanceOf(BadRequestException);
      expect(h.statements).toHaveLength(2);
      expect(h.findVote).not.toHaveBeenCalled();
      expect(h.update).not.toHaveBeenCalled();
      expect(h.create).not.toHaveBeenCalled();
    } finally { await h.module.close(); }
  });

  it('creates a first vote only after candidate authorization', async () => {
    const h = await setup(true);
    h.findVote.mockResolvedValue(null);
    try {
      await h.repository.withContest('contest', tx => tx.vote('voter', 'candidate', 'author'));
      expect(h.create).toHaveBeenCalledWith({ contestId: 'contest', userId: 'voter', submissionId: 'candidate' });
      expect(h.update).not.toHaveBeenCalled();
    } finally { await h.module.close(); }
  });
});
