import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, QueryFailedError, Repository } from 'typeorm';
import { CreateConfigOptionDto } from './dto/create-config-option.dto';
import { UpdateConfigOptionDto } from './dto/update-config-option.dto';
import {
  KYRGYZSTAN_REGIONS,
  SubdivisionRegion,
} from './entities/subdivision-region.entity';
import { ConfigOption } from './entities/config-option.entity';
import { LOCK_SUBDIVISION_WRITES_SQL } from './subdivision-lock';
import { Account } from '../accounts/entities/account.entity';
import { OrgPosition } from '../org/entities/org-position.entity';

export interface SubdivisionHead {
  id: number;
  fullName: string | null;
  position: string | null;
}

export type ConfigOptionWithHead = ConfigOption & {
  currentHead: SubdivisionHead | null;
};

@Injectable()
export class ConfigOptionsService {
  constructor(
    @InjectRepository(ConfigOption)
    private readonly repo: Repository<ConfigOption>,
    @InjectRepository(Account)
    private readonly accounts: Repository<Account>,
  ) {}

  findAll(): Promise<ConfigOption[]> {
    return this.repo.find({
      relations: { region: true },
      order: { category: 'ASC', value: 'ASC' },
    });
  }

  async findAllWithHeads(): Promise<ConfigOptionWithHead[]> {
    const [options, heads] = await Promise.all([
      this.findAll(),
      this.accounts
        .createQueryBuilder('account')
        .innerJoin('account.orgPosition', 'position')
        .select('account.id', 'id')
        .addSelect('account.fullName', 'fullName')
        .addSelect('account.position', 'position')
        .addSelect('account.subdivisionId', 'subdivisionId')
        .where('account.isActive = :active', { active: true })
        .andWhere('position.parentId IS NULL')
        .orderBy('account.id', 'ASC')
        .getRawMany<SubdivisionHead & { subdivisionId: number }>(),
    ]);
    const headBySubdivision = new Map<number, SubdivisionHead>();
    for (const { subdivisionId, ...head } of heads) {
      if (!headBySubdivision.has(subdivisionId)) {
        headBySubdivision.set(subdivisionId, head);
      }
    }
    return options.map((option) => ({
      ...option,
      currentHead:
        option.category === 'subdivision'
          ? (headBySubdivision.get(option.id) ?? null)
          : null,
    }));
  }

  create(dto: CreateConfigOptionDto): Promise<ConfigOption> {
    return this.mutate(async (repo) => {
      const value = dto.value.trim();
      this.assertSubdivisionDetails(dto.category, dto);
      this.assertRequiredRegion(dto.category, dto.regionId, true);
      await this.assertUnique(repo, dto.category, value);
      await this.validateRegion(repo, dto.category, dto.regionId);
      return repo.save(
        repo.create({
          category: dto.category,
          value,
          ...(dto.category === 'subdivision'
            ? {
                regionId: dto.regionId ?? null,
                postalIndex: this.optionalText(dto.postalIndex),
                email: this.optionalText(dto.email),
                address: this.optionalText(dto.address),
              }
            : {}),
        }),
      );
    });
  }

  update(id: number, dto: UpdateConfigOptionDto): Promise<ConfigOption> {
    return this.mutate(async (repo) => {
      const option = await repo.findOne({ where: { id } });
      if (!option) throw new NotFoundException(`Опция #${id} не найдена`);
      this.assertSubdivisionDetails(option.category, dto);
      this.assertRequiredRegion(option.category, dto.regionId, false);
      const value = dto.value?.trim() ?? option.value;
      if (value !== option.value) {
        await this.assertUnique(repo, option.category, value);
      }
      const region = await this.validateRegion(
        repo,
        option.category,
        dto.regionId,
      );
      const saved = await repo.save({
        id,
        value,
        ...(dto.regionId !== undefined ? { regionId: dto.regionId } : {}),
        ...(dto.postalIndex !== undefined
          ? { postalIndex: this.optionalText(dto.postalIndex) }
          : {}),
        ...(dto.email !== undefined
          ? { email: this.optionalText(dto.email) }
          : {}),
        ...(dto.address !== undefined
          ? { address: this.optionalText(dto.address) }
          : {}),
      });
      if (option.category === 'subdivision' && value !== option.value) {
        await repo.manager
          .getRepository(Account)
          .update({ subdivisionId: id }, { pssiName: value });
        await repo.manager
          .getRepository(Account)
          .update({ secondedTo: option.value }, { secondedTo: value });
        await repo.manager
          .getRepository(OrgPosition)
          .update({ subdivisionId: id }, { pssiName: value });
      }
      return {
        ...option,
        ...saved,
        ...(dto.regionId !== undefined ? { region: region ?? null } : {}),
      };
    });
  }

  async remove(id: number): Promise<void> {
    await this.mutate(async (repo) => {
      const result = await repo.delete(id);
      if (result.affected === 0) {
        throw new NotFoundException(`Опция #${id} не найдена`);
      }
    });
  }

  private async validateRegion(
    repo: Repository<ConfigOption>,
    category: ConfigOption['category'],
    regionId: number | null | undefined,
  ): Promise<SubdivisionRegion | null | undefined> {
    if (regionId === undefined) return;
    if (category !== 'subdivision')
      throw new BadRequestException('Область доступна только для ПССИ');
    if (regionId === null) return null;
    const region = await repo.manager.getRepository(SubdivisionRegion).findOne({
      where: { id: regionId, name: In([...KYRGYZSTAN_REGIONS]) },
    });
    if (!region) throw new BadRequestException('Область не найдена');
    return region;
  }

  findRegions(): Promise<SubdivisionRegion[]> {
    return this.repo.manager.getRepository(SubdivisionRegion).find({
      where: { name: In([...KYRGYZSTAN_REGIONS]) },
      order: { name: 'ASC', id: 'ASC' },
    });
  }

  private async mutate<T>(
    write: (repo: Repository<ConfigOption>) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.repo.manager.transaction(async (manager) => {
        await manager.query(LOCK_SUBDIVISION_WRITES_SQL);
        return write(manager.getRepository(ConfigOption));
      });
    } catch (error) {
      if (error instanceof QueryFailedError) {
        const db = error.driverError as { code?: string; constraint?: string };
        if (
          db.code === '23503' &&
          db.constraint === 'FK_config_option_region'
        ) {
          throw new ConflictException('Область используется подразделениями');
        }
        if (
          db.code === '23505' &&
          (db.constraint === 'UQ_config_option_category_value' ||
            db.constraint === 'UQ_subdivision_region_name')
        ) {
          throw new ConflictException('Такое название уже есть в справочнике');
        }
      }
      throw error;
    }
  }

  private async assertUnique(
    repo: Repository<ConfigOption>,
    category: ConfigOption['category'],
    value: string,
  ): Promise<void> {
    const existing = await repo.findOne({ where: { category, value } });
    if (existing) {
      throw new ConflictException(`Значение «${value}» уже есть в списке`);
    }
  }

  private optionalText(value: string | null | undefined): string | null {
    const trimmed = value?.trim();
    return trimmed ? trimmed : null;
  }

  private assertSubdivisionDetails(
    category: ConfigOption['category'],
    dto: {
      postalIndex?: string | null;
      email?: string | null;
      address?: string | null;
    },
  ): void {
    if (
      category !== 'subdivision' &&
      (dto.postalIndex !== undefined ||
        dto.email !== undefined ||
        dto.address !== undefined)
    ) {
      throw new BadRequestException(
        'Реквизиты доступны только для подразделений',
      );
    }
  }

  private assertRequiredRegion(
    category: ConfigOption['category'],
    regionId: number | null | undefined,
    creating: boolean,
  ): void {
    if (
      category === 'subdivision' &&
      (regionId === null || (creating && regionId === undefined))
    ) {
      throw new BadRequestException('Для ПССИ необходимо выбрать область');
    }
  }
}
