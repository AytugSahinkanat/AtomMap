// The few Node built-ins the file tests (fonts.test.ts) use. The web code itself never imports
// them; there is no @types/node in this package, so they are declared here, as small as possible.
declare module "node:fs" {
  export function readFileSync(path: string | URL): Uint8Array;
  export function existsSync(path: string | URL): boolean;
}
declare module "node:crypto" {
  export function createHash(algorithm: "sha256"): {
    update(data: Uint8Array): { digest(encoding: "hex"): string };
  };
}
