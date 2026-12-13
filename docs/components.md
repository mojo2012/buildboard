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

Generic (props in, events out): `TreeRow` (App, Navigation), `ResultBadge`
(BranchDetails, ProjectOverview), `Pagination` (BranchView), `Tabs`
(BranchDetails, ProjectView), `Spinner` (everywhere), `BranchStatusIcon`
(App, Navigation, ProjectOverview), `BreadCrumbs` (BranchView, ProjectView),
`toolbar/Toolbar`, `toolbar/ToolbarButton`, `toolbar/ToolbarIconSvg`
(BranchToolbar, ProjectOverview, ProjectView).

With domain logic (see architecture.md, to be made generic gradually):
`Navigation` (App), `BranchDetails` (HomeView, BranchView; uses
`BuildConsoleOutput`, `BuildInfo`, `BuildParameters`, `ResultBadge`,
`Tabs`, `Spinner`), `ProjectOverview` (ProjectView), `BranchToolbar`
(BranchView; uses `Toolbar`, `ParameterForm`), `BuildConsoleOutput`,
`BuildInfo`, `BuildParameters` (BranchDetails; uses `ParameterForm`),
`config/ConfigForm`, `config/XmlEditor` (ProjectView),
`params/ParameterForm` (BranchToolbar, BuildParameters), `NewItemDialog`,
`ActivityMenu`, `UserMenu`, `HeaderBrand`, `ItemContextMenu`, `LoginView`
(all App).
