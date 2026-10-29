import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { InstagramModule } from '../instagram/instagram.module';
import { RolesModule } from '../roles/roles.module';
import { SettingsModule } from '../settings/settings.module';
import { UsersModule } from '../users/users.module';
import { AccountsController } from './accounts.controller';
import { AccountsService } from './accounts.service';
import { Cabinet } from '../cabinets/cabinet.entity';
import { OrgPosition } from '../org/entities/org-position.entity';
import { Account } from './entities/account.entity';
import { ConfigOption } from '../config-options/entities/config-option.entity';

@Module({
  imports: [
    // Должность — сущность оргструктуры, но прикрепляет к ней карточку именно
    // этот модуль: репозиторий берётся напрямую, без импорта `OrgModule`, —
    // тот сам зависит от `AccountsModule`, и импорт замкнул бы круг.
    TypeOrmModule.forFeature([Account, OrgPosition, Cabinet, ConfigOption]),
    InstagramModule,
    RolesModule,
    SettingsModule,
    UsersModule,
  ],
  controllers: [AccountsController],
  providers: [AccountsService],
  exports: [AccountsService],
})
export class AccountsModule {}
