import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApplicationsModule } from '../applications/applications.module.js';
import { PositionsModule } from '../positions/positions.module.js';
import { Evaluation } from './evaluation.entity.js';
import { EvaluationsController } from './evaluations.controller.js';
import { EvaluationsService } from './evaluations.service.js';
import { SingleCallEvaluator } from './single-call.evaluator.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([Evaluation]),
    ApplicationsModule,
    PositionsModule,
  ],
  controllers: [EvaluationsController],
  providers: [EvaluationsService, SingleCallEvaluator],
  exports: [EvaluationsService],
})
export class EvaluationsModule {}
