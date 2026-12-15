import ActivityMenu from "#app/components/ActivityMenu.vue";
import BranchStatusIcon from "#app/components/BranchStatusIcon.vue";
import HeaderBrand from "#app/components/HeaderBrand.vue";
import ItemContextMenu from "#app/components/ItemContextMenu.vue";
import LoginView from "#app/components/LoginView.vue";
import Navigation from "#app/components/Navigation.vue";
import NewItemDialog from "#app/components/NewItemDialog.vue";
import Spinner from "#app/components/Spinner.vue";
import TreeRow from "#app/components/TreeRow.vue";
import UserMenu from "#app/components/UserMenu.vue";
import { watchJobActivity } from "#app/composables/useActivity.ts";
import { useActivityPolling } from "#app/composables/useActivityPolling.ts";
import { useBranding } from "#app/composables/useBranding.ts";
import { useCurrentUser } from "#app/composables/useCurrentUser.ts";
import { favorites, favoritesOpen, toggleFavorite, toggleFavoritesOpen } from "#app/composables/useFavorites.ts";
import { openItemContextMenu } from "#app/composables/useItemContextMenu.ts";
import { expandPathTo, findItem, itemTree, loadItemTree } from "#app/composables/useItemTree.ts";
import { JENKINS_URL, useJenkinsApi } from "#app/composables/useJenkinsApi.ts";
import { provideNavigationFilter } from "#app/composables/useNavigationFilter.ts";
import { closeNewItemDialog, newItemDialog, openNewItemDialog } from "#app/composables/useNewItemDialog.ts";
import { useNewItemForm } from "#app/composables/useNewItemForm.ts";
import { SIDEBAR_MIN_WIDTH, useSidebar } from "#app/composables/useSidebar.ts";
import { logoutStandalone, useStandaloneAuth } from "#app/composables/useStandaloneAuth.ts";
import { IS_PLUGIN, IS_STANDALONE, publicUrl } from "#app/config/runtime.ts";
import { itemRoute, routeFullName } from "#app/routing/itemRoutes.ts";
import { AbstractComponent } from "#app/types/AbstractComponent.ts";
import type { JenkinsItem } from "#app/types/api/JenkinsItem.ts";
import type { JenkinsQueuedItem } from "#app/types/api/JenkinsQueuedItem.ts";
import type { JenkinsRunningItem } from "#app/types/api/JenkinsRunningItem.ts";
import { displayPath } from "#app/utils/itemNames.ts";
import { computed, markRaw, ref, watch, type ComputedRef } from "vue";
import { Component, toNative } from "vue-facing-decorator";
import { RouterView, useRoute, useRouter } from "vue-router";

type NewItemForm = ReturnType<typeof useNewItemForm>;

/** App shell: header, sidebar with the item tree, and the routed page */
@Component({
	components: {
		ActivityMenu,
		BranchStatusIcon,
		HeaderBrand,
		ItemContextMenu,
		LoginView,
		Navigation,
		NewItemDialog,
		RouterView,
		Spinner,
		TreeRow,
		UserMenu,
	},
})
class App extends AbstractComponent {
	// Used by the template
	public readonly IS_STANDALONE = IS_STANDALONE;
	public readonly SIDEBAR_MIN_WIDTH = SIDEBAR_MIN_WIDTH;
	public readonly buildVersion = __BUILD_VERSION__;
	public readonly buildDate = __BUILD_DATE__;
	public readonly favoritesOpen = favoritesOpen;
	public readonly newItemDialog = newItemDialog;
	public readonly closeNewItemDialog = closeNewItemDialog;
	public readonly displayPath = displayPath;
	public readonly logoutStandalone = logoutStandalone;
	public readonly openItemContextMenu = openItemContextMenu;
	public readonly openNewItemDialog = openNewItemDialog;
	public readonly publicUrl = publicUrl;
	public readonly routeFullName = routeFullName;
	public readonly toggleFavorite = toggleFavorite;
	public readonly toggleFavoritesOpen = toggleFavoritesOpen;

	// Standalone, the app only starts after login (the container then proxies Jenkins)
	private standaloneAuthState!: ReturnType<typeof useStandaloneAuth>;

	public get standaloneAuth() {
		return this.standaloneAuthState.value;
	}

	public get items(): JenkinsItem[] {
		return itemTree.value;
	}
	// Number of recent builds, shown next to "Recent builds" in the sidebar
	public recentBuildCount = ref<number | null>(null);
	public activityMenuOpen = ref(false);
	// "Manage Jenkins" (cog in the header). On the dev server, Jenkins itself: the proxy URL would break its links
	private manageUrlState = ref(new URL("manage/", JENKINS_URL).toString());

	public get manageUrl(): string {
		return this.manageUrlState.value;
	}

	public route!: ReturnType<typeof useRoute>;
	public router!: ReturnType<typeof useRouter>;
	// Header menus are generic: the shell loads/polls their data and handles their events
	public currentUser!: ReturnType<typeof useCurrentUser>;
	public activityPolling!: ReturnType<typeof useActivityPolling>;
	public sidebar!: ReturnType<typeof useSidebar>;
	public navigationFilter!: ReturnType<typeof provideNavigationFilter>;
	// Bookmarked items, flat under "Recent builds"; clicking opens the item and selects it in the tree
	private favoriteItemsState!: ComputedRef<JenkinsItem[]>;

	public get favoriteItems(): JenkinsItem[] {
		return this.favoriteItemsState.value;
	}

	// New-item assistant: the shell owns the form (useNewItemForm), the dialog is
	// generic and only receives props/models and emits events
	public newItemStep!: NewItemForm["step"];
	public newItemKind!: NewItemForm["kind"];
	public newItemType!: NewItemForm["itemType"];
	public newItemTypeOptions!: NewItemForm["typeOptions"];
	public newItemRepository!: NewItemForm["repository"];
	public newItemUsesRepository!: NewItemForm["usesRepository"];
	public newItemHasRepository!: NewItemForm["hasRepository"];
	public newItemParent!: NewItemForm["parent"];
	public newItemParentLabel!: NewItemForm["parentLabel"];
	public newItemFolderOptions!: NewItemForm["folderOptions"];
	public newItemName!: NewItemForm["name"];
	public newItemNameMessage!: NewItemForm["nameMessage"];
	public newItemNameSuggested!: NewItemForm["nameSuggested"];
	public newItemDescription!: NewItemForm["description"];
	public newItemRepositoryUrl!: NewItemForm["repositoryUrl"];
	public newItemRepositorySuggestions!: NewItemForm["repositorySuggestions"];
	public newItemRepositoryLoading!: NewItemForm["repositoryLoading"];
	public newItemRepositoryError!: NewItemForm["repositoryError"];
	public newItemSshUrlSuggestion!: NewItemForm["sshUrlSuggestion"];
	public newItemAccessCheck!: NewItemForm["accessCheck"];
	public newItemCredentialsId!: NewItemForm["credentialsId"];
	public newItemCredentialOptions!: NewItemForm["credentialOptions"];
	public newItemCredentialsLoading!: NewItemForm["credentialsLoading"];
	public newItemCredentialsError!: NewItemForm["credentialsError"];
	public newItemScriptPath!: NewItemForm["scriptPath"];
	public newItemBranch!: NewItemForm["branch"];
	public newItemPeriodicScan!: NewItemForm["periodicScan"];
	public newItemScanAfterCreate!: NewItemForm["scanAfterCreate"];
	public newItemDetailsValid!: NewItemForm["detailsValid"];
	public newItemDetailsHint!: NewItemForm["detailsHint"];
	public newItemConfigXml!: NewItemForm["configXml"];
	public newItemIsCreating!: NewItemForm["isCreating"];
	public newItemCreateError!: NewItemForm["createError"];
	public chooseNewItemType!: NewItemForm["chooseType"];
	public goToNewItemStep!: NewItemForm["goTo"];
	public checkNewItemAccess!: NewItemForm["checkAccess"];
	public onNewItemRepositoryBlur!: NewItemForm["onRepositoryBlur"];
	public markNewItemNameEdited!: NewItemForm["markNameEdited"];
	public markNewItemCredentialsEdited!: NewItemForm["markCredentialsEdited"];

	private jenkins!: ReturnType<typeof useJenkinsApi>;
	private isAuthenticated!: ComputedRef<boolean>;
	private appStarted = false;
	private openNewItemForm!: NewItemForm["open"];
	private closeNewItemForm!: NewItemForm["close"];
	private createNewItem!: NewItemForm["create"];
	private treeReload: ReturnType<typeof setTimeout> | undefined;
	private scrolledToSelection = false;

	public override async created(): Promise<void> {
		this.jenkins = markRaw(useJenkinsApi());
		this.route = markRaw(useRoute());
		this.router = markRaw(useRouter());

		// Branding (colors) from the start, so the standalone login already uses them
		useBranding();

		this.standaloneAuthState = useStandaloneAuth();
		this.isAuthenticated = computed(
			() => !IS_STANDALONE || this.standaloneAuthState.value?.authenticated === true,
		);

		this.currentUser = markRaw(useCurrentUser(() => this.jenkins));
		this.activityPolling = markRaw(useActivityPolling(() => this.jenkins, () => this.activityMenuOpen as unknown as boolean));

		const form = useNewItemForm(() => this.jenkins);
		this.newItemStep = form.step;
		this.newItemKind = form.kind;
		this.newItemType = form.itemType;
		this.newItemTypeOptions = form.typeOptions;
		this.newItemRepository = form.repository;
		this.newItemUsesRepository = form.usesRepository;
		this.newItemHasRepository = form.hasRepository;
		this.newItemParent = form.parent;
		this.newItemParentLabel = form.parentLabel;
		this.newItemFolderOptions = form.folderOptions;
		this.newItemName = form.name;
		this.newItemNameMessage = form.nameMessage;
		this.newItemNameSuggested = form.nameSuggested;
		this.newItemDescription = form.description;
		this.newItemRepositoryUrl = form.repositoryUrl;
		this.newItemRepositorySuggestions = form.repositorySuggestions;
		this.newItemRepositoryLoading = form.repositoryLoading;
		this.newItemRepositoryError = form.repositoryError;
		this.newItemSshUrlSuggestion = form.sshUrlSuggestion;
		this.newItemAccessCheck = form.accessCheck;
		this.newItemCredentialsId = form.credentialsId;
		this.newItemCredentialOptions = form.credentialOptions;
		this.newItemCredentialsLoading = form.credentialsLoading;
		this.newItemCredentialsError = form.credentialsError;
		this.newItemScriptPath = form.scriptPath;
		this.newItemBranch = form.branch;
		this.newItemPeriodicScan = form.periodicScan;
		this.newItemScanAfterCreate = form.scanAfterCreate;
		this.newItemDetailsValid = form.detailsValid;
		this.newItemDetailsHint = form.detailsHint;
		this.newItemConfigXml = form.configXml;
		this.newItemIsCreating = form.isCreating;
		this.newItemCreateError = form.createError;
		this.openNewItemForm = form.open;
		this.closeNewItemForm = form.close;
		this.chooseNewItemType = form.chooseType;
		this.goToNewItemStep = form.goTo;
		this.checkNewItemAccess = form.checkAccess;
		this.onNewItemRepositoryBlur = form.onRepositoryBlur;
		this.markNewItemNameEdited = form.markNameEdited;
		this.markNewItemCredentialsEdited = form.markCredentialsEdited;
		this.createNewItem = form.create;

		watch(
			() => newItemDialog.open,
			(open) => {
				if (open) this.openNewItemForm(newItemDialog.parent);
				else this.closeNewItemForm();
			},
		);

		watch(
			this.isAuthenticated,
			(authenticated) => {
				if (authenticated) this.startApp();
			},
			{ immediate: true },
		);

		// The tree holds the status colors (blinking while a build runs): reload it when a build starts
		// or finishes anywhere. Changes close together (e.g. a scan starting many builds) cause one reload.
		watchJobActivity(
			() => true,
			() => {
				clearTimeout(this.treeReload);
				this.treeReload = setTimeout(() => {
					if (this.appStarted) {
						loadItemTree(this.jenkins).catch((ex) => console.error(ex));
						this.loadRecentBuildCount();
					}
				}, 1000);
			},
		);

		// The item that is open (e.g. after loading a URL or opening a running build) is shown in the tree.
		// Not on later reloads of the tree, so items the user collapsed stay collapsed.
		watch(
			[() => itemTree.value.length > 0, () => routeFullName(this.route)],
			([, fullName]) => {
				if (fullName) expandPathTo(fullName);
			},
			{ immediate: true },
		);

		this.sidebar = markRaw(useSidebar());

		// Mobile: the sidebar is a full-width overlay and closes when navigating somewhere;
		// expanding items with the chevrons does not navigate, so it stays open then
		watch(
			() => this.route.fullPath,
			() => this.sidebar.closeOnMobile(),
		);

		this.navigationFilter = markRaw(provideNavigationFilter(itemTree, () => routeFullName(this.route)));

		this.favoriteItemsState = computed(() =>
			favorites.value.map(findItem).filter((item): item is JenkinsItem => item !== undefined),
		);

		// On first load only: scroll the selected item into view, so a deep link shows
		// where it sits in the tree. Later clicks don't move the scroll position.
		watch(
			() => itemTree.value.length > 0,
			(ready) => {
				if (!ready || this.scrolledToSelection) return;
				this.scrolledToSelection = true;
				const sidebarPanel = this.$refs.sidebarPanel as HTMLElement | undefined;
				sidebarPanel
					?.querySelector(".item-selected")
					?.scrollIntoView({ block: "nearest", inline: "nearest" });
			},
			{ flush: "post" },
		);
	}

	/** Opens the matching page in this app; falls back to Jenkins for items without a page */
	public openActivityItem(item: JenkinsRunningItem | JenkinsQueuedItem, kind: "build" | "scan"): void {
		// Builds open their job; branch indexing belongs to a multibranch project, which has a page here
		if (item.jobFullName && (kind === "build" || item.url.includes("/indexing/"))) {
			this.router.push(itemRoute(item.jobFullName));
		} else {
			window.open(item.url, "_blank", "noopener");
		}
	}

	/** Creates the item, closes the dialog and opens the created item */
	public async onCreateNewItem(): Promise<void> {
		const created = await this.createNewItem();
		if (!created) return;
		closeNewItemDialog();
		await this.router.push(itemRoute(created));
	}

	public openFavorite(fullName: string): void {
		expandPathTo(fullName);
		this.router.push(itemRoute(fullName));
	}

	private loadRecentBuildCount(): void {
		this.jenkins
			.getRecentBuilds(25)
			.then((builds) => (this.recentBuildCount.value = builds.length))
			.catch(() => undefined);
	}

	private startApp(): void {
		if (this.appStarted) return;
		this.appStarted = true;
		// After a standalone login the API client was recreated for the connected Jenkins
		this.jenkins = markRaw(useJenkinsApi());
		// All folders, projects and branches (hierarchical)
		loadItemTree(this.jenkins).catch((ex) => console.error(ex));
		this.loadRecentBuildCount();
		this.currentUser.load();
		this.activityPolling.start();
		if (!IS_PLUGIN) {
			this.jenkins
				.getRootUrl()
				.then((rootUrl) => (this.manageUrlState.value = new URL("manage/", rootUrl).toString()))
				.catch(() => undefined);
		}
	}
}

export default toNative(App);
