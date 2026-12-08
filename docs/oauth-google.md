# Gmail with Google sign-in

You can sign in to Gmail with Google (OAuth) instead of an app password. A new profile signs in with WireCat's Google
app, with nothing to make first:

```sh
mail gm session start --address me@gmail.com --method oauth
```

The browser opens Google's page. Choose the account and allow access; `mail` checks the address and logs in to IMAP
before it saves anything.

- **Google may show an "unverified app" screen.** Google has not finished its review of WireCat's app. Use the link on
  that screen that goes on to the app, or stop and use your own app (below). See
  [Google's page on unverified apps](https://support.google.com/cloud/answer/7454865).
- **Google lets 100 new users in, in total, until the review ends.** `mail`, `gcal` and `drive` share WireCat's app,
  so they share that limit. When it is reached, new users cannot sign in with WireCat's app; your own app has its
  own limits.
- **A Google Workspace admin can block the app** for the domain. Then use your own app, made in that domain, or an
  app password.

An app password is the other way: it needs 2-Step Verification on the account, and a Google Workspace admin can turn
app passwords off. It skips Google's screens, so `mail` still uses one by default for a new Gmail profile without
`--method oauth`.

A Gmail OAuth sign-in uses WireCat's Google app unless you name your own. The first match wins:
`--client-file <Desktop client JSON>`, then `WCMAIL_GOOGLE_CLIENT_ID` (with `WCMAIL_GOOGLE_CLIENT_SECRET`), then the
profile's `google_client_id` setting (its secret still comes from `WCMAIL_GOOGLE_CLIENT_SECRET`), then WireCat's app.
`mail doctor` shows which one a profile uses under `oauth_client`. To make your own app (about 20 minutes, no cost),
follow these steps.

**On this page:**

1. [A Google Cloud project just for mail](#1-a-google-cloud-project-just-for-mail)
2. [Consent screen](#2-consent-screen)
3. [Permission](#3-permission)
4. [Publish the app (Production), without verification](#4-publish-the-app-production-without-verification)
5. [Desktop client](#5-desktop-client)
6. [Sign in](#6-sign-in)
7. [Signing out](#signing-out)

## 1. A Google Cloud project just for mail

Open [Google Cloud Console](https://console.cloud.google.com/) and choose **New Project** in the project selector.
Name it, for example, "mail for me", and keep it selected for every step below.

Use a new project even if you already have one for `drive` or `gcal`. When a sign-in is revoked, Google removes every
permission given to that project, for every app in it
([installed apps](https://developers.google.com/identity/protocols/oauth2/native-app)): a shared project would sign
`drive` and `gcal` out too.

## 2. Consent screen

Open **☰ → Google Auth platform → Branding** ([direct link](https://console.cloud.google.com/auth/branding)) and
choose **Get Started**. Give an app name ("mail for me"), your address as the support and contact email, and the
**External** audience (or **Internal** for a Workspace account that only you use). Create it.

## 3. Permission

Open **Google Auth platform → Data Access** ([direct link](https://console.cloud.google.com/auth/scopes)), choose
**Add or Remove Scopes**, and add `https://mail.google.com/` by hand in the manual entry field. Save. It is the only
scope Gmail gives IMAP and SMTP ([XOAUTH2](https://developers.google.com/workspace/gmail/imap/xoauth2-protocol)).
`mail` also asks for `openid` and `email`, to check that you signed in with the right account.

Google's page does not say whether the Gmail API must be enabled for IMAP alone. If the sign-in works and
`session status --check` then fails, enable the
[Gmail API](https://console.cloud.google.com/apis/library/gmail.googleapis.com) in this project and try again. `sync`
also reads your "send as" addresses through the Gmail API. With the API off, `sync` reports `send_as.unread`, and
only `aliases` and the senders of your Sent mail count as yours.

## 4. Publish the app (Production), without verification

Open **Google Auth platform → Audience** ([direct link](https://console.cloud.google.com/auth/audience)) and choose
**Publish app**, then confirm. Do not submit it for verification.

While an External app is in **Testing**, Google ends its sign-ins after 7 days
([refresh token expiration](https://developers.google.com/identity/protocols/oauth2#expiration)), and a scheduled sync
stops once a week. A published app keeps the sign-in. Google does not ask a personal app with fewer than 100 users to
be verified ([exceptions](https://support.google.com/cloud/answer/13464323)); at sign-in it shows "Google hasn't
verified this app": choose **Advanced**, then **Go to mail for me (unsafe)**. It is your own app.

If you keep the app in Testing, add your address under **Test users**, and expect to run `session start` every week;
`mail doctor` warns from the sixth day.

## 5. Desktop client

Open **Google Auth platform → Clients** ([direct link](https://console.cloud.google.com/auth/clients)), choose
**Create Client**, **Application type → Desktop app**, a name, and **Create**. Choose **Download JSON** and save the
file outside any repository. Make it readable by you only, or `mail` refuses it:

```sh
chmod 600 ~/Downloads/client_secret_*.json
```

The file names the app; it is not your access. `mail` reads it once, at sign-in, and keeps the app's id and secret with
the tokens in the keyring.

## 6. Sign in

A new profile:

```sh
mail gm session start --address me@gmail.com --client-file ~/Downloads/client_secret_XXXX.json
```

`--client-file` makes a new Gmail profile sign in with OAuth. A Gmail profile that has an app password now:
switch it first, in a terminal (an agent cannot change `auth`):

```sh
mail gm config set auth oauth
mail gm session start --client-file ~/Downloads/client_secret_XXXX.json
```

The browser opens Google's page. Choose the account, allow access, and `mail` checks the address and logs in to IMAP
before it saves anything. On a profile already switched to OAuth, `WCMAIL_GOOGLE_CLIENT_ID` and
`WCMAIL_GOOGLE_CLIENT_SECRET` can stand in for `--client-file`; with neither, `mail gm session start` signs in with
WireCat's app.

## Signing out

`mail gm session end` forgets the sign-in on this computer and keeps the mail. `--revoke` also asks Google to revoke
it, which removes every permission of the whole Google project; with a project only for mail, that is just `mail`.
