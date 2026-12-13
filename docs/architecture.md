# Architecture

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

## Current state (checked 2026-12-13)

Mostly there, with known deviations to clean up gradually:

- Good: `TreeRow`, `ResultBadge`, `Pagination`, `Tabs`, `Spinner`,
  `BranchStatusIcon`, `BreadCrumbs` are generic props-in/events-out
  components. Views (`HomeView`, `ProjectView`, `BranchView`, `ItemView`)
  own their route data.
- Deviations: several larger components still contain domain logic and
  API access instead of receiving props and emitting events, notably
  `BranchDetails`, `ProjectOverview`, `BuildConsoleOutput`,
  `BranchToolbar`, `BuildParameters`, `NewItemDialog`, `ActivityMenu`,
  `UserMenu`, `LoginView`, and `Navigation` (router + tree state).
  `App.vue` is the shell and legitimately owns sidebar, favorites, and
  session state.
- Direction: when touching one of these, move its logic into the owning
  view (or a composable the view calls) and make the component generic.
  No big-bang refactor.
