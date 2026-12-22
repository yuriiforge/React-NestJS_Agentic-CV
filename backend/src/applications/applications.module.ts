import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PositionsModule } from '../positions/positions.module.js';
import { Application } from './application.entity.js';
import { ApplicationsController } from './applications.controller.js';
import { ApplicationsService } from './applications.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Application]), PositionsModule],
  controllers: [ApplicationsController],
  providers: [ApplicationsService],
  // Screening (B8+) reads applications.
  exports: [ApplicationsService],
})
export class ApplicationsModule {}
