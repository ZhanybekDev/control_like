import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import type { Response } from 'express';
import { NoticesController } from './notices.controller';

/** «Войти в Zoom» открывается в новой вкладке — ошибка должна быть страницей, не JSON. */
describe('NoticesController.joinZoom', () => {
  const zoomNotices = { join: jest.fn() };
  const controller = new NoticesController({} as never, zoomNotices as never);
  const user = { id: 1, username: 'u' } as never;

  const fakeResponse = () => {
    const res = {
      redirect: jest.fn(),
      status: jest.fn(),
      type: jest.fn(),
      send: jest.fn<void, [string]>(),
    };
    res.status.mockReturnValue(res);
    res.type.mockReturnValue(res);
    return res;
  };

  it('should_redirect_to_the_personal_zoom_link', async () => {
    zoomNotices.join.mockResolvedValue('https://zoom.us/w/1?tk=abc');
    const res = fakeResponse();

    await controller.joinZoom(5, user, res as unknown as Response);

    expect(res.redirect).toHaveBeenCalledWith(
      302,
      'https://zoom.us/w/1?tk=abc',
    );
  });

  it('should_show_a_readable_page_when_joining_fails', async () => {
    zoomNotices.join.mockRejectedValue(
      new NotFoundException('Встреча не найдена или уже закончилась'),
    );
    const res = fakeResponse();

    await controller.joinZoom(5, user, res as unknown as Response);

    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.type).toHaveBeenCalledWith('html');
    const page = res.send.mock.calls[0][0];
    expect(page).toContain('Встреча не найдена или уже закончилась');
    expect(page).not.toContain('statusCode');
  });

  it('should_escape_zoom_text_on_the_error_page', async () => {
    zoomNotices.join.mockRejectedValue(
      new ServiceUnavailableException('Zoom: <script>alert(1)</script>'),
    );
    const res = fakeResponse();

    await controller.joinZoom(5, user, res as unknown as Response);

    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.send.mock.calls[0][0]).not.toContain('<script>');
  });
});
