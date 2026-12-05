CREATE SCHEMA "auth";
--> statement-breakpoint
CREATE TABLE "auth"."Session" (
	"Session_ID" varchar(64) NOT NULL,
	"User_ID" integer NOT NULL,
	"Created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"Expires_at" timestamp with time zone NOT NULL,
	"Credential_fp" varchar(64) NOT NULL,
	CONSTRAINT "PK_Session" PRIMARY KEY("Session_ID")
);
--> statement-breakpoint
ALTER TABLE "auth"."Session" ADD CONSTRAINT "FK_Session_UserAccount" FOREIGN KEY ("User_ID") REFERENCES "dbo"."UserAccount"("User_ID") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "IX_Session_User_ID" ON "auth"."Session" USING btree ("User_ID");--> statement-breakpoint
CREATE INDEX "IX_Session_Expires_at" ON "auth"."Session" USING btree ("Expires_at");