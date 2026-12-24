import Dialog from './Dialog';
import { useId } from 'react';
import Icon from './Icon';
import { install, isInstalled, isIOS, useCanInstall } from '../utils/install';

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

function InstallOption({ pt }) {
  const canInstall = useCanInstall();
  if (isInstalled()) return null;
  return <div>
    <p className="field-label">{pt ? 'Aplicação no telemóvel' : 'Phone app'}</p>
    {canInstall
      ? <button type="button" className="btn btn--block" onClick={install}><Icon name="phone" size={18} />{pt ? 'Instalar o Match Finder' : 'Install Match Finder'}</button>
      : <p className="muted settings-help">{isIOS()
        ? (pt ? 'No Safari, toque em Partilhar e depois em "Adicionar ao ecrã principal".' : 'In Safari, tap Share, then "Add to Home Screen".')
        : (pt ? 'No menu do Chrome (⋮), toque em "Adicionar ao ecrã principal".' : 'In the Chrome menu (⋮), tap "Add to Home screen".')}</p>}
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
      <InstallOption pt={pt} />
      <button type="button" className="btn btn--primary btn--block" onClick={onClose}>{pt ? 'Pronto' : 'Done'}</button>
    </Dialog>
  );
}
