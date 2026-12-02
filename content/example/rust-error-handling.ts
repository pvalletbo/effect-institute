import { line, on, section, slot, stack } from "@/lib/content"

export const rustErrorHandling = section("rust-error-handling", {
	language: "rust",

	transcript: `
		In the Rust service, the handler used to **unwrap** the database result and crash on any error.
		We changed it to return a \`Result\` and pass errors up with the question mark operator.
		Now a failed query becomes a 503 response instead of a panic.
	`,

	code: {
		animation: stack(
			line("sig", [
				"async fn get_courier(db: Db, id: Uuid) -> ",
				slot.optional("result", "Result<"),
				"Json<Courier>",
				slot.optional("result", ", ApiError>"),
				" {",
			]),
			line("query", [
				"    let courier = db.find_courier(id).await",
				slot("handle", { unwrap: ".unwrap()", propagate: "?" }),
				";",
			]),
			line("body", ["    ", slot.optional("ok", "Ok("), "Json(courier)", slot.optional("ok", ")")]),
			line("close", "}"),
		),
		flow: [
			on("unwrap").focus("query").cursor(".unwrap()"),
			on("crash").focus("query").squiggle(".unwrap()").status(".unwrap()", "die"),
			on("Result", { after: "return" }).slots({ result: "shown" }).focus("sig").cursor("Result<"),
			on("question").slots({ handle: "propagate" }).focus("query").cursor("await?"),
			on("503").slots({ ok: "shown" }).focus("body").cursor("Ok("),
			on("panic").focus.all().cursor.clear().sound("success"),
		],
	},
})
