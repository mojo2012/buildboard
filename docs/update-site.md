# Jenkins update site

Every release on `main` publishes `buildboard-<version>.hpi` and
`update-center.json` as GitHub release assets. Jenkins can use that as a
custom update site and then shows new Buildboard versions in the plugin
manager like any other plugin update.

## Set up in Jenkins (once)

1. Install the **UpdateSites Manager** plugin.
2. *Manage Jenkins → Configure System → Update Sites*: add a site with
   id `buildboard` and URL
   `https://github.com/mojo2012/buildboard/releases/latest/download/update-center.json`
3. *Manage Jenkins → Plugins → Updates*: new Buildboard releases appear
   there; install and restart as usual.

Note: the update site file is not signed with a Jenkins update-center
certificate. If your Jenkins rejects unsigned update sites, install the
`.hpi` manually under *Plugins → Advanced settings → Deploy Plugin*.
