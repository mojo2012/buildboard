import type { CheckboxField } from "#app/types/config/CheckboxField.ts";
import type { NumberField } from "#app/types/config/NumberField.ts";
import type { SelectField } from "#app/types/config/SelectField.ts";
import type { TextField } from "#app/types/config/TextField.ts";

export type ConfigField = TextField | CheckboxField | NumberField | SelectField;
