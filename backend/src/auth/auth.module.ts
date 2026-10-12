import { Module, forwardRef } from '@nestjs/common'
import { ConfigModule, ConfigService } from '@nestjs/config'
import { JwtModule } from '@nestjs/jwt'
import type { SignOptions } from 'jsonwebtoken'
import { PassportModule } from '@nestjs/passport'

import { PlatformAdminModule } from '../platform-admin/platform-admin.module'
import { TenantModule } from '../tenant/tenant.module'

import { AuthController } from './auth.controller'
import { AuthService } from './auth.service'
import { TotpService } from './totp.service'
import { TurnstileService } from './turnstile.service'
import { GoogleStrategy } from './strategies/google.strategy'
import { JwtStrategy } from './strategies/jwt.strategy'

@Module({
  imports: [
    TenantModule,
    forwardRef(() => PlatformAdminModule),
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_SECRET'),
        signOptions: {
          expiresIn:
            (config.get<string>('JWT_EXPIRES_IN') ??
              '1h') as SignOptions['expiresIn'],
        },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, TurnstileService, TotpService, JwtStrategy, GoogleStrategy],
  exports: [AuthService, JwtModule, TotpService],
})
export class AuthModule {}
