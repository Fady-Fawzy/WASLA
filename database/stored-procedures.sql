-- WASLA stored procedures and report functions (PostgreSQL, schema dbo).
--
-- Apply with `npm run db:procedures` from backend/. Safe to run again: everything is CREATE OR REPLACE,
-- and nothing here creates or alters a table, column, constraint or index.
--
--   Simple procedures   1. sp_file_complaint          Complaint
--                       2. sp_set_complaint_status    Complaint
--                       3. sp_send_message            UserAccount, Message
--                       4. sp_add_warehouse           Warehouse
--   Complex procedures  5. sp_record_client_payment   Project, ClientQuotation, WorkRequest, Payment, PaymentProject
--                       6. sp_decide_supplier_offer   SupplierOffer, CompanyMaterialRequest
--                       7. sp_complete_transfer       MaterialTransfer, TransferringDetails, TransferredMaterials,
--                                                     ProjectStock, WarehouseMaterial
--   Report functions    8. fn_report_statistics       count / min / average / max / total over 14 tables
--                       9. fn_report_projects         one row per project
--                      10. fn_report_engineers        one row per engineer
--                      11. fn_report_suppliers        one row per supplier
--                      12. fn_report_materials        one row per material
--
-- A refused action raises SQLSTATE WA404 (missing) or WA409 (not allowed now), with the message for the
-- user in MESSAGE and the API error code in DETAIL. backend/src/shared/utils/procedures.ts turns them
-- into the matching HTTP errors. Timestamps are stored in UTC, as the application does.

-- 1. Files a complaint: sent now, starts Open.
CREATE OR REPLACE PROCEDURE dbo.sp_file_complaint(
  IN p_user_id integer, IN p_subject varchar, IN p_body text, INOUT p_com_id integer)
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO dbo."Complaint" ("COMsubject", "COMbody", "COMsent_date", "COMstatus", "Comp_User_ID")
  VALUES (p_subject, p_body, now() AT TIME ZONE 'UTC', 'Open', p_user_id)
  RETURNING "COM_ID" INTO p_com_id;
END $$;

-- 2. Resolves or reopens a complaint.
CREATE OR REPLACE PROCEDURE dbo.sp_set_complaint_status(IN p_com_id integer, IN p_status varchar)
LANGUAGE plpgsql AS $$
BEGIN
  UPDATE dbo."Complaint" SET "COMstatus" = p_status WHERE "COM_ID" = p_com_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'WA404', MESSAGE = 'No complaint exists with that ID.', DETAIL = 'COMPLAINT_NOT_FOUND';
  END IF;
END $$;

-- 3. Sends a message now. The recipient must exist and be Active.
CREATE OR REPLACE PROCEDURE dbo.sp_send_message(
  IN p_sender_id integer, IN p_recipient_id integer, IN p_subject varchar, IN p_body text, INOUT p_message_id integer)
LANGUAGE plpgsql AS $$
DECLARE
  v_status dbo."UserAccount"."Uacc_status"%TYPE;
BEGIN
  SELECT "Uacc_status" INTO v_status FROM dbo."UserAccount" WHERE "User_ID" = p_recipient_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'WA404', MESSAGE = 'No account exists with that recipient ID.', DETAIL = 'RECIPIENT_NOT_FOUND';
  ELSIF v_status <> 'Active' THEN
    RAISE EXCEPTION USING ERRCODE = 'WA409', MESSAGE = 'Messages can only be sent to Active accounts.', DETAIL = 'RECIPIENT_NOT_ACTIVE';
  END IF;

  INSERT INTO dbo."Message" ("Msubject", "Mbody", "Msent_time", "Sender_ID", "Recipient_ID")
  VALUES (p_subject, p_body, now() AT TIME ZONE 'UTC', p_sender_id, p_recipient_id)
  RETURNING "M_ID" INTO p_message_id;
END $$;

-- 4. Adds a warehouse. It starts with no stock.
CREATE OR REPLACE PROCEDURE dbo.sp_add_warehouse(
  IN p_name varchar, IN p_address varchar, IN p_capacity numeric, IN p_phone varchar, INOUT p_warehouse_id integer)
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO dbo."Warehouse" ("WARname", "WARaddress", "WARcapacity", "WARphone")
  VALUES (p_name, p_address, p_capacity, p_phone)
  RETURNING "WAR_ID" INTO p_warehouse_id;
END $$;

-- 5. A client records a Pending payment for one of their own projects. The project belongs to the client
--    through its accepted quotation and that quotation's work request; someone else's project is reported
--    as missing, so project numbers are not revealed.
CREATE OR REPLACE PROCEDURE dbo.sp_record_client_payment(
  IN p_client_id integer, IN p_project_id integer, IN p_pay_ref varchar, IN p_amount numeric,
  IN p_date timestamp, IN p_link varchar)
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1
  FROM dbo."Project" p
  JOIN dbo."ClientQuotation" q ON q."CQ_ID" = p."Client_quotation_id"
  JOIN dbo."WorkRequest" w ON w."WR_ID" = q."Work_request_id"
  WHERE p."P_ID" = p_project_id AND w."Client_id" = p_client_id
  FOR SHARE OF p;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'WA404', MESSAGE = 'You have no project with that ID.', DETAIL = 'PROJECT_NOT_FOUND';
  END IF;

  INSERT INTO dbo."Payment" ("PAY_ref", "PAYamount", "PAYdate", "PAYstatus", "PAYvalidation_link")
  VALUES (p_pay_ref, p_amount, p_date, 'Pending', p_link)
  ON CONFLICT ("PAY_ref") DO NOTHING;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'WA409', MESSAGE = 'A payment with this reference already exists.', DETAIL = 'PAYMENT_REF_TAKEN';
  END IF;

  INSERT INTO dbo."PaymentProject" ("PAY_ref", "Project_ID") VALUES (p_pay_ref, p_project_id);
END $$;

-- 6. Accepts or rejects a Submitted offer while its request is Open. Accepting also rejects the request's
--    other Submitted offers and marks the request Awarded. The request row is locked first, so two
--    decisions on the same request run one at a time.
CREATE OR REPLACE PROCEDURE dbo.sp_decide_supplier_offer(
  IN p_offer_id integer, IN p_decision varchar, IN p_today date)
LANGUAGE plpgsql AS $$
DECLARE
  v_request dbo."CompanyMaterialRequest"%ROWTYPE;
  v_offer_status dbo."SupplierOffer"."SOstatus"%TYPE;
BEGIN
  SELECT r.* INTO v_request
  FROM dbo."CompanyMaterialRequest" r
  JOIN dbo."SupplierOffer" o ON o."Company_material_request_id" = r."CMR_ID"
  WHERE o."SO_ID" = p_offer_id
  FOR UPDATE OF r;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'WA404', MESSAGE = 'No supplier offer exists with that ID.', DETAIL = 'OFFER_NOT_FOUND';
  END IF;

  -- Read under the request lock: another decision may have changed the offer meanwhile.
  SELECT "SOstatus" INTO v_offer_status FROM dbo."SupplierOffer" WHERE "SO_ID" = p_offer_id;
  IF v_offer_status <> 'Submitted' THEN
    RAISE EXCEPTION USING ERRCODE = 'WA409', DETAIL = 'OFFER_ALREADY_DECIDED',
      MESSAGE = format('Only Submitted offers can be decided; this one is %s.', v_offer_status);
  ELSIF v_request."CMR_status" <> 'Open' THEN
    RAISE EXCEPTION USING ERRCODE = 'WA409', DETAIL = 'REQUEST_NOT_OPEN',
      MESSAGE = format('The material request is %s, so its offers can no longer be decided.', v_request."CMR_status");
  END IF;

  IF p_decision = 'Accepted' THEN
    IF p_today > v_request."CMRclosing_date" THEN
      RAISE EXCEPTION USING ERRCODE = 'WA409', DETAIL = 'REQUEST_CLOSED',
        MESSAGE = format('The material request closed on %s; offers can no longer be accepted.', v_request."CMRclosing_date");
    END IF;
    UPDATE dbo."SupplierOffer" SET "SOstatus" = 'Rejected'
    WHERE "Company_material_request_id" = v_request."CMR_ID" AND "SOstatus" = 'Submitted' AND "SO_ID" <> p_offer_id;
    UPDATE dbo."CompanyMaterialRequest" SET "CMR_status" = 'Awarded' WHERE "CMR_ID" = v_request."CMR_ID";
  END IF;
  UPDATE dbo."SupplierOffer" SET "SOstatus" = p_decision WHERE "SO_ID" = p_offer_id;
END $$;

-- 7. Completes an Approved transfer: every line leaves the source project or warehouse and reaches the
--    destination. If any line is short, nothing moves and the transfer stays Approved.
CREATE OR REPLACE PROCEDURE dbo.sp_complete_transfer(IN p_transfer_id integer)
LANGUAGE plpgsql AS $$
DECLARE
  v_status dbo."MaterialTransfer"."MTstatus"%TYPE;
  v_ends dbo."TransferringDetails"%ROWTYPE;
  v_line record;
BEGIN
  SELECT "MTstatus" INTO v_status FROM dbo."MaterialTransfer" WHERE "MT_ID" = p_transfer_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'WA404', MESSAGE = 'No material transfer exists with that ID.', DETAIL = 'TRANSFER_NOT_FOUND';
  ELSIF v_status <> 'Approved' THEN
    RAISE EXCEPTION USING ERRCODE = 'WA409', DETAIL = 'TRANSFER_STATUS_CONFLICT',
      MESSAGE = format('A %s transfer cannot become Completed.', v_status);
  END IF;

  SELECT * INTO v_ends FROM dbo."TransferringDetails" WHERE "Material_transfer_ID" = p_transfer_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'WA409', MESSAGE = 'This transfer has no source or destination recorded.', DETAIL = 'TRANSFER_INCOMPLETE';
  END IF;

  FOR v_line IN
    SELECT "Material_code" AS code, "Quantity" AS quantity
    FROM dbo."TransferredMaterials" WHERE "Material_transfer_ID" = p_transfer_id ORDER BY "Material_code"
  LOOP
    -- Out of the source. A project can give only what it was allocated and has not consumed.
    IF v_ends."Source_project" IS NOT NULL THEN
      UPDATE dbo."ProjectStock" SET "Allocated_Quantity" = "Allocated_Quantity" - v_line.quantity
      WHERE "Project_ID" = v_ends."Source_project" AND "Material_code" = v_line.code
        AND "Allocated_Quantity" - "Consumed_Quantity" >= v_line.quantity;
      IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'WA409', DETAIL = 'INSUFFICIENT_STOCK',
          MESSAGE = format('The source project does not hold %s of %s unconsumed.', v_line.quantity, v_line.code);
      END IF;
    ELSE
      UPDATE dbo."WarehouseMaterial" SET "Available_Quantity" = "Available_Quantity" - v_line.quantity
      WHERE "Warehouse_id" = v_ends."Involved_warehouse_id" AND "Material_code" = v_line.code
        AND "Available_Quantity" >= v_line.quantity;
      IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'WA409', DETAIL = 'INSUFFICIENT_STOCK',
          MESSAGE = format('The warehouse does not hold %s of %s.', v_line.quantity, v_line.code);
      END IF;
    END IF;

    -- Into the destination, which gets a stock row if it has none for this material.
    IF v_ends."Destination_project" IS NOT NULL THEN
      INSERT INTO dbo."ProjectStock" AS s ("Project_ID", "Material_code", "Allocated_Quantity", "Consumed_Quantity")
      VALUES (v_ends."Destination_project", v_line.code, v_line.quantity, 0)
      ON CONFLICT ("Project_ID", "Material_code")
      DO UPDATE SET "Allocated_Quantity" = s."Allocated_Quantity" + EXCLUDED."Allocated_Quantity";
    ELSE
      INSERT INTO dbo."WarehouseMaterial" AS s ("Warehouse_id", "Material_code", "Available_Quantity")
      VALUES (v_ends."Involved_warehouse_id", v_line.code, v_line.quantity)
      ON CONFLICT ("Warehouse_id", "Material_code")
      DO UPDATE SET "Available_Quantity" = s."Available_Quantity" + EXCLUDED."Available_Quantity";
    END IF;
  END LOOP;

  UPDATE dbo."MaterialTransfer" SET "MTstatus" = 'Completed' WHERE "MT_ID" = p_transfer_id;
END $$;

-- 8. Managerial statistics over the whole application. Each requested report gets one row per group and
--    one overall row (group_name NULL).
CREATE OR REPLACE FUNCTION dbo.fn_report_statistics(p_reports text[])
RETURNS TABLE (report text, group_name text, records bigint, minimum numeric, average numeric, maximum numeric, total numeric)
LANGUAGE sql STABLE AS $$
  WITH offer_values AS (
    SELECT o."SO_ID", o."SOstatus", sum(l."Qty" * l."Unit_Price") AS amount
    FROM dbo."SupplierOffer" o
    JOIN dbo."OfferContainsMaterial" l ON l."Supplier_offer_id" = o."SO_ID"
    GROUP BY o."SO_ID", o."SOstatus"
  ),
  facts (report, group_name, value) AS (
    SELECT 'projectBudgets', "Pstatus"::text, "Papproved_budget" FROM dbo."Project"
    UNION ALL
    SELECT 'projectCompletion', "Pstatus", "Pcompletion_percent" FROM dbo."Project"
    UNION ALL
    SELECT 'projectDurations', "Pstatus", (COALESCE("Pactual_end_date", "Ptarget_date") - "Pstart_date")::numeric FROM dbo."Project"
    UNION ALL
    SELECT 'taskDurations', "PTtask_status", ("PTdeadline_date" - "PTstart_date")::numeric FROM dbo."ProjectTask"
    UNION ALL
    SELECT 'inspectionCosts', "SIstatus", "SIestimated_cost" FROM dbo."SiteInspection" WHERE "SIestimated_cost" IS NOT NULL
    UNION ALL
    SELECT 'staffSalaries', 'Administrators', "Asalary" FROM dbo."Administrator"
    UNION ALL
    SELECT 'staffSalaries', 'Engineers', "ENGsalary" FROM dbo."Engineer"
    UNION ALL
    SELECT 'staffSalaries', 'Workers', "Wsalary" FROM dbo."Worker"
    UNION ALL
    SELECT 'quotationAmounts', "QCdecision_status", "CQproposed_total_amount" FROM dbo."ClientQuotation"
    UNION ALL
    SELECT 'clientPayments', "PAYstatus", "PAYamount" FROM dbo."Payment" WHERE "Supplier_offer_id" IS NULL
    UNION ALL
    SELECT 'supplierPayments', "PAYstatus", "PAYamount" FROM dbo."Payment" WHERE "Supplier_offer_id" IS NOT NULL
    UNION ALL
    SELECT 'offerValues', "SOstatus", amount FROM offer_values
    UNION ALL
    SELECT 'materialPrices', m."MATname", l."Unit_Price"
    FROM dbo."OfferContainsMaterial" l JOIN dbo."Material" m ON m."MAT_code" = l."Material_code"
  )
  SELECT f.report, f.group_name, count(*), min(f.value), round(avg(f.value), 2), max(f.value), sum(f.value)
  FROM facts f
  WHERE f.report = ANY (p_reports)
  GROUP BY GROUPING SETS ((f.report, f.group_name), (f.report))
  ORDER BY f.report, GROUPING(f.group_name), f.group_name;
$$;

-- 9. One row per project: its people, progress, tasks and money received. Each child table is counted on
--    its own before joining, so rows are not multiplied.
CREATE OR REPLACE FUNCTION dbo.fn_report_projects(p_today date)
RETURNS TABLE (project_name varchar, status varchar, client_name varchar, leader_name varchar, completion numeric,
  target_date date, tasks bigint, overdue_tasks bigint, inspections bigint, budget numeric, paid numeric, remaining numeric)
LANGUAGE sql STABLE AS $$
  SELECT p."Pname", p."Pstatus", cu."Uname", eu."Uname", p."Pcompletion_percent", p."Ptarget_date",
    COALESCE(t.total, 0), COALESCE(t.overdue, 0), COALESCE(i.total, 0),
    p."Papproved_budget", COALESCE(m.paid, 0), p."Papproved_budget" - COALESCE(m.paid, 0)
  FROM dbo."Project" p
  JOIN dbo."ClientQuotation" q ON q."CQ_ID" = p."Client_quotation_id"
  JOIN dbo."WorkRequest" w ON w."WR_ID" = q."Work_request_id"
  JOIN dbo."UserAccount" cu ON cu."User_ID" = w."Client_id"
  JOIN dbo."UserAccount" eu ON eu."User_ID" = p."Leader_eng_id"
  LEFT JOIN (
    SELECT "Project_ID", count(*) AS total,
      count(*) FILTER (WHERE "PTtask_status" <> 'Completed' AND "PTdeadline_date" < p_today) AS overdue
    FROM dbo."ProjectTask" GROUP BY "Project_ID"
  ) t ON t."Project_ID" = p."P_ID"
  LEFT JOIN (SELECT "P_ID", count(*) AS total FROM dbo."SiteInspection" GROUP BY "P_ID") i ON i."P_ID" = p."P_ID"
  LEFT JOIN (
    SELECT pp."Project_ID", sum(pay."PAYamount") AS paid
    FROM dbo."PaymentProject" pp
    JOIN dbo."Payment" pay ON pay."PAY_ref" = pp."PAY_ref"
    WHERE pay."Supplier_offer_id" IS NULL AND pay."PAYstatus" = 'Verified'
    GROUP BY pp."Project_ID"
  ) m ON m."Project_ID" = p."P_ID"
  ORDER BY p."Pstatus", p."Pname";
$$;

-- 10. One row per engineer: the work they lead, supervise and inspect.
CREATE OR REPLACE FUNCTION dbo.fn_report_engineers(p_today date)
RETURNS TABLE (engineer_name varchar, specialization varchar, experience_years integer, projects_led bigint,
  average_completion numeric, tasks bigint, open_tasks bigint, overdue_tasks bigint, inspections bigint)
LANGUAGE sql STABLE AS $$
  SELECT u."Uname", e."ENGspecialization", e."ENGyear_of_exp", COALESCE(p.total, 0), p.completion,
    COALESCE(t.total, 0), COALESCE(t.open, 0), COALESCE(t.overdue, 0), COALESCE(i.total, 0)
  FROM dbo."Engineer" e
  JOIN dbo."UserAccount" u ON u."User_ID" = e."User_ID" AND u."Uacc_status" = 'Active'
  LEFT JOIN (
    SELECT "Leader_eng_id", count(*) AS total, round(avg("Pcompletion_percent"), 2) AS completion
    FROM dbo."Project" GROUP BY "Leader_eng_id"
  ) p ON p."Leader_eng_id" = e."User_ID"
  LEFT JOIN (
    SELECT "Supervisor_eng_id", count(*) AS total,
      count(*) FILTER (WHERE "PTtask_status" <> 'Completed') AS open,
      count(*) FILTER (WHERE "PTtask_status" <> 'Completed' AND "PTdeadline_date" < p_today) AS overdue
    FROM dbo."ProjectTask" GROUP BY "Supervisor_eng_id"
  ) t ON t."Supervisor_eng_id" = e."User_ID"
  LEFT JOIN (SELECT "Cond_Engineer_ID", count(*) AS total FROM dbo."SiteInspection" GROUP BY "Cond_Engineer_ID") i
    ON i."Cond_Engineer_ID" = e."User_ID"
  ORDER BY e."ENGspecialization", u."Uname";
$$;

-- 11. One row per supplier: offers made and won, what the won orders are worth and what was paid.
CREATE OR REPLACE FUNCTION dbo.fn_report_suppliers()
RETURNS TABLE (supplier_name varchar, account_status varchar, offers bigint, offers_won bigint, average_offer numeric,
  won_value numeric, paid numeric, awaiting numeric)
LANGUAGE sql STABLE AS $$
  SELECT u."Uname", u."Uacc_status", COALESCE(o.offers, 0), COALESCE(o.won, 0), o.average, COALESCE(o.won_value, 0),
    COALESCE(m.paid, 0), COALESCE(m.awaiting, 0)
  FROM dbo."Supplier" s
  JOIN dbo."UserAccount" u ON u."User_ID" = s."User_ID"
  LEFT JOIN (
    SELECT v."Supplier_id", count(*) AS offers, count(*) FILTER (WHERE v.won) AS won,
      round(avg(v.amount), 2) AS average, round(sum(v.amount) FILTER (WHERE v.won), 2) AS won_value
    FROM (
      SELECT o."Supplier_id", o."SOstatus" IN ('Accepted', 'Confirmed', 'Shipped', 'Delivered') AS won,
        sum(l."Qty" * l."Unit_Price") AS amount
      FROM dbo."SupplierOffer" o
      LEFT JOIN dbo."OfferContainsMaterial" l ON l."Supplier_offer_id" = o."SO_ID"
      GROUP BY o."SO_ID"
    ) v
    GROUP BY v."Supplier_id"
  ) o ON o."Supplier_id" = s."User_ID"
  LEFT JOIN (
    SELECT o."Supplier_id", sum(pay."PAYamount") FILTER (WHERE pay."PAYstatus" = 'Verified') AS paid,
      sum(pay."PAYamount") FILTER (WHERE pay."PAYstatus" = 'Pending') AS awaiting
    FROM dbo."Payment" pay
    JOIN dbo."SupplierOffer" o ON o."SO_ID" = pay."Supplier_offer_id"
    GROUP BY o."Supplier_id"
  ) m ON m."Supplier_id" = s."User_ID"
  ORDER BY u."Uacc_status", u."Uname";
$$;

-- 12. One row per material: where it is, how much is used and what suppliers ask for it.
CREATE OR REPLACE FUNCTION dbo.fn_report_materials()
RETURNS TABLE (material_name varchar, unit varchar, warehouses bigint, in_warehouses numeric, projects bigint,
  allocated numeric, consumed numeric, on_site numeric, lowest_price numeric, average_price numeric)
LANGUAGE sql STABLE AS $$
  SELECT m."MATname", m."MATunit_of_measure", COALESCE(w.places, 0), COALESCE(w.quantity, 0), COALESCE(p.places, 0),
    COALESCE(p.allocated, 0), COALESCE(p.consumed, 0), COALESCE(p.allocated - p.consumed, 0), l.lowest, l.average
  FROM dbo."Material" m
  LEFT JOIN (
    SELECT "Material_code", count(*) FILTER (WHERE "Available_Quantity" > 0) AS places, sum("Available_Quantity") AS quantity
    FROM dbo."WarehouseMaterial" GROUP BY "Material_code"
  ) w ON w."Material_code" = m."MAT_code"
  LEFT JOIN (
    SELECT "Material_code", count(*) AS places, sum("Allocated_Quantity") AS allocated, sum("Consumed_Quantity") AS consumed
    FROM dbo."ProjectStock" GROUP BY "Material_code"
  ) p ON p."Material_code" = m."MAT_code"
  LEFT JOIN (
    SELECT "Material_code", min("Unit_Price") AS lowest, round(avg("Unit_Price"), 2) AS average
    FROM dbo."OfferContainsMaterial" GROUP BY "Material_code"
  ) l ON l."Material_code" = m."MAT_code"
  ORDER BY m."MATunit_of_measure", m."MATname";
$$;
