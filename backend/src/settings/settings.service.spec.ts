import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { AppSetting } from './entities/app-setting.entity';
import { SettingsService } from './settings.service';

describe('SettingsService', () => {
  let service: SettingsService;
  const repo = {
    find: jest.fn(),
    save: jest.fn(),
    create: jest.fn((entity: AppSetting) => entity),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    repo.find.mockResolvedValue([
      { key: 'a', value: '1' },
      { key: 'b', value: '2' },
    ]);
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SettingsService,
        { provide: getRepositoryToken(AppSetting), useValue: repo },
      ],
    }).compile();
    service = module.get(SettingsService);
    await service.onModuleInit();
  });

  it('should_return_cached_value_after_load', () => {
    expect(service.get('a')).toBe('1');
  });

  it('should_return_null_for_unknown_key', () => {
    expect(service.get('missing')).toBeNull();
  });

  it('should_map_present_and_missing_keys', () => {
    expect(service.getMany(['a', 'missing'])).toEqual({
      a: '1',
      missing: null,
    });
  });

  it('should_persist_and_update_cache_on_set', async () => {
    await service.set('a', '99');
    expect(repo.save).toHaveBeenCalledTimes(1);
    expect(service.get('a')).toBe('99');
  });

  it('should_noop_when_setMany_is_empty', async () => {
    await service.setMany({});
    expect(repo.save).not.toHaveBeenCalled();
  });
});
