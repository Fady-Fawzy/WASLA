// This file seeds a development-only 29-table SQL-aligned preview dataset.
import { localIsoDate } from "../../utils/dateFormat.js";
import { isDevPreviewEnabled } from "../demoConfig.js";

function isoDay(offset = 0) {
  return localIsoDate(offset);
}

function isoDateTime(offset = 0, hour = 10) {
  return `${isoDay(offset)}T${String(hour).padStart(2, "0")}:00:00Z`;
}

export function createSchemaSeed({ environment } = {}) {
  if (!isDevPreviewEnabled(environment)) {
    throw Error("Schema preview data is restricted to local development.");
  }

  return {
    userAccounts: [
      { User_ID: 1, Uname: "Nour Hassan", Uphone_number: "+201001110001", Uemail: "nour.hassan@wasla.example", Ucreation_date: isoDateTime(-180), Uacc_status: "Active" },
      { User_ID: 2, Uname: "Dina Amin", Uphone_number: "+201001110002", Uemail: "dina.amin@wasla.example", Ucreation_date: isoDateTime(-150), Uacc_status: "Active" },
      { User_ID: 3, Uname: "Omar Sami", Uphone_number: "+201001110003", Uemail: "omar.sami@wasla.example", Ucreation_date: isoDateTime(-120), Uacc_status: "Active" },
      { User_ID: 4, Uname: "Lina Ali", Uphone_number: "+201001110004", Uemail: "lina.ali@wasla.example", Ucreation_date: isoDateTime(-110), Uacc_status: "Active" },
      { User_ID: 5, Uname: "Northline Developments", Uphone_number: "+201002220005", Uemail: "projects@northline.example", Ucreation_date: isoDateTime(-90), Uacc_status: "Active" },
      { User_ID: 6, Uname: "Delta Industrial", Uphone_number: "+201002220006", Uemail: "ops@delta-ind.example", Ucreation_date: isoDateTime(-80), Uacc_status: "Active" },
      { User_ID: 7, Uname: "Rana Adel", Uphone_number: "+201002220007", Uemail: "rana.adel@example.com", Ucreation_date: isoDateTime(-70), Uacc_status: "Active" },
      { User_ID: 8, Uname: "Atlas Steel", Uphone_number: "+201003330008", Uemail: "sales@atlas.example", Ucreation_date: isoDateTime(-140), Uacc_status: "Active" },
      { User_ID: 9, Uname: "Nile Metals", Uphone_number: "+201003330009", Uemail: "bids@nile.example", Ucreation_date: isoDateTime(-130), Uacc_status: "Active" },
      { User_ID: 10, Uname: "Cairo Stoneworks", Uphone_number: "+201003330010", Uemail: "office@stoneworks.example", Ucreation_date: isoDateTime(-3), Uacc_status: "Pending" },
      { User_ID: 11, Uname: "Tarek Zaki", Uphone_number: "+201004440011", Uemail: "tarek.zaki@wasla.example", Ucreation_date: isoDateTime(-100), Uacc_status: "Active" },
      { User_ID: 12, Uname: "Mona Galal", Uphone_number: "+201004440012", Uemail: "mona.galal@wasla.example", Ucreation_date: isoDateTime(-95), Uacc_status: "Active" },
      { User_ID: 13, Uname: "Karim Nabil", Uphone_number: "+201004440013", Uemail: "karim.nabil@wasla.example", Ucreation_date: isoDateTime(-40), Uacc_status: "Active" },
      { User_ID: 14, Uname: "Hany Samir", Uphone_number: null, Uemail: "hany.samir@wasla.example", Ucreation_date: isoDateTime(-200), Uacc_status: "Inactive" },
    ],
    administrators: [
      { User_ID: 1, Atitle: "Super Admin", Adepartment: "Executive", Asalary: 45000 },
      { User_ID: 2, Atitle: "General Admin", Adepartment: "Finance", Asalary: 28000 },
    ],
    engineers: [
      { User_ID: 3, ENGspecialization: "Structural", ENGyear_of_exp: 9, ENGsalary: 32000 },
      { User_ID: 4, ENGspecialization: "Architecture", ENGyear_of_exp: 6, ENGsalary: 26000 },
    ],
    clients: [
      { User_ID: 5, Caddress: "Plot 14, East Cairo Business Park, Cairo" },
      { User_ID: 6, Caddress: "Zone B4, 10th of Ramadan Industrial City" },
      { User_ID: 7, Caddress: "22 El-Nasr St, Maadi, Cairo" },
    ],
    suppliers: [
      { User_ID: 8, Stax_reg_no: "TAX-204-881-01", Srating: 4.8, Saddress: "Industrial Zone 3, Helwan, Cairo" },
      { User_ID: 9, Stax_reg_no: "TAX-309-112-04", Srating: 4.5, Saddress: "KM 28 Cairo-Alexandria Desert Rd" },
      { User_ID: 10, Stax_reg_no: "TAX-415-770-09", Srating: null, Saddress: "Shaq El-Thoaban, Tora, Cairo" },
    ],
    workers: [
      { User_ID: 11, Wsalary: 9500, Wskills: "Formwork, Reinforcement ties", Wavailability: false, Task_ID: 101, Assignment_date: isoDay(-10) },
      { User_ID: 12, Wsalary: 9200, Wskills: "Architectural finishes, Plastering", Wavailability: false, Task_ID: 103, Assignment_date: isoDay(-5) },
      { User_ID: 13, Wsalary: 8800, Wskills: "Masonry, Tiling", Wavailability: true, Task_ID: null, Assignment_date: null },
      { User_ID: 14, Wsalary: 8500, Wskills: "Scaffolding", Wavailability: false, Task_ID: null, Assignment_date: null },
    ],
    warehouses: [
      { WAR_ID: 1, WARname: "Central warehouse", WARaddress: "Logistics Park Gate 2, East Cairo", WARcapacity: 5000, WARphone: "+20227001100" },
    ],
    materials: [
      { MAT_code: "ST-016", MATname: "Reinforcing steel · 16 mm", MATunit_of_measure: "t" },
      { MAT_code: "CM-042", MATname: "Portland cement", MATunit_of_measure: "bags" },
    ],
    workRequests: [
      { WR_ID: 10, WRtitle: "East Cairo Residences — Phase 1", WRdescription: "Full structural and envelope construction for Northline Plot 14.", WRsite_address: "East Cairo, Plot 14", WRsubmission_date: isoDateTime(-60), WRstatus: "Approved", Client_id: 5 },
      { WR_ID: 11, WRtitle: "Delta Logistics Hub — Structural Expansion", WRdescription: "Warehouse loading bay and industrial steel portal expansion.", WRsite_address: "10th of Ramadan, Zone B4", WRsubmission_date: isoDateTime(-45), WRstatus: "Approved", Client_id: 6 },
      { WR_ID: 12, WRtitle: "Palm Court Villa — Private Residence", WRdescription: "Residential concrete structure and exterior facade.", WRsite_address: "Sheikh Zayed, District 4", WRsubmission_date: isoDateTime(-70), WRstatus: "Approved", Client_id: 7 },
      { WR_ID: 13, WRtitle: "Northline Site Office — Prefab Fit-out", WRdescription: "Turnkey site office assembly and MEP commissioning.", WRsite_address: "East Cairo, Gate 2", WRsubmission_date: isoDateTime(-90), WRstatus: "Approved", Client_id: 5 },
      { WR_ID: 14, WRtitle: "Annex Warehouse Foundation", WRdescription: "Soil slab reinforcement and boundary retaining wall behind Sector 4.", WRsite_address: "Zone B, 6th of October", WRsubmission_date: isoDateTime(-5), WRstatus: "Pending", Client_id: 5 },
      { WR_ID: 15, WRtitle: "Plot 19 Loading Bay Shelters", WRdescription: "Steel canopy fabrication for Plot 19 cold-chain docks.", WRsite_address: "Plot 19, 10th of Ramadan", WRsubmission_date: isoDateTime(-2), WRstatus: "Approved", Client_id: 5 },
    ],
    clientQuotations: [
      { CQ_ID: 1, CQissue_date: isoDay(-55), CQvalid_until_date: isoDay(30), CQproposed_total_amount: 1850000, QCsummary: "Phase 1 East Cairo structure and podium works.", QCdecision_status: "Accepted", Admin_id: 1, Work_request_id: 10 },
      { CQ_ID: 2, CQissue_date: isoDay(-40), CQvalid_until_date: isoDay(35), CQproposed_total_amount: 1240000, QCsummary: "Industrial steel bay expansion and floor slab.", QCdecision_status: "Accepted", Admin_id: 1, Work_request_id: 11 },
      { CQ_ID: 3, CQissue_date: isoDay(-65), CQvalid_until_date: isoDay(20), CQproposed_total_amount: 690000, QCsummary: "Palm Court residential finish package.", QCdecision_status: "Accepted", Admin_id: 1, Work_request_id: 12 },
      { CQ_ID: 4, CQissue_date: isoDay(-85), CQvalid_until_date: isoDay(-10), QCsummary: "Site office assembly and handover.", CQproposed_total_amount: 310000, QCdecision_status: "Accepted", Admin_id: 1, Work_request_id: 13 },
      { CQ_ID: 5, CQissue_date: isoDay(-1), CQvalid_until_date: isoDay(19), CQproposed_total_amount: 420000, QCsummary: "Plot 19 shelter steelworks — ready for project kickoff once accepted.", QCdecision_status: "Pending", Admin_id: 1, Work_request_id: 15 },
    ],
    projects: [
      { P_ID: 101, Pname: "East Cairo Residences", Plocation: "East Cairo, Plot 14", Papproved_budget: 1850000, Pstatus: "In progress", Pcompletion_percent: 64, Pactual_end_date: null, Ptarget_date: isoDay(45), Pstart_date: isoDay(-50), Leader_eng_id: 3, Assignment_date: isoDay(-50), Client_quotation_id: 1 },
      { P_ID: 102, Pname: "Delta Logistics Hub", Plocation: "10th of Ramadan, Zone B4", Papproved_budget: 1240000, Pstatus: "In progress", Pcompletion_percent: 38, Pactual_end_date: null, Ptarget_date: isoDay(60), Pstart_date: isoDay(-35), Leader_eng_id: 4, Assignment_date: isoDay(-35), Client_quotation_id: 2 },
      { P_ID: 103, Pname: "Palm Court Villa", Plocation: "Sheikh Zayed, District 4", Papproved_budget: 690000, Pstatus: "On hold", Pcompletion_percent: 81, Pactual_end_date: null, Ptarget_date: isoDay(22), Pstart_date: isoDay(-60), Leader_eng_id: 3, Assignment_date: isoDay(-60), Client_quotation_id: 3 },
      { P_ID: 104, Pname: "Northline Site Office", Plocation: "East Cairo, Gate 2", Papproved_budget: 310000, Pstatus: "Completed", Pcompletion_percent: 100, Pactual_end_date: isoDay(-12), Ptarget_date: isoDay(-10), Pstart_date: isoDay(-80), Leader_eng_id: 4, Assignment_date: isoDay(-80), Client_quotation_id: 4 },
    ],
    projectTasks: [
      { PT_ID: 101, PTname: "Inspect slab reinforcement", PTdescription: "Verify bar spacing and cover before concrete pour.", PTstart_date: isoDay(-12), PTdeadline_date: isoDay(-2), PTtask_status: "In progress", Supervisor_eng_id: 4, Project_ID: 101 },
      { PT_ID: 102, PTname: "Pour podium slab", PTdescription: "Coordinate concrete slump test and pour.", PTstart_date: isoDay(-6), PTdeadline_date: isoDay(5), PTtask_status: "In progress", Supervisor_eng_id: 3, Project_ID: 101 },
      { PT_ID: 103, PTname: "Check loading bay finishes", PTdescription: "Epoxy edge seal and loading dock kerb alignment.", PTstart_date: isoDay(-7), PTdeadline_date: isoDay(2), PTtask_status: "In progress", Supervisor_eng_id: 4, Project_ID: 102 },
      { PT_ID: 104, PTname: "Finish stair landing", PTdescription: "Suspended while Palm Court Villa is On hold.", PTstart_date: isoDay(-20), PTdeadline_date: isoDay(-8), PTtask_status: "In progress", Supervisor_eng_id: 3, Project_ID: 103 },
      { PT_ID: 105, PTname: "Hand over site office", PTdescription: "Final snag clearance completed before closure.", PTstart_date: isoDay(-25), PTdeadline_date: isoDay(-14), PTtask_status: "Completed", Supervisor_eng_id: 4, Project_ID: 104 },
    ],
    siteInspections: [
      { SI_ID: 14, SIdate: isoDateTime(3, 10), SIdescription: "East Cairo podium structural check", SInotes: "Confirm slab tie clearance before pour.", SIestimated_cost: 4500, SIstatus: "Scheduled", Cond_Engineer_ID: 3, Assignment_date: isoDay(-3), P_ID: 101 },
      { SI_ID: 17, SIdate: isoDateTime(6, 11), SIdescription: "Delta Logistics Hub loading bay audit", SInotes: "Inspect floor joint tolerances.", SIestimated_cost: 3800, SIstatus: "Scheduled", Cond_Engineer_ID: 4, Assignment_date: isoDay(-2), P_ID: 102 },
    ],
    workRequestSiteInspections: [
      { SI_ID: 14, WR_ID: 10 },
      { SI_ID: 17, WR_ID: 11 },
    ],
    warehouseMaterials: [
      { Warehouse_id: 1, Material_code: "ST-016", Available_Quantity: 45 },
      { Warehouse_id: 1, Material_code: "CM-042", Available_Quantity: 120 },
    ],
    projectStocks: [
      { Project_ID: 101, Material_code: "ST-016", Allocated_Quantity: 36, Consumed_Quantity: 14 },
      { Project_ID: 101, Material_code: "CM-042", Allocated_Quantity: 280, Consumed_Quantity: 150 },
      { Project_ID: 102, Material_code: "ST-016", Allocated_Quantity: 22, Consumed_Quantity: 11 },
      { Project_ID: 103, Material_code: "CM-042", Allocated_Quantity: 90, Consumed_Quantity: 74 },
      // Northline Site Office is Completed and still holds unconsumed stock: surplus the system moves on.
      { Project_ID: 104, Material_code: "ST-016", Allocated_Quantity: 10, Consumed_Quantity: 4 },
      { Project_ID: 104, Material_code: "CM-042", Allocated_Quantity: 75, Consumed_Quantity: 20 },
    ],
    projectMaterialRequests: [
      // Requests start Pending; the system moves them to Approved and Fulfilled as material is covered and delivered.
      { PMR_ID: 31, PMRstatus: "Pending", PMRpriority: "High", PMRdate: isoDay(-6), PMRnotes: "Needed ahead of podium slab concrete placement.", PMRneeded_by_date: isoDay(3), Project_ID: 101 },
      { PMR_ID: 32, PMRstatus: "Pending", PMRpriority: "Normal", PMRdate: isoDay(-1), PMRnotes: "Cement batch for loading bay aprons.", PMRneeded_by_date: isoDay(5), Project_ID: 102 },
      { PMR_ID: 33, PMRstatus: "Pending", PMRpriority: "Low", PMRdate: isoDay(-1), PMRnotes: "Extra steel for the loading bay portals.", PMRneeded_by_date: isoDay(8), Project_ID: 102 },
    ],
    projectMaterialRequestsMaterials: [
      { Project_material_request_id: 31, Material_code: "ST-016", Quantity: 32 },
      { Project_material_request_id: 32, Material_code: "CM-042", Quantity: 40 },
      { Project_material_request_id: 33, Material_code: "ST-016", Quantity: 20 },
    ],
    companyMaterialRequests: [
      { CMR_ID: 36, CMRclosing_date: isoDay(10), CMRissue_date: isoDay(-3), CMR_status: "Open", Admin_id: 1, Warehouse_id: 1 },
    ],
    companyRequestContainsMaterials: [
      { Company_material_request_id: 36, Material_code: "ST-016", Target_unit_price: 41500 },
    ],
    supplierOffers: [
      { SO_ID: 41, SOsubmission_date: isoDateTime(-2), SOstatus: "Submitted", SOvalidity_days: 7, Supplier_id: 8, Company_material_request_id: 36 },
      { SO_ID: 42, SOsubmission_date: isoDateTime(-1), SOstatus: "Accepted", SOvalidity_days: 10, Supplier_id: 9, Company_material_request_id: 36 },
    ],
    offerContainsMaterials: [
      { Supplier_offer_id: 41, Material_code: "ST-016", Qty: 20, Unit_Price: 42000 },
      { Supplier_offer_id: 42, Material_code: "ST-016", Qty: 20, Unit_Price: 41100 },
    ],
    materialTransfers: [
      { MT_ID: 28, MTdate: isoDateTime(-1), MTstatus: "Pending", MTtype: "Warehouse to Project", Admin_id: 1 },
    ],
    transferringDetails: [
      { Material_transfer_ID: 28, Source_project: null, Destination_project: 101, Involved_warehouse_id: 1 },
    ],
    transferredMaterials: [
      { Material_transfer_ID: 28, Material_code: "ST-016", Quantity: 12 },
    ],
    payments: [
      { PAY_ref: "PAY-SUP-084", PAYamount: 822000, PAYdate: isoDateTime(-1), PAYstatus: "Pending", PAYvalidation_link: "https://files.wasla.example/receipts/PAY-SUP-084.pdf", Supplier_offer_id: 42, Admin_id: 2, Verification_date: null },
      { PAY_ref: "PAY-SUP-073", PAYamount: 310000, PAYdate: isoDateTime(-15), PAYstatus: "Verified", PAYvalidation_link: "https://files.wasla.example/receipts/PAY-SUP-073.pdf", Supplier_offer_id: 41, Admin_id: 2, Verification_date: isoDateTime(-14) },
    ],
    paymentProjects: [
      { PAY_ref: "PAY-SUP-084", Project_ID: 101 },
    ],
    messages: [
      { M_ID: 1, Msubject: "Slab reinforcement inspection alignment", Mbody: "Please confirm bar spacing before Thursday inspection.", Msent_time: isoDateTime(-2, 9), Sender_ID: 4, Recipient_ID: 11 },
      { M_ID: 2, Msubject: "Slab reinforcement inspection alignment", Mbody: "Bays B2-B4 ties are aligned for supervisor check.", Msent_time: isoDateTime(-1, 14), Sender_ID: 11, Recipient_ID: 4 },
      { M_ID: 3, Msubject: "East Cairo Residences quotation", Mbody: "Accepted quotation CQ-01; project kickoff scheduled.", Msent_time: isoDateTime(-4, 11), Sender_ID: 1, Recipient_ID: 5 },
      { M_ID: 4, Msubject: "Company Request CMR-36 — Steel offer", Mbody: "Offer SO-42 is under finance verification.", Msent_time: isoDateTime(-1, 16), Sender_ID: 2, Recipient_ID: 9 },
    ],
    complaints: [
      { COM_ID: 8, COMsubject: "Loading dock access delay", COMbody: "Deliveries waited 45 minutes at Zone B4 gate.", COMsent_date: isoDateTime(-2, 13), COMstatus: "Open", Comp_User_ID: 6 },
      { COM_ID: 4, COMsubject: "Quotation tax invoice formatting", COMbody: "Tax registration display verified with finance.", COMsent_date: isoDateTime(-10, 12), COMstatus: "Resolved", Comp_User_ID: 9 },
    ],
  };
}
