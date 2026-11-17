import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../prisma/database.module.js';
import { DexController } from './dex.controller.js';
import { DexRepository } from './dex.repository.js';

@Module({ imports: [AuthModule, DatabaseModule], controllers: [DexController], providers: [DexRepository] })
export class DexModule {}
