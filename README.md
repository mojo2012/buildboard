# Buildboard

A modern, fast alternative user interface for [Jenkins](https://www.jenkins.io/), built with Vue 3,
TypeScript and Vite. Buildboard shows your folders, projects and branches as a navigable tree and
focuses on the everyday work: starting builds, following their output and cleaning up after them.

It runs either inside Jenkins as a plugin, using your normal Jenkins login, standalone in a
Docker container that proxies a Jenkins instance after a login with an API token, or as a dev
server that talks to a Jenkins instance through a proxy.

![Buildboard showing the builds of a branch, with the folder and project tree in the sidebar](docs/screenshots/branch-builds.png)

## Features

- **Item tree**: folders, organization folders, multibranch projects, pipelines and freestyle
  jobs in a filterable, resizable sidebar. Every item has a readable URL such as
  `/Folder/project/branch`.
- **Recent builds**: the start page lists the latest builds across all folders and projects,
  refreshing automatically.
- **Builds**: start builds, with parameters if the job has them, cancel them, force stop or kill
  pipelines that keep running, and delete old builds. Each build shows its live console output,
  parameters, pipeline inputs and changes. Commits link to Bitbucket, GitHub or GitLab.
- **Branch scans**: "Check for changes" runs a multibranch scan and reports what it found.
- **Activity menu**: running builds, scans and the build queue at a glance.
- **Create and configure items**: a "New project" dialog creates multibranch projects, pipelines,
  freestyle jobs and folders. It checks the repository URL and suggests credentials. Item
  configuration can be edited in a form or as raw XML.
- **Jenkins branding**: uses the logo, name and theme colors configured in Jenkins.

## Requirements

- Node.js 20 or newer (not needed for the Docker container)
- For the plugin: Maven and a JDK, and Jenkins 2.580.1 or newer

### Recommended Jenkins plugins

Buildboard installs without other plugins. Some features use the REST API of other plugins and
are left out or replaced when those plugins are missing. All of them come with Jenkins' suggested
plugins.

| Plugin | Used for | Without it |
|---|---|---|
| [Pipeline](https://plugins.jenkins.io/workflow-aggregator/) | Pipeline jobs, grouped console output, force stop and kill | Only freestyle jobs and plain console output |
| [Pipeline: REST API](https://plugins.jenkins.io/pipeline-rest-api/) | Input forms of waiting pipelines, stage durations in the console output | Inputs are answered in Jenkins (linked); no durations |
| [Pipeline: Multibranch](https://plugins.jenkins.io/workflow-multibranch/) | Multibranch projects, branch scans | The type isn't offered when creating items |
| [Git](https://plugins.jenkins.io/git/) | Repositories of new items, repository access check | Only folders and freestyle projects without a repository can be created |
| [Folders](https://plugins.jenkins.io/cloudbees-folder/) | Folders | The type isn't offered when creating items |
| [Credentials](https://plugins.jenkins.io/credentials/) | Choosing credentials for repositories | No credentials can be chosen |

## Getting started

### Install as a Jenkins plugin

```sh
./build.sh
```

This builds the app and packages it into `jenkins-plugin/target/buildboard.hpi`. In Jenkins, go to
*Manage Jenkins → Plugins → Advanced settings → Deploy plugin*, upload the file and restart
Jenkins. Buildboard is then available at `<jenkins>/ui/` and through the "Buildboard" link in
the side panel.

The plugin uses the browser's Jenkins session, so every user works with their own login and
permissions. No API token is needed. See [jenkins-plugin/README.md](jenkins-plugin/README.md) for
details and for running a throwaway Jenkins with the plugin locally.

#### Automatic updates via update site

Releases publish a signed `update-center.json`. Register it once as an
additional update site (id `buildboard`, URL
`https://github.com/mojo2012/buildboard/releases/latest/download/update-center.json`,
via the UpdateSites Manager plugin) and copy the [public certificate](docs/buildboard-update-center.crt) into
`JENKINS_HOME/update-center-rootCAs/`; Jenkins then offers new Buildboard
versions in the plugin manager. Details: [docs/update-site.md](docs/update-site.md).

### Run standalone with Docker

Buildboard can run in its own container, without the Jenkins plugin:

```sh
docker compose up -d --build
```

Then open http://localhost:8080. The login mask asks for the Jenkins host, your user name and an
API token (in Jenkins: your user → *Security* → *API Token*; no password login). Recently used
hosts are remembered in the browser and offered in the host field, so you can switch between
several Jenkins instances. Log out through the user menu in the header. Standalone, the header
shows Buildboard's own icon and colors and the connected Jenkins server, instead of Jenkins'
branding.

The container proxies every Jenkins API call (`Browser → Buildboard container → Jenkins`), so the
token is checked by the container, kept only in its memory and never stored in the browser. The
container must be able to reach Jenkins over the network (LAN/VPN) — your browser does not need
to. Sessions live in the container's memory and end when it restarts.

Configuration is through environment variables (see [docker-compose.yml](docker-compose.yml)):

| Variable | Meaning |
|---|---|
| `BUILDBOARD_MODE` | Must be `standalone` for the container (the plugin is served by Jenkins) |
| `BUILDBOARD_SESSION_SECRET` | Long random value used to sign session cookies |
| `BUILDBOARD_JENKINS_HOST` | Optional: Jenkins host prefilled in the login mask |
| `BUILDBOARD_ALLOWED_HOSTS` | Optional, recommended: comma-separated Jenkins hosts that may be connected to (SSRF protection) |
| `BUILDBOARD_TRUST_PROXY` | Set to `1` behind an HTTPS reverse proxy, so the session cookie is `Secure` |
| `PORT` | Port the container listens on (default `8080`) |

Without Docker, the same server runs with `npm run build:standalone` followed by
`npm run start:standalone`. For development, one command is enough: `npm run dev:standalone`
starts the standalone server on http://localhost:3010 and serves the frontend from source
through Vite in the same process (hot reload and source maps included), so login (`/auth/`),
Jenkins calls (`/jenkins/`) and the app all share that one port — no separate backend needed.
The login always goes to the Buildboard backend, never directly to the entered Jenkins host —
the backend checks the token there and proxies.

### Deploy standalone on Vercel

The standalone app also runs on Vercel: the static build plus one serverless function
([api/index.ts](api/index.ts), wired up in [vercel.json](vercel.json)) that handles login and the
Jenkins proxy. Import this repository as a Vercel project and set the environment variable
`BUILDBOARD_SESSION_SECRET` to a long random value (required there; optionally also
`BUILDBOARD_JENKINS_HOST` and `BUILDBOARD_ALLOWED_HOSTS`). Because serverless requests may hit
different processes, sessions are encrypted into the session cookie instead of kept in memory, so
logout clears the cookie but cannot revoke it server-side. Jenkins must be reachable from Vercel
over the internet — a Jenkins that only exists in your LAN/VPN needs the Docker variant instead.

### Run the dev server

1. Install the dependencies:

   ```sh
   npm install
   ```

2. Point the proxy at your Jenkins: set the `target` of the `/jenkins/` proxy in
   [vite.config.ts](vite.config.ts).

3. Copy `.env.example` to `.env.local` and enter your Jenkins user and an API token (in Jenkins:
   your user → *Security* → *API Token*).

4. Start the dev server:

   ```sh
   npm run dev
   ```

   The app is served at http://localhost:3010.

## Scripts

| Command                | Description                                                           |
| ---------------------- | --------------------------------------------------------------------- |
| `npm run dev`          | Dev server with hot reload and the Jenkins proxy                      |
| `npm run build`        | Type-check and build the standalone app into `dist/`                  |
| `npm run build:plugin` | Build the app for the plugin into `jenkins-plugin/target/frontend`    |
| `npm run build:standalone` | Build the app for the standalone container into `dist/`           |
| `npm run start:standalone` | Serve the standalone build with its Jenkins proxy                 |
| `npm run dev:standalone`   | Standalone server + frontend from source (Vite, hot reload) on port 3010 |
| `npm run test:standalone`  | Test the standalone server against a mock Jenkins                 |
| `npm run preview`      | Serve the production build locally                                    |
| `./build.sh`           | Build the complete plugin (`.hpi`) with Maven, including the app      |

## Project structure

```
src/
  api/           Jenkins REST API client and types
  components/    UI components (navigation, toolbars, build details, dialogs, ...)
  composables/   Shared state and logic (polling, build actions, item tree, ...)
  config/        Runtime settings and the forms for item configuration
  routing/       Mapping between Jenkins item paths and app URLs
  views/         Pages: start page and item pages
docs/            Screenshots for this README
jenkins-plugin/  Jenkins plugin that serves the app inside Jenkins
server/          Standalone container server: login, session and Jenkins proxy
public/icons/    Icons for item types and build states
```
