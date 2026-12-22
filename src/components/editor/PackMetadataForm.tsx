import { ChevronRight } from '../../icons';
import type { GamePack, PackMetadata } from '../../../shared/types';
import { emptyMetadata } from '../../lib/packMetadata';

export function PackMetadataForm({ pack, onChange }: { pack: GamePack; onChange: (updater: (draft: GamePack) => void) => void }) {
  const metadata = pack.metadata ?? emptyMetadata;
  const update = (changes: Partial<PackMetadata>) => onChange((draft) => { draft.metadata = { ...emptyMetadata, ...draft.metadata, ...changes }; });
  return <details className="pack-settings">
    <summary><span>Параметры пакета</span><small>Название, автор, сложность и теги</small><ChevronRight /></summary>
    <div className="pack-fields metadata-fields">
      <label>Название пакета<input value={pack.title} maxLength={200} onChange={(event) => onChange((draft) => { draft.title = event.target.value; })} /></label>
      <label>Автор<input value={metadata.author} maxLength={200} placeholder="Имя или команда" onChange={(event) => update({ author: event.target.value })} /></label>
      <label className="metadata-wide">Описание<input value={pack.description} maxLength={2000} onChange={(event) => onChange((draft) => { draft.description = event.target.value; })} /></label>
      <label>Дата создания<input type="date" value={metadata.createdAt.slice(0, 10)} onChange={(event) => update({ createdAt: event.target.value })} /></label>
      <label>Язык<select value={metadata.language} onChange={(event) => update({ language: event.target.value })}><option>Русский</option><option>English</option><option>Другой</option></select></label>
      <label>Сложность<select value={metadata.difficulty} onChange={(event) => update({ difficulty: Number(event.target.value) })}>{Array.from({ length: 10 }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1} / 10</option>)}</select></label>
      <label>Возраст<select value={metadata.restriction} onChange={(event) => update({ restriction: event.target.value })}><option>0+</option><option>6+</option><option>12+</option><option>16+</option><option>18+</option></select></label>
      <label className="metadata-wide">Теги <small>через запятую, до 20 тегов по 40 символов</small><input value={metadata.tags.join(', ')} maxLength={1000} placeholder="кино, история, для компании" onChange={(event) => update({ tags: event.target.value.split(',').map((tag) => tag.trim().slice(0, 40)).filter(Boolean).slice(0, 20) })} /></label>
      <label className="metadata-reviewed"><input type="checkbox" checked={metadata.reviewed} onChange={(event) => update({ reviewed: event.target.checked })} /><span>Пакет проверен и готов к игре</span></label>
    </div>
  </details>;
}
