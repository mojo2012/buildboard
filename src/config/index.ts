import type { JenkinsItemType } from "#app/types/api/JenkinsItemType.ts";
import type { ConfigSchema } from "#app/types/config/ConfigSchema.ts";
import { multibranchSchema } from "#app/config/schemas/multibranch.ts";

/**
 * Config form schemas per item type. Types without a schema can still be
 * configured via the XML editor. To support a new type, add a schema in
 * schemas/ (reusing the sections from common.ts) and register it here.
 */
const configSchemas: Partial<Record<JenkinsItemType, ConfigSchema>> = {
	multibranch: multibranchSchema,
};

export function getConfigSchema(type: JenkinsItemType): ConfigSchema | undefined {
	return configSchemas[type];
}
