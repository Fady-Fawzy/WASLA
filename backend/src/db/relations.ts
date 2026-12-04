// Drizzle relational-query metadata. These declarations add no DDL; they only let
// `db.query.<table>.findMany({ with: { ... } })` navigate the 46 FKs declared in schema.ts.
// Relation field names match the former Prisma models so module code reads the same.

import { relations } from "drizzle-orm";
import {
  administrator,
  client,
  clientQuotation,
  companyMaterialRequest,
  companyRequestContainsMaterial,
  complaint,
  engineer,
  material,
  materialTransfer,
  message,
  offerContainsMaterial,
  payment,
  paymentProject,
  project,
  projectMaterialRequest,
  projectMaterialRequestsMaterial,
  projectStock,
  projectTask,
  siteInspection,
  supplier,
  supplierOffer,
  transferredMaterials,
  transferringDetails,
  userAccount,
  warehouse,
  warehouseMaterial,
  worker,
  workRequest,
  workRequestSiteInspection,
} from "./schema.js";

export const userAccountRelations = relations(userAccount, ({ one, many }) => ({
  administrator: one(administrator),
  engineer: one(engineer),
  client: one(client),
  supplier: one(supplier),
  worker: one(worker),
  sentMessages: many(message, { relationName: "MessageSender" }),
  receivedMessages: many(message, { relationName: "MessageRecipient" }),
  complaints: many(complaint),
}));

export const administratorRelations = relations(administrator, ({ one, many }) => ({
  userAccount: one(userAccount, { fields: [administrator.User_ID], references: [userAccount.User_ID] }),
  clientQuotations: many(clientQuotation),
  companyMaterialRequests: many(companyMaterialRequest),
  materialTransfers: many(materialTransfer),
  verifiedPayments: many(payment),
}));

export const engineerRelations = relations(engineer, ({ one, many }) => ({
  userAccount: one(userAccount, { fields: [engineer.User_ID], references: [userAccount.User_ID] }),
  ledProjects: many(project, { relationName: "ProjectLeaderEngineer" }),
  supervisedTasks: many(projectTask, { relationName: "TaskSupervisorEngineer" }),
  conductedInspections: many(siteInspection, { relationName: "InspectionConductingEngineer" }),
}));

export const clientRelations = relations(client, ({ one, many }) => ({
  userAccount: one(userAccount, { fields: [client.User_ID], references: [userAccount.User_ID] }),
  workRequests: many(workRequest),
}));

export const supplierRelations = relations(supplier, ({ one, many }) => ({
  userAccount: one(userAccount, { fields: [supplier.User_ID], references: [userAccount.User_ID] }),
  supplierOffers: many(supplierOffer),
}));

export const workerRelations = relations(worker, ({ one }) => ({
  userAccount: one(userAccount, { fields: [worker.User_ID], references: [userAccount.User_ID] }),
  assignedTask: one(projectTask, { fields: [worker.Task_ID], references: [projectTask.PT_ID] }),
}));

export const warehouseRelations = relations(warehouse, ({ many }) => ({
  companyMaterialRequests: many(companyMaterialRequest),
  warehouseMaterials: many(warehouseMaterial),
  transferringDetails: many(transferringDetails),
}));

export const materialRelations = relations(material, ({ many }) => ({
  offerContainsMaterials: many(offerContainsMaterial),
  companyRequestContainsMaterials: many(companyRequestContainsMaterial),
  projectMaterialRequestsMaterial: many(projectMaterialRequestsMaterial),
  warehouseMaterials: many(warehouseMaterial),
  transferredMaterials: many(transferredMaterials),
  projectStocks: many(projectStock),
}));

export const workRequestRelations = relations(workRequest, ({ one, many }) => ({
  client: one(client, { fields: [workRequest.Client_id], references: [client.User_ID] }),
  clientQuotations: many(clientQuotation),
  workRequestSiteInspections: many(workRequestSiteInspection),
}));

export const clientQuotationRelations = relations(clientQuotation, ({ one, many }) => ({
  administrator: one(administrator, {
    fields: [clientQuotation.Admin_id],
    references: [administrator.User_ID],
  }),
  workRequest: one(workRequest, {
    fields: [clientQuotation.Work_request_id],
    references: [workRequest.WR_ID],
  }),
  projects: many(project),
}));

export const companyMaterialRequestRelations = relations(companyMaterialRequest, ({ one, many }) => ({
  administrator: one(administrator, {
    fields: [companyMaterialRequest.Admin_id],
    references: [administrator.User_ID],
  }),
  warehouse: one(warehouse, {
    fields: [companyMaterialRequest.Warehouse_id],
    references: [warehouse.WAR_ID],
  }),
  supplierOffers: many(supplierOffer),
  materials: many(companyRequestContainsMaterial),
}));

export const projectRelations = relations(project, ({ one, many }) => ({
  leaderEngineer: one(engineer, {
    fields: [project.Leader_eng_id],
    references: [engineer.User_ID],
    relationName: "ProjectLeaderEngineer",
  }),
  clientQuotation: one(clientQuotation, {
    fields: [project.Client_quotation_id],
    references: [clientQuotation.CQ_ID],
  }),
  tasks: many(projectTask),
  siteInspections: many(siteInspection),
  projectMaterialRequests: many(projectMaterialRequest),
  paymentProjects: many(paymentProject),
  sourceTransfers: many(transferringDetails, { relationName: "TransferSourceProject" }),
  destinationTransfers: many(transferringDetails, { relationName: "TransferDestinationProject" }),
  projectStocks: many(projectStock),
}));

export const projectTaskRelations = relations(projectTask, ({ one, many }) => ({
  supervisorEngineer: one(engineer, {
    fields: [projectTask.Supervisor_eng_id],
    references: [engineer.User_ID],
    relationName: "TaskSupervisorEngineer",
  }),
  project: one(project, { fields: [projectTask.Project_ID], references: [project.P_ID] }),
  assignedWorkers: many(worker),
}));

export const siteInspectionRelations = relations(siteInspection, ({ one, many }) => ({
  conductingEngineer: one(engineer, {
    fields: [siteInspection.Cond_Engineer_ID],
    references: [engineer.User_ID],
    relationName: "InspectionConductingEngineer",
  }),
  project: one(project, { fields: [siteInspection.P_ID], references: [project.P_ID] }),
  workRequestSiteInspections: many(workRequestSiteInspection),
}));

export const messageRelations = relations(message, ({ one }) => ({
  sender: one(userAccount, {
    fields: [message.Sender_ID],
    references: [userAccount.User_ID],
    relationName: "MessageSender",
  }),
  recipient: one(userAccount, {
    fields: [message.Recipient_ID],
    references: [userAccount.User_ID],
    relationName: "MessageRecipient",
  }),
}));

export const complaintRelations = relations(complaint, ({ one }) => ({
  userAccount: one(userAccount, { fields: [complaint.Comp_User_ID], references: [userAccount.User_ID] }),
}));

export const materialTransferRelations = relations(materialTransfer, ({ one, many }) => ({
  administrator: one(administrator, {
    fields: [materialTransfer.Admin_id],
    references: [administrator.User_ID],
  }),
  transferringDetails: one(transferringDetails),
  transferredMaterials: many(transferredMaterials),
}));

export const supplierOfferRelations = relations(supplierOffer, ({ one, many }) => ({
  supplier: one(supplier, { fields: [supplierOffer.Supplier_id], references: [supplier.User_ID] }),
  companyMaterialRequest: one(companyMaterialRequest, {
    fields: [supplierOffer.Company_material_request_id],
    references: [companyMaterialRequest.CMR_ID],
  }),
  payments: many(payment),
  materials: many(offerContainsMaterial),
}));

export const paymentRelations = relations(payment, ({ one }) => ({
  supplierOffer: one(supplierOffer, {
    fields: [payment.Supplier_offer_id],
    references: [supplierOffer.SO_ID],
  }),
  verifyingAdmin: one(administrator, { fields: [payment.Admin_id], references: [administrator.User_ID] }),
  paymentProject: one(paymentProject),
}));

export const projectMaterialRequestRelations = relations(projectMaterialRequest, ({ one, many }) => ({
  project: one(project, { fields: [projectMaterialRequest.Project_ID], references: [project.P_ID] }),
  materials: many(projectMaterialRequestsMaterial),
}));

export const workRequestSiteInspectionRelations = relations(workRequestSiteInspection, ({ one }) => ({
  siteInspection: one(siteInspection, {
    fields: [workRequestSiteInspection.SI_ID],
    references: [siteInspection.SI_ID],
  }),
  workRequest: one(workRequest, {
    fields: [workRequestSiteInspection.WR_ID],
    references: [workRequest.WR_ID],
  }),
}));

export const offerContainsMaterialRelations = relations(offerContainsMaterial, ({ one }) => ({
  supplierOffer: one(supplierOffer, {
    fields: [offerContainsMaterial.Supplier_offer_id],
    references: [supplierOffer.SO_ID],
  }),
  material: one(material, { fields: [offerContainsMaterial.Material_code], references: [material.MAT_code] }),
}));

export const companyRequestContainsMaterialRelations = relations(companyRequestContainsMaterial, ({ one }) => ({
  companyMaterialRequest: one(companyMaterialRequest, {
    fields: [companyRequestContainsMaterial.Company_material_request_id],
    references: [companyMaterialRequest.CMR_ID],
  }),
  material: one(material, {
    fields: [companyRequestContainsMaterial.Material_code],
    references: [material.MAT_code],
  }),
}));

export const paymentProjectRelations = relations(paymentProject, ({ one }) => ({
  payment: one(payment, { fields: [paymentProject.PAY_ref], references: [payment.PAY_ref] }),
  project: one(project, { fields: [paymentProject.Project_ID], references: [project.P_ID] }),
}));

export const projectMaterialRequestsMaterialRelations = relations(projectMaterialRequestsMaterial, ({ one }) => ({
  projectMaterialRequest: one(projectMaterialRequest, {
    fields: [projectMaterialRequestsMaterial.Project_material_request_id],
    references: [projectMaterialRequest.PMR_ID],
  }),
  material: one(material, {
    fields: [projectMaterialRequestsMaterial.Material_code],
    references: [material.MAT_code],
  }),
}));

export const warehouseMaterialRelations = relations(warehouseMaterial, ({ one }) => ({
  warehouse: one(warehouse, { fields: [warehouseMaterial.Warehouse_id], references: [warehouse.WAR_ID] }),
  material: one(material, { fields: [warehouseMaterial.Material_code], references: [material.MAT_code] }),
}));

export const transferringDetailsRelations = relations(transferringDetails, ({ one }) => ({
  materialTransfer: one(materialTransfer, {
    fields: [transferringDetails.Material_transfer_ID],
    references: [materialTransfer.MT_ID],
  }),
  sourceProject: one(project, {
    fields: [transferringDetails.Source_project],
    references: [project.P_ID],
    relationName: "TransferSourceProject",
  }),
  destinationProject: one(project, {
    fields: [transferringDetails.Destination_project],
    references: [project.P_ID],
    relationName: "TransferDestinationProject",
  }),
  involvedWarehouse: one(warehouse, {
    fields: [transferringDetails.Involved_warehouse_id],
    references: [warehouse.WAR_ID],
  }),
}));

export const transferredMaterialsRelations = relations(transferredMaterials, ({ one }) => ({
  materialTransfer: one(materialTransfer, {
    fields: [transferredMaterials.Material_transfer_ID],
    references: [materialTransfer.MT_ID],
  }),
  material: one(material, { fields: [transferredMaterials.Material_code], references: [material.MAT_code] }),
}));

export const projectStockRelations = relations(projectStock, ({ one }) => ({
  project: one(project, { fields: [projectStock.Project_ID], references: [project.P_ID] }),
  material: one(material, { fields: [projectStock.Material_code], references: [material.MAT_code] }),
}));
