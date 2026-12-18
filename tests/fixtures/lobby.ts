import { createGame } from '../../shared/game';
import { demoPack } from '../../shared/demoPack';
import { defaultFeatures } from '../../shared/types';

export function makeLobby() {
  const state = createGame(demoPack, ['friend', 'second'], defaultFeatures, 42, 'host');
  state.players[0]!.name = 'Алекс';
  state.players[1]!.name = 'Мария';
  return state;
}
