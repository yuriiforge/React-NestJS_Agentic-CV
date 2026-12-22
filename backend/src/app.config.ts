import { INestApplication, StandardSchemaValidationPipe } from '@nestjs/common';

/**
 * App-wide setup shared by main.ts and the e2e tests, so tests run
 * against the same routes and validation as the real server.
 */
export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix('api');
  // Validates any @Body/@Query/@Param that declares a Zod `schema`.
  app.useGlobalPipes(new StandardSchemaValidationPipe());
}
