# Rakta Drishti

## Run locally

Use Node.js 22 or 24. Run `npm ci`, copy `.env.example` to `.env`, then run `npm run dev`. Training presets work locally without a Gemini key. Individual worker accounts use Firebase Authentication. Set `GEMINI_API_KEY` on the server to enable AI requests.

Run `npm test` for screening regression tests and `npm run lint` for TypeScript checks. Run `npm run build` and `npm start` to serve the production build.

## Deploy

Import the project into Vercel using the included Vite configuration. The public frontend builds to `dist`. The four functions in `api/` serve health, screening, chat, and case advisories. Configure the server-side Gemini key in the target Vercel environment. Add the deployment domain to Firebase Authentication's authorized domains for Google sign-in.

The included `firebase.json` targets the named Firestore database from `firebase-applet-config.json`. Deploy the updated Firestore rules to that project as part of the release. Earlier rules reject moderate-risk records.

Disable the former shared demo account and revoke its sessions in Firebase Authentication. Have the responsible clinical team review any historical records from the simulated fallback before relying on them. The new app flags recognizable fallback records in history and excludes them from patient statistics. Training records created in the new app stay in the browser tab and clear on exit.

## Browser regression check

`tests/browser_regression.py` uses Python Playwright, Chromium, a locally running app, and local Firebase Authentication and Firestore emulators. Start both emulators with the app's project ID and supplied Firestore rules in an isolated test environment. The script defaults to app port 4176, Auth port 9099, and Firestore port 8180. Its module docstring lists port overrides.

Start the production build with the test app port and set `FIREBASE_AUTH_EMULATOR_HOST` to the local Auth emulator address on the server. Leave the Gemini key unset for this check. Run `python tests/browser_regression.py`. It exercises the unavailable-service path against Express and supplies synthetic model replies for successful and unassessable cases. It also checks save retries, the localized moderate-risk reports, and isolation between worker accounts. Clinical accuracy requires separate validation.
