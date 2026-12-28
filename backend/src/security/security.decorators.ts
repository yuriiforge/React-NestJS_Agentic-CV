import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC = 'hiring-helper:public';
export const IS_AI_ROUTE = 'hiring-helper:ai-route';

/** Reachable without the access key (health checks, the UI's startup info). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Starts Claude calls that cost money: also counted by the stricter `ai` rate limit. */
export const AiRoute = () => SetMetadata(IS_AI_ROUTE, true);
