/**
 * Contract: a headless select dialog (`RpcExtensionUIContext.select`, the
 * path `ask`'s markable checkbox dialogs take through RPC mode) mirrors the
 * TUI's full multi-select surface to collab guests — the selection marker, a
 * copy of the checked indices, the markable count, and the help text — so a
 * headless room keeps its check state instead of degrading to a radio list.
 * The draft reaching guests over the wire is covered by the collab ask tests;
 * this pins what the headless path builds.
 */
import { describe, expect, it } from "bun:test";
import { rpcCollabSelectDraft } from "@oh-my-pi/pi-coding-agent/modes/rpc/rpc-mode";

describe("headless collab select draft", () => {
	it("carries the multi-select surface guests render", () => {
		const checkedIndices = [1, 2];
		const draft = rpcCollabSelectDraft("Which checks should run?", ["lint", "types", "tests"], {
			initialIndex: 1,
			selectionMarker: "checkbox",
			checkedIndices,
			markableCount: 2,
			helpText: "Space toggles",
		});
		expect(draft).toEqual({
			kind: "select",
			title: "Which checks should run?",
			options: ["lint", "types", "tests"],
			initialIndex: 1,
			selectionMarker: "checkbox",
			checkedIndices: [1, 2],
			markableCount: 2,
			helpText: "Space toggles",
		});
		// The checked indices ship as a copy: a later mutation of the caller's
		// array cannot change what guests were already handed.
		if (draft.kind !== "select") throw new Error("expected a select draft");
		checkedIndices.push(3);
		expect(draft.checkedIndices).toEqual([1, 2]);
	});

	it("omits the multi-select fields a plain dialog never sets", () => {
		expect(rpcCollabSelectDraft("Proceed?", ["Yes", "No"])).toEqual({
			kind: "select",
			title: "Proceed?",
			options: ["Yes", "No"],
		});
	});
});
