# Firebase Security Specification

 This file defines our data invariants, the "Dirty Dozen" payload test cases, and outlines the testing boundaries for the Firebase / Firestore database setup.

## Data Invariants
1. **Global Settings Isolation**: Only authenticated admins or authenticating credentials matching existing rules can update synagogue schedule settings.
2. **Strict Identity Boundaries**: No unauthenticated edits.
3. **Immutable Audits**: No spoofed system-generated parameters or illegal type injection.

## The Dirty Dozen (Vulnerability Test cases)
1. **Unsigned Write**: Trying to write settings without logging in. (Denied)
2. **Missing Name Payload**: Sending settings update missing required metadata. (Denied)
3. **Invalid Theme Color**: Injecting massive 2MB hex string to crash browsers. (Denied)
4. **Incorrect Coordinates Types**: Placing strings into Lat/Lng. (Denied)
5. **No Key Escape**: Attempting to write custom fields outside metadata schema keys. (Denied)
6. **Negative Offsets**: Setting hours offset beyond 1000 minutes to break calculations. (Denied)
7. **Identity Spoofing**: Simulating role setting self-privileges dynamically. (Denied)
8. **Malicious File Injection**: Injecting base64 script payloads. (Denied)
9. **Blanket Query Scraping**: Attempting collection list queries without proper query bounds. (Denied)
10. **State Shortcutting**: Stepping over active configuration steps. (Denied)
11. **Malicious HTML Injection**: Placing iframe injection tags in announcements. (Denied)
12. **Denial of Wallet Injection**: Wasting database evaluation loops with recursive paths. (Denied)
