export function el<T extends HTMLElement>(id: string): T {
	const found = document.getElementById(id);
	if (!found) {
		throw new Error(`missing #${id}`);
	}
	return found as T;
}
