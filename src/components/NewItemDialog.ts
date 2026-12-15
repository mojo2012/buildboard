import SelectInput from "#app/components/SelectInput.vue";
import { AbstractComponent } from "#app/types/AbstractComponent.ts";
import type { CheckResult } from "#app/types/composables/CheckResult.ts";
import type { NewItemSelectOption } from "#app/types/composables/NewItemSelectOption.ts";
import type { NewItemStep } from "#app/types/composables/NewItemStep.ts";
import type { NewItemTypeOption } from "#app/types/composables/NewItemTypeOption.ts";
import type { NewItemKind } from "#app/types/config/NewItemKind.ts";
import type { NewItemType } from "#app/types/config/NewItemType.ts";
import { Component, Prop, Ref, toNative, VModel } from "vue-facing-decorator";

/**
 * Assistant for creating a new item (type, then repository/name/folder, then a review),
 * shown as a modal dialog above the current page. Generic: the app shell owns the form
 * (useNewItemForm) and passes its state in as props/models; choosing a type, checking
 * the repository, creating the item and closing are events.
 */
@Component({
	components: { SelectInput },
	emits: ["close", "chooseType", "goTo", "checkAccess", "repositoryBlur", "nameInput", "credentialsInput", "create"],
})
class NewItemDialog extends AbstractComponent {
	@Prop({ type: String, required: true })
	public step!: NewItemStep;

	@Prop({ type: String, required: true })
	public kind!: NewItemKind;

	@Prop({ type: Object, required: true })
	public itemType!: Pick<NewItemType, "label" | "description" | "usesBranch" | "usesScriptPath">;

	@Prop({ type: Array, required: true })
	public types!: NewItemTypeOption[];

	/** The folder is fixed (opened for that folder): shown, but can't be changed */
	@Prop({ type: Boolean })
	public parentLocked?: boolean;

	@Prop({ type: Array, required: true })
	public folderOptions!: NewItemSelectOption[];

	/** The chosen folder as shown in the review */
	@Prop({ type: String, required: true })
	public parentLabel!: string;

	/** Repository of the chosen type: required, optional or not applicable */
	@Prop({ type: String, required: true })
	public repository!: NewItemType["repository"];

	@Prop({ type: Boolean, required: true })
	public usesRepository!: boolean;

	@Prop({ type: Boolean, required: true })
	public hasRepository!: boolean;

	@Prop({ type: Array, required: true })
	public repositorySuggestions!: string[];

	@Prop({ type: Boolean, required: true })
	public repositoryLoading!: boolean;

	@Prop({ type: [String, null], required: true })
	public repositoryError!: string | null;

	/** SSH URL offered instead of the entered HTTPS URL, if any */
	@Prop({ type: [String, null], required: true })
	public sshUrlSuggestion!: string | null;

	/** Result of checking whether Jenkins can read the repository */
	@Prop({ type: [Object, null], required: true })
	public accessCheck!: CheckResult | null;

	@Prop({ type: Array, required: true })
	public credentialOptions!: NewItemSelectOption[];

	@Prop({ type: Boolean, required: true })
	public credentialsLoading!: boolean;

	@Prop({ type: [String, null], required: true })
	public credentialsError!: string | null;

	/** Message shown below the name field */
	@Prop({ type: [String, null], required: true })
	public nameMessage!: string | null;

	/** The name still is the one suggested from the repository */
	@Prop({ type: Boolean, required: true })
	public nameSuggested!: boolean;

	@Prop({ type: Boolean, required: true })
	public detailsValid!: boolean;

	/** Why "Next" is disabled on the details step */
	@Prop({ type: [String, null], required: true })
	public detailsHint!: string | null;

	@Prop({ type: String, required: true })
	public configXml!: string;

	@Prop({ type: Boolean, required: true })
	public isCreating!: boolean;

	@Prop({ type: [String, null], required: true })
	public createError!: string | null;

	@VModel({ name: "name", type: String, required: true })
	public nameModel!: string;

	@VModel({ name: "parent", type: String, required: true })
	public parentModel!: string;

	@VModel({ name: "description", type: String, required: true })
	public descriptionModel!: string;

	@VModel({ name: "repositoryUrl", type: String, required: true })
	public repositoryUrlModel!: string;

	@VModel({ name: "credentialsId", type: String, required: true })
	public credentialsIdModel!: string;

	@VModel({ name: "scriptPath", type: String, required: true })
	public scriptPathModel!: string;

	@VModel({ name: "branch", type: String, required: true })
	public branchModel!: string;

	@VModel({ name: "periodicScan", type: Boolean, required: true })
	public periodicScanModel!: boolean;

	@VModel({ name: "scanAfterCreate", type: Boolean, required: true })
	public scanAfterCreateModel!: boolean;

	public readonly steps: Array<{ id: NewItemStep; label: string }> = [
		{ id: "type", label: "Type" },
		{ id: "details", label: "Details" },
		{ id: "review", label: "Review" },
	];

	@Ref("dialog")
	private dialogElement?: HTMLDialogElement;

	public get stepIndex(): number {
		return this.steps.findIndex((s) => s.id === this.step);
	}

	public override async mounted(): Promise<void> {
		this.dialogElement?.showModal();
	}

	/** Closing is blocked while the item is being created */
	public close(): void {
		if (!this.isCreating) this.$emit("close");
	}

	/** Takes over the offered SSH URL instead of the entered HTTPS URL */
	public useSshUrl(): void {
		if (this.sshUrlSuggestion) this.repositoryUrlModel = this.sshUrlSuggestion;
	}

	/** Escape key: the native dialog would close itself, the parent decides instead */
	public onCancel(event: Event): void {
		event.preventDefault();
		this.close();
	}
}

export default toNative(NewItemDialog);
