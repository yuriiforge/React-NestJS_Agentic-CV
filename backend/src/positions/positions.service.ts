import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditService, DEFAULT_ACTOR } from '../audit/audit.service.js';
import { Position } from './position.entity.js';
import type {
  CreatePositionInput,
  ListPositionsQuery,
} from './positions.schemas.js';

@Injectable()
export class PositionsService {
  constructor(
    @InjectRepository(Position)
    private readonly positions: Repository<Position>,
    private readonly audit: AuditService,
  ) {}

  async create(input: CreatePositionInput): Promise<Position> {
    // insert + returning, not save(): save() first SELECTs to decide insert vs update.
    const result = await this.positions.insert(this.positions.create(input));
    const id = (result.identifiers[0] as { id: string }).id;
    await this.audit.record({
      action: 'position.created',
      actor: DEFAULT_ACTOR,
      positionId: id,
      details: { title: input.title },
    });
    return this.findOne(id);
  }

  async list(
    query: ListPositionsQuery,
  ): Promise<{ items: Position[]; total: number }> {
    const [items, total] = await this.positions.findAndCount({
      where: query.status ? { status: query.status } : {},
      // id breaks ties so pages stay stable when rows share a timestamp.
      order: { createdAt: 'DESC', id: 'ASC' },
      take: query.limit,
      skip: query.offset,
    });
    return { items, total };
  }

  async findOne(id: string): Promise<Position> {
    const position = await this.positions.findOneBy({ id });
    if (!position) throw new NotFoundException(`Position ${id} not found`);
    return position;
  }
}
