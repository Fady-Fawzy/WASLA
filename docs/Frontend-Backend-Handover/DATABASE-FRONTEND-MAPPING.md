# WASLA Database-to-Frontend Mapping

**Authoritative Schema:** `schema.txt` (`WASLA_DB`, 29 SQL Server tables)
**Schema SHA-256:** `7914FF5E0A699FC5BC8514E0E70C2429AE59FC10222E9D8FA1A885642C11662A`
**Frontend Canonical Modules:** [`frontend/src/services/schema/waslaSchema.js`](../../frontend/src/services/schema/waslaSchema.js), [`frontend/src/services/api/mappers.js`](../../frontend/src/services/api/mappers.js)

> `schema.txt` is treated as strictly read-only. Every frontend model, validator, and DTO mapper conforms directly to its exact table names, column names, keys, nullability, and `CHECK` constraints.

---

## 1. Authoritative 29-Table Mapping Reference

| # | SQL Table | Primary Key | Key Columns & Foreign Keys | Frontend Mapper / Model | Display Ref Prefix |
|---|---|---|---|---|---|
| 1 | `dbo.UserAccount` | `User_ID` (`INT IDENTITY`) | `Uname (150)`, `Uphone_number (20 NULL)`, `Uemail (254 UNIQUE)`, `Upassword`, `Ucreation_date`, `Uacc_status (30, DEFAULT 'Pending')` | `mapUserAccountDto` (`userId`, `name`, `phone`, `email`, `createdAt`, `accStatus`) | `USR-{id}` |
| 2 | `dbo.Administrator` | `User_ID` (FK -> `UserAccount`) | `Atitle (100)`, `Adepartment (100)`, `Asalary (>=0)` | `user.administrator` (`title`, `department`, `salary`) | — |
| 3 | `dbo.Engineer` | `User_ID` (FK -> `UserAccount`) | `ENGspecialization (150)`, `ENGyear_of_exp (>=0)`, `ENGsalary (>=0)` | `user.engineer` (`specialization`, `yearsOfExp`, `salary`) | — |
| 4 | `dbo.Client` | `User_ID` (FK -> `UserAccount`) | `Caddress (500 NOT NULL)` | `user.client` (`address`) | — |
| 5 | `dbo.Supplier` | `User_ID` (FK -> `UserAccount`) | `Stax_reg_no (50 NOT NULL)`, `Srating (0..5 NULL)`, `Saddress (500 NOT NULL)` | `user.supplier` (`taxRegNo`, `rating`, `address`) | — |
| 6 | `dbo.Worker` | `User_ID` (FK -> `UserAccount`) | `Wsalary (>=0)`, `Wskills (NULL)`, `Wavailability (BIT DEFAULT 1)`, `Task_ID (NULL FK -> ProjectTask)`, `Assignment_date (DATE NULL)` | `user.worker` (`salary`, `skills`, `availability`, `taskId`, `assignmentDate`) | — |
| 7 | `dbo.Warehouse` | `WAR_ID` (`INT IDENTITY`) | `WARname (150)`, `WARaddress (500)`, `WARcapacity (>=0)`, `WARphone (20 NULL)` | `mapWarehouseDto` | `WAR-{id}` |
| 8 | `dbo.Material` | `MAT_code` (`NVARCHAR(50)`) | `MATname (200)`, `MATunit_of_measure (50)` | `mapMaterialDto` (`code`, `name`, `unitOfMeasure`) | `MAT_code` |
| 9 | `dbo.WorkRequest` | `WR_ID` (`INT IDENTITY`) | `WRtitle (200)`, `WRdescription`, `WRsite_address (500)`, `WRsubmission_date`, `WRstatus (50)`, `Client_id` (FK -> `Client`) | `mapWorkRequestDto` | `WR-{id}` |
| 10 | `dbo.ClientQuotation` | `CQ_ID` (`INT IDENTITY`) | `CQissue_date`, `CQvalid_until_date (>=issue)`, `CQproposed_total_amount (>=0)`, **`QCsummary`**, **`QCdecision_status (50)`**, `Admin_id` (FK -> `Administrator`), `Work_request_id` (FK -> `WorkRequest`) | `mapClientQuotationDto` | `CQ-{id}` |
| 11 | `dbo.CompanyMaterialRequest` | `CMR_ID` (`INT IDENTITY`) | `CMRissue_date`, `CMRclosing_date (NULL or >=issue)`, `CMR_status (50)`, `Admin_id` (FK -> `Administrator`), `Warehouse_id` (FK -> `Warehouse`) | `mapCompanyMaterialRequestDto` | `CMR-{id}` |
| 12 | `dbo.Project` | `P_ID` (`INT IDENTITY`) | `Pname (200)`, `Plocation (500)`, `Papproved_budget (>=0)`, `Pstatus (50)`, `Pcompletion_percent (0..100)`, `Pstart_date`, `Ptarget_date (>=start)`, `Pactual_end_date (NULL or >=start)`, `Leader_eng_id` (FK -> `Engineer`), `Assignment_date`, `Client_quotation_id` (FK -> `ClientQuotation`) | `mapProjectDto` | `PR-{id}` |
| 13 | `dbo.ProjectTask` | `PT_ID` (`INT IDENTITY`) | `PTname (200)`, `PTdescription (NULL)`, `PTstart_date`, `PTdeadline_date (>=start)`, `PTtask_status (50)`, `Supervisor_eng_id` (FK -> `Engineer`), `Project_ID` (FK -> `Project`) | `mapProjectTaskDto` | `PT-{id}` |
| 14 | `dbo.SiteInspection` | `SI_ID` (`INT IDENTITY`) | `SIdate`, `SIdescription`, `SInotes (NULL)`, `SIestimated_cost (>=0)`, `SIstatus (50)`, `Cond_Engineer_ID` (FK -> `Engineer`), `Assignment_date`, **`P_ID (NOT NULL FK -> Project)`** | `mapSiteInspectionDto` | `SI-{id}` |
| 15 | `dbo.[Message]` | `M_ID` (`INT IDENTITY`) | **`Msubject (255 NOT NULL)`**, `Mbody`, `Msent_time`, `Sender_ID` (FK -> `UserAccount`), `Recipient_ID` (FK -> `UserAccount`) | `mapMessageDto` + `groupMessagesIntoThreads` | `MSG-{id}` |
| 16 | `dbo.Complaint` | `COM_ID` (`INT IDENTITY`) | `COMsubject (255)`, `COMbody`, `COMsent_date`, `COMstatus (50)`, `Comp_User_ID` (FK -> `UserAccount`) | `mapComplaintDto` | `CMP-{id}` |
| 17 | `dbo.MaterialTransfer` | `MT_ID` (`INT IDENTITY`) | `MTdate`, `MTstatus (50)`, `MTtype (50)`, `Admin_id` (FK -> `Administrator`) | `mapMaterialTransferDto` | `MT-{id}` |
| 18 | `dbo.SupplierOffer` | `SO_ID` (`INT IDENTITY`) | `SOsubmission_date`, `SOstatus (50)`, `SOvalidity_days (>=0)`, `Supplier_id` (FK -> `Supplier`), `Company_material_request_id` (FK -> `CompanyMaterialRequest`) | `mapSupplierOfferDto` | `SO-{id}` |
| 19 | `dbo.Payment` | `PAY_ref` (`NVARCHAR(100)`) | `PAYamount (>=0)`, `PAYdate`, `PAYstatus (50)`, `PAYvalidation_link (2048 NULL)`, **`Supplier_offer_id (NOT NULL FK -> SupplierOffer)`**, **`Admin_id (NOT NULL FK -> Administrator)`**, `Verification_date (NULL)` | `mapPaymentDto` | `PAY_ref` |
| 20 | `dbo.ProjectMaterialRequest` | `PMR_ID` (`INT IDENTITY`) | `PMRstatus (50)`, `PMRpriority (30)`, `PMRdate`, `PMRnotes (NULL)`, `PMRneeded_by_date (>=date)`, `Project_ID` (FK -> `Project`) | `mapProjectMaterialRequestDto` | `PMR-{id}` |
| 21 | `dbo.WorkRequestSiteInspection` | `(SI_ID, WR_ID)` | `SI_ID` (FK -> `SiteInspection`), `WR_ID` (FK -> `WorkRequest`) | `SiteInspection.workRequestIds[]` | — |
| 22 | `dbo.OfferContainsMaterial` | `(Supplier_offer_id, Material_code)` | `Qty (>0 DECIMAL(18,3))`, `Unit_Price (>=0 DECIMAL(18,2))` | `SupplierOffer.items[]` | — |
| 23 | `dbo.CompanyRequestContainsMaterial` | `(Company_material_request_id, Material_code)` | **`Target_unit_price (>=0 DECIMAL(18,2))` ONLY** | `CompanyMaterialRequest.items[]` | — |
| 24 | `dbo.PaymentProject` | `PAY_ref` (FK -> `Payment`) | `Project_ID` (FK -> `Project`) | `Payment.projectId` | — |
| 25 | `dbo.ProjectMaterialRequestsMaterial` | `(Project_material_request_id, Material_code)` | `Quantity (>0 DECIMAL(18,3))` | `ProjectMaterialRequest.items[]` | — |
| 26 | `dbo.WarehouseMaterial` | `(Warehouse_id, Material_code)` | **`Available_Quantity (>=0 DECIMAL(18,3))` ONLY** | `mapWarehouseStockDto` | — |
| 27 | `dbo.TransferringDetails` | `Material_transfer_ID` (FK -> `MaterialTransfer`) | `Source_project (NULL FK -> Project)`, `Destination_project (NULL FK -> Project)`, `Involved_warehouse_id (NULL FK -> Warehouse)` | `MaterialTransfer.{sourceProjectId, destinationProjectId, involvedWarehouseId}` | — |
| 28 | `dbo.TransferredMaterials` | `(Material_transfer_ID, Material_code)` | `Quantity (>0 DECIMAL(18,3))` | `MaterialTransfer.items[]` | — |
| 29 | `dbo.ProjectStock` | `(Project_ID, Material_code)` | **`Allocated_Quantity (>=0)`, `Consumed_Quantity (>=0)` ONLY** | `mapProjectStockDto` | — |

---

## 2. Exact SQL Column Naming & Relationship Pitfalls

Backend EF Core entity configurations and DTO serializers should explicitly note these exact schema details from `schema.txt`:

1. **`ClientQuotation` column spelling:** Columns are named `QCsummary` and `QCdecision_status` (note `QC` prefix, not `CQ`), while dates and amount use `CQissue_date`, `CQvalid_until_date`, and `CQproposed_total_amount`.
2. **Disjoint 1:1 User Subtypes (No `Role` column):** `dbo.UserAccount` does not contain a `Role` discriminator column. A user's role is determined by which subtype table holds their `User_ID` PK/FK (`Administrator`, `Engineer`, `Client`, `Supplier`, `Worker`).
3. **`Worker.Task_ID` (`0..1` Cardinality):** `ProjectTask` does **not** have a `Worker_ID` column. Instead, `dbo.Worker` holds one nullable `Task_ID` + `Assignment_date`. One task can have `0..N` workers pointing to it, while each worker holds at most `1` assigned task at a time.
4. **`SiteInspection.P_ID NOT NULL`:** Every `SiteInspection` must reference an existing `Project(P_ID)`. Optional work-request associations live in `WorkRequestSiteInspection(SI_ID, WR_ID)`.
5. **`Payment.Supplier_offer_id NOT NULL`:** `dbo.Payment` exclusively represents payments tied to a `SupplierOffer` and verifying `Administrator`, optionally linked to one `Project` via `PaymentProject`. There is no client payment foreign key.
6. **`CompanyRequestContainsMaterial` has no quantity column:** Only `Target_unit_price` exists on CMR material lines. Quantities (`Qty > 0`) exist on `OfferContainsMaterial` only.
7. **No stock reservations or surplus columns:** `WarehouseMaterial` stores `Available_Quantity` only; `ProjectStock` stores `Allocated_Quantity` and `Consumed_Quantity` only.
8. **No `PMR_ID` foreign key on `MaterialTransfer`:** Material transfers route via `TransferringDetails(Source_project, Destination_project, Involved_warehouse_id)` and line quantities via `TransferredMaterials`.
9. **Bracketed SQL table name:** `dbo.[Message]` uses a reserved identifier and requires `Msubject NVARCHAR(255) NOT NULL`.

---

## 3. Derived Presentation-Only Frontend Properties

These fields are computed strictly in the React presentation layer (`mappers.js`) and MUST NOT be mistaken for persisted database columns:

| Frontend Field | Source Calculation |
|---|---|
| `displayRef` (`PR-101`, `WR-10`, `USR-03`, etc.) | Formatted from numeric PK via `deriveDisplayRef(prefix, id)`. API requests always transmit canonical integer IDs (or string PKs `MAT_code`, `PAY_ref`). |
| `Project.isOperational` / `Project.isReadOnly` | `status === "In progress"` / `status === "On hold" \|\| status === "Completed"`. |
| `ProjectStock.remainingQuantity` | `Allocated_Quantity - Consumed_Quantity` (rounded to 3 decimal places). |
| `ClientQuotation.isExpired` / `canRespond` | `validUntilDate < today` / `decisionStatus === "Pending" && !isExpired && !hasAcceptedSibling`. |
| `ProjectTask.isOverdue` | `taskStatus !== "Completed" && deadlineDate < today`. |
| `SupplierOffer.validUntilDate` / `isExpired` / `lineTotal` / `totalAmount` | Derived from `SOsubmission_date + SOvalidity_days` and `SUM(Qty * Unit_Price)`. |
| Virtual message threads (`THREAD-{counterpartyId}`) | Grouped client-side by `groupMessagesIntoThreads()` from flat `dbo.[Message]` rows. |

---

## 4. Mirrored Validation Bounds (`waslaSchema.js`)

Frontend validators mirror SQL Server column lengths and `CHECK` constraints before calling the API (Backend must still enforce every constraint authoritatively):

- **String Lengths (`NVARCHAR`):** `Uname <= 150`, `Uphone_number <= 20`, `Uemail <= 254`, `Uacc_status <= 30`, `Atitle <= 100`, `Adepartment <= 100`, `ENGspecialization <= 150`, `Caddress <= 500`, `Stax_reg_no <= 50`, `Saddress <= 500`, `WARname <= 150`, `WARaddress <= 500`, `WARphone <= 20`, `MAT_code <= 50`, `MATname <= 200`, `MATunit_of_measure <= 50`, `WRtitle <= 200`, `WRsite_address <= 500`, `Pname <= 200`, `Plocation <= 500`, `PTname <= 200`, `Msubject <= 255`, `COMsubject <= 255`, `PAY_ref <= 100`, `PAYvalidation_link <= 2048`, `PMRpriority <= 30`, status fields `<= 50`.
- **Numeric `CHECK` Constraints:** `>= 0` on salaries, `ENGyear_of_exp`, `WARcapacity`, `CQproposed_total_amount`, `Papproved_budget`, `SIestimated_cost`, `SOvalidity_days`, `PAYamount`, `Unit_Price`, `Target_unit_price`, `Available_Quantity`, `Allocated_Quantity`, `Consumed_Quantity`; `> 0` on `OfferContainsMaterial.Qty`, `ProjectMaterialRequestsMaterial.Quantity`, `TransferredMaterials.Quantity`; `0..5` on `Srating`; `0..100` on `Pcompletion_percent`; `Consumed_Quantity <= Allocated_Quantity`.
- **Date `CHECK` Constraints:** `CQvalid_until_date >= CQissue_date`, `CMRclosing_date >= CMRissue_date`, `Ptarget_date >= Pstart_date`, `Pactual_end_date >= Pstart_date`, `PTdeadline_date >= PTstart_date`, `PMRneeded_by_date >= PMRdate`.
