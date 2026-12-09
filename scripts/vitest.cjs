/**
 * Lanzador de Vitest.
 * En Windows, si la terminal abre el proyecto como "c:\..." (minúscula, como hace VS Code),
 * Vitest carga dos copias de sí mismo y TODAS las suites fallan con
 * "Cannot read properties of undefined (reading 'config')" o "Vitest failed to find the runner".
 * Aquí se ejecuta Vitest con la carpeta del proyecto y la letra de unidad en mayúscula.
 */
const { spawnSync } = require("node:child_process")
const path = require("node:path")

const root = path.resolve(__dirname, "..").replace(/^[a-z]:/, (drive) => drive.toUpperCase())
const vitest = path.join(root, "node_modules", "vitest", "vitest.mjs")

const result = spawnSync(process.execPath, [vitest, ...process.argv.slice(2)], { cwd: root, stdio: "inherit" })
process.exit(result.status ?? 1)
