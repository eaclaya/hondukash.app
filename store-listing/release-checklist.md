# Play Store Release Checklist — HonduKash

## Pre-Submission

### Technical
- [ ] Remove `expo-dev-client` from production build (or ensure it's excluded)
- [ ] Remove `RECORD_AUDIO` permission from `app.json` (not needed for QR scan)
- [ ] Remove `READ_EXTERNAL_STORAGE` and `WRITE_EXTERNAL_STORAGE` (deprecated on API 33+)
- [ ] Verify `package` name is final: `com.hondukash.mobile`
- [ ] Run production build: `eas build --platform android --profile production`
- [ ] Test the AAB/APK on a real device before submitting
- [ ] Verify target SDK meets Google Play minimum (currently API 34+)

### Assets Needed (you create these)
- [ ] App icon: 512x512 PNG (already have `assets/icon.png` — verify it's 512x512)
- [ ] Feature graphic: 1024x500 PNG (marketing banner shown at top of listing)
- [ ] Screenshots: minimum 2 phone screenshots (recommended 4-8)
  - Recommended screens: Home dashboard, Invoice list, Create invoice, Client list
  - Size: 16:9 or 9:16 ratio, min 320px, max 3840px on any side
- [ ] Optional: 7-inch tablet screenshots
- [ ] Optional: 10-inch tablet screenshots

### Store Listing
- [ ] Upload English listing (see `play-store-listing.md`)
- [ ] Upload Spanish listing (see `play-store-listing-es.md`)
- [ ] Set default language to Spanish (Latin America)
- [ ] Add contact email: support@hondukash.com
- [ ] Add privacy policy URL (host `privacy-policy.html` and link it)

### Policy Compliance
- [ ] Complete Data Safety form (see `data-safety-form.md`)
- [ ] Complete Content Rating questionnaire (see `content-rating-questionnaire.md`)
- [ ] Declare "No ads"
- [ ] Declare app is not primarily directed at children

### Testing (Required for New Accounts)
- [ ] Create an internal testing track
- [ ] Add at least 12 testers (email addresses)
- [ ] Upload AAB to internal testing
- [ ] Testers must opt-in and install for 14 consecutive days
- [ ] After 14-day period, promote to production

---

## Build & Submit Commands

```bash
# 1. Build production AAB
eas build --platform android --profile production

# 2. Submit to Google Play (after first manual upload)
eas submit --platform android --profile production

# Or manually download the AAB and upload via Play Console
```

## EAS Submit Setup

To enable `eas submit`, you need a Google Play service account key:

1. Go to Google Play Console > Settings > API Access
2. Create a service account (or link existing one)
3. Download the JSON key file
4. Add to `eas.json`:

```json
{
  "submit": {
    "production": {
      "android": {
        "serviceAccountKeyPath": "./play-store-key.json",
        "track": "internal"
      }
    }
  }
}
```

5. First submission must be done manually via Play Console
6. Subsequent updates can use `eas submit`

---

## Post-Submission
- [ ] Monitor the review status in Play Console (usually 1-7 days for first app)
- [ ] Respond to any policy issues flagged by Google
- [ ] After approval on internal track, promote to production after 14-day testing period
