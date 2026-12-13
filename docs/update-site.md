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

The update site is signed with the Buildboard update-center certificate
(private key and certificate are GitHub Actions secrets
`UPDATE_CENTER_KEY` / `UPDATE_CENTER_CERT`). Jenkins must trust it:
copy the certificate ([buildboard-update-center.crt](buildboard-update-center.crt)) into
`JENKINS_HOME/update-center-rootCAs/` and restart Jenkins.
