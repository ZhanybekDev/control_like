import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigOptionsController } from './config-options.controller';
import { ConfigOptionsService } from './config-options.service';
import { SubdivisionRegion } from './entities/subdivision-region.entity';
import { SubdivisionRegionsController } from './subdivision-regions.controller';
import { ConfigOption } from './entities/config-option.entity';
import { Account } from '../accounts/entities/account.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([ConfigOption, SubdivisionRegion, Account]),
  ],
  controllers: [ConfigOptionsController, SubdivisionRegionsController],
  providers: [ConfigOptionsService],
})
export class ConfigOptionsModule {}
