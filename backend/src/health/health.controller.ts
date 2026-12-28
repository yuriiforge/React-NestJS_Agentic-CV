import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { SkipThrottle } from '@nestjs/throttler';
import { DataSource } from 'typeorm';
import { Public } from '../security/security.decorators.js';

export interface HealthResponse {
  status: 'ok';
  service: string;
  database: 'up';
  time: string;
}

// The platform's health checks need no key and never count against rate limits.
@Public()
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /** 200 when the API and its database are reachable, 503 otherwise. */
  @Get()
  async check(): Promise<HealthResponse> {
    try {
      await this.dataSource.query('SELECT 1');
    } catch {
      throw new ServiceUnavailableException({
        status: 'error',
        service: 'hiring-helper-api',
        database: 'down',
      });
    }
    return {
      status: 'ok',
      service: 'hiring-helper-api',
      database: 'up',
      time: new Date().toISOString(),
    };
  }
}
