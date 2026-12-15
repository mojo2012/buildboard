import { loginStandalone, useStandaloneAuth } from "#app/composables/useStandaloneAuth.ts";
import { initJenkinsApi } from "#app/composables/useJenkinsApi.ts";
import { publicUrl } from "#app/config/runtime.ts";
import { AbstractComponent } from "#app/types/AbstractComponent.ts";
import { errorMessage } from "#app/utils/errors.ts";
import { Component, toNative } from "vue-facing-decorator";

const HOSTS_KEY = "buildboard.standalone.hosts";
const MAX_HOSTS = 8;

function storedHosts(): string[] {
	try {
		const hosts: unknown = JSON.parse(localStorage.getItem(HOSTS_KEY) ?? "[]");
		return Array.isArray(hosts) ? hosts.filter((host): host is string => typeof host === "string") : [];
	} catch {
		return [];
	}
}

/**
 * Login mask of the standalone container: Jenkins host, user name and API token.
 * Recently used hosts are remembered in localStorage and offered in the host
 * field's dropdown, so switching between Jenkins instances is one click.
 */
@Component({})
class LoginView extends AbstractComponent {
	public hosts: string[] = [];
	public host = "";
	public username = "";
	public apiToken = "";
	public error: string | null = null;
	public isLoggingIn = false;

	// Used by the template
	public readonly publicUrl = publicUrl;

	public override async created(): Promise<void> {
		const session = useStandaloneAuth();
		this.hosts = storedHosts();
		this.host = this.hosts[0] ?? session.value?.defaultHost ?? "";
	}

	private rememberHost(usedHost: string): void {
		this.hosts = [usedHost, ...this.hosts.filter((known) => known !== usedHost)].slice(0, MAX_HOSTS);
		try {
			localStorage.setItem(HOSTS_KEY, JSON.stringify(this.hosts));
		} catch {
			// Storage full or disabled: the dropdown just stays as it was
		}
	}

	public async login(): Promise<void> {
		this.error = null;
		this.isLoggingIn = true;
		try {
			const result = await loginStandalone(this.host, this.username, this.apiToken);
			if (result.host) this.rememberHost(result.host);
			// From now on the API client talks through the container's proxy
			initJenkinsApi(result.jenkinsRootPath ?? "/");
		} catch (err) {
			this.error = errorMessage(err);
		} finally {
			this.isLoggingIn = false;
			this.apiToken = "";
		}
	}
}

export default toNative(LoginView);
