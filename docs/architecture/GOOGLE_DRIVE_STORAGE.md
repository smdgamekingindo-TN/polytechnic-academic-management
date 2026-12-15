# Google Drive API v3 Resource Storage Setup

PAMS stores shared academic resources (syllabus PDFs, textbooks, teacher notes, reference materials) in a **private Google Drive folder** accessed exclusively by the backend API (`services/api`). Flutter clients never receive Google OAuth credentials and never access Google Drive directly.

## 1. Google Cloud Console Setup

1. Sign in to [Google Cloud Console](https://console.cloud.google.com/) using your dedicated PAMS storage Google account.
2. Create a new project (e.g., `pams-academic-storage`).
3. Navigate to **APIs & Services → Library**, search for **Google Drive API**, and click **Enable**.

## 2. Configure OAuth Consent Screen

1. Go to **APIs & Services → OAuth consent screen**.
2. Choose **External** (or **Internal** if using Google Workspace for your college).
3. Fill in App name (`PAMS Storage`), User support email, and Developer contact email.
4. Under **Scopes**, add `https://www.googleapis.com/auth/drive.file` (narrowest scope allowing PAMS to create, read, and delete files it manages inside the configured folder).
5. If using **External** in Testing mode, add your dedicated PAMS storage Google account under **Test users**, or publish the app so the refresh token does not expire after 7 days.

## 3. Create OAuth 2.0 Credentials

1. Go to **APIs & Services → Credentials → Create Credentials → OAuth client ID**.
2. Select **Web application** (or **Desktop app**).
3. If using **Web application**, add `https://developers.google.com/oauthplayground` as an authorized redirect URI for one-time token generation.
4. Copy the generated **Client ID** (`GOOGLE_DRIVE_CLIENT_ID`) and **Client Secret** (`GOOGLE_DRIVE_CLIENT_SECRET`).

## 4. Create the Private Root Folder

1. Open Google Drive with the dedicated PAMS storage account (or a Google Workspace Shared Drive).
2. Create a private folder (e.g., `PAMS Academic Resources`). Do **not** enable public link sharing.
3. Copy the folder ID from the URL (`https://drive.google.com/drive/folders/<GOOGLE_DRIVE_ROOT_FOLDER_ID>`).

## 5. Obtain the Refresh Token

1. Open [Google OAuth 2.0 Playground](https://developers.google.com/oauthplayground/).
2. Click the gear icon (⚙) → check **Use your own OAuth credentials** → enter your `GOOGLE_DRIVE_CLIENT_ID` and `GOOGLE_DRIVE_CLIENT_SECRET`.
3. In Step 1, enter `https://www.googleapis.com/auth/drive.file` and click **Authorize APIs** using the dedicated PAMS storage Google account.
4. In Step 2, click **Exchange authorization code for tokens** and copy the `refresh_token` (`GOOGLE_DRIVE_REFRESH_TOKEN`).

## 6. Configure the PAMS API

Set these environment variables on the API server (never commit them to git):

```dotenv
GOOGLE_DRIVE_CLIENT_ID="..."
GOOGLE_DRIVE_CLIENT_SECRET="..."
GOOGLE_DRIVE_REFRESH_TOKEN="..."
GOOGLE_DRIVE_ROOT_FOLDER_ID="..."
RESOURCE_STORAGE_PROVIDER="google_drive"
```

7. Restart the API server so the updated environment variables take effect.
8. Verify live Drive integration against a staging database (uses uniquely named temporary test files and cleans up automatically):

```bash
cd services/api
npm run test:integration:drive
```

For local development/testing without Google Drive credentials, you may explicitly set:

```dotenv
RESOURCE_STORAGE_PROVIDER="local"
```

If Google Drive credentials are missing (or `RESOURCE_STORAGE_PROVIDER` is set to an unknown value) and `RESOURCE_STORAGE_PROVIDER` is not `"local"`, the API fails safely with `503 DRIVE_NOT_CONFIGURED` and never silently falls back to local storage in production.
