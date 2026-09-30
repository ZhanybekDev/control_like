import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';
import { crossOriginProtection } from './common/cross-origin-protection';
import { ChatIoAdapter } from './realtime/io-adapter';
import { VALIDATION_PIPE_OPTIONS } from './common/validation-pipe.options';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);

  app.use(cookieParser());
  app.use(crossOriginProtection);
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe(VALIDATION_PIPE_OPTIONS));
  app.useWebSocketAdapter(new ChatIoAdapter(app));
  app.enableCors({
    origin: config.getOrThrow<string>('FRONTEND_ORIGIN'),
    credentials: true,
  });

  const port = Number(config.getOrThrow<string>('PORT'));
  await app.listen(port);
}
void bootstrap();
