import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service.js';
import { PositionsService } from '../positions/positions.service.js';
import { Application } from './application.entity.js';
import type {
  CreateApplicationInput,
  ListApplicationsQuery,
} from './applications.schemas.js';

/** Postgres error code for a unique constraint violation. */
const UNIQUE_VIOLATION = '23505';

@Injectable()
export class ApplicationsService {
  constructor(
    @InjectRepository(Application)
    private readonly applications: Repository<Application>,
    private readonly positions: PositionsService,
    private readonly audit: AuditService,
  ) {}

  async create(
    positionId: string,
    input: CreateApplicationInput,
  ): Promise<Application> {
    const position = await this.positions.findOne(positionId); // 404 if missing
    if (position.status !== 'open') {
      throw new ConflictException(
        'This position is closed and no longer accepts applications',
      );
    }

    try {
      const result = await this.applications.insert(
        this.applications.create({ ...input, positionId }),
      );
      const id = (result.identifiers[0] as { id: string }).id;
      // Not the name or email: the log holds who did what, not the CV.
      await this.audit.record({
        action: 'application.submitted',
        actor: 'candidate',
        positionId,
        applicationId: id,
      });
      return this.findOne(id);
    } catch (error) {
      // The unique (position_id, email) index is the real duplicate check: it also
      // holds when two submissions race, unlike a "SELECT first, then INSERT".
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { code?: string }).code === UNIQUE_VIOLATION
      ) {
        throw new ConflictException(
          'An application with this email already exists for this position',
        );
      }
      throw error;
    }
  }

  async listForPosition(
    positionId: string,
    query: ListApplicationsQuery,
  ): Promise<{ items: Application[]; total: number }> {
    await this.positions.findOne(positionId); // 404 for an unknown position, not an empty list
    const [items, total] = await this.applications.findAndCount({
      where: { positionId },
      order: { submittedAt: 'DESC', id: 'ASC' },
      take: query.limit,
      skip: query.offset,
    });
    return { items, total };
  }

  /** Every application of a position, oldest first (for batch work, not for pages). */
  async allForPosition(positionId: string): Promise<Application[]> {
    return this.applications.find({
      where: { positionId },
      order: { submittedAt: 'ASC', id: 'ASC' },
    });
  }

  async findOne(id: string): Promise<Application> {
    const application = await this.applications.findOneBy({ id });
    if (!application)
      throw new NotFoundException(`Application ${id} not found`);
    return application;
  }
}
