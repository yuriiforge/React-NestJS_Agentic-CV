import { createHash, timingSafeEqual } from 'node:crypto';
import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { AppConfigService } from '../config/env.schema.js';
import { IS_PUBLIC } from './security.decorators.js';

export const ACCESS_KEY_HEADER = 'x-access-key';

const digest = (value: string) => createHash('sha256').update(value).digest();

/**
 * One shared key for a demo deployment (ACCESS_KEY). Without it configured,
 * every route is open, as in local development.
 */
@Injectable()
export class AccessKeyGuard implements CanActivate {
  private readonly expected: Buffer | null;

  constructor(
    private readonly reflector: Reflector,
    @Inject(ConfigService) config: AppConfigService,
  ) {
    const key = config.get('ACCESS_KEY', {
      infer: true,
    });
    this.expected = key ? digest(key) : null;
  }

  canActivate(context: ExecutionContext): boolean {
    if (!this.expected) return true;
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const header = context
      .switchToHttp()
      .getRequest<Request>()
      .header(ACCESS_KEY_HEADER);
    if (!header) {
      throw new UnauthorizedException('An access key is required');
    }
    // Hashing first gives equal lengths, so the comparison takes the same time for any guess.
    if (!timingSafeEqual(digest(header), this.expected)) {
      throw new UnauthorizedException('Wrong access key');
    }
    return true;
  }
}
