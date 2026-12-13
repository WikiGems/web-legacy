import { dirname, join, resolve, sep } from "node:path";

const root = resolve(import.meta.dir, "..");
// Generic arrow functions are only valid TypeScript outside TSX, so each file
// is scanned with the loader for its own extension.
const transpilers = {
  ts: new Bun.Transpiler({ loader: "ts" }),
  tsx: new Bun.Transpiler({ loader: "tsx" }),
};
const portableRoots = [
  "packages/domain",
  "packages/client/src",
  "packages/contracts/src",
];
const browserGlobals =
  /\b(window|document|navigator|localStorage|sessionStorage|indexedDB|HTMLElement|HTMLCanvasElement|PublicKeyCredential)\b/;
// The web app is Solid on Tailwind 4 + UI SDK; React, DaisyUI and obsolete UI kits must not return.
const obsoleteFrameworks =
  /^(react|react-dom|react\/.*|react-dom\/.*|@heroui\/.*|@tanstack\/react-.*|lucide-react|sonner|@stylexjs\/.*|daisyui|daisyui\/.*)$/;
const errors: string[] = [];
const isWithin = (path: string, directory: string) =>
  path.startsWith(resolve(root, directory) + sep);

for (const directory of [...portableRoots, "apps/web/src"]) {
  for await (const file of new Bun.Glob("**/*.{ts,tsx}").scan(
    join(root, directory),
  )) {
    if (file.endsWith(".test.ts")) continue;
    const relative = join(directory, file);
    const source = await Bun.file(join(root, relative)).text();
    const { imports } =
      transpilers[file.endsWith(".tsx") ? "tsx" : "ts"].scan(source);
    for (const dependency of imports) {
      if (obsoleteFrameworks.test(dependency.path))
        errors.push(
          `${relative}: obsolete framework import ${dependency.path}`,
        );
      if (isWithin(resolve(root, relative), "apps/web/src/components/ui")) {
        if (dependency.path === "effect")
          errors.push(
            `${relative}: UI primitive must stay runtime-agnostic (imports effect)`,
          );
        if (dependency.path.startsWith(".")) {
          const target = resolve(root, dirname(relative), dependency.path);
          if (
            isWithin(target, "apps/web/src/runtime") ||
            isWithin(target, "apps/web/src/services")
          )
            errors.push(
              `${relative}: UI primitive must stay runtime-agnostic (${dependency.path})`,
            );
        }
      }
      if (dependency.path.startsWith(".")) {
        const target = resolve(root, dirname(relative), dependency.path);
        const allowedRoots =
          directory === "apps/web/src"
            ? ["apps/web/src", ...portableRoots]
            : portableRoots;
        if (!allowedRoots.some((allowed) => isWithin(target, allowed)))
          errors.push(
            `${relative}: import crosses platform boundary: ${dependency.path}`,
          );
      } else if (directory !== "apps/web/src") {
        const allowed =
          dependency.path === "effect" ||
          dependency.path === "@tanstack/react-query" ||
          dependency.path.startsWith("@wikigems/domain/");
        if (!allowed)
          errors.push(`${relative}: platform dependency ${dependency.path}`);
      }
    }
    if (directory !== "apps/web/src" && browserGlobals.test(source))
      errors.push(`${relative}: browser global in a portable package`);
  }
}
for (const file of ["package.json", "apps/web/package.json"]) {
  const manifest = await Bun.file(join(root, file)).json();
  for (const name of Object.keys({
    ...manifest.dependencies,
    ...manifest.devDependencies,
  })) {
    if (obsoleteFrameworks.test(name))
      errors.push(`${file}: obsolete framework dependency ${name}`);
  }
}
if (errors.length) throw new Error(errors.join("\n"));
console.log(
  "Architecture checks passed: portable packages, web boundary, Solid-only frontend.",
);
