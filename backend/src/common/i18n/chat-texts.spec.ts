import * as ru from '../../chat/chat.texts';
import { chatTexts } from './chat-texts';
import * as ky from './chat.ky';

describe('chatTexts', () => {
  it('should keep the Kyrgyz catalog in step with the Russian one', () => {
    expect(Object.keys(ky).sort()).toEqual(Object.keys(ru).sort());
  });

  it('should pick the catalog by the employee language', () => {
    expect(chatTexts('ky').PREVIEW_PHOTO).toBe(ky.PREVIEW_PHOTO);
    expect(chatTexts('ru').PREVIEW_PHOTO).toBe(ru.PREVIEW_PHOTO);
  });

  it('should speak Russian when the stored language is unknown or missing', () => {
    expect(chatTexts('de').OPEN_BUTTON).toBe(ru.OPEN_BUTTON);
    expect(chatTexts(null).OPEN_BUTTON).toBe(ru.OPEN_BUTTON);
  });

  it('should name the author cabinet only when the author sits somewhere', () => {
    expect(ru.messageLine('Асель', '3', 'Привет')).toBe(
      'Асель (каб. 3): Привет',
    );
    expect(ru.messageLine('Асель', null, 'Привет')).toBe('Асель: Привет');
  });
});
