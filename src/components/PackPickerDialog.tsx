import { useEffect, useRef, useState } from 'react';
import { X } from '../icons';
import type { GamePack } from '../../shared/types';
import { usePackLibrary } from '../client/usePackLibrary';
import { PackChoice } from './PackChoice';

interface PackPickerDialogProps {
  currentPack: GamePack;
  onSelect: (pack: GamePack) => Promise<void>;
  onClose: () => void;
}

export function PackPickerDialog({ currentPack, onSelect, onClose }: PackPickerDialogProps) {
  const { customPack, loading, importing, importError, importPack } = usePackLibrary();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButton.current?.focus();
    const handleKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKey);
      previousFocus?.focus();
    };
  }, [onClose]);

  const selectPack = async (pack: GamePack) => {
    if (pack.id === currentPack.id) return onClose();
    setSaving(true);
    setError('');
    try {
      await onSelect(pack);
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось сменить пакет');
    } finally {
      setSaving(false);
    }
  };

  const importAndSelect = async (file?: File) => {
    const pack = await importPack(file);
    if (pack) await selectPack(pack);
  };

  return <div className="pack-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="pack-dialog" role="dialog" aria-modal="true" aria-label="Выбор пакета вопросов">
      <div className="pack-dialog-heading">
        <div><span>ПЕРЕД НАЧАЛОМ ИГРЫ</span><h2>Что будем играть?</h2><p>Новый пакет сразу появится у всех участников комнаты.</p></div>
        <button ref={closeButton} type="button" className="pack-dialog-close" aria-label="Закрыть выбор пакета" onClick={onClose}><X /></button>
      </div>
      <PackChoice
        selectedId={currentPack.id}
        customPack={customPack}
        loading={loading}
        importing={importing}
        disabled={saving}
        error={error || importError}
        onSelect={(pack) => void selectPack(pack)}
        onImport={(file) => void importAndSelect(file)}
      />
      {saving && <p className="pack-saving" role="status">Применяем пакет для всей комнаты…</p>}
    </section>
  </div>;
}
