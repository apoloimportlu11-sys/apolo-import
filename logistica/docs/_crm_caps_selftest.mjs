/**
 * Autoprueba local del contrato crmSheetCapabilities (espejo del TS, sin BD).
 * Ejecutar: node logistica/docs/_crm_caps_selftest.mjs
 */
function crmSheetCapabilities(role) {
  const isManager = role === "admin" || role === "supervisor";
  const isVendor = role === "vendor";
  return {
    canView: isManager || isVendor,
    canEditCommercial: isManager || isVendor,
    canCreate: isManager || isVendor,
    canArchive: isManager,
    canAssignSeller: isManager,
    canManageWorkbooks: isManager,
    canImportReplace: isManager,
    isManager,
    isVendor,
  };
}

const cases = [
  ["admin", { canArchive: true, canAssignSeller: true, canImportReplace: true, isVendor: false }],
  ["supervisor", { canArchive: true, canCreate: true, isManager: true }],
  [
    "vendor",
    {
      canArchive: false,
      canAssignSeller: false,
      canImportReplace: false,
      canEditCommercial: true,
      canCreate: true,
    },
  ],
  ["editor", { canView: false, canEditCommercial: false, canCreate: false }],
  [null, { canView: false, canArchive: false }],
];

let failed = 0;
for (const [role, expect] of cases) {
  const got = crmSheetCapabilities(role);
  for (const [k, v] of Object.entries(expect)) {
    if (got[k] !== v) {
      console.error(`FAIL role=${role} ${k}: expected ${v} got ${got[k]}`);
      failed += 1;
    }
  }
}

if (failed) {
  console.error(`FAILED ${failed}`);
  process.exit(1);
}
console.log("OK crmSheetCapabilities selftest");
