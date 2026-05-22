import { ValidationPipe } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'

import { AppModule } from './app.module'

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { rawBody: true })
  app.enableCors({
    origin: [
      'http://localhost:3000',
      'http://localhost:3003',
      'http://localhost:5173',
      'https://app.afterlead.io',
      process.env.FRONTEND_URL,
      process.env.FRONTEND_PUBLIC_URL,
    ].filter((v): v is string => Boolean(v?.trim())),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-api-key'],
  })
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  )
  const port = Number(process.env.PORT) || 5002
  try {
    await app.listen(port)
  } catch (err) {
    const e = err as NodeJS.ErrnoException
    if (e.code === 'EADDRINUSE') {
      // eslint-disable-next-line no-console
      console.error(
        `\n[x] Port ${port} déjà utilisé — impossible de démarrer une second fois Nest sur la même adresse.\n` +
          `    Arrêtez l’autre terminal (Ctrl+C) ou changez PORT dans backend/.env.\n` +
          `    Vérifier : lsof -nP -iTCP:${port} -sTCP:LISTEN\n`,
      )
    }
    throw err
  }
  // eslint-disable-next-line no-console
  console.log(`ERP API listening on http://localhost:${port}`)
}

bootstrap().catch(() => {
  process.exitCode = 1
})
