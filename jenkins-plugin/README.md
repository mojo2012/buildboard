# Jenkins Vue plugin

Serves the Vue app at `<jenkins>/ui/` and adds a "Jenkins Vue" link to Jenkins' side panel.
The app calls the Jenkins API with the browser's Jenkins session, so everyone works with their
own login and permissions. No API token or proxy is involved. Users who are not logged in are sent to
the Jenkins login page.

## Build

Requires Java 21+, Maven and Node.js with the app's dependencies installed (`npm install` in the
repository root).

```sh
cd jenkins-plugin
mvn clean package -Dmaven.test.skip=true
```

This builds the app (`npm run build:plugin`, written to `target/frontend`) and packages it into
`target/jenkins-vue.hpi`. The plugin build reads no `.env` values (see `vite.config.ts`), so no
credentials end up in the plugin.

## Install

*Manage Jenkins → Plugins → Advanced settings → Deploy plugin*: choose `target/jenkins-vue.hpi`
and deploy it, then restart Jenkins. Install updates the same way. Requires Jenkins 2.580.1 or newer.

## Try it locally

```sh
mvn hpi:run -Dfrontend.skip=true -Dport=8090
```

This starts a throwaway Jenkins with the plugin at http://localhost:8090/jenkins/ui/. Its data is
in `work/`. Leave out `-Dfrontend.skip=true` to rebuild the app first.

## How it works

`JenkinsVueAction` serves the app's files from the plugin and answers every other path below
`/ui/` with the app's `index.html`, so URLs such as `/ui/Build/app/main` can be reloaded.
In that page it makes the file references absolute (including Jenkins' context path) and adds a
`jenkins-vue-base` meta tag. The app reads it for its routes and for the Jenkins API URL
(`src/config/runtime.ts`).
