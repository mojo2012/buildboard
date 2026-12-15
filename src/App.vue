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

<script lang="ts" src="./App.ts"></script>

<style scoped src="./App.css"></style>
