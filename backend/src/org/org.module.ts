import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Account } from '../accounts/entities/account.entity';
import { OrgUnit } from './entities/org-unit.entity';
import { OrgUnitMember } from './entities/org-unit-member.entity';
import { OrgUnitsService } from './org-units.service';
import { OrgController } from './org.controller';

/**
 * Оргструктура из блоков-подразделений (`org_unit`). Прежнее дерево
 * должностей (`org_position`) снято 2026-11-11: таблицы остались в базе,
 * кодом не читаются.
 */
@Module({
  imports: [TypeOrmModule.forFeature([OrgUnit, OrgUnitMember, Account])],
  controllers: [OrgController],
  providers: [OrgUnitsService],
})
export class OrgModule {}
