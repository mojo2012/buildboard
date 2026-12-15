import { Vue } from 'vue-facing-decorator'

export abstract class AbstractComponent extends Vue {
	/** an error message for the user, shown by the Toast of the page: `<Toast v-model="errorVisible" :text="errorText" />` */
	public errorText = ''
	public errorVisible = false

	public async setup(): Promise<void> {
		// default implementation
	}

	public async beforeCreate(): Promise<void> {
		// default implementation
	}

	public async created(): Promise<void> {
		// default implementation
	}

	public async beforeMount(): Promise<void> {
		// default implementation
	}

	public async mounted(): Promise<void> {
		// default implementation
	}

	public async beforeUpdate(): Promise<void> {
		// default implementation
	}

	public async updated(): Promise<void> {
		// default implementation
	}

	public async beforeUnmount(): Promise<void> {
		// default implementation
	}

	public async unmounted(): Promise<void> {
		// default implementation
	}

	protected get props(): Record<string, unknown> {
		return this.$props
	}

	/**
	 * Shows the error message in the toast of the page (hides itself) and logs the error.
	 * @param error the cause (logged), not shown to the user
	 */
	protected showError(text: string, error?: unknown): void {
		if (error !== undefined) {
			console.error(`${this.$options.name ?? 'Page'}: ${text} (${error})`)
		}

		this.errorText = text
		this.errorVisible = true
	}
}
