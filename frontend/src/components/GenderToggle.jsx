/**
 * GenderToggle — compact Masculino / Feminino segmented control.
 * Renders nothing when the data only has one gender.
 */
import { genderLabel } from '../utils/translate';

export default function GenderToggle({ genders, active, onSelect, lang = 'pt' }) {
  if (!genders || genders.length < 2) return null;

  return (
    <div className="mf-gender" role="group" aria-label={lang === 'pt' ? 'Género' : 'Gender'}>
      {genders.map((g) => (
        <button
          key={g}
          type="button"
          className={`mf-gender__btn ${g === active ? 'mf-gender__btn--active' : ''}`}
          onClick={() => onSelect(g)}
          aria-pressed={g === active}
        >
          {genderLabel(g, lang)}
        </button>
      ))}
    </div>
  );
}
