import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import compression from 'compression';
import helmet from 'helmet';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { serverTiming } from './common/http/server-timing';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // Render está detrás de un proxy: la IP real (para el rate limit) viene en X-Forwarded-For.
  app.set('trust proxy', 1);
  // Implantación de planillas de jugadores y fotos de productos: hasta 4 MB por pedido.
  app.useBodyParser('json', { limit: '4mb' });
  // Estudio de Video: GitHub Actions sube el MP4 final (binario) a /render-jobs/:id/result.
  app.useBodyParser('raw', { type: 'video/mp4', limit: '250mb' });
  // Respuestas JSON comprimidas (gzip): listas de clubes, agenda y productos pesan ~5 veces menos.
  // Cabeceras de seguridad; CORP cross-origin porque el front en otro dominio consume la API y los medios.
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(serverTiming);
  app.use(compression({ threshold: 1024 }));

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      forbidUnknownValues: true,
    }),
  );

  const config = app.get(ConfigService);
  const corsOrigin = config.get<string>('CORS_ORIGIN', '*').trim();
  const allowCredentials = corsOrigin !== '*';
  // Admite varios orígenes separados por coma; se normaliza la barra final.
  const origins = corsOrigin
    .split(',')
    .map((item) => item.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  app.enableCors({
    origin: corsOrigin === '*' ? '*' : origins,
    credentials: allowCredentials,
  });

  // Documentación de la API: apagada por defecto (el schema completo de 56+ endpoints
  // no debería quedar expuesto públicamente en producción sin querer). Se activa
  // explícitamente con SWAGGER_ENABLED=true (pensado para dev/staging, o producción
  // detrás de su propio control de acceso).
  if (config.get<string>('SWAGGER_ENABLED', 'false').toLowerCase() === 'true') {
    const swaggerPath = config.get<string>('SWAGGER_PATH', 'docs');
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('Fluxion Sport API')
        .setDescription('API del backend de Fluxion Sport (clubes, ligas, municipios, economía e instalaciones).')
        .setVersion('1.0')
        .addBearerAuth()
        .build(),
    );
    SwaggerModule.setup(swaggerPath, app, document);
  }

  const port = Number(config.get<string>('PORT', '3001'));
  await app.listen(port, '0.0.0.0');
}
bootstrap();
