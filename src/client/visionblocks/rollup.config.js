import resolve from "@rollup/plugin-node-resolve";

const VisionBlocksModule = {
	treeshake: {
		moduleSideEffects: false,
		propertyReadSideEffects: false
	},
	input: "cgi/visionblocks/visionblocks.js",
	output: {
		file: "www/dist/visionblocks.bundle.js",
		format: "es",
		sourcemap: true
	},
	plugins: [
		resolve({
			modulesOnly: true
		})
	]
};

export default VisionBlocksModule;
