package io.jenkins.plugins.buildboard;

import hudson.Extension;
import hudson.model.AbstractItem;
import hudson.model.Item;
import hudson.model.RootAction;
import jakarta.servlet.ServletException;
import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.TreeSet;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;
import java.util.regex.Matcher;
import jenkins.model.Jenkins;
import org.kohsuke.stapler.StaplerRequest2;
import org.kohsuke.stapler.StaplerResponse2;

/**
 * Serves the Vue app at {@code <jenkins>/ui/}, with a link in Jenkins' side panel.
 *
 * <p>Files of the app (scripts, styles, icons) are served as they are; every other path is a page
 * of the app (e.g. {@code /ui/Build/app/main}) and gets its index.html, so these URLs can be
 * opened and reloaded. The app calls the Jenkins API with the user's session, so it has the
 * user's permissions.
 */
@Extension
public class BuildboardAction implements RootAction {

    static final String URL_NAME = "ui";

    /** Where the build puts the app in the plugin's classes (see pom.xml) */
    private static final String APP_RESOURCES = "/buildboard-app/";

    private static final long ONE_YEAR_MS = TimeUnit.DAYS.toMillis(365);
    private static final long ONE_DAY_MS = TimeUnit.DAYS.toMillis(1);

    @Override
    public String getIconFileName() {
        // Only for users who may see Jenkins; the app is useless (and refused) otherwise
        return Jenkins.get().hasPermission(Jenkins.READ) ? "/plugin/buildboard/images/buildboard.svg" : null;
    }

    @Override
    public String getDisplayName() {
        return "Buildboard";
    }

    @Override
    public String getUrlName() {
        return URL_NAME;
    }

    /** Every request below /ui/ */
    public void doDynamic(StaplerRequest2 req, StaplerResponse2 rsp) throws IOException, ServletException {
        // Anonymous users without read permission are sent to the login page
        Jenkins.get().checkPermission(Jenkins.READ);

        String path = req.getRestOfPath();

        if (path.equals("/api/repositories")) {
            serveRepositories(rsp);
            return;
        }

        // "/ui" -> "/ui/": the app's paths are relative to the trailing slash
        if (path.isEmpty() && !req.getRequestURI().endsWith("/")) {
            rsp.sendRedirect2(req.getRequestURI() + "/");
            return;
        }

        String file = path.startsWith("/") ? path.substring(1) : path;
        URL resource = isAppFile(file) ? getClass().getResource(APP_RESOURCES + file) : null;

        if (resource != null) {
            // Files in assets/ have a content hash in their name, so they never change
            rsp.serveFile(req, resource, file.startsWith("assets/") ? ONE_YEAR_MS : ONE_DAY_MS);
        } else {
            serveIndex(req, rsp);
        }
    }

    /**
     * Repository and server URLs used by existing items, as JSON
     * {@code {"repositories":[...],"servers":[...]}}. One request instead of
     * fetching every item's config.xml from the browser. Only items the user may read.
     */
    private void serveRepositories(StaplerResponse2 rsp) throws IOException {
        Pattern urlPattern = Pattern.compile("<(?:remote|repository)>([^<]+)</");
        Pattern serverPattern = Pattern.compile("<serverUrl>([^<]+)</");
        TreeSet<String> urls = new TreeSet<>();
        TreeSet<String> servers = new TreeSet<>();
        for (AbstractItem item : Jenkins.get().getAllItems(AbstractItem.class)) {
            if (!item.hasPermission(Item.READ)) continue;
            try {
                String config = item.getConfigFile().asString();
                Matcher serverMatcher = serverPattern.matcher(config);
                while (serverMatcher.find()) {
                    String server = serverMatcher.group(1).trim();
                    if (!server.isEmpty()) servers.add(server);
                }
                Matcher matcher = urlPattern.matcher(config);
                while (matcher.find()) {
                    String url = matcher.group(1).trim();
                    if (url.startsWith("https://") || url.startsWith("http://")
                            || url.startsWith("git@") || url.startsWith("ssh://")) {
                        urls.add(url);
                    }
                }
            } catch (IOException ignored) {
                // An unreadable config must not break the suggestions
            }
        }
        rsp.setContentType("application/json;charset=UTF-8");
        rsp.getWriter().write("{\"repositories\":" + jsonArray(urls)
                + ",\"servers\":" + jsonArray(servers) + "}");
    }

    private static String jsonArray(TreeSet<String> values) {
        StringBuilder json = new StringBuilder("[");
        for (String value : values) {
            if (json.length() > 1) json.append(',');
            json.append('"').append(value.replace("\\", "\\\\").replace("\"", "\\\"")).append('"');
        }
        return json.append(']').toString();
    }

    /**
     * Whether a path may be a file of the app: its last segment has an extension (pages such as
     * /ui/Build/app/main don't), and it stays inside the app's folder.
     */
    private static boolean isAppFile(String file) {
        if (file.isEmpty() || file.contains("..") || file.contains("\\") || file.startsWith("/")) return false;
        String name = file.substring(file.lastIndexOf('/') + 1);
        return name.indexOf('.') > 0 && !file.endsWith("index.html");
    }

    /**
     * The app's page. Its files are referenced relative to the app ("./assets/..."); these become
     * absolute paths below /ui/ (including Jenkins' context path, e.g. /jenkins/ui/), so they
     * also load on deeper pages such as /ui/Build/app/main. A meta tag tells the app this path,
     * for its routes and the Jenkins API URL. (No <base href>: Jenkins' Content-Security-Policy
     * forbids it with base-uri 'none'.)
     */
    private void serveIndex(StaplerRequest2 req, StaplerResponse2 rsp) throws IOException {
        String html;
        try (InputStream in = getClass().getResourceAsStream(APP_RESOURCES + "index.html")) {
            if (in == null) {
                rsp.sendError(404, "The app is missing from the plugin (it was built without the frontend)");
                return;
            }
            html = new String(in.readAllBytes(), StandardCharsets.UTF_8);
        }

        String base = escapeAttribute(req.getContextPath() + "/" + URL_NAME + "/");
        html = html.replace("=\"./", "=\"" + base);
        html = html.replaceFirst("(?i)<head>", Matcher.quoteReplacement("<head>\n    <meta name=\"buildboard-base\" content=\"" + base + "\" />"));

        rsp.setContentType("text/html;charset=UTF-8");
        // Always the current version after a plugin update (the files it references are versioned)
        rsp.setHeader("Cache-Control", "no-cache");
        rsp.getWriter().write(html);
    }

    private static String escapeAttribute(String value) {
        return value.replace("&", "&amp;").replace("\"", "&quot;").replace("<", "&lt;").replace(">", "&gt;");
    }
}
