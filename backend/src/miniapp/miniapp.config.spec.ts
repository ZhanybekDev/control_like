import type { ConfigService } from '@nestjs/config';
import { MiniAppConfig } from './miniapp.config';

function configWith(url: string | undefined): MiniAppConfig {
  return new MiniAppConfig({ get: () => url } as unknown as ConfigService);
}

describe('MiniAppConfig', () => {
  const config = configWith('https://ssi-dev.com/app');

  it('should_open_the_home_screen_by_the_bare_address', () => {
    expect(config.link('/')).toBe('https://ssi-dev.com/app');
  });

  // Пути — те же, что на сайте: ссылка уведомления годится обоим.
  it('should_open_a_task_a_thread_and_the_kpd_on_their_screens', () => {
    expect(config.link('/tasks/12')).toBe(
      'https://ssi-dev.com/app?to=%2Ftasks%2F12',
    );
    expect(config.link('/chats/7%D0%B0')).toBe(
      'https://ssi-dev.com/app?to=%2Fchats%2F7%25D0%25B0',
    );
    expect(config.link('/kpd')).toBe('https://ssi-dev.com/app?to=%2Fkpd');
    expect(config.link('/kpd/today')).toBe(
      'https://ssi-dev.com/app?to=%2Fkpd%2Ftoday',
    );
  });

  // Договоры, карточки и прочее Mini App не показывает — такую ссылку
  // вызывающий открывает на сайте.
  it('should_not_link_a_screen_the_miniapp_does_not_have', () => {
    expect(config.link('/contracts')).toBeNull();
    expect(config.link('/tasks/new')).toBeNull();
    expect(config.link('/chats/1/extra')).toBeNull();
    expect(config.link('/kpd/yesterday')).toBeNull();
  });

  it('should_link_nothing_when_the_miniapp_is_not_configured', () => {
    expect(configWith(undefined).url).toBeNull();
    expect(configWith('').link('/kpd')).toBeNull();
  });
});
