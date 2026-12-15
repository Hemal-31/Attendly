# Attendly — Location-Aware Smart Attendance

Responsive React and Firebase attendance application for students, teachers, and administrators.

Live demo: [zolvit-fec02.web.app](https://zolvit-fec02.web.app)

## Screenshot

![Attendly desktop login screen](docs/screenshots/login-desktop.png)

## Workflows

- Students choose a classroom, check its active session, and submit attendance with GPS validation.
- Teachers choose a classroom or laboratory, capture their location once, and start a 30-metre attendance session.
- Students verify their location against the active session, then mark themselves present. Firestore Security Rules validate the record and prevent duplicates.
- Teachers can filter their attendance history by classroom and date, then download CSV or PDF reports.
- Administrators can manage classrooms and laboratories, and view all attendance records with filters and CSV/PDF downloads.
- Classroom records live in `classrooms`; laboratory records live in `labs`. Both dashboards subscribe to these collections in real time.
- Attendance uses Firestore transactions directly and does not require Cloud Functions.
- In Spark mode, Firestore Rules validate roles, active rooms and sessions, record shape, timestamp, accuracy limits, duplicate prevention, and a conservative geofence bound. The exact Haversine pre-check runs on the student's device.
- Admin users are not created or assigned roles in the app. Provision admin profiles through Firebase Console.

## Firebase setup

1. Enable **Authentication > Sign-in method > Google** and add local/deployed domains to the authorized domains list.
2. Create a Firestore database, copy `.env.example` to `.env.local`, and fill in your Firebase web configuration.
3. Deploy Firestore rules and indexes:

   ```bash
   firebase deploy --only firestore:rules,firestore:indexes --project zolvit-fec02
   ```

   Deploy the updated Firestore rules before signing in. Otherwise profile creation can fail with **Missing or insufficient permissions**.
4. Student and teacher accounts choose their portal and receive that role on first Google sign-in. Admin access is intentionally not self-assignable. To configure an admin, get the account UID from Firebase Authentication and create `users/{uid}` in Firestore with:

   ```json
   {
     "uid": "AUTH_USER_UID",
     "name": "Administrator",
     "email": "admin@example.com",
     "photoURL": "",
     "role": "ADMIN",
     "isActive": true
   }
   ```

   Set `createdAt` to a Firestore timestamp if required by your project conventions. Do not grant the `ADMIN` role from client code.
5. When an administrator opens the dashboard, an idempotent Firestore transaction creates H101–H105 in `classrooms` and L201–L203 in `labs` if they are missing. If older combined-collection data contains laboratory documents, setup moves them into `labs` without changing their document IDs. Each room includes `roomId`, `roomName`, `roomType`, `isActive`, `createdAt`, and `createdBy`. Room names use an `H` prefix for classrooms or an `L` prefix for laboratories, followed by at least three digits. Admin room writes are restricted by Firestore Security Rules; teacher and student dashboards read both collections live.

## Local development

```bash
cp .env.example .env.local
npm install
npm run dev
```

During local development, Firebase Auth uses tab-scoped session persistence so separate localhost tabs can sign in independently. Production builds retain the usual browser persistence.

Required frontend variables:

```dotenv
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_STORAGE_BUCKET=
VITE_FIREBASE_MESSAGING_SENDER_ID=
VITE_FIREBASE_APP_ID=
VITE_FIREBASE_MEASUREMENT_ID=
VITE_USE_FIREBASE_EMULATORS=false
```

Never put Firebase service-account credentials or private keys in the frontend.

## Emulator setup

```bash
firebase login
firebase use --add
firebase emulators:start
```

Set `VITE_USE_FIREBASE_EMULATORS=true` before starting Vite. The app uses Auth on `127.0.0.1:9099` and Firestore on `127.0.0.1:8080`.

## Data notes

- The student attendance percentage is calculated from recorded requests. Counting sessions a student never requested requires enrollment and timetable data, which this app does not currently store.
- **Free-plan security limitation:** Firebase Spark cannot deploy Cloud Functions. Attendance therefore uses direct Firestore writes protected by Security Rules, with a conservative coordinate-bound check; the exact Haversine check is performed in the browser. A user can spoof browser GPS or modify client code, so this mode is suitable for development and demonstrations, not high-stakes attendance. For authoritative server-side GPS validation, use a trusted backend (Firebase Functions on Blaze or another server).
- Teacher coordinates are stored on the active `attendanceSessions` document. Location is captured once when a teacher starts attendance and once when a student checks in; no continuous tracking or Maps API is used.
- Attendance sessions use a 30-metre radius and expire after two hours.
- Attendance records can only be created by the matching signed-in student and are immutable afterward. Duplicate attendance is prevented by a deterministic student/session document ID.

## Commands

```bash
npm run dev
npm run build
npm run lint
node --test src/services/location.test.js src/services/roomValidation.test.js src/services/attendanceRecords.test.js
npm run preview
```
