/**
 * The Android app uses the website's own translations. This copies them from translate.js into the app.
 * Run after changing COUNTRIES or COMP_RULES: node scripts/export_app_data.js
 * test_app_data.js fails when the copy is out of date.
 */
import fs from 'fs';
import { fileURLToPath } from 'url';
import { COUNTRIES, COMP_RULES } from '../frontend/src/utils/translate.js';

export const APP_DATA = fileURLToPath(new URL('../android/app/src/main/assets/translations.json', import.meta.url));
export const appData = () => `${JSON.stringify({ countries: COUNTRIES, competitions: COMP_RULES }, null, 1)}\n`;

if (process.argv[1] === fileURLToPath(import.meta.url)) fs.writeFileSync(APP_DATA, appData());
