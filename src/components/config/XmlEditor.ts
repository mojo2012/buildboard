import { parseConfigXml } from "#app/config/xml.ts";
import { AbstractComponent } from "#app/types/AbstractComponent.ts";
import { errorMessage } from "#app/utils/errors.ts";
import { Component, toNative, VModel } from "vue-facing-decorator";

@Component({})
class XmlEditor extends AbstractComponent {
	@VModel({ type: String, required: true })
	public xml!: string;

	public get parseError(): string | null {
		try {
			parseConfigXml(this.xml);
			return null;
		} catch (err) {
			return errorMessage(err);
		}
	}
}

export default toNative(XmlEditor);
