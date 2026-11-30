# How to Renew the `JCB_TOKEN_ID`

The `JCB_TOKEN_ID` is a **JWT session token** issued by JCB LiveLink when you log in. It expires periodically, which will cause the extraction script to fail with a `401 Unauthorized` error.

> [!NOTE]
> When the token expires, the GitHub Actions workflow will automatically open a GitHub Issue to alert you via email/push notification. That is your cue to follow this guide.

---

## Signs Your Token Has Expired

- The extraction script prints:
  ```
  ⚠️ Your JCB_TOKEN_ID has likely expired! Please grab a new one from the browser and update your .env file.
  ```
- The GitHub Actions workflow fails with an `API Error: 401 Unauthorized`.
- A new GitHub Issue is automatically opened in your repository.

---

## Step-by-Step: Get a New Token

### 1. Open JCB LiveLink in Your Browser

Navigate to the JCB LiveLink customer portal and log in with your fleet manager account:

```
https://customerui.jcblivelink.in
```

> [!IMPORTANT]
> Use the same account credentials tied to your `JCB_TENANCY_ID` (`2742799`) and your machine (`HAR3DXS5K03564175`).

---

### 2. Open Browser DevTools

After logging in successfully, open Developer Tools:

| OS      | Shortcut                      |
|---------|-------------------------------|
| Windows | `F12` or `Ctrl + Shift + I`   |
| macOS   | `Cmd + Option + I`            |

---

### 3. Find the Token in Network Requests

1. Click the **Network** tab in DevTools.
2. Reload the page (`F5` / `Ctrl+R`) or navigate to any machine's fleet detail page, e.g.:
   ```
   https://customerui.jcblivelink.in/fleetdetail/HAR3DXS5K03564175
   ```
3. In the Network tab, filter requests by typing `getAsset` or look for any `POST` request going to:
   ```
   /WISE/AssetEventLogRESTService/getAssetEventDetails
   ```
4. Click on that request and go to the **Headers** tab (or **Request Headers** section).
5. Find the header named **`TokenId`** — its value is your new JWT token.

> [!TIP]
> The token starts with `eyJ` (base64-encoded JWT header). It will be a long string like:
> ```
> eyJhbGciOiJIUzM4NCJ9.eyJpYXQiOi...
> ```
> Copy the **entire string**.

---

### 4. Update Your Local `.env` File

Open [`.env`](file://c:/Users/Diwak/Documents/projectws/OpenLiveLink/.env) and replace the old token value:

```ini
# Replace the old value with your newly copied token
JCB_TOKEN_ID=eyJhbGciOiJIUzM4NCJ9.eyJpYXQiOi...YOUR_NEW_TOKEN_HERE...
```

Save the file. Test locally by running:
```bash
node scripts/extract.js 1
```

A successful run will print:
```
Fetching data for HAR3DXS5K03564175 on YYYY-MM-DD...
Successfully fetched data!
Successfully saved all records to Supabase!
```

---

### 5. Update the GitHub Actions Secret

The GitHub Actions workflow reads `JCB_TOKEN_ID` from your repository's **encrypted secrets** — not from your local `.env` file. You must update it there too.

1. Go to your GitHub repository.
2. Navigate to **Settings → Secrets and variables → Actions**.
3. Find the secret named **`JCB_TOKEN_ID`**.
4. Click **Update** (the pencil icon) and paste your new token.
5. Click **Save**.

> [!CAUTION]
> If you skip this step, the automated 6-hour workflow will continue to fail even after your local environment is working correctly.

---

### 6. Close the GitHub Issue (Optional)

If a GitHub Issue was automatically opened to alert you, close it now that the token has been renewed.

---

## Quick Reference Checklist

- [ ] Logged into `customerui.jcblivelink.in`
- [ ] Copied new `TokenId` from DevTools Network tab
- [ ] Updated `JCB_TOKEN_ID` in local `.env`
- [ ] Verified with `node scripts/extract.js 1`
- [ ] Updated `JCB_TOKEN_ID` secret in GitHub Actions
- [ ] Closed the auto-generated GitHub Issue

---

## Related Files

| File | Purpose |
|------|---------|
| [`.env`](file://c:/Users/Diwak/Documents/projectws/OpenLiveLink/.env) | Local environment variables (token lives here locally) |
| [`scripts/extract.js`](file://c:/Users/Diwak/Documents/projectws/OpenLiveLink/scripts/extract.js) | Extraction script that uses `JCB_TOKEN_ID` for API calls |
| [`.github/workflows/extract.yml`](file://c:/Users/Diwak/Documents/projectws/OpenLiveLink/.github/workflows/extract.yml) | GitHub Actions workflow that runs every 6 hours |

