# Google Play Data Safety Form — HonduKash

Use these answers when filling out the Data Safety section in Google Play Console.

---

## Overview Questions

**Does your app collect or share any of the required user data types?**
Yes

**Is all of the user data collected by your app encrypted in transit?**
Yes (all sync uses HTTPS/TLS)

**Do you provide a way for users to request that their data is deleted?**
Yes (users can sign out to delete local data; server deletion via org admin)

---

## Data Types Collected

### Personal Info

| Data type | Collected | Shared | Purpose | Optional |
|-----------|-----------|--------|---------|----------|
| Name | Yes | No | App functionality, Account management | No |
| Email address | Yes | No | App functionality, Account management | No |

### Location

| Data type | Collected | Shared | Purpose | Optional |
|-----------|-----------|--------|---------|----------|
| Approximate location | No | No | — | — |
| Precise location | Yes | No | App functionality (save client GPS) | Yes |

### Financial Info

| Data type | Collected | Shared | Purpose | Optional |
|-----------|-----------|--------|---------|----------|
| Purchase history | No | No | — | — |
| Other financial info | Yes | No | App functionality (invoices, quotes, balances) | No |

### Contacts

| Data type | Collected | Shared | Purpose | Optional |
|-----------|-----------|--------|---------|----------|
| Contacts | No | No | — | — |

### Photos and Videos

| Data type | Collected | Shared | Purpose | Optional |
|-----------|-----------|--------|---------|----------|
| Photos | No | No | — | — |
| Videos | No | No | — | — |

> Note: Camera is used for QR scanning only. No photos are captured or stored.

### Device or Other IDs

| Data type | Collected | Shared | Purpose | Optional |
|-----------|-----------|--------|---------|----------|
| Device or other IDs | No | No | — | — |

---

## Data Handling

**Is data processed ephemerally?**
No — data is stored locally and synced to the user's organization server.

**Does the app share data with third parties?**
No

**Does the app use data for advertising?**
No

**Does the app use data for analytics?**
No

**Does the app use data for fraud prevention, security, or compliance?**
No

**Does the app use data for personalization?**
No

**Does the app use data for account management?**
Yes (name, email for authentication)

---

## Permission Justifications

Use these when Google Play asks why each permission is needed:

| Permission | Justification |
|------------|---------------|
| `CAMERA` | Required to scan QR codes for secure login authentication. No photos or videos are captured, stored, or transmitted. |
| `ACCESS_FINE_LOCATION` | Used only when the user explicitly saves a client's GPS location. Location is never tracked in the background. |
| `ACCESS_COARSE_LOCATION` | Required by Android alongside fine location permission. Same usage as above. |
| `INTERNET` | Required to synchronize business data (invoices, clients, products) with the organization's server. |
| `RECORD_AUDIO` | Included by the camera library dependency. Not actively used by the app. Can be removed if not needed for QR scanning. |

> **Recommendation**: Remove `RECORD_AUDIO` from `app.json` permissions since QR scanning doesn't need it. This simplifies the Data Safety declaration.
