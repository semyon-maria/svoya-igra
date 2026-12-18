import type { Icon } from '../icons';
import { Switch } from './ui/switch';

interface FeatureToggleProps {
  id: string;
  title: string;
  description: string;
  detail: string;
  icon: Icon;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export function FeatureToggle({ id, title, description, detail, icon: Icon, checked, onChange }: FeatureToggleProps) {
  return (
    <div className={`feature-toggle ${checked ? 'is-enabled' : ''}`}>
      <span className="feature-icon"><Icon /></span>
      <div className="feature-copy">
        <label htmlFor={`feature-${id}`}>{title}</label>
        <p>{description}</p>
        <span>{detail}</span>
      </div>
      <Switch
        id={`feature-${id}`}
        aria-label={title}
        checked={checked}
        onCheckedChange={onChange}
        className="feature-switch"
      />
    </div>
  );
}
