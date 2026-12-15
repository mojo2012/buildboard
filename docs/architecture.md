# Architecture

## Typing

- No `any`: everything is typed correctly. Unknown external data is
  modelled with concrete types (or `unknown` plus narrowing), never `any`.

- Interfaces, enums, classes and types that belong to a public interface
  live in their own file named after them (e.g. enum `Categories` in
  `Categories.ts`) under `src/types/`, grouped in subfolders by area
  (`api/`, `composables/`, `config/`, `utils/`, `components/`). Only
  internal helper types may stay in the file that uses them. Server types
  stay in `server/types/` because the server build's root directory is
  `server/`.

- Errors/exceptions always live in `src/exceptions/` (e.g. `HttpError`).

## Component files

- In `.vue` files the order is always: template (HTML) first, then script
  (TypeScript), then style (CSS). Views and components are class components
  (vue-facing-decorator, extending `AbstractComponent`) with the script in a
  separate `.ts` file and the styles in a separate `.css` file next to the
  `.vue` file, referenced via `src`.
- Do not use `:slotted()` in the external `.css` files: the SFC compiler
  only detects slotted styles in inline style blocks, so slot content
  never gets the `-s` scope id and the rules silently never match. Style
  slot content with `:deep()` instead (see `TreeRow.css`).

## Component model

- A **view** is the component behind a route. It owns everything for that
  route, including the domain logic: loading data, holding state, and
  deciding what happens when something changes.
- All children of a view are **generic components** (for example `TreeRow`).
  They render what they are given and know nothing about Jenkins, routes,
  or the domain.
- Data flows **down** into child components through props only.
- Changes flow **up** as DOM/component events (emits). Child components
  never mutate shared state, call the API, or navigate on their own.
- Logic lives in the view component. Shared, route-independent state and
  services (API client, item tree, favorites, sidebar) live in composables
  and are wired up by the app shell (`App.vue`) or the view, not by leaf
  components.
- Shared or repeated logic goes into a composable instead of being copied
  into components or views: for example `useJenkinsApi` for API access,
  `usePolling` for repeated loading, `useDismiss` for closing popups, and
  (when needed) things like a `useLocalStorage` for persisted state. A
  composable is wired up by the shell or view that owns the state; generic
  components only receive its results as props and report back via events.

## Current state (checked 2026-12-14)

All components are generic props-in/events-out, with two accepted
exceptions:

- Good: `TreeRow`, `ResultBadge`, `Pagination`, `Tabs`, `Spinner`,
  `BranchStatusIcon`, `BreadCrumbs`, `SelectInput`, `BranchDetails`,
  `ConfigForm`, `XmlEditor`, `ParameterForm`, `HeaderBrand`,
  `ItemContextMenu`, and the toolbar components. The larger ones too:
  `UserMenu`/`ActivityMenu` (shell loads via `useCurrentUser` /
  `useActivityPolling`), `NewItemDialog` (shell owns its form via
  `useNewItemForm`, reusing `useRepositorySuggestions`, and navigates to
  the created item), `BranchToolbar` (`useBranchToolbar` in
  `BranchView`), `BuildParameters` (`useBuildParameters`) and
  `BuildConsoleOutput` (`useBuildConsole`), both wired by
  `BranchView`/`HomeView` and passed through `BranchDetails`, and
  `ProjectOverview` (`useProjectOverview` in `ProjectView`, which also
  navigates). Views (`HomeView`, `ProjectView`, `BranchView`,
  `ItemView`) own their route data.
- Exceptions: `Navigation` (router + tree state) and `LoginView` (auth
  logic, local storage) are accepted as shell/route components.
  `App.vue` is the shell and legitimately owns sidebar, favorites, and
  session state.
- Direction: new components follow the model above; shared logic goes
  into composables wired by the owning view or shell.
