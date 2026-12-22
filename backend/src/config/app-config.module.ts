import { ConfigModule } from '@nestjs/config';
import { envSchema } from './env.schema.js';

/** Global, validated configuration. Import once, in AppModule. */
export const AppConfigModule = ConfigModule.forRoot({
  isGlobal: true,
  validationSchema: envSchema,
});
