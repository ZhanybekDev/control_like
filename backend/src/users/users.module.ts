import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Account } from '../accounts/entities/account.entity';
import { RolesModule } from '../roles/roles.module';
import { User } from './entities/user.entity';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  // Account is registered read-only here so `findAssignable` can decorate login
  // users with the person's full name without importing AccountsModule (which
  // imports UsersModule — that would be a cycle).
  imports: [TypeOrmModule.forFeature([User, Account]), RolesModule],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
