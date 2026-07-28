import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CreateConfigOptionDto } from './dto/create-config-option.dto';
import { UpdateConfigOptionDto } from './dto/update-config-option.dto';
import { ConfigOption } from './entities/config-option.entity';

@Injectable()
export class ConfigOptionsService {
  constructor(
    @InjectRepository(ConfigOption)
    private readonly repo: Repository<ConfigOption>,
  ) {}

  // Every option, grouped-friendly (by category, then alphabetical). Read by the
  // public registration form and the admin Configuration page alike.
  findAll(): Promise<ConfigOption[]> {
    return this.repo.find({ order: { category: 'ASC', value: 'ASC' } });
  }

  async create(dto: CreateConfigOptionDto): Promise<ConfigOption> {
    const value = dto.value.trim();
    await this.assertUnique(dto.category, value);
    return this.repo.save(this.repo.create({ category: dto.category, value }));
  }

  async update(id: number, dto: UpdateConfigOptionDto): Promise<ConfigOption> {
    const option = await this.getOrThrow(id);
    const value = dto.value.trim();
    if (value !== option.value) {
      await this.assertUnique(option.category, value);
    }
    option.value = value;
    return this.repo.save(option);
  }

  async remove(id: number): Promise<void> {
    const result = await this.repo.delete(id);
    if (result.affected === 0) {
      throw new NotFoundException(`Опция #${id} не найдена`);
    }
  }

  private async assertUnique(
    category: ConfigOption['category'],
    value: string,
  ): Promise<void> {
    const existing = await this.repo.findOne({ where: { category, value } });
    if (existing) {
      throw new ConflictException(`Значение «${value}» уже есть в списке`);
    }
  }

  private async getOrThrow(id: number): Promise<ConfigOption> {
    const option = await this.repo.findOne({ where: { id } });
    if (!option) {
      throw new NotFoundException(`Опция #${id} не найдена`);
    }
    return option;
  }
}
