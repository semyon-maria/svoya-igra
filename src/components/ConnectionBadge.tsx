import { LoaderCircle, Wifi, WifiOff } from '../icons';
import type { ConnectionStatus } from '../client/roomClient';

const labels = { online: 'В сети', connecting: 'Подключение', reconnecting: 'Переподключение', offline: 'Не в сети' };

export function ConnectionBadge({ status }: { status: ConnectionStatus }) {
  return (
    <span className={`connection-badge is-${status}`} role="status">
      {status === 'connecting' || status === 'reconnecting'
        ? <LoaderCircle className="spin" />
        : status === 'online' ? <Wifi /> : <WifiOff />}
      {labels[status]}
    </span>
  );
}
