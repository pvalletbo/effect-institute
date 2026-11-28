import { line, slot, stack } from "@/lib/content"

/** `main`: std (default slot values) or Tokio */
export const mainCode = stack(
	line("net", ["use ", slot("netCrate", { std: "std", tokio: "tokio" }), "::net::{TcpListener, TcpStream};"]),
	slot("threadUse", { shown: line("thread", "use std::thread;") }),
	line("blank", ""),
	slot.optional("attr", line("attr", "#[tokio::main]")),
	line("main", [slot.optional("asyncMain", "async "), "fn main() -> std::io::Result<()> {"]),
	line("bind", ['    let listener = TcpListener::bind("0.0.0.0:7000")', slot.optional("awaitBind", ".await"), "?;"]),
	line("loop", ["    ", slot("loopHead", { forIn: "for stream in listener.incoming()", loop: "loop" }), " {"]),
	line("accept", [
		"        let ",
		slot.optional("tuple", "("),
		"stream",
		slot.optional("tuple", ", _)"),
		" = ",
		slot("acceptFrom", { std: "stream", tokio: "listener.accept().await" }),
		"?;",
	]),
	line("spawn", [
		"        ",
		slot("spawnPath", { std: "thread", tokio: "tokio" }),
		"::spawn(",
		slot("closure", { shown: "move || " }),
		"handle(stream));",
	]),
	line("loopClose", "    }"),
	slot("okLine", { shown: line("ok", "    Ok(())") }),
	line("close", "}"),
)

/** The connection handler: std (default slot values) or Tokio */
export const handlerCode = stack(
	line("io", [
		"use ",
		slot("ioCrate", { std: "std", tokio: "tokio" }),
		"::io::{",
		slot.optional("asyncIo", "Async"),
		"Read",
		slot.optional("asyncIo", "Ext"),
		", ",
		slot.optional("asyncIo", "Async"),
		"Write",
		slot.optional("asyncIo", "Ext"),
		"};",
	]),
	line("net", ["use ", slot("netCrate", { std: "std", tokio: "tokio" }), "::net::TcpStream;"]),
	line("blank", ""),
	line("sig", [slot.optional("async", "async "), "fn handle(mut stream: TcpStream) -> std::io::Result<()> {"]),
	line("buf", "    let mut buf = [0u8; 1024];"),
	line("read", ["    let n = stream.read(&mut buf)", slot.optional("awaitRead", ".await"), "?;"]),
	line("parse", "    let update = Location::parse(&buf[..n])?;"),
	line("save", ["    db::save_location(&update)", slot.optional("awaitSave", ".await"), "?;"]),
	line("write", ['    stream.write_all(b"ok\\n")', slot.optional("awaitWrite", ".await"), "?;"]),
	line("ok", "    Ok(())"),
	line("close", "}"),
)
