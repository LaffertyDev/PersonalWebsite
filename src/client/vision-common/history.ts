// A record of past sessions, kept in localStorage. The exercise page records them, and the settings page shows them
// as a table in the vision-history partial.

import { loadStored, saveStored } from "./storage";
import { formatDuration } from "./timer";

export type SessionStats = Record<string, string | number>;

export interface ISessionSummary {
	durationMs: number;
	stats: SessionStats;
}

interface ISession extends ISessionSummary {
	startedAt: number;
}

// The activity's own columns, after Date, Time and Duration.
export interface IHistoryColumn {
	key: string;
	label: string;
}

const MAX_SESSIONS = 200;
// Starting and leaving straight away isn't a session.
const MIN_DURATION_MS = 1000;

function loadSessions(key: string): ISession[] {
	try {
		const parsed: unknown = JSON.parse(loadStored(key) ?? "[]");
		return Array.isArray(parsed)
			? parsed.filter((item): item is ISession =>
				typeof item?.startedAt === "number" && typeof item?.durationMs === "number" && typeof item?.stats === "object")
			: [];
	} catch {
		return [];
	}
}

function cell(tag: "td" | "th", text: string): HTMLElement {
	const element = document.createElement(tag);
	element.textContent = text;
	return element;
}

// Tracks the session in progress and records it once it ends. Ending twice records once, so every way out of an
// activity (finishing, restarting, leaving, closing the page) can simply call end().
export class SessionHistory {
	private readonly columns: readonly IHistoryColumn[];
	private current: { startedAt: number; summary: () => ISessionSummary } | null = null;
	private readonly storageKey: string;

	public constructor(activity: string, columns: readonly IHistoryColumn[]) {
		this.storageKey = `${activity}.history.v1`;
		this.columns = columns;
		window.addEventListener("pagehide", () => this.end());
		this.render();
	}

	// Starts a new session, ending any still open. summary() is asked for the totals when it ends.
	public begin(summary: () => ISessionSummary): void {
		this.end();
		this.current = { startedAt: Date.now(), summary };
	}

	public end(): void {
		if (!this.current) {
			return;
		}
		const { startedAt, summary } = this.current;
		this.current = null;
		const totals = summary();
		if (totals.durationMs < MIN_DURATION_MS) {
			return;
		}

		const sessions = [{ ...totals, startedAt }, ...loadSessions(this.storageKey)].slice(0, MAX_SESSIONS);
		saveStored(this.storageKey, JSON.stringify(sessions));
		this.render();
	}

	private render(): void {
		const container = document.getElementById("vb-history");
		if (!container) {
			return;
		}
		const sessions = loadSessions(this.storageKey);
		if (sessions.length === 0) {
			container.textContent = "No sessions yet.";
			return;
		}

		const table = document.createElement("table");
		const head = document.createElement("tr");
		head.append(...["Date", "Time", "Duration", ...this.columns.map((column) => column.label)].map((label) => cell("th", label)));
		table.createTHead().append(head);

		const body = table.createTBody();
		for (const session of sessions) {
			const started = new Date(session.startedAt);
			const row = body.insertRow();
			row.append(
				cell("td", started.toLocaleDateString()),
				cell("td", started.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })),
				cell("td", formatDuration(session.durationMs)),
				...this.columns.map((column) => cell("td", String(session.stats[column.key] ?? ""))),
			);
		}
		container.replaceChildren(table);
	}
}
