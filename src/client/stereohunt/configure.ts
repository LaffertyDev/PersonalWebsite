// The Hunt settings page, built by the stereogram's shared settingsPage.ts.

import { setupSettingsPage } from "../stereogram/settingsPage";
import { DEFAULT_SETTINGS, EXERCISE_URL, HISTORY_ACTIVITY, HISTORY_COLUMNS, loadSettings, NUMBER_FIELDS, sanitizeSettings, saveSettings } from "./settings";

setupSettingsPage({
	defaults: DEFAULT_SETTINGS,
	exerciseUrl: EXERCISE_URL,
	historyActivity: HISTORY_ACTIVITY,
	historyColumns: HISTORY_COLUMNS,
	load: loadSettings,
	numberFields: NUMBER_FIELDS,
	previewShift: (settings) => settings.shift,
	sanitize: sanitizeSettings,
	save: saveSettings,
});
