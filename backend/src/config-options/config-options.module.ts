import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigOptionsController } from './config-options.controller';
import { ConfigOptionsService } from './config-options.service';
import { ConfigOption } from './entities/config-option.entity';

@Module({
  imports: [TypeOrmModule.forFeature([ConfigOption])],
  controllers: [ConfigOptionsController],
  providers: [ConfigOptionsService],
})
export class ConfigOptionsModule {}
