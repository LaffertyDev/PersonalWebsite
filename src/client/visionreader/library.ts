// The Federalist Papers, from the Library of Congress (https://guides.loc.gov/federalist-papers/full-text).
// Each paper is its own static file, so only the chosen one is downloaded.

const BASE = "/content/federalist";

export interface IPaper {
	author: string;
	number: number;
	title: string;
}

async function get(path: string): Promise<Response> {
	const response = await fetch(`${BASE}/${path}`);
	if (!response.ok) {
		throw new Error(`${path}: HTTP ${response.status}`);
	}
	return response;
}

export async function loadIndex(): Promise<IPaper[]> {
	return await (await get("index.json")).json() as IPaper[];
}

export async function loadPaper(paperNumber: string): Promise<string> {
	return (await get(`${paperNumber}.txt`)).text();
}

export function paperLabel(paper: IPaper): string {
	return `No. ${paper.number}: ${paper.title} (${paper.author})`;
}
