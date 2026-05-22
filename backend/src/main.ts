import { ValidationPipe } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'

import { AppModule } from './app.module'

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { rawBody: true })
  app.enableCors({
    origin: true,
    credentials: true,
  })
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  )
  const port = Number(process.env.PORT) || 5001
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
