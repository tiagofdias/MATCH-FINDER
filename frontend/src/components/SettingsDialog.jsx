import Dialog from './Dialog';
import { useId } from 'react';

function Options({ label, value, options, onChange }) {
  const id = useId();
  return <div>
    <p className="field-label" id={id}>{label}</p>
    <div className="option-grid settings-options" role="group" aria-labelledby={id}>
      {options.map(o => <button key={o.value} type="button" className="btn settings-option" aria-pressed={value === o.value} onClick={() => onChange(o.value)}
        style={o.style}>{o.label}</button>)}
    </div>
  </div>;
}

export default function SettingsDialog({ open, onClose, settings, onChange }) {
  const pt = settings.lang === 'pt';
  return (
    <Dialog open={open} onClose={onClose} title={pt ? 'Definições' : 'Settings'} closeLabel={pt ? 'Fechar' : 'Close'}>
      <Options label={pt ? 'Tamanho do texto' : 'Text size'} value={settings.textSize} onChange={v => onChange({ textSize: v })} options={[
        { value: 'normal', label: pt ? 'Normal' : 'Normal', style: { fontSize: '.9rem' } },
        { value: 'large', label: pt ? 'Grande' : 'Large', style: { fontSize: '1rem' } },
        { value: 'xlarge', label: pt ? 'Muito grande' : 'Very large', style: { fontSize: '1.12rem' } },
      ]} />
      <Options label={pt ? 'Língua' : 'Language'} value={settings.lang} onChange={v => onChange({ lang: v })} options={[
        { value: 'pt', label: 'Português' },
        { value: 'en', label: 'English' },
      ]} />
      <button type="button" className="btn btn--primary btn--block" onClick={onClose}>{pt ? 'Pronto' : 'Done'}</button>
    </Dialog>
  );
}
