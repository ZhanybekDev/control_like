import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { CreateConfigOptionDto } from './dto/create-config-option.dto';
import { UpdateConfigOptionDto } from './dto/update-config-option.dto';
import { SubdivisionRegion } from './entities/subdivision-region.entity';
import { SubdivisionRegionDto } from './dto/subdivision-region.dto';
import { ConfigOption } from './entities/config-option.entity';
import { LOCK_SUBDIVISION_WRITES_SQL } from './subdivision-lock';

@Injectable()
export class ConfigOptionsService {
  constructor(
    @InjectRepository(ConfigOption)
    private readonly repo: Repository<ConfigOption>,
  ) {}

  findAll(): Promise<ConfigOption[]> {
    return this.repo.find({
      relations: { region: true },
      order: { category: 'ASC', value: 'ASC' },
    });
  }

  create(dto: CreateConfigOptionDto): Promise<ConfigOption> {
    return this.mutate(async (repo) => {
      const value = dto.value.trim();
      await this.assertUnique(repo, dto.category, value);
      await this.validateRegion(repo, dto.category, dto.regionId);
      return repo.save(
        repo.create({
          category: dto.category,
          value,
          ...(dto.category === 'subdivision'
            ? { regionId: dto.regionId ?? null }
            : {}),
        }),
      );
    });
  }

  update(id: number, dto: UpdateConfigOptionDto): Promise<ConfigOption> {
    return this.mutate(async (repo) => {
      const option = await repo.findOne({ where: { id } });
      if (!option) throw new NotFoundException(`Опция #${id} не найдена`);
      const value = dto.value?.trim() ?? option.value;
      if (value !== option.value) {
        await this.assertUnique(repo, option.category, value);
      }
      const region = await this.validateRegion(
        repo,
        option.category,
        dto.regionId,
      );
      // Update the existing row. Employee and mailing fields retain their
      // historical string semantics; changing a region never rewrites them.
      return repo
        .save({
          id,
          value,
          ...(dto.regionId !== undefined ? { regionId: dto.regionId } : {}),
        })
        .then((saved) => ({
          ...option,
          ...saved,
          ...(dto.regionId !== undefined ? { region: region ?? null } : {}),
        }));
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
    const region = await repo.manager
      .getRepository(SubdivisionRegion)
      .findOne({ where: { id: regionId } });
    if (!region) throw new BadRequestException('Область не найдена');
    return region;
  }

  findRegions(): Promise<SubdivisionRegion[]> {
    return this.repo.manager
      .getRepository(SubdivisionRegion)
      .find({ order: { name: 'ASC', id: 'ASC' } });
  }

  createRegion(dto: SubdivisionRegionDto): Promise<SubdivisionRegion> {
    return this.mutate((repo) => {
      const regions = repo.manager.getRepository(SubdivisionRegion);
      return regions.save(regions.create({ name: dto.name.trim() }));
    });
  }

  updateRegion(
    id: number,
    dto: SubdivisionRegionDto,
  ): Promise<SubdivisionRegion> {
    return this.mutate(async (repo) => {
      const regions = repo.manager.getRepository(SubdivisionRegion);
      const region = await regions.findOne({ where: { id } });
      if (!region) throw new NotFoundException(`Область #${id} не найдена`);
      return regions.save({ ...region, name: dto.name.trim() });
    });
  }

  async removeRegion(id: number): Promise<void> {
    await this.mutate(async (repo) => {
      const result = await repo.manager
        .getRepository(SubdivisionRegion)
        .delete(id);
      if (result.affected === 0)
        throw new NotFoundException(`Область #${id} не найдена`);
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
}
