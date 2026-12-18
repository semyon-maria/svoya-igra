import { describe, expect, it } from 'vitest';
import { parseClientCommand, parseRoomCreate } from '../shared/protocol';
import { defaultFeatures } from '../shared/types';
import { demoPack } from '../shared/demoPack';

describe('сетевой протокол', () => {
  it('принимает корректную команду ответа', () => {
    const command = parseClientCommand({
      roomId: 'room-1', sessionToken: 'secret-token-123', actionId: 'buzz-1', expectedRevision: 4, type: 'buzz',
    });
    expect(command.type).toBe('buzz');
  });

  it('отклоняет команду без токена или с неизвестным типом', () => {
    expect(() => parseClientCommand({ roomId: 'room-1', actionId: 'x', type: 'buzz' })).toThrow();
    expect(() => parseClientCommand({ roomId: 'r', sessionToken: 's', actionId: 'x', type: 'admin' })).toThrow();
  });

  it('проверяет пакет и настройки при создании комнаты', () => {
    const input = parseRoomCreate({ name: '  Ведущий  ', pack: demoPack, features: { ...defaultFeatures, duel: true } });
    expect(input.name).toBe('Ведущий');
    expect(input.features.duel).toBe(true);
    expect(input.features.streak).toBe(false);
  });
});
