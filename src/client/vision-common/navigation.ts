// Moving between a tool's settings page and its exercise page.
//
// Browsers keep recent pages in memory and show them again, scripts and all, on Back and Forward. A page shown
// that way still holds the settings it had when it was left, so it has to catch up with anything saved since.

export function onShownAgain(callback: () => void): void {
	window.addEventListener("pageshow", (event) => {
		if (event.persisted) {
			callback();
		}
	});
}

function folder(pathname: string): string {
	return pathname.slice(0, pathname.lastIndexOf("/") + 1);
}

// Goes back when the previous page is the one being left for, so back-and-forth doesn't pile up copies of the
// settings page in the history. Otherwise opens it.
export function leaveFor(url: string): void {
	const target = new URL(url, window.location.href);
	const from = document.referrer ? new URL(document.referrer) : null;
	const cameFromTarget = from !== null && from.origin === target.origin && folder(from.pathname) === folder(target.pathname)
		&& from.pathname !== window.location.pathname;
	if (cameFromTarget && window.history.length > 1) {
		window.history.back();
	} else {
		window.location.assign(target.href);
	}
}
