import {fileURLToPath} from "node:url";
import { defineConfig } from "vitest/config";
export default defineConfig({base:"./",resolve:{alias:{"@":fileURLToPath(new URL("./src",import.meta.url))}},oxc:{jsx:{runtime:"automatic"}},server:{host:"127.0.0.1"},preview:{host:"127.0.0.1"},test:{environment:"node",include:["src/**/*.test.{ts,tsx}"]}});
