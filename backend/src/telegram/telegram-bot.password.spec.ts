import { ConfigService } from '@nestjs/config';
import type { Context } from 'grammy';
import { FundReceiptsService } from '../fund/fund-receipts.service';
import { AttendanceConfig } from '../attendance/attendance.config';
import { AttendanceFollowupService } from '../attendance/attendance-followup.service';
import { UsersService } from '../users/users.service';
import { TelegramCommandsService } from './telegram-commands.service';
import { TelegramBotService } from './telegram-bot.service';
import {
  PASSWORD_CHANGED,
  PASSWORD_CHANGED_BUT_KEPT,
  PASSWORD_IN_GROUP,
  PASSWORD_NO_ACCOUNT,
  PASSWORD_TOO_SHORT,
} from './password-command';

// Минимальный ctx: хендлеру нужны тип чата, его id, reply и deleteMessage.
function fakeContext({
  chatType,
  chatId = 100,
  deleteFails = false,
}: {
  chatType: 'private' | 'group' | 'supergroup';
  chatId?: number;
  deleteFails?: boolean;
}) {
  const reply = jest.fn(() => Promise.resolve());
  const deleteMessage = jest.fn(() =>
    deleteFails
      ? Promise.reject(new Error("message can't be deleted"))
      : Promise.resolve(true),
  );
  return {
    ctx: {
      chat: { id: chatId, type: chatType },
      reply,
      deleteMessage,
    } as unknown as Context,
    reply,
    deleteMessage,
  };
}

describe('TelegramBotService — смена пароля из чата', () => {
  let service: TelegramBotService;
  const changePasswordFromTelegram = jest.fn();

  beforeEach(() => {
    changePasswordFromTelegram.mockReset();
    changePasswordFromTelegram.mockResolvedValue({
      outcome: 'changed',
      login: 'ivan_tg',
    });
    service = new TelegramBotService(
      { get: () => undefined } as unknown as ConfigService,
      {} as TelegramCommandsService,
      {} as FundReceiptsService,
      {} as AttendanceConfig,
      {} as AttendanceFollowupService,
      { changePasswordFromTelegram } as unknown as UsersService,
    );
  });

  // Пароль, присланный в группу, уже прочитали все участники, а удалить чужое
  // сообщение бот там не может — прав администратора у него нет. Менять пароль
  // на скомпрометированный молча было бы худшим из вариантов.
  it('should_refuse_in_a_group_and_say_the_password_is_burned', async () => {
    const { ctx, reply, deleteMessage } = fakeContext({ chatType: 'group' });

    await service.handlePasswordCommand(ctx, 'секрет123');

    expect(changePasswordFromTelegram).not.toHaveBeenCalled();
    expect(deleteMessage).not.toHaveBeenCalled();
    expect(reply).toHaveBeenCalledWith(PASSWORD_IN_GROUP);
  });

  it('should_change_the_password_and_wipe_the_message', async () => {
    const { ctx, reply, deleteMessage } = fakeContext({
      chatType: 'private',
      chatId: 8633232505,
    });

    await service.handlePasswordCommand(ctx, 'секрет123');

    expect(deleteMessage).toHaveBeenCalled();
    expect(changePasswordFromTelegram).toHaveBeenCalledWith(
      '8633232505',
      'секрет123',
    );
    expect(reply).toHaveBeenCalledWith(PASSWORD_CHANGED);
  });

  // Пароль уже сменён, но остался висеть в переписке. Промолчать значит оставить
  // человека в уверенности, что следов нет.
  it('should_admit_it_when_the_message_could_not_be_deleted', async () => {
    const { ctx, reply } = fakeContext({
      chatType: 'private',
      deleteFails: true,
    });

    await service.handlePasswordCommand(ctx, 'секрет123');

    expect(changePasswordFromTelegram).toHaveBeenCalled();
    expect(reply).toHaveBeenCalledWith(PASSWORD_CHANGED_BUT_KEPT);
  });

  // Слишком короткий пароль — всё равно пароль: он не должен остаться в чате.
  it('should_still_wipe_the_message_when_the_password_is_rejected', async () => {
    const { ctx, reply, deleteMessage } = fakeContext({ chatType: 'private' });

    await service.handlePasswordCommand(ctx, '12345');

    expect(deleteMessage).toHaveBeenCalled();
    expect(changePasswordFromTelegram).not.toHaveBeenCalled();
    expect(reply).toHaveBeenCalledWith(PASSWORD_TOO_SHORT);
  });

  it('should_explain_how_to_link_telegram_when_the_chat_is_unknown', async () => {
    changePasswordFromTelegram.mockResolvedValue({
      outcome: 'account-not-found',
    });
    const { ctx, reply } = fakeContext({ chatType: 'private' });

    await service.handlePasswordCommand(ctx, 'секрет123');

    expect(reply).toHaveBeenCalledWith(PASSWORD_NO_ACCOUNT);
  });

  // bcrypt намеренно медленный: поток команд из одного чата занял бы процесс.
  it('should_stop_answering_after_too_many_attempts_from_one_chat', async () => {
    const { ctx } = fakeContext({ chatType: 'private' });

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await service.handlePasswordCommand(ctx, 'секрет123');
    }
    expect(changePasswordFromTelegram).toHaveBeenCalledTimes(5);

    await service.handlePasswordCommand(ctx, 'секрет123');
    expect(changePasswordFromTelegram).toHaveBeenCalledTimes(5);
  });
});
