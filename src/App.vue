<script setup lang="ts">
import ActivityMenu from '#app/components/ActivityMenu.vue';
import HeaderBrand from '#app/components/HeaderBrand.vue';
import ItemContextMenu from '#app/components/ItemContextMenu.vue';
import LoginView from '#app/components/LoginView.vue';
import Navigation from '#app/components/Navigation.vue';
import TreeRow from '#app/components/TreeRow.vue';
import { openItemContextMenu } from '#app/composables/useItemContextMenu.ts';
import NewItemDialog from '#app/components/NewItemDialog.vue';
import Spinner from '#app/components/Spinner.vue';
import UserMenu from '#app/components/UserMenu.vue';
import { watchJobActivity } from '#app/composables/useActivity.ts';
import { useActivityPolling } from '#app/composables/useActivityPolling.ts';
import { useCurrentUser } from '#app/composables/useCurrentUser.ts';
import type { JenkinsQueuedItem, JenkinsRunningItem } from '#app/api/JenkinsApi.ts';
import { expandPathTo, findItem, itemTree as items, loadItemTree } from '#app/composables/useItemTree.ts';
import { favorites, favoritesOpen, toggleFavorite, toggleFavoritesOpen } from '#app/composables/useFavorites.ts';
import BranchStatusIcon from '#app/components/BranchStatusIcon.vue';
import { displayPath } from '#app/utils/itemNames.ts';
import { JENKINS_URL, useJenkinsApi } from '#app/composables/useJenkinsApi.ts';
import { useBranding } from '#app/composables/useBranding.ts';
import { logoutStandalone, useStandaloneAuth } from '#app/composables/useStandaloneAuth.ts';
import { provideNavigationFilter } from '#app/composables/useNavigationFilter.ts';
import { closeNewItemDialog, newItemDialog, openNewItemDialog } from '#app/composables/useNewItemDialog.ts';
import { useNewItemForm } from '#app/composables/useNewItemForm.ts';
import { SIDEBAR_MIN_WIDTH, useSidebar } from '#app/composables/useSidebar.ts';
import { IS_PLUGIN, IS_STANDALONE, publicUrl } from '#app/config/runtime.ts';
import { itemRoute, routeFullName } from '#app/routing/itemRoutes.ts';
import { computed, ref, useTemplateRef, watch } from 'vue';
import { RouterView, useRoute, useRouter } from 'vue-router';

let jenkins = useJenkinsApi();
const buildVersion = __BUILD_VERSION__;
const buildDate = __BUILD_DATE__;
const route = useRoute();
const router = useRouter();

// Branding (colors) from the start, so the standalone login already uses them
useBranding();

// Standalone, the app only starts after login (the container then proxies Jenkins)
const standaloneAuth = useStandaloneAuth();
const isAuthenticated = computed(() => !IS_STANDALONE || standaloneAuth.value?.authenticated === true);
let appStarted = false;

// Number of recent builds, shown next to "Recent builds" in the sidebar
const recentBuildCount = ref<number | null>(null);

function loadRecentBuildCount() {
  jenkins.getRecentBuilds(25)
    .then((builds) => (recentBuildCount.value = builds.length))
    .catch(() => undefined);
}

// Header menus are generic: the shell loads/polls their data and handles their events
const currentUser = useCurrentUser(() => jenkins);
const activityMenuOpen = ref(false);
const activityPolling = useActivityPolling(() => jenkins, activityMenuOpen);

/** Opens the matching page in this app; falls back to Jenkins for items without a page */
function openActivityItem(item: JenkinsRunningItem | JenkinsQueuedItem, kind: 'build' | 'scan') {
  // Builds open their job; branch indexing belongs to a multibranch project, which has a page here
  if (item.jobFullName && (kind === 'build' || item.url.includes('/indexing/'))) {
    router.push(itemRoute(item.jobFullName));
  } else {
    window.open(item.url, '_blank', 'noopener');
  }
}

// New-item assistant: the shell owns the form (useNewItemForm), the dialog is
// generic and only receives props/models and emits events
const {
  step: newItemStep,
  kind: newItemKind,
  itemType: newItemType,
  typeOptions: newItemTypeOptions,
  repository: newItemRepository,
  usesRepository: newItemUsesRepository,
  hasRepository: newItemHasRepository,
  parent: newItemParent,
  parentLabel: newItemParentLabel,
  folderOptions: newItemFolderOptions,
  name: newItemName,
  nameMessage: newItemNameMessage,
  nameSuggested: newItemNameSuggested,
  description: newItemDescription,
  repositoryUrl: newItemRepositoryUrl,
  repositorySuggestions: newItemRepositorySuggestions,
  repositoryLoading: newItemRepositoryLoading,
  repositoryError: newItemRepositoryError,
  sshUrlSuggestion: newItemSshUrlSuggestion,
  accessCheck: newItemAccessCheck,
  credentialsId: newItemCredentialsId,
  credentialOptions: newItemCredentialOptions,
  credentialsLoading: newItemCredentialsLoading,
  credentialsError: newItemCredentialsError,
  scriptPath: newItemScriptPath,
  branch: newItemBranch,
  periodicScan: newItemPeriodicScan,
  scanAfterCreate: newItemScanAfterCreate,
  detailsValid: newItemDetailsValid,
  detailsHint: newItemDetailsHint,
  configXml: newItemConfigXml,
  isCreating: newItemIsCreating,
  createError: newItemCreateError,
  open: openNewItemForm,
  close: closeNewItemForm,
  chooseType: chooseNewItemType,
  goTo: goToNewItemStep,
  checkAccess: checkNewItemAccess,
  onRepositoryBlur: onNewItemRepositoryBlur,
  markNameEdited: markNewItemNameEdited,
  markCredentialsEdited: markNewItemCredentialsEdited,
  create: createNewItem,
} = useNewItemForm(() => jenkins);

watch(() => newItemDialog.open, (open) => {
  if (open) openNewItemForm(newItemDialog.parent);
  else closeNewItemForm();
});

/** Creates the item, closes the dialog and opens the created item */
async function onCreateNewItem() {
  const created = await createNewItem();
  if (!created) return;
  closeNewItemDialog();
  await router.push(itemRoute(created));
}

function startApp() {
  if (appStarted) return;
  appStarted = true;
  // After a standalone login the API client was recreated for the connected Jenkins
  jenkins = useJenkinsApi();
  // All folders, projects and branches (hierarchical)
  loadItemTree(jenkins).catch((ex) => console.error(ex));
  loadRecentBuildCount();
  currentUser.load();
  activityPolling.start();
  if (!IS_PLUGIN) {
    jenkins.getRootUrl().then((rootUrl) => (manageUrl.value = new URL('manage/', rootUrl).toString())).catch(() => undefined);
  }
}

watch(isAuthenticated, (authenticated) => {
  if (authenticated) startApp();
}, { immediate: true });

// The tree holds the status colors (blinking while a build runs): reload it when a build starts
// or finishes anywhere. Changes close together (e.g. a scan starting many builds) cause one reload.
let treeReload: ReturnType<typeof setTimeout> | undefined;
watchJobActivity(() => true, () => {
  clearTimeout(treeReload);
  treeReload = setTimeout(() => { if (appStarted) { loadItemTree(jenkins).catch((ex) => console.error(ex)); loadRecentBuildCount(); } }, 1000);
});

// The item that is open (e.g. after loading a URL or opening a running build) is shown in the tree.
// Not on later reloads of the tree, so items the user collapsed stay collapsed.
watch([() => items.value.length > 0, () => routeFullName(route)], ([, fullName]) => {
  if (fullName) expandPathTo(fullName);
}, { immediate: true });

const sidebar = useSidebar();

// Mobile: the sidebar is a full-width overlay and closes when navigating somewhere;
// expanding items with the chevrons does not navigate, so it stays open then
watch(() => route.fullPath, () => sidebar.closeOnMobile());
const sidebarPanel = useTemplateRef<HTMLElement>('sidebarPanel');

// "Manage Jenkins" (cog in the header). On the dev server, Jenkins itself: the proxy URL would break its links
const manageUrl = ref(new URL('manage/', JENKINS_URL).toString());

const navigationFilter = provideNavigationFilter(items, () => routeFullName(route));

// Bookmarked items, flat under "Recent builds"; clicking opens the item and selects it in the tree
const favoriteItems = computed(() => favorites.value.map(findItem).filter((item) => item !== undefined));
function openFavorite(fullName: string) {
  expandPathTo(fullName);
  router.push(itemRoute(fullName));
}

// On first load only: scroll the selected item into view, so a deep link shows
// where it sits in the tree. Later clicks don't move the scroll position.
let scrolledToSelection = false;
watch(() => items.value.length > 0, (ready) => {
  if (!ready || scrolledToSelection) return;
  scrolledToSelection = true;
  sidebarPanel.value?.querySelector('.item-selected')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}, { flush: 'post' });

</script>

<template>
  <LoginView v-if="IS_STANDALONE && standaloneAuth && !standaloneAuth.authenticated" />
  <div v-else-if="IS_STANDALONE && !standaloneAuth" class="app-loading"><Spinner /></div>
  <template v-else>
  <header>
    <div class="header-left">
      <button type="button" class="header-button" @click="sidebar.toggle()"
              :title="sidebar.visible.value ? 'Hide sidebar' : 'Show sidebar'"
              :aria-label="sidebar.visible.value ? 'Hide sidebar' : 'Show sidebar'"
              :aria-expanded="sidebar.visible.value" aria-controls="sidebar">
        <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
          <rect x="2.5" y="3.5" width="15" height="13" rx="2" fill="none" stroke="currentColor" stroke-width="1.5" />
          <line x1="8" y1="3.5" x2="8" y2="16.5" stroke="currentColor" stroke-width="1.5" />
          <rect v-if="sidebar.visible.value" x="3.25" y="4.25" width="4" height="11.5" rx="1" fill="currentColor" opacity="0.35" />
        </svg>
      </button>
      <HeaderBrand />
    </div>
    <span class="app-title"></span>
    <div class="header-right">
      <ActivityMenu :running="activityPolling.running.value" :queued="activityPolling.queued.value"
                    :is-loaded="activityPolling.isLoaded.value" :error="activityPolling.error.value"
                    :now="activityPolling.now.value"
                    @open="openActivityItem" @open-change="activityMenuOpen = $event" />
      <a :href="manageUrl" target="_blank" rel="noopener" class="header-button" title="Manage Jenkins (new tab)" aria-label="Manage Jenkins">
        <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
          <path d="M8.6 2.5h2.8l.4 2.1 1.5.9 2-.7 1.4 2.4-1.6 1.4v1.8l1.6 1.4-1.4 2.4-2-.7-1.5.9-.4 2.1H8.6l-.4-2.1-1.5-.9-2 .7-1.4-2.4 1.6-1.4V9.1L3.3 7.7l1.4-2.4 2 .7 1.5-.9z"
                fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" />
          <circle cx="10" cy="10" r="2.4" fill="none" stroke="currentColor" stroke-width="1.4" />
        </svg>
      </a>
      <UserMenu :user="currentUser.user.value" :error="currentUser.error.value" :show-logout="IS_STANDALONE"
                :build-version="buildVersion" :build-date="buildDate"
                @retry="currentUser.load" @logout="logoutStandalone" />
    </div>
  </header>

  <template v-if="items.length > 0">
    <div class="layout" :class="{ resizing: sidebar.isResizing.value, 'sidebar-open': sidebar.visible.value }">
      <!-- v-show keeps the tree state (expanded items) while hidden -->
      <aside v-show="sidebar.visible.value" id="sidebar" ref="sidebarPanel" :style="{ width: sidebar.width.value + 'px' }">
        <div class="tree-filter">
          <svg class="filter-icon" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" stroke-width="1.5" />
            <path d="M10.5 10.5L14 14" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
          </svg>
          <input v-model="navigationFilter.query.value" type="search" placeholder="Filter" aria-label="Filter projects and branches"
                 @keydown.esc="navigationFilter.query.value = ''" />
          <button v-if="navigationFilter.query.value" type="button" class="clear-filter" title="Clear filter" aria-label="Clear filter"
                  @click="navigationFilter.query.value = ''">×</button>
        </div>
        <!-- Fixed entries above the tree, rendered like tree rows -->
        <ul class="tree-view-list">
          <li class="tree-view-item">
            <TreeRow spacer :selected="route.name === 'home'" @label="router.push({ name: 'home' })">
              <template #icon><img :src="publicUrl('icons/recent-builds.svg')" width="16" height="16" alt="" /></template>
              Recent builds
              <template #actions>
                <span v-if="recentBuildCount !== null" class="count-pill" :title="`${recentBuildCount} recent builds`">{{ recentBuildCount }}</span>
              </template>
            </TreeRow>
          </li>
          <li class="tree-view-item">
            <TreeRow expandable :expanded="favoritesOpen" @toggle="toggleFavoritesOpen" @label="toggleFavoritesOpen">
              <template #icon>
                <svg class="tree-icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                  <path d="M8 1.5l2 4.1 4.5.6-3.3 3.1.8 4.5L8 11.7l-4 2.1.8-4.5L1.5 6.2 6 5.6z" fill="currentColor" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round" />
                </svg>
              </template>
              Favorites
              <template #actions>
                <span v-if="favoriteItems.length" class="count-pill">{{ favoriteItems.length }}</span>
              </template>
            </TreeRow>
            <ul v-if="favoritesOpen" class="tree-view-list nested-list">
              <li v-for="item in favoriteItems" :key="item.fullName" class="tree-view-item">
                <TreeRow spacer :selected="routeFullName(route) === item.fullName" @label="openFavorite(item.fullName)" @contextmenu.prevent="openItemContextMenu(item, $event)">
                  <template #icon>
                    <BranchStatusIcon v-if="item.type === 'workflow-job'" class="tree-icon" :name="item.name" :color="'color' in item ? item.color : undefined" />
                    <img v-else :src="publicUrl(`icons/${item.type === 'other-job' ? 'pipeline' : item.type}.svg`)" width="16" height="16" alt="" />
                  </template>
                  <span :title="displayPath(item.fullName)">{{ displayPath(item.fullName) }}</span>
                  <template #actions>
                    <button type="button" class="item-remove" title="Remove from favorites" @click.stop="toggleFavorite(item.fullName)">×</button>
                  </template>
                </TreeRow>
              </li>
              <li v-if="!favoriteItems.length" class="favorites-empty">No favorites yet. Use the star on an item.</li>
            </ul>
          </li>
        </ul>
        <p v-if="navigationFilter.isActive.value && navigationFilter.matchCount.value === 0" class="no-matches">No matches.</p>
        <Navigation :items="items" />

        <!-- Stays at the bottom of the sidebar -->
        <div class="sidebar-footer">
          <!-- New items go to the top level by default; folders have their own + and context menu -->
          <ul class="tree-view-list">
            <li class="tree-view-item">
              <TreeRow spacer @label="openNewItemDialog()">
                <template #icon>
                  <svg class="tree-icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                    <path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
                  </svg>
                </template>
                New item
              </TreeRow>
            </li>
          </ul>
        </div>
      </aside>
      <div v-show="sidebar.visible.value" class="resize-handle" role="separator" aria-orientation="vertical"
           aria-label="Resize sidebar" tabindex="0" title="Drag to resize, double-click to reset"
           :aria-valuenow="sidebar.width.value" :aria-valuemin="SIDEBAR_MIN_WIDTH" :aria-valuemax="sidebar.maxWidth()"
           @pointerdown="sidebar.startResize" @keydown="sidebar.onResizeKey" @dblclick="sidebar.resetWidth()"></div>
      <main>
        <RouterView />
      </main>
    </div>
  </template>
  <!-- Until the Jenkins data is there: the content spinner, centered over the full width
       (the sidebar only appears with the item tree) -->
  <div v-else class="app-loading"><Spinner /></div>

  <NewItemDialog v-if="newItemDialog.open" :step="newItemStep" :kind="newItemKind" :item-type="newItemType"
                 :types="newItemTypeOptions" :parent-locked="newItemDialog.parentLocked"
                 v-model:parent="newItemParent" :parent-label="newItemParentLabel" :folder-options="newItemFolderOptions"
                 v-model:name="newItemName" :name-message="newItemNameMessage" :name-suggested="newItemNameSuggested"
                 v-model:description="newItemDescription"
                 :repository="newItemRepository" :uses-repository="newItemUsesRepository" :has-repository="newItemHasRepository"
                 v-model:repository-url="newItemRepositoryUrl" :repository-suggestions="newItemRepositorySuggestions"
                 :repository-loading="newItemRepositoryLoading" :repository-error="newItemRepositoryError"
                 :ssh-url-suggestion="newItemSshUrlSuggestion" :access-check="newItemAccessCheck"
                 v-model:credentials-id="newItemCredentialsId" :credential-options="newItemCredentialOptions"
                 :credentials-loading="newItemCredentialsLoading" :credentials-error="newItemCredentialsError"
                 v-model:script-path="newItemScriptPath" v-model:branch="newItemBranch"
                 v-model:periodic-scan="newItemPeriodicScan" v-model:scan-after-create="newItemScanAfterCreate"
                 :details-valid="newItemDetailsValid" :details-hint="newItemDetailsHint"
                 :config-xml="newItemConfigXml" :is-creating="newItemIsCreating" :create-error="newItemCreateError"
                 @close="closeNewItemDialog" @choose-type="chooseNewItemType" @go-to="goToNewItemStep"
                 @check-access="checkNewItemAccess" @repository-blur="onNewItemRepositoryBlur"
                 @name-input="markNewItemNameEdited" @credentials-input="markNewItemCredentialsEdited"
                 @create="onCreateNewItem" />
  <ItemContextMenu />
  </template>
</template>

<style scoped>
header {
  background-color: var(--primary-color);
  color: var(--header-text-color);
  padding: 5px;
  display: flex;
  align-items: center;
  justify-content: center;
  /* Above the layout (e.g. the sidebar resize handle), so header dropdowns overlay it */
  z-index: 10;
  top: 0;
  position: absolute;
  width: 100%;
  height: var(--header-height);
  max-height: var(--header-height);
  box-sizing: border-box;

}

.header-left {
  position: absolute;
  left: 0.5rem;
  /* Full header height, so the buttons are vertically centered */
  top: 0;
  bottom: 0;
  display: flex;
  align-items: center;
  gap: 0.25rem;
}

.header-right {
  position: absolute;
  right: 0.5rem;
  /* Full header height, so the buttons are vertically centered */
  top: 0;
  bottom: 0;
  display: flex;
  align-items: center;
  gap: 0.25rem;
}

/* Centered spinner while the app loads (session check, then the Jenkins item tree) */
.app-loading {
  box-sizing: border-box;
  height: 100vh;
  padding-top: var(--header-height);
  display: flex;
  align-items: center;
  justify-content: center;
}

/* Mobile: the open sidebar takes the whole page width, the content waits behind it */
@media (max-width: 880px) {
  .layout.sidebar-open aside {
    width: 100% !important;
    flex: 1 1 auto;
  }
  .layout.sidebar-open main,
  .layout .resize-handle {
    display: none;
  }
}

.layout {
  display: flex;
  /* Padding, not margin: a margin would collapse through #app into <body> and push the page
     past the viewport (a second scrollbar) */
  box-sizing: border-box;
  height: 100vh;
  padding-top: var(--header-height);
}

aside {
  flex: 0 0 auto;
  box-sizing: border-box;
  background-color: var(--primary-background-color-light);
  padding: 10px;
  overflow-y: auto;
  /* Items scrolled into view stay clear of the sticky filter and footer */
  scroll-padding-top: 4rem;
  scroll-padding-bottom: 4.5rem;
  /* Column, so the footer can sit at the bottom when the tree is short */
  display: flex;
  flex-direction: column;
}

aside > * {
  flex-shrink: 0;
}

/* At the bottom: pushed down when the tree is short, sticky while it scrolls */
.sidebar-footer .tree-view-item { margin: 0; }
.sidebar-footer {
  position: sticky;
  bottom: -10px;
  z-index: 1;
  margin: auto -10px -10px;
  padding: 6px 10px;
  background-color: var(--primary-background-color-light);
  border-top: 1px solid var(--color-grey-light);
}




/* Stays at the top while the tree scrolls */
.tree-filter {
  position: sticky;
  top: -10px;
  z-index: 1;
  display: flex;
  align-items: center;
  margin: -10px -10px 6px;
  padding: 10px;
  background-color: var(--primary-background-color-light);
  border-bottom: 1px solid var(--color-grey-light);
}

/* Centered at 27.5px from the sidebar's edge, like the tree's expand arrows
   (10px sidebar padding + 5px list indent + half of the 25px arrow column) and the + below */
.filter-icon {
  position: absolute;
  left: 20.5px;
  color: #888;
  pointer-events: none;
}

/* Look of the input: see style.css; room for the search icon and the clear button */
.tree-filter input {
  flex: 1;
  min-width: 0;
  font-size: 0.95rem;
  padding: 0 1.8rem;
}

/* Own clear button instead of the browser's */
.tree-filter input::-webkit-search-cancel-button {
  display: none;
}

.clear-filter {
  position: absolute;
  right: 14px;
  width: 1.4rem;
  height: 1.4rem;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: #666;
  font-size: 1.1rem;
  line-height: 1;
}

.clear-filter:hover {
  background: rgba(0, 0, 0, 0.08);
}

/* Lined up with the root items of the tree: icon below their icons, label below their labels */




.favorites-empty { color: #888; font-size: 0.85rem; padding: 0.25rem 0.5rem; }
.no-matches {
  color: #888;
  font-size: 0.9rem;
  margin: 0.5rem 0.25rem;
}

/* Wide, invisible grab area around a 1px border line */
.resize-handle {
  flex: 0 0 7px;
  margin-left: -3px;
  margin-right: -3px;
  position: relative;
  z-index: 1;
  cursor: col-resize;
  touch-action: none;
  background: linear-gradient(to right, transparent 3px, var(--color-grey-dark) 3px, var(--color-grey-dark) 4px, transparent 4px);
}

.resize-handle:hover,
.resize-handle:focus-visible,
.resizing .resize-handle {
  outline: none;
  background: linear-gradient(to right, transparent 2.5px, var(--primary-color) 2.5px, var(--primary-color) 4.5px, transparent 4.5px);
}

/* No text selection and a consistent cursor while dragging */
.layout.resizing {
  cursor: col-resize;
  user-select: none;
}

main {
  flex: 1;
  /* Without this, wide content (lists, toolbars) widens the whole page past the
     viewport and the page scrolls sideways, especially on mobile */
  min-width: 0;
  overflow-y: auto;
  /* Lists drop low-priority columns by content width, not viewport width */
  container-type: inline-size;
  position: relative;
  /* Lets views fill the full height (e.g. to center a loading spinner) */
  display: flex;
  flex-direction: column;
  background: var(--background-color, #fff);
}
</style>
