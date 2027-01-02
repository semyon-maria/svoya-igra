import { ChevronRight, Crown, Radio, ShieldCheck, TimerReset } from '../icons';
import type { RoomSettings } from '../../shared/types';

interface Props {
  settings: RoomSettings;
  onChange: (settings: RoomSettings) => void;
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return <div className="classic-setting"><span><b>{label}</b><small>{hint}</small></span><button type="button" role="switch" aria-label={label} aria-checked={checked} className={`mini-switch ${checked ? 'is-on' : ''}`} onClick={() => onChange(!checked)}><i /></button></div>;
}

function Choice({ label, value, options, onChange }: { label: string; value: number | string; options: Array<[string | number, string]>; onChange: (value: string) => void }) {
  return <label className="classic-choice"><span>{label}</span><select value={value} onChange={(event) => onChange(event.target.value)}>{options.map(([option, text]) => <option key={option} value={option}>{text}</option>)}</select></label>;
}

export function RoomSettingsPanel({ settings, onChange }: Props) {
  const set = <K extends keyof RoomSettings>(key: K, value: RoomSettings[K]) => onChange({ ...settings, [key]: value });
  return <section className="room-settings" aria-labelledby="classic-settings-title">
    <div className="room-settings-heading"><div><span>02 — КЛАССИЧЕСКИЕ ПРАВИЛА</span><h2 id="classic-settings-title">Темп и управление</h2></div><TimerReset /></div>
    <details open>
      <summary><TimerReset /><span>Чтение и сигнал</span><ChevronRight /></summary>
      <div className="classic-settings-body">
        <Choice label="Скорость чтения" value={settings.readingSpeed} options={[[10, 'Медленно'], [20, 'Обычная'], [35, 'Быстро'], [60, 'Очень быстро']]} onChange={(value) => set('readingSpeed', Number(value))} />
        <Choice label="Время на сигнал" value={settings.buzzSeconds} options={[[5, '5 секунд'], [10, '10 секунд'], [15, '15 секунд'], [20, '20 секунд'], [30, '30 секунд']]} onChange={(value) => set('buzzSeconds', Number(value))} />
        <Toggle label="Запрет фальстарта" hint="Сигнал доступен только после чтения" checked={settings.falseStarts} onChange={(value) => set('falseStarts', value)} />
        {!settings.falseStarts && <><Toggle label="Текст появляется постепенно" hint="Вопрос раскрывается во время чтения" checked={settings.partialText} onChange={(value) => set('partialText', value)} /><Toggle label="Изображение проявляется" hint="Картинка открывается постепенно" checked={settings.partialImages} onChange={(value) => set('partialImages', value)} /></>}
        <Choice label="Кто получает ответ" value={settings.buzzMode} options={[['first', 'Первый сигнал'], ['randomEarly', 'Случайный из первых']]} onChange={(value) => set('buzzMode', value as RoomSettings['buzzMode'])} />
      </div>
    </details>
    <details>
      <summary><Radio /><span>Ход игры</span><ChevronRight /></summary>
      <div className="classic-settings-body">
        <Toggle label="Устная игра" hint="Отвечайте вслух; текстовый ввод останется только в блице" checked={settings.oralGame} onChange={(value) => set('oralGame', value)} />
        <Toggle label="Игроки выбирают вопросы" hint="Иначе табло управляет только ведущий" checked={settings.allowPlayerSelection} onChange={(value) => set('allowPlayerSelection', value)} />
        <Toggle label="Ручной переход" hint="Иначе табло откроется автоматически по таймеру" checked={settings.manualAdvance} onChange={(value) => set('manualAdvance', value)} />
        {!settings.manualAdvance && <Choice label="Возврат к табло" value={settings.revealSeconds ?? 10} options={[[3, '3 секунды'], [5, '5 секунд'], [10, '10 секунд'], [15, '15 секунд'], [20, '20 секунд'], [30, '30 секунд']]} onChange={(value) => set('revealSeconds', Number(value))} />}
        <Toggle label="Все вопросы финала" hint="Проиграть весь финальный раунд" checked={settings.playAllFinal} onChange={(value) => set('playAllFinal', value)} />
        <Toggle label="Все в финале" hint="Разрешить ответы при любом счёте" checked={settings.allPlayersFinal} onChange={(value) => set('allPlayersFinal', value)} />
        <Toggle label="Скорость в блице" hint="Учитывать время письменного ответа" checked={settings.separateBlitzVerdicts} onChange={(value) => set('separateBlitzVerdicts', value)} />
      </div>
    </details>
    <details>
      <summary><ShieldCheck /><span>Штрафы и особые вопросы</span><ChevronRight /></summary>
      <div className="classic-settings-body">
        <Toggle label="Штраф за обычный вопрос" hint="Снимать стоимость за ошибку" checked={settings.normalPenalty} onChange={(value) => set('normalPenalty', value)} />
        <Toggle label="Штраф за кота" hint="Снимать повышенную стоимость" checked={settings.catPenalty} onChange={(value) => set('catPenalty', value)} />
        <Toggle label="Штраф за аукцион" hint="Снимать ставку за ошибку" checked={settings.auctionPenalty} onChange={(value) => set('auctionPenalty', value)} />
        <Choice label="Стоимость кота" value={settings.catMultiplier} options={[[1, '× 1'], [2, '× 2'], [3, '× 3'], [4, '× 4'], [5, '× 5']]} onChange={(value) => set('catMultiplier', Number(value))} />
        <Choice label="Цена звука в зале смеха" value={settings.prankCost ?? 50} options={[[0, 'Бесплатно'], [25, '25 очков'], [50, '50 очков'], [100, '100 очков'], [200, '200 очков'], [500, '500 очков']]} onChange={(value) => set('prankCost', Number(value))} />
      </div>
    </details>
    <details>
      <summary><Crown /><span>Ведущий и споры</span><ChevronRight /></summary>
      <div className="classic-settings-body">
        <Toggle label="Показывать ответ ведущему" hint="Правильный ответ виден до вердикта" checked={settings.showHostAnswers} onChange={(value) => set('showHostAnswers', value)} />
        <Toggle label="Апелляции" hint="Игроки могут оспорить вердикт" checked={settings.appeals} onChange={(value) => set('appeals', value)} />
      </div>
    </details>
  </section>;
}
