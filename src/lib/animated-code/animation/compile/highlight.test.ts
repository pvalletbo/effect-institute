import { createHighlighterCore } from "shiki/core"
import { createOnigurumaEngine } from "shiki/engine/oniguruma"
import githubDark from "shiki/themes/github-dark.mjs"
import { describe, expect, it } from "vitest"
import { expandFrame } from "../../slideshow"
import { line, stack } from "../animation"
import { compileSlideshow } from "./compile"
import { type CodeLanguage, codeHighlighter, codeLanguages, grammars, isCodeLanguage } from "./highlight"

/** github-dark's keyword and string colors */
const KEYWORD = "#F97583"
const STRING = "#9ECBFF"

const colorOf = (tokens: readonly { text: string; color?: string }[], text: string) =>
	tokens.find((t) => t.text.trim() === text)?.color

describe("codeHighlighter", () => {
	it("highlights Kotlin keywords", async () => {
		const highlight = await codeHighlighter("kotlin")
		const tokens = highlight("suspend fun fetchOrder(id: OrderId): Order = repository.find(id)")
		expect(tokens.map((t) => t.text).join("")).toBe("suspend fun fetchOrder(id: OrderId): Order = repository.find(id)")
		expect(colorOf(tokens, "fun")).toBe(KEYWORD)
		expect(colorOf(tokens, "suspend")).toBe(KEYWORD)
	})

	it("highlights Rust keywords", async () => {
		const highlight = await codeHighlighter("rust")
		const tokens = highlight("pub async fn handle(req: Request) -> Result<Response, Error> {")
		expect(colorOf(tokens, "fn")).toBe(KEYWORD)
		expect(colorOf(tokens, "pub")).toBe(KEYWORD)
	})

	it("keeps a separate cache per language", async () => {
		const kotlin = await codeHighlighter("kotlin")
		const rust = await codeHighlighter("rust")
		// `fun` is a Kotlin keyword but a plain identifier in Rust
		expect(colorOf(kotlin("fun main() {}"), "fun")).toBe(KEYWORD)
		expect(colorOf(rust("let fun = 1;"), "fun")).not.toBe(KEYWORD)
	})

	it("recognizes only supported languages", () => {
		expect(isCodeLanguage("rust")).toBe(true)
		expect(isCodeLanguage("bash")).toBe(true)
		expect(isCodeLanguage("cobol")).toBe(false)
		// One name per language: no aliases
		expect(isCodeLanguage("sh")).toBe(false)
		expect(isCodeLanguage("yml")).toBe(false)
	})
})

describe("compileSlideshow language", () => {
	it("highlights frames in the requested language", async () => {
		const slideshow = await compileSlideshow(
			{ animation: stack(line("sig", "fn main() {}")), snapshots: [{ slots: {}, annotations: [] }] },
			"rust",
		)
		const tokens = expandFrame(slideshow.frames[0], slideshow.template).lines.flatMap((l) =>
			l.parts.filter((p) => p.isVisible).flatMap((p) => p.tokens),
		)
		expect(colorOf(tokens, "fn")).toBe(KEYWORD)
	})
})

/** A realistic pull-request snippet per language, and a token the grammar must color */
const samples: Record<CodeLanguage, { readonly code: string; readonly token: string; readonly color: string }> = {
	typescript: {
		code: `export async function fetchOrder(id: OrderId): Promise<Order | undefined> {
	const res = await fetch(\`/orders/\${id}\`) // retried by the client
	return res.ok ? ((await res.json()) as Order) : undefined
}`,
		token: "async",
		color: KEYWORD,
	},
	kotlin: {
		code: `class OrderService(private val repository: OrderRepository) {
    suspend fun fetchOrder(id: OrderId): Order? = withTimeoutOrNull(2.seconds) {
        repository.find(id) // null after two seconds
    }
}`,
		token: "suspend",
		color: KEYWORD,
	},
	rust: {
		code: `pub async fn get_courier(db: Db, id: Uuid) -> Result<Json<Courier>, ApiError> {
    let courier = db.find_courier(id).await?; // 404 if missing
    Ok(Json(courier))
}`,
		token: "fn",
		color: KEYWORD,
	},
	java: {
		code: `@RestController
public class CourierController {
    private final CourierRepository repository;

    @GetMapping("/couriers/{id}")
    public ResponseEntity<Courier> get(@PathVariable UUID id) {
        return repository.findById(id)
            .map(ResponseEntity::ok)
            .orElseGet(() -> ResponseEntity.notFound().build()); // 404
    }
}`,
		token: "public",
		color: KEYWORD,
	},
	swift: {
		code: `struct CourierList: View {
    @State private var couriers: [Courier] = []

    var body: some View {
        List(couriers) { courier in
            Text("\\(courier.name) is \\(courier.status)")
        }
        .task { couriers = (try? await api.fetchCouriers()) ?? [] }
    }
}`,
		token: "struct",
		color: KEYWORD,
	},
	go: {
		code: `func (s *Server) handleLocation(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
	defer cancel()
	var update LocationUpdate
	if err := json.NewDecoder(r.Body).Decode(&update); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	go s.publish(ctx, update) // fire and forget
}`,
		token: "defer",
		color: KEYWORD,
	},
	python: {
		code: `@dataclass(frozen=True)
class Courier:
    id: UUID
    name: str

async def fetch_couriers(session: AsyncSession, limit: int = 50) -> list[Courier]:
    """Return the most recently active couriers."""
    rows = await session.execute(select(CourierRow).order_by(CourierRow.seen_at.desc()).limit(limit))
    return [Courier(id=r.id, name=f"{r.first} {r.last}") for r in rows.scalars()]`,
		token: "def",
		color: KEYWORD,
	},
	sql: {
		code: `-- Couriers seen in the last hour, busiest first
SELECT c.id, c.name, COUNT(d.id) AS deliveries
FROM couriers c
LEFT JOIN deliveries d ON d.courier_id = c.id AND d.created_at > NOW() - INTERVAL '1 hour'
WHERE c.active = TRUE
GROUP BY c.id, c.name
ORDER BY deliveries DESC
LIMIT 20;`,
		token: "SELECT",
		color: KEYWORD,
	},
	bash: {
		code: `#!/usr/bin/env bash
set -euo pipefail

for region in "\${REGIONS[@]}"; do
  if ! kubectl rollout status deploy/courier-api -n "$region" --timeout=120s; then
    echo "rollout failed in $region" >&2
    exit 1
  fi
done
VERSION=$(git rev-parse --short HEAD)`,
		token: "for",
		color: KEYWORD,
	},
	dockerfile: {
		code: `FROM rust:1.83 AS build
WORKDIR /app
COPY Cargo.toml Cargo.lock ./
RUN cargo build --release --locked

FROM debian:bookworm-slim
COPY --from=build /app/target/release/courier-api /usr/local/bin/
EXPOSE 8080
ENV RUST_LOG=info
CMD ["courier-api"]`,
		token: "WORKDIR",
		color: KEYWORD,
	},
	yaml: {
		code: `name: CI
on:
  pull_request:
    branches: [main]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: cargo test --all # every crate
        env:
          RUST_BACKTRACE: "1"`,
		token: "jobs",
		color: "#85E89D",
	},
	toml: {
		code: `[package]
name = "courier-api"
version = "0.4.0"
edition = "2021"

[dependencies]
tokio = { version = "1.42", features = ["full"] }
serde = { version = "1", features = ["derive"] } # JSON bodies`,
		token: '"courier-api"',
		color: STRING,
	},
	json: {
		code: `{
  "name": "courier-dashboard",
  "private": true,
  "scripts": { "build": "vite build", "test": "vitest run" },
  "dependencies": { "react": "^19.0.0" },
  "retries": 3,
  "timeout": null
}`,
		token: '"vite build"',
		color: STRING,
	},
}

/** The same grammars on Shiki's reference engine, Oniguruma (WASM) */
const reference = createHighlighterCore({
	themes: [githubDark],
	langs: [],
	engine: createOnigurumaEngine(import("shiki/wasm")),
})

describe("every language", () => {
	it.each(codeLanguages)("highlights %s with the JavaScript regex engine as Oniguruma does", async (language) => {
		const { code, token, color } = samples[language]
		const tokens = (await codeHighlighter(language))(code)
		expect(tokens.map((t) => t.text).join("")).toBe(code)
		expect(colorOf(tokens, token)).toBe(color)

		const onig = await reference
		await onig.loadLanguage((await grammars[language]()).default)
		const expected = onig
			.codeToTokens(code, { lang: language, theme: "github-dark" })
			.tokens.map((line) => line.map((t) => [t.content, t.color]))
		const actual: [string, string | undefined][][] = [[]]
		for (const t of tokens) {
			if (t.text === "\n") actual.push([])
			else actual[actual.length - 1].push([t.text, t.color])
		}
		expect(actual).toEqual(expected)
	})
})
