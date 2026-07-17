import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AppSetting } from './entities/app-setting.entity';

/**
 * Runtime configuration store backed by the `app_setting` table.
 *
 * The whole table is small and read on nearly every Instagram request, so the
 * full set is cached in memory and refreshed on write. Reads are synchronous
 * against the cache; the cache is loaded once on boot.
 */
@Injectable()
export class SettingsService implements OnModuleInit {
  private readonly cache = new Map<string, string>();

  constructor(
    @InjectRepository(AppSetting)
    private readonly repo: Repository<AppSetting>,
  ) {}

  async onModuleInit(): Promise<void> {
    const all = await this.repo.find();
    this.cache.clear();
    for (const setting of all) {
      this.cache.set(setting.key, setting.value);
    }
  }

  get(key: string): string | null {
    return this.cache.get(key) ?? null;
  }

  getMany(keys: string[]): Record<string, string | null> {
    return Object.fromEntries(keys.map((key) => [key, this.get(key)]));
  }

  async set(key: string, value: string): Promise<void> {
    await this.setMany({ [key]: value });
  }

  async setMany(values: Record<string, string>): Promise<void> {
    const entries = Object.entries(values);
    if (entries.length === 0) return;

    await this.repo.save(
      entries.map(([key, value]) => this.repo.create({ key, value })),
    );
    for (const [key, value] of entries) {
      this.cache.set(key, value);
    }
  }
}
