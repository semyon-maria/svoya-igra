import { useCallback, useEffect, useRef, useState } from 'react';
import type { GamePack } from '../../shared/types';
import { loadLocalPack, saveLocalPack } from '../lib/localPack';
import { importPackFile } from '../lib/siq';

export function usePackLibrary() {
  const [customPack, setCustomPack] = useState<GamePack | null>(null);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState('');
  const importStarted = useRef(false);

  useEffect(() => {
    let active = true;
    void loadLocalPack()
      .then((pack) => { if (active && !importStarted.current) setCustomPack(pack); })
      .catch(() => { if (active) setImportError('Не удалось прочитать сохранённый пакет'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const importPack = useCallback(async (file?: File): Promise<GamePack | null> => {
    if (!file) return null;
    importStarted.current = true;
    setImporting(true);
    setImportError('');
    try {
      const pack = await importPackFile(new Uint8Array(await file.arrayBuffer()));
      setCustomPack(pack);
      await saveLocalPack(pack).catch(() => false);
      return pack;
    } catch (reason) {
      setImportError(reason instanceof Error ? reason.message : 'Не удалось прочитать пакет');
      return null;
    } finally {
      setImporting(false);
    }
  }, []);

  return { customPack, loading, importing, importError, importPack };
}
