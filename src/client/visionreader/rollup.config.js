import resolve from "@rollup/plugin-node-resolve";

const VisionReaderModule = {
	treeshake: {
		moduleSideEffects: false,
		propertyReadSideEffects: false
	},
	input: "cgi/visionreader/visionreader.js",
	output: {
		file: "www/dist/visionreader.bundle.js",
		format: "es",
		sourcemap: true
	},
	plugins: [
		resolve({
			modulesOnly: true
		})
	]
};

export default VisionReaderModule;
