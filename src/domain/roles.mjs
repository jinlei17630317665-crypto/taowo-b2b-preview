export const buyerContractRoles = Object.freeze(["legal","owner"]);
const supplierEditors = Object.freeze(["admin","legal"]);
export const supplierContractRoles = Object.freeze(["admin","legal","manager"]);

export const canMaintainContractTemplate = actor =>
  actor?.end === "supplier" && supplierEditors.includes(actor.role);
