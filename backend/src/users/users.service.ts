import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { CreateUserDto } from './dto/create-user.dto';
import { User, UserRole } from './entities/user.entity';

// Matches the cost factor used to seed the admin in the CreateUser migration.
const BCRYPT_ROUNDS = 10;

// Shared starting password for auto-provisioned logins; they must change it on
// first login.
const DEFAULT_PASSWORD = '123456';

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: string }).code === '23505'
  );
}

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly users: Repository<User>,
  ) {}

  // passwordHash is `select: false`, so it must be requested explicitly.
  // Returns null when no user matches — caller decides how to react.
  findByUsernameWithPassword(username: string): Promise<User | null> {
    return this.users
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.username = :username', { username })
      .getOne();
  }

  findById(id: number): Promise<User | null> {
    return this.users.findOne({ where: { id } });
  }

  findByUsername(username: string): Promise<User | null> {
    return this.users.findOne({
      where: { username: username.trim().toLowerCase() },
    });
  }

  // Oldest first, so the seeded admin stays at the top of the list.
  findAll(): Promise<User[]> {
    return this.users.find({ order: { createdAt: 'ASC' } });
  }

  // Everyone a task can be handed to or recorded as coming from. Deliberately
  // narrow: the task board needs a name to render and an id to post, and
  // nothing else about the account may reach other users.
  findAssignable(): Promise<Pick<User, 'id' | 'username'>[]> {
    return this.users.find({
      select: { id: true, username: true },
      order: { username: 'ASC' },
    });
  }

  async create(dto: CreateUserDto): Promise<User> {
    const username = dto.username.trim().toLowerCase();
    const existing = await this.users.findOne({ where: { username } });
    if (existing) {
      throw new ConflictException(`Пользователь "${username}" уже существует`);
    }

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    const user = this.users.create({
      username,
      passwordHash,
      role: dto.role,
    });
    return this.users.save(user);
  }

  async remove(id: number): Promise<void> {
    const result = await this.users.delete(id);
    if (result.affected === 0) {
      throw new NotFoundException(`Пользователь #${id} не найден`);
    }
  }

  async changeRole(id: number, role: UserRole): Promise<User> {
    const user = await this.findById(id);
    if (!user) {
      throw new NotFoundException(`Пользователь #${id} не найден`);
    }
    user.role = role;
    return this.users.save(user);
  }

  // Ensures a login exists for a person's Telegram username. Idempotent: a new
  // login gets the shared default password and must change it on first login;
  // if one already exists, nothing happens. Empty input is a no-op (a person
  // without a Telegram account simply has no login).
  async ensureForTelegramUsername(telegramUsername: string): Promise<void> {
    const username = telegramUsername.trim().toLowerCase();
    if (!username) return;

    const existing = await this.users.findOne({ where: { username } });
    if (existing) return;

    const passwordHash = await bcrypt.hash(DEFAULT_PASSWORD, BCRYPT_ROUNDS);
    const user = this.users.create({
      username,
      passwordHash,
      role: 'user',
      mustChangePassword: true,
    });
    try {
      await this.users.save(user);
    } catch (error) {
      // A concurrent provision won the race — the login now exists, which is
      // exactly the desired end state.
      if (!isUniqueViolation(error)) throw error;
    }
  }

  // Sets a login's role by its username, provisioning the login first if it
  // doesn't exist yet (shared default password, must be changed on first login).
  // Used when an admin assigns a role to a tracked person who never logged in.
  async setRoleByUsername(rawUsername: string, role: UserRole): Promise<User> {
    const username = rawUsername.trim().toLowerCase();
    const existing = await this.users.findOne({ where: { username } });
    if (existing) {
      existing.role = role;
      return this.users.save(existing);
    }

    const passwordHash = await bcrypt.hash(DEFAULT_PASSWORD, BCRYPT_ROUNDS);
    const user = this.users.create({
      username,
      passwordHash,
      role,
      mustChangePassword: true,
    });
    return this.users.save(user);
  }

  // Sets a new password for the given user and clears the must-change flag.
  async changeOwnPassword(userId: number, newPassword: string): Promise<void> {
    const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    await this.users.update(userId, {
      passwordHash,
      mustChangePassword: false,
    });
  }
}
