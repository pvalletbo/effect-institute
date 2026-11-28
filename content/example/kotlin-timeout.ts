import { line, on, section, slot, stack } from "@/lib/content"

export const kotlinTimeout = section("kotlin-timeout", {
	language: "kotlin",

	transcript: `
		Here is how an order status was fetched before the change.
		The call to the **payments** client had no timeout, so one slow dependency blocked the whole request.
		The fix wraps the call in \`withTimeoutOrNull\` and falls back to the last cached status.
		Now a slow payment service costs us at most two seconds.
	`,

	code: {
		animation: stack(
			line("sig", "suspend fun orderStatus(id: OrderId): Status {"),
			line("find", "    val order = orders.find(id)"),
			line("payment", [
				"    val payment = ",
				slot("call", {
					direct: "payments.status(order.paymentId)",
					guarded: "withTimeoutOrNull(2.seconds) {",
				}),
			]),
			slot.optional(
				"guard",
				stack(
					line("inner", "        payments.status(order.paymentId)"),
					line("fallback", "    } ?: cache.lastKnown(order.paymentId)"),
				),
			),
			line("ret", "    return Status(order, payment)"),
			line("close", "}"),
		),
		flow: [
			on("fetched").focus("find").cursor("orders.find"),
			on("payments").focus("payment").cursor("payments.status"),
			on("blocked")
				.focus("payment")
				.squiggle("payments.status(order.paymentId)")
				.status("payments.status(order.paymentId)", "error"),
			on("withTimeoutOrNull")
				.slots({ call: "guarded", guard: "shown" })
				.focus.range("payment", "fallback")
				.cursor("withTimeoutOrNull"),
			on("cached").focus("fallback").cursor("cache.lastKnown"),
			on("seconds")
				.focus("payment")
				.at("2.seconds", (t) => t.bright().cursor())
				.sound("success"),
		],
	},
})
