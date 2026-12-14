# Gemini AI configuration

Gemini is configured by a college Admin in the web workspace. HOD and Teacher accounts cannot read or change provider credentials.

## Server setup

Set `AI_SETTINGS_ENCRYPTION_KEY` on the API server to a stable base64-encoded 32-byte value:

```bash
openssl rand -base64 32
```

The API encrypts each college's Gemini key with AES-256-GCM before storing it in PostgreSQL. The raw key is never returned by the API and is never sent to browser storage. Keep the encryption key in the hosting provider's secret manager. Do not commit it. Losing or changing it without re-encrypting stored credentials makes saved keys unreadable.

## Admin workflow

1. Sign in with an Admin account and open **AI configuration**.
2. Paste the college's Gemini API key and select the model.
3. Save the configuration. Later model/enable changes can be saved without entering the key again.
4. Use **Test connection** to verify that Gemini recognizes the configured key and model.
5. Disable or remove the configuration when AI features should not be available.

The configuration is scoped to the authenticated college. Provider calls are server-side only. Question-paper generation remains online-only and must require teacher review; generated answer keys are not part of the feature.
