# Views and components

## Views (one per route, own their logic)

| View | Route | Uses |
|---|---|---|
| `HomeView` | home / recent builds | `BranchDetails`, `Spinner` |
| `ItemView` | item dispatcher | `BranchView`, `ProjectView`, `Spinner` |
| `ProjectView` | folder / multibranch project | `BreadCrumbs`, `ProjectOverview`, `Tabs`, `ConfigForm`, `XmlEditor`, `ToolbarButton`, `Spinner` |
| `BranchView` | branch / job builds | `BreadCrumbs`, `BranchToolbar`, `BranchDetails`, `Pagination`, `Spinner` |

`App.vue` is the shell (header, sidebar, favorites, session) and uses
`HeaderBrand`, `ActivityMenu`, `UserMenu`, `Navigation`, `TreeRow`,
`BranchStatusIcon`, `ItemContextMenu`, `NewItemDialog`, `LoginView`,
`Spinner`. `LoginView` is a component, not a route view.

## Components

Generic (props in, events out): `TreeRow` (App, Navigation), `ActivityMenu`,
`UserMenu` (App; data loaded/polled by the shell via `useActivityPolling` /
`useCurrentUser`), `NewItemDialog` (App; form owned by the shell via
`useNewItemForm`), `BranchToolbar` (BranchView; logic in
`useBranchToolbar`), `ProjectOverview` (ProjectView; logic in
`useProjectOverview`), `BranchDetails` (HomeView, BranchView; pass-through
for `BuildConsoleOutput`/`BuildParameters` state and events),
`BuildConsoleOutput` and `BuildParameters` (BranchDetails; logic in
`useBuildConsole` / `useBuildParameters`, wired by BranchView/HomeView),
`BuildInfo`, `ResultBadge` (BranchDetails, ProjectOverview), `Pagination`
(BranchView), `Tabs` (BranchDetails, ProjectView), `Spinner` (everywhere),
`BranchStatusIcon` (App, Navigation, ProjectOverview), `BreadCrumbs`
(BranchView, ProjectView), `config/ConfigForm`, `config/XmlEditor`
(ProjectView), `params/ParameterForm` (BranchToolbar, BuildParameters),
`HeaderBrand`, `ItemContextMenu` (App), `toolbar/Toolbar`,
`toolbar/ToolbarButton`, `toolbar/ToolbarIconSvg` (BranchToolbar,
ProjectOverview, ProjectView).

Accepted exceptions (shell/route, see architecture.md): `Navigation`,
`LoginView` (both App).
