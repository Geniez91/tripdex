import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../prisma/database.module.js';
import { RelationshipsRepository } from './relationships.repository.js';
import { RelationshipsController } from './relationships.controller.js';

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [RelationshipsController],
  providers: [RelationshipsRepository],
})
export class RelationshipsModule {}
