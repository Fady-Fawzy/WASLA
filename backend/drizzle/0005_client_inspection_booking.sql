-- Client-booked site inspections: a Client books an inspection for a work request before any project
-- exists. The booking starts as 'Requested' with no engineer, assignment date, project or cost; an
-- administrator later assigns them and the inspection becomes 'Scheduled'.
-- Reverting needs every SiteInspection row to have these four values again (bookings removed or confirmed first).
ALTER TABLE "dbo"."SiteInspection" ALTER COLUMN "P_ID" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "dbo"."SiteInspection" ALTER COLUMN "Cond_Engineer_ID" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "dbo"."SiteInspection" ALTER COLUMN "Assignment_date" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "dbo"."SiteInspection" ALTER COLUMN "SIestimated_cost" DROP NOT NULL;
