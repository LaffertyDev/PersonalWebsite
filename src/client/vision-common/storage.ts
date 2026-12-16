// localStorage that never throws: losing saved settings is acceptable, breaking the page is not.

export function loadStored(key: string): string | null {
	try {
		return window.localStorage.getItem(key);
	} catch {
		return null;
	}
}

export function loadStoredObject(key: string): Record<string, unknown> {
	try {
		const parsed: unknown = JSON.parse(loadStored(key) ?? "{}");
		return typeof parsed === "object" && parsed !== null ? parsed as Record<string, unknown> : {};
	} catch {
		return {};
	}
}

export function saveStored(key: string, value: string): void {
	try {
		window.localStorage.setItem(key, value);
	} catch {
		// Storage full or unavailable (private mode).
	}
}
