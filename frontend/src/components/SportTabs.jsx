/**
 * SportTabs — horizontal sport selector (deduplicated; gender is a separate toggle).
 */
import { sportLabel } from '../utils/translate';

export const SPORT_ICONS = {
  Futebol: '⚽',
  Futsal: '🥅',
  Basquetebol: '🏀',
  Andebol: '🤾',
  Hóquei: '🏑',
  'Hóquei no Gelo': '🏒',
  'Futebol Americano': '🏈',
  Voleibol: '🏐',
  Rugby: '🏉',
  'Futebol de Praia': '🏖️',
  UFC: '🥊',
  Ténis: '🎾',
  Padel: '🎾',
  Ciclismo: '🚴',
  Golfe: '⛳',
  Atletismo: '🏃',
  'Fórmula 1': '🏎️',
  MotoGP: '🏍️',
  Natação: '🏊',
  'E-Sports': '🎮',
  'Hóquei em Patins': '🏑',
  Motores: '🏎️',
  'Outras modalidades': '🏅',
};

export default function SportTabs({ sports, activeSport, onSelect, lang = 'pt' }) {
  return (
    <div className="mf-tabs" role="tablist" aria-label={lang === 'pt' ? 'Desportos' : 'Sports'}>
      {sports.map((sport) => {
        const isActive = sport === activeSport;
        return (
          <button
            key={sport}
            type="button"
            role="tab"
            aria-selected={isActive}
            className={`mf-tab ${isActive ? 'mf-tab--active' : ''}`}
            onClick={() => onSelect(sport)}
          >
            <span className="mf-tab__icon" aria-hidden="true">
              {SPORT_ICONS[sport] || '🏆'}
            </span>
            {sportLabel(sport, lang)}
          </button>
        );
      })}
    </div>
  );
}
