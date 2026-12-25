// The random dot stereogram settings page, built by the shared settingsPage.ts.

import { DEFAULT_SETTINGS, EXERCISE_URL, HISTORY_ACTIVITY, HISTORY_COLUMNS, loadSettings, NUMBER_FIELDS, sanitizeSettings, saveSettings } from "./settings";
import { setupSettingsPage } from "./settingsPage";

setupSettingsPage({
	defaults: DEFAULT_SETTINGS,
	exerciseUrl: EXERCISE_URL,
	historyActivity: HISTORY_ACTIVITY,
	historyColumns: HISTORY_COLUMNS,
	load: loadSettings,
	numberFields: NUMBER_FIELDS,
	// The exercise starts flat, so the example shows a little depth to give the idea.
	previewShift: () => 3,
	sanitize: sanitizeSettings,
	save: saveSettings,
});
