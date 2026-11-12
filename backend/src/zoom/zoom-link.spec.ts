import { parseZoomLink } from './zoom-link';

describe('parseZoomLink', () => {
  it('should_take_meeting_id_and_password_from_a_join_link', () => {
    expect(
      parseZoomLink('https://us06web.zoom.us/j/85012345678?pwd=abc.1'),
    ).toEqual({ meetingId: '85012345678', password: 'abc.1' });
    expect(parseZoomLink('https://zoom.us/j/85012345678')).toEqual({
      meetingId: '85012345678',
      password: null,
    });
  });

  it('should_refuse_a_personal_room_or_a_foreign_host', () => {
    expect(parseZoomLink('https://zoom.us/my/ssi.room')).toBeNull();
    expect(parseZoomLink('https://evil.com/j/85012345678')).toBeNull();
    expect(parseZoomLink('https://zoom.us.evil.com/j/85012345678')).toBeNull();
    expect(parseZoomLink('не ссылка')).toBeNull();
  });
});
