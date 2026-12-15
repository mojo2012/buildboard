import { HttpError } from "#app/exceptions/HttpError.ts";
import type { JenkinsApi } from "#app/api/JenkinsApi.ts";
import type { JenkinsCredential } from "#app/types/api/JenkinsCredential.ts";
import { notifyActivityChanged } from "#app/composables/useActivitySignal.ts";
import { listFolders, reloadItemTree } from "#app/composables/useItemTree.ts";
import { useKeyedCheck } from "#app/composables/useKeyedCheck.ts";
import type { CheckResult } from "#app/types/composables/CheckResult.ts";
import { useRepositorySuggestions } from "#app/composables/useRepositorySuggestions.ts";
import { buildNewItemXml, isRepositoryCredential, isSshCredential, isSshUrl, missingPlugin, newItemTypes, repositoryMode, suggestCredentials, validateItemName, validateRepositoryUrl } from "#app/config/newItem.ts";
import type { InstalledPlugins } from "#app/types/config/InstalledPlugins.ts";
import type { NewItemKind } from "#app/types/config/NewItemKind.ts";
import type { NewItemOptions } from "#app/types/config/NewItemOptions.ts";
import { errorMessage } from "#app/utils/errors.ts";
import { normalizeRepositoryUrl, repositoryName, toSshUrl } from "#app/utils/gitLinks.ts";
import { displayPath } from "#app/utils/itemNames.ts";
import { readStored, writeStored } from "#app/utils/storage.ts";
import { computed, ref, shallowRef, watch, type Ref } from "vue";
import type { NewItemStep } from "#app/types/composables/NewItemStep.ts";
import type { NewItemTypeOption } from "#app/types/composables/NewItemTypeOption.ts";
import type { NewItemSelectOption } from "#app/types/composables/NewItemSelectOption.ts";

/**
 * State and actions of the "New item" assistant: the form (type, repository,
 * name, folder, ...), its validation and checks, and creating the item.
 * Wired up by the app shell, which passes the state to the generic
 * NewItemDialog as props, calls the actions from its events, and navigates
 * to the created item. open() starts a fresh form (loading the installed
 * plugins, the credentials and the repository suggestions, like the dialog
 * did when it appeared); close() stops pending checks.
 */
export function useNewItemForm(jenkins: () => JenkinsApi) {
	const step = ref<NewItemStep>("type");
	const kind = ref<NewItemKind>("multibranch");
	const itemType = computed(() => newItemTypes.find((t) => t.kind === kind.value)!);

	/* ----- Installed plugins: types whose plugins are missing can't be chosen ----- */

	const installedPlugins = ref<InstalledPlugins>({ git: true });
	const typeOptions = computed<NewItemTypeOption[]>(() =>
		newItemTypes.map((type) => ({
			kind: type.kind,
			label: type.label,
			description: type.description,
			missingPlugin: missingPlugin(type, installedPlugins.value),
		})),
	);

	/** Repository of the chosen type; none without the Git plugin */
	const repository = computed(() => repositoryMode(itemType.value, installedPlugins.value));

	/* ----- Form state ----- */

	const folders = computed(() => listFolders());
	const folderOptions = computed<NewItemSelectOption[]>(() => [
		{ value: "", label: "Jenkins (top level)" },
		...folders.value.map((folder) => ({ value: folder.fullName, label: displayPath(folder.fullName) })),
	]);
	const parent = ref("");
	const parentLabel = computed(() => (parent.value ? displayPath(parent.value) : "Jenkins (top level)"));
	const name = ref("");
	/** The name was typed by the user (and is no longer suggested from the repository) */
	const nameEdited = ref(false);
	const description = ref("");
	const repositoryUrl = ref("");
	const credentialsId = ref("");
	const credentialsEdited = ref(false);
	const scriptPath = ref("Jenkinsfile");
	const branch = ref("main");
	const periodicScan = ref(true);
	const scanAfterCreate = ref(true);

	const usesRepository = computed(() => repository.value !== "none");
	const hasRepository = computed(() => usesRepository.value && repositoryUrl.value.trim() !== "");
	const fullName = computed(() => (parent.value ? `${parent.value}/` : "") + name.value.trim());

	/* ----- Repository suggestions (loaded once, cached for the session) ----- */

	const suggestionState = shallowRef<{ suggestions: Ref<string[]>; loading: Ref<boolean> } | null>(null);
	const repositorySuggestions = computed(() => suggestionState.value?.suggestions.value ?? []);
	const repositoryLoading = computed(() => suggestionState.value?.loading.value ?? false);

	/* ----- Credentials ----- */

	const credentials = ref<JenkinsCredential[]>([]);
	const credentialsError = ref<string | null>(null);
	const credentialsLoading = ref(true);

	const repositoryCredentials = computed(() => credentials.value.filter(isRepositoryCredential));
	const credentialOptions = computed<NewItemSelectOption[]>(() => [
		{ value: "", label: "— none —" },
		...repositoryCredentials.value.map((c) => ({ value: c.id, label: c.displayName })),
	]);

	/** Credentials used last, per kind of URL, as the default for the next project */
	const LAST_CREDENTIALS_KEY = "buildboard.newItem.credentials";
	const lastUsedCredentials = (ssh: boolean) =>
		readStored<Record<string, string>>(LAST_CREDENTIALS_KEY, {})[ssh ? "ssh" : "https"];

	function rememberCredentials(ssh: boolean, id: string) {
		writeStored(LAST_CREDENTIALS_KEY, { ...readStored(LAST_CREDENTIALS_KEY, {}), [ssh ? "ssh" : "https"]: id });
	}

	/** Preselects credentials matching the URL, unless the user chose some */
	function preselectCredentials() {
		if (credentialsEdited.value || !repositoryUrl.value.trim()) return;
		credentialsId.value = suggestCredentials(
			repositoryCredentials.value,
			repositoryUrl.value,
			lastUsedCredentials(isSshUrl(repositoryUrl.value)),
		);
	}

	/* ----- Repository ----- */

	const repositoryError = computed(() => {
		if (!usesRepository.value) return null;
		if (!repositoryUrl.value.trim()) return repository.value === "required" ? validateRepositoryUrl("") : null;
		return validateRepositoryUrl(repositoryUrl.value);
	});

	/** HTTPS URL of a known host while SSH key credentials are selected: offer the SSH URL */
	const sshUrlSuggestion = computed<string | null>(() =>
		hasRepository.value &&
		!isSshUrl(repositoryUrl.value) &&
		isSshCredential(credentials.value.find((c) => c.id === credentialsId.value))
			? toSshUrl(repositoryUrl.value)
			: null,
	);

	/** Web URLs copied from the browser become clone URLs */
	function onRepositoryBlur() {
		repositoryUrl.value = normalizeRepositoryUrl(repositoryUrl.value);
	}

	/* ----- Checks ----- */

	// Recreated for every opening, so no result of a previous form counts again
	function createAccessCheck() {
		/** Whether Jenkins can read the repository; the result belongs to the URL and credentials it was made for */
		return useKeyedCheck(
			() => `${repositoryUrl.value.trim()}\n${credentialsId.value}`,
			() => jenkins().checkGitRepository(repositoryUrl.value.trim(), credentialsId.value),
			(err) => ({ status: "error", message: `The check failed: ${errorMessage(err)}` }),
		);
	}
	const accessCheckState = shallowRef(createAccessCheck());
	const accessCheck = computed<CheckResult | null>(() => accessCheckState.value.current.value);

	function checkAccess() {
		if (hasRepository.value && !repositoryError.value) void accessCheckState.value.run();
	}

	const nameError = computed(() => validateItemName(name.value));

	function createNameCheck() {
		/** Server-side check (name already taken, ...), debounced while typing */
		return useKeyedCheck(
			() => fullName.value,
			() => jenkins().checkItemName(parent.value, name.value.trim()),
			// Not decisive: Jenkins checks the name again when creating
			() => ({ status: "ok" }),
		);
	}
	const nameCheckState = shallowRef(createNameCheck());
	const currentNameCheck = computed(() => nameCheckState.value.current.value);
	let nameCheckTimer: ReturnType<typeof setTimeout> | undefined;

	/** Message shown below the name field (only once the user typed something) */
	const nameMessage = computed<string | null>(() => {
		if (!name.value && !nameEdited.value) return null;
		return nameError.value ?? (currentNameCheck.value?.status === "error" ? (currentNameCheck.value.message ?? null) : null);
	});

	/** The name still is the one suggested from the repository */
	const nameSuggested = computed(() => !nameEdited.value && name.value !== "" && hasRepository.value);

	/* ----- Steps ----- */

	const detailsValid = computed(
		() => !nameError.value && currentNameCheck.value?.status === "ok" && !repositoryError.value,
	);

	/** Why "Next" is disabled on the details step */
	const detailsHint = computed(() => {
		if (repositoryError.value && repositoryUrl.value.trim()) return null; // shown at the field
		if (!repositoryUrl.value.trim() && repository.value === "required") return "Enter the repository URL.";
		if (nameError.value) return name.value ? null : "Enter a name.";
		if (currentNameCheck.value?.status !== "ok" && !nameMessage.value) return "Checking the name...";
		return null;
	});

	function chooseType(next: NewItemKind) {
		if (missingPlugin(newItemTypes.find((t) => t.kind === next)!, installedPlugins.value)) return;
		kind.value = next;
		step.value = "details";
	}

	function goTo(target: NewItemStep) {
		if (target === "review") {
			if (!detailsValid.value) return;
			// Check access once, so the review can show whether Jenkins can read the repository
			if (hasRepository.value && !accessCheck.value) checkAccess();
		}
		step.value = target;
	}

	/* ----- Create ----- */

	const options = computed<NewItemOptions>(() => ({
		kind: kind.value,
		description: description.value.trim(),
		repositoryUrl: hasRepository.value ? repositoryUrl.value.trim() : "",
		credentialsId: hasRepository.value ? credentialsId.value : "",
		scriptPath: scriptPath.value,
		branch: branch.value,
		periodicScan: periodicScan.value,
	}));

	const configXml = computed(() => buildNewItemXml(options.value));
	const isCreating = ref(false);
	const createError = ref<string | null>(null);

	/** Creates the item; its full name, or null if creating failed (see createError) */
	async function create(): Promise<string | null> {
		if (!detailsValid.value || isCreating.value) return null;

		isCreating.value = true;
		createError.value = null;

		try {
			// Jenkins only answers "400" for invalid names, so check once more for a readable message
			const nameProblem = await jenkins()
				.checkItemName(parent.value, name.value.trim())
				.catch(() => null);
			if (nameProblem) throw new Error(nameProblem);

			const created = await jenkins().createItem(parent.value, name.value.trim(), configXml.value);

			if (hasRepository.value && credentialsId.value) {
				rememberCredentials(isSshUrl(repositoryUrl.value), credentialsId.value);
			}

			if (kind.value === "multibranch" && scanAfterCreate.value) {
				await jenkins()
					.scanMultibranchProject(created)
					.catch((err) => console.error("Scan failed to start", err));
				notifyActivityChanged();
			}

			await reloadItemTree(jenkins(), created).catch((err) => console.error("Failed to reload the tree", err));
			return created;
		} catch (err) {
			createError.value = errorMessage(err);
			return null;
		} finally {
			isCreating.value = false;
		}
	}

	/* ----- Opening and closing ----- */

	/** The dialog is open; watchers and pending loads of a closed form do nothing */
	let isActive = false;
	/** Counts openings, so late answers for a previous form are dropped */
	let session = 0;

	watch(repositoryUrl, (url) => {
		if (!isActive) return;
		if (!nameEdited.value) name.value = url.trim() ? repositoryName(url) : "";
		preselectCredentials();
	});

	watch(fullName, () => {
		if (!isActive) return;
		clearTimeout(nameCheckTimer);
		if (nameError.value) return;
		const check = nameCheckState.value;
		check.markChecking();
		nameCheckTimer = setTimeout(() => {
			if (isActive) void check.run();
		}, 350);
	});

	/** Starts a fresh form for the preselected folder ("" is the Jenkins root) */
	function open(parentFullName: string) {
		const currentSession = ++session;
		isActive = false;
		clearTimeout(nameCheckTimer);

		step.value = "type";
		kind.value = "multibranch";
		installedPlugins.value = { git: true };
		parent.value = folders.value.some((f) => f.fullName === parentFullName) ? parentFullName : "";
		name.value = "";
		nameEdited.value = false;
		description.value = "";
		repositoryUrl.value = "";
		credentialsId.value = "";
		credentialsEdited.value = false;
		scriptPath.value = "Jenkinsfile";
		branch.value = "main";
		periodicScan.value = true;
		scanAfterCreate.value = true;
		credentials.value = [];
		credentialsError.value = null;
		credentialsLoading.value = true;
		isCreating.value = false;
		createError.value = null;
		accessCheckState.value = createAccessCheck();
		nameCheckState.value = createNameCheck();

		isActive = true;

		Promise.all([jenkins().getCreatableItemClasses(), jenkins().isGitPluginInstalled()]).then(([itemClasses, git]) => {
			if (currentSession === session) installedPlugins.value = { itemClasses, git };
		});

		suggestionState.value = useRepositorySuggestions();

		jenkins()
			.getCredentials()
			.then((list) => {
				if (currentSession !== session) return;
				credentials.value = list;
				preselectCredentials();
			})
			.catch((err) => {
				if (currentSession !== session) return;
				credentialsError.value =
					err instanceof HttpError && err.status === 404
						? "The Credentials plugin isn't installed, so no credentials can be chosen."
						: errorMessage(err);
			})
			.finally(() => {
				if (currentSession === session) credentialsLoading.value = false;
			});
	}

	/** The dialog was closed: pending checks and loads of this form stop counting */
	function close() {
		isActive = false;
		session++;
		clearTimeout(nameCheckTimer);
	}

	return {
		step,
		kind,
		itemType,
		typeOptions,
		repository,
		usesRepository,
		hasRepository,
		parent,
		parentLabel,
		folderOptions,
		name,
		nameMessage,
		nameSuggested,
		description,
		repositoryUrl,
		repositorySuggestions,
		repositoryLoading,
		repositoryError,
		sshUrlSuggestion,
		accessCheck,
		credentialsId,
		credentialOptions,
		credentialsLoading,
		credentialsError,
		scriptPath,
		branch,
		periodicScan,
		scanAfterCreate,
		detailsValid,
		detailsHint,
		configXml,
		isCreating,
		createError,
		open,
		close,
		chooseType,
		goTo,
		checkAccess,
		onRepositoryBlur,
		markNameEdited: () => (nameEdited.value = true),
		markCredentialsEdited: () => (credentialsEdited.value = true),
		create,
	};
}
