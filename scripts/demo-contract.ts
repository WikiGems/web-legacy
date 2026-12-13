import { $ } from "bun";

const path = "apps/demo-web/src/contract.generated.ts";
const declarations =
  await $`cargo run --locked --quiet -p wikigems-demo-server --example contract`.text();
const formatted =
  await $`oxfmt --stdin-filepath ${path} < ${Buffer.from(declarations)}`.text();
if (process.argv.includes("--check")) {
  if (formatted !== (await Bun.file(path).text()))
    throw new Error("Demo contract changed. Run bun run demo:contract.");
} else {
  await Bun.write(path, formatted);
}
