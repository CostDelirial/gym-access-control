import { vi } from "vitest"

// Las unitarias no tienen base de datos: la bitácora se sustituye por un mock en todas.
// Cada prueba puede revisar qué se auditó con vi.mocked(auditService.record)
vi.mock("../../src/modules/audit/services/audit.service", () => ({
    auditService: { record: vi.fn(async () => undefined), recordMany: vi.fn(async () => undefined) },
    SYSTEM_ACTOR: { type: "system", id: null, name: "Sistema", email: null, role: null },
    ANONYMOUS_ACTOR: { type: "anonymous", id: null, name: null, email: null, role: null },
}))
