import ClockModule from "./src/client/components/clock/rollup.config.js";
import TimeDistanceModule from "./src/client/timedistance/rollup.config.js";
import VisionBlocksModule from "./src/client/visionblocks/rollup.config.js";
import VisionReaderModule from "./src/client/visionreader/rollup.config.js";
import AsteroidsModule from "./src/client/asteroids/rollup.config.js";
import Worth4DotModule from "./src/client/worth4dot/rollup.config.js";
import WorldbuilderModule from "./src/client/worldbuilder/rollup.config.js";

export default [
	WorldbuilderModule,
	TimeDistanceModule,
	ClockModule,
	VisionBlocksModule,
	VisionReaderModule,
	Worth4DotModule,
	AsteroidsModule
];
