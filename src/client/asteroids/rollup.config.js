import resolve from "@rollup/plugin-node-resolve";

const AsteroidsModule = {
	treeshake: {
		moduleSideEffects: false,
		propertyReadSideEffects: false
	},
	input: "cgi/asteroids/asteroids.js",
	output: {
		file: "www/dist/asteroids.bundle.js",
		format: "es",
		sourcemap: true
	},
	plugins: [
		resolve({
			modulesOnly: true
		})
	]
};

export default AsteroidsModule;
