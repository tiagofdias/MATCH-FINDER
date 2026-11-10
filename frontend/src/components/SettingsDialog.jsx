import Dialog from './Dialog';

function Options({ label, value, options, onChange }) {
  const id = `opt-${label.replace(/\W+/g, '-')}`;
  return <div>
    <p className="panel__label" id={id}>{label}</p>
    <div className="option-grid" role="group" aria-labelledby={id}>
      {options.map(o => <button key={o.value} type="button" className="btn" aria-pressed={value === o.value} onClick={() => onChange(o.value)}
        style={o.style}>{o.label}</button>)}
    </div>
  </div>;
}

export default function SettingsDialog({ open, onClose, settings, onChange }) {
  const pt = settings.lang === 'pt';
  return (
    <Dialog open={open} onClose={onClose} title={pt ? 'Definições' : 'Settings'} closeLabel={pt ? 'Fechar' : 'Close'}>
      <Options label={pt ? 'Tamanho do texto' : 'Text size'} value={settings.textSize} onChange={v => onChange({ textSize: v })} options={[
        { value: 'normal', label: pt ? 'Normal' : 'Normal', style: { fontSize: '.95rem' } },
        { value: 'large', label: pt ? 'Grande' : 'Large', style: { fontSize: '1.1rem' } },
        { value: 'xlarge', label: pt ? 'Muito grande' : 'Very large', style: { fontSize: '1.25rem' } },
      ]} />
      <Options label={pt ? 'Cores' : 'Colours'} value={settings.theme} onChange={v => onChange({ theme: v })} options={[
        { value: 'auto', label: pt ? 'Como o aparelho' : 'Like my device' },
        { value: 'light', label: pt ? 'Claras' : 'Light' },
        { value: 'dark', label: pt ? 'Escuras' : 'Dark' },
      ]} />
      <Options label={pt ? 'Língua' : 'Language'} value={settings.lang} onChange={v => onChange({ lang: v })} options={[
        { value: 'pt', label: 'Português' },
        { value: 'en', label: 'English' },
      ]} />
      <button type="button" className="btn btn--primary btn--block" onClick={onClose}>{pt ? 'Pronto' : 'Done'}</button>
    </Dialog>
  );
}
