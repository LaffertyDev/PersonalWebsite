import resolve from "@rollup/plugin-node-resolve";

const Worth4DotModule = {
	treeshake: {
		moduleSideEffects: false,
		propertyReadSideEffects: false
	},
	input: "cgi/worth4dot/worth4dot.js",
	output: {
		file: "www/dist/worth4dot.bundle.js",
		format: "es",
		sourcemap: true
	},
	plugins: [
		resolve({
			modulesOnly: true
		})
	]
};

export default Worth4DotModule;
