import resolve from "@rollup/plugin-node-resolve";

// Each vision therapy tool has two pages, each with its own bundle: the settings page and the exercise itself.
export function visionBundles(tool) {
	return ["configure", "exercise"].map((page) => ({
		treeshake: {
			moduleSideEffects: false,
			propertyReadSideEffects: false
		},
		input: `cgi/${tool}/${page}.js`,
		output: {
			file: `www/dist/${tool}.${page}.bundle.js`,
			format: "es",
			sourcemap: true
		},
		plugins: [
			resolve({
				modulesOnly: true
			})
		]
	}));
}
