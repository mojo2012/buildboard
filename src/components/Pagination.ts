import SelectInput from "#app/components/SelectInput.vue";
import { AbstractComponent } from "#app/types/AbstractComponent.ts";
import { Component, Prop, toNative, VModel } from "vue-facing-decorator";

@Component({
	components: { SelectInput },
})
class Pagination extends AbstractComponent {
	@Prop({ type: Number, required: true })
	public total!: number;

	@Prop({ type: Array, default: () => [20, 50, 100] })
	public pageSizes!: number[];

	/** The current page (v-model:page) */
	@VModel({ name: "page", type: Number, required: true })
	public pageModel!: number;

	/** The number of items per page (v-model:pageSize) */
	@VModel({ name: "pageSize", type: Number, required: true })
	public pageSizeModel!: number;

	public get pageCount(): number {
		return Math.max(1, Math.ceil(this.total / this.pageSizeModel));
	}

	public get firstItem(): number {
		return this.total === 0 ? 0 : (this.pageModel - 1) * this.pageSizeModel + 1;
	}

	public get lastItem(): number {
		return Math.min(this.pageModel * this.pageSizeModel, this.total);
	}

	/**
	 * Page numbers to show: first, last and a window around the current page,
	 * with null as placeholder for skipped ranges ("…").
	 */
	public get visiblePages(): Array<number | null> {
		const count = this.pageCount;
		const current = this.pageModel;
		const pages = new Set<number>([1, count]);

		for (let p = current - 2; p <= current + 2; p++) {
			if (p >= 1 && p <= count) pages.add(p);
		}

		const sorted = [...pages].sort((a, b) => a - b);
		const result: Array<number | null> = [];
		sorted.forEach((p, i) => {
			if (i > 0 && p - sorted[i - 1] > 1) result.push(null);
			result.push(p);
		});

		return result;
	}

	public goTo(target: number): void {
		this.pageModel = Math.min(Math.max(1, target), this.pageCount);
	}

	public onPageSizeChange(value: string): void {
		// Keep the first visible item on screen when changing the page size
		const first = this.firstItem;
		this.pageSizeModel = Number(value);
		this.pageModel = Math.max(1, Math.ceil(first / this.pageSizeModel));
	}
}

export default toNative(Pagination);
