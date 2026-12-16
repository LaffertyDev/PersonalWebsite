export interface IRange {
	max: number;
	min: number;
}

export function clampNumber(value: unknown, range: IRange, fallback: number): number {
	const parsed = typeof value === "number" ? value : Number.parseFloat(String(value));
	return Number.isFinite(parsed) ? Math.min(range.max, Math.max(range.min, parsed)) : fallback;
}

export function clampInt(value: unknown, range: IRange, fallback: number): number {
	return Math.round(clampNumber(value, range, fallback));
}
