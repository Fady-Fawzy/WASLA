# WASLA free preview

Keep this demo separate from local records. Use the same HTTPS origin for the React SPA and Express. Never include the local environment, generated Prisma files, credentials or test data files in the upload.

1. Check an empty, isolated Neon database, apply the seven existing Drizzle migrations and verify the live column names against the latest snapshot. Use synthetic seed rows only.
2. Test catalogue persistence across app instances. Add an optional PostgreSQL storage backend for the preview in the supplier routes and a separate SQL setup script. Preserve local file storage by default.
3. Build a clean staging folder in tmp with the compiled backend, API entry point and Vite production assets. Test routes, cookie handling and role isolation. Pass the database URL through the hosting environment.
4. Deploy only to a free environment. Test the public URL with disposable accounts, API requests, deep links and a browser. Keep account details and Neon ownership instructions outside the repository.

## Updating this preview

The live demo is https://wasla-fady-preview.vercel.app. Run `node deploy/preview/build.mjs` from the repository root after installing the existing backend and frontend dependencies. Inspect the new directory printed at the end of the build. Only deploy that directory, using `vercel deploy --project wasla-fady-preview --scope fady-3db0 --prod` when authorized. There is no automatic Git deployment.

The production environment in this demo project holds the pooled Neon URL as a sensitive variable. Use the direct connection for migrations. A fresh database needs the Drizzle migrations followed by `backend/scripts/preview-catalog.sql`. The optional `portal` schema is outside the business tables. Keep the local preview credentials out of source control.

The database was claimed into the user's Neon Free account. Both connections were verified after the credentials changed. The deployed website passed browser sign-in and dashboard loading for seven roles. The original SQL Server parity script still assumes 151 business columns and does not interpret DROP COLUMN. The live database matched the 150 business columns and five session columns of the latest snapshot by name and nullability.
