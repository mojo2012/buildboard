import type { JenkinsUser } from "#app/types/api/JenkinsUser.ts";
import { useDismiss } from "#app/composables/useDismiss.ts";
import { AbstractComponent } from "#app/types/AbstractComponent.ts";
import { computed } from "vue";
import { Component, Prop, Ref, toNative } from "vue-facing-decorator";

/**
 * Header menu of the user the app is connected as: profile and links to the
 * account settings in Jenkins. Generic: the shell loads the user and passes
 * it in; retrying a failed load and logging out are events.
 */
@Component({
	emits: ["retry", "logout"],
})
class UserMenu extends AbstractComponent {
	@Prop({ type: [Object, null], required: true })
	public user!: JenkinsUser | null;

	@Prop({ type: [String, null], required: true })
	public error!: string | null;

	@Prop({ type: Boolean, required: true })
	public showLogout!: boolean;

	@Prop({ type: String, required: true })
	public buildVersion!: string;

	@Prop({ type: String, required: true })
	public buildDate!: string;

	public isOpen = false;

	@Ref("menu")
	private menuElement?: HTMLElement;

	/** Account settings pages of Jenkins (relative to the user's profile URL) */
	public readonly settingsPages: Array<{ path: string; label: string; hint: string }> = [
		{ path: "account/", label: "Profile", hint: "Name, e-mail, description" },
		{ path: "security/", label: "Security", hint: "Password, API tokens, SSH keys, sessions" },
		{ path: "appearance/", label: "Appearance", hint: "Theme" },
		{ path: "preferences/", label: "Preferences", hint: "Time zone, default view, search" },
		{ path: "credentials/", label: "Credentials", hint: "Personal credentials" },
		{ path: "builds", label: "My builds", hint: "Builds started by you" },
	];

	/** "Jenkins Admin" -> "JA", "admin" -> "AD" */
	public get initials(): string {
		const name = this.user?.fullName ?? "";
		const words = name.split(/[\s._-]+/).filter(Boolean);
		const letters = words.length > 1 ? words[0][0] + words[words.length - 1][0] : name.slice(0, 2);
		return letters.toUpperCase() || "?";
	}

	public override async created(): Promise<void> {
		useDismiss(
			computed(() => this.menuElement ?? null),
			() => this.isOpen,
			() => this.close(),
		);
	}

	public settingsUrl(path: string): string {
		return new URL(path, this.user!.url.replace(/\/?$/, "/")).toString();
	}

	public toggle(): void {
		this.isOpen = !this.isOpen;
		// Retry when opening after a failed load
		if (this.isOpen && this.error) this.$emit("retry");
	}

	public close(): void {
		this.isOpen = false;
	}
}

export default toNative(UserMenu);
