import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApplicationsModule } from '../applications/applications.module.js';
import { DecisionsModule } from '../decisions/decisions.module.js';
import { EvaluationsModule } from '../evaluations/evaluations.module.js';
import { PositionsModule } from '../positions/positions.module.js';
import { ScreeningItem } from './screening-item.entity.js';
import { ScreeningRun } from './screening-run.entity.js';
import { ScreeningController } from './screening.controller.js';
import { ScreeningService } from './screening.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([ScreeningRun, ScreeningItem]),
    PositionsModule,
    ApplicationsModule,
    EvaluationsModule,
    DecisionsModule,
  ],
  controllers: [ScreeningController],
  providers: [ScreeningService],
  exports: [ScreeningService],
})
export class ScreeningModule {}
